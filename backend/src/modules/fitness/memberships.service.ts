import {
  CHECK_IN_BEFORE_MINUTES, DAYS_AHEAD, HOLD_MINUTES, type BuyMembership, type Freeze, type MembershipDto, type MembershipQuote, type MembershipState,
} from '@contracts/fitness'
import { groupOf, type ServiceId } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Account, FitnessPlan, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, cancelAll } from './bookings.service'
import * as coupons from './coupons.service'
import { membershipFlow as flow, startingMembership } from './fitness.flow'
import { rulesOf, saveOffline, type Offline } from './offline'
import { giveIncluded } from './packages.service'
import { mustSell, rateOf } from './services.service'
import {
  DAY, MINUTE, addDays, dayIn, daysFrom, daysWithout, endWithClosures, fromDate, isFrozenOn, lastDay, membershipProblem, membershipRefund, replan,
  startOfDay, toDate, visitProblem, type Days,
} from './rules'
import { dayName, tell, tellVenue } from './tell'
import { closedOf, termOf } from './terms'

/** Memberships of a gym or studio. Every one is an order of the module "fitness". */

const module = 'fitness'
type Tx = Prisma.TransactionClient
type Customer = Pick<Account, 'id' | 'name' | 'phone'>

const parts = { order: true, venue: { include: { closures: { orderBy: { fromDay: 'asc' } } } }, rules: true } satisfies Prisma.FitnessMembershipInclude
type Row = Prisma.FitnessMembershipGetPayload<{ include: typeof parts }>
const running = ['awaiting_payment', 'active', 'frozen']
const today = () => dayIn(new Date())

/* ---------- Reading ---------- */

const soldOf = (row: Row) => ({
  ...termOf(row, row.venue.closures), totalPaise: row.paymentStatus === 'paid' ? Number(row.order.totalPaise) : 0, joiningFeePaise: row.joiningFeePaise, months: row.months,
})

function cancelOf(row: Row, day: string) {
  const status = row.order.status
  if (status === 'awaiting_payment' && row.paymentStatus === 'due') return { canCancel: true, cancelRefundPaise: 0 }
  // Once it runs, a customer ends it only when that gives money back. Otherwise it just runs out.
  const canCancel = status === 'active' && row.paymentStatus === 'paid' && (day < fromDate(row.startDay) || row.refundUnused)
  return { canCancel, cancelRefundPaise: canCancel ? membershipRefund(soldOf(row), day, row.refundUnused) : 0 }
}

function toDto(row: Row): MembershipDto {
  const day = today()
  const term = termOf(row)
  const { venue, order } = row
  const isRunning = ['active', 'frozen'].includes(order.status)
  const closure = isRunning && venue.closures.find(({ fromDay, toDay }) => fromDate(toDay) >= day && fromDate(fromDay) <= term.endDay)
  const hasFreeze = isRunning && term.freezeFrom && term.freezeTo && term.freezeTo >= day
  return {
    id: row.orderId,
    rules: rulesOf(row),
    visitsLeft: null,
    status: order.status as MembershipState,
    venue: { id: venue.id, name: venue.name, area: venue.area, city: venue.city, image: venue.image },
    plan: {
      id: row.planId, name: row.planName, months: row.months, includesClasses: row.includesClasses, refundUnused: row.refundUnused, freezeDays: row.freezeDays,
    },
    startDay: term.startDay,
    endDay: term.endDay,
    daysLeft: isRunning ? daysFrom(day > term.startDay ? day : term.startDay, term.endDay) : 0,
    freezeDaysLeft: isRunning ? row.freezeDays - row.frozenDays : 0,
    freeze: hasFreeze ? { from: term.freezeFrom!, to: term.freezeTo! } : null,
    closedDays: row.closedDays,
    closure: closure ? { ...closedOf([closure])[0]!, reason: closure.reason } : null,
    totalPaise: Number(order.totalPaise),
    joiningFeePaise: row.joiningFeePaise,
    paymentStatus: row.paymentStatus as MembershipDto['paymentStatus'],
    deadlineAt: order.status === 'awaiting_payment' ? row.payBy.toISOString() : null,
    ...cancelOf(row, day),
    refundPaise: row.refundPaise,
    customer: { name: row.customerName, phone: row.customerPhone },
    createdAt: row.createdAt.toISOString(),
  }
}

export type Scope = { customerId: string } | { venueId: string } | 'all'
const within = (scope: Scope): Prisma.FitnessMembershipWhereInput =>
  scope === 'all' ? {} : 'customerId' in scope ? { order: { customerId: scope.customerId } } : scope

async function find(scope: Scope, id: string) {
  const row = await db.fitnessMembership.findFirst({ where: { AND: [{ orderId: id }, within(scope)] }, include: parts })
  if (!row) throw ApiError.notFound('Membership')
  return row
}
export async function get(scope: Scope, id: string) {
  await find(scope, id)
  await settle(id)
  const dto = toDto(await find(scope, id))
  const { totalVisits } = dto.rules
  return totalVisits ? { ...dto, visitsLeft: Math.max(0, totalVisits - (await db.fitnessVisit.count({ where: { orderId: id } }))) } : dto
}
export const list = async (scope: Scope, status?: MembershipState) =>
  (
    await db.fitnessMembership.findMany({
      where: { AND: [within(scope), status ? { order: { status } } : {}] }, include: parts, orderBy: { createdAt: 'desc' }, take: 500,
    })
  ).map(toDto)

/* ---------- Buying ---------- */

async function planOnSale(id: string) {
  const services = { where: { isOn: true, approvalStatus: 'approved' }, select: { service: true } }
  const plan = await db.fitnessPlan.findFirst({ where: { id, isActive: true, venue: { isActive: true } }, include: { venue: { include: { services } }, rules: true } })
  if (!plan) throw ApiError.notFound('Plan')
  return plan
}

/** The last day of a new membership, with the days its venue will be closed. */
async function termFor({ venueId, months }: FitnessPlan, startDay: string, client: Tx = db) {
  return endWithClosures(startDay, lastDay(startDay, months), closedOf(await client.fitnessVenueClosure.findMany({ where: { venueId } })))
}

/** The membership that is given up for a better one, and what is unused of it. */
async function creditFor(customerId: string, plan: FitnessPlan, startDay: string, fromId: string) {
  const old = await find({ customerId }, fromId)
  if (old.venueId !== plan.venueId || old.order.status !== 'active' || old.paymentStatus !== 'paid') {
    throw ApiError.conflict('Only an active membership of this gym can be upgraded.', 'NOT_ALLOWED')
  }
  if (startDay !== today() || fromDate(old.startDay) > startDay) throw ApiError.validation({ startDay: 'An upgrade starts today.' })
  const creditPaise = membershipRefund(soldOf(old), startDay, true)
  if (plan.pricePaise <= Number(old.order.totalPaise) - old.joiningFeePaise || plan.pricePaise <= creditPaise) {
    throw ApiError.conflict('Choose a plan that costs more than your membership.', 'NOT_HIGHER')
  }
  return creditPaise
}

async function priceFor(customerId: string, plan: FitnessPlan, startDay: string, upgradeFrom?: string): Promise<MembershipQuote> {
  const now = today()
  if (startDay < now || startDay > addDays(now, DAYS_AHEAD)) {
    throw ApiError.validation({ startDay: `Choose a day from today to ${DAYS_AHEAD} days ahead.` })
  }
  const before = await db.fitnessMembership.count({
    where: { venueId: plan.venueId, paymentStatus: { in: ['paid', 'offline'] }, order: { customerId, status: { in: ['active', 'frozen', 'expired'] } } },
  })
  const joiningFeePaise = before ? 0 : plan.joiningFeePaise
  const creditPaise = upgradeFrom ? await creditFor(customerId, plan, startDay, upgradeFrom) : 0
  return {
    pricePaise: plan.pricePaise, joiningFeePaise, creditPaise, totalPaise: plan.pricePaise + joiningFeePaise - creditPaise, startDay, endDay: (await termFor(plan, startDay)).endDay,
  }
}
export const quote = async (customerId: string, planId: string, startDay: string, upgradeFrom?: string) =>
  priceFor(customerId, await planOnSale(planId), startDay, upgradeFrom)

/** Also a renewal: that is a new membership which starts the day after the old one ends. */
export async function buy(customer: Customer, input: BuyMembership, idempotencyKey: string, offline?: Offline) {
  const mine = { customerId: customer.id }
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { ...mine, idempotencyKey } } })
  if (earlier) return get(mine, earlier.id)

  const plan = await planOnSale(input.planId)
  const { upgradeFrom } = input
  const priced = await priceFor(customer.id, plan, input.startDay, upgradeFrom)
  const { joiningFeePaise, creditPaise, endDay } = priced
  const service = await mustSell(plan.venueId, serviceOfPlan(plan))
  const rules = rulesOf(plan)
  const { discountPaise, totalPaise } = await coupons.quote(customer.id, input.coupon, plan.venueId, priced.totalPaise)
  if (totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const dates = { startDay: toDate(input.startDay), endDay: toDate(endDay) }
  const other = await db.fitnessMembership.findFirst({
    where: { ...(upgradeFrom ? { orderId: { not: upgradeFrom } } : {}), venueId: plan.venueId, startDay: { lte: dates.endDay }, endDay: { gte: dates.startDay }, order: { ...mine, status: { in: running } } },
  })
  if (other) {
    throw ApiError.conflict(`You already have a membership here until ${fromDate(other.endDay)}. Start the new one after that.`, 'ALREADY_MEMBER')
  }

  const isDue = totalPaise > 0 && !offline
  const wasMember = await db.fitnessMembership.count({ where: { venueId: plan.venueId, paymentStatus: { in: ['paid', 'offline'] }, order: { ...mine, status: { in: ['active', 'frozen', 'expired'] } } } })
  const setup = wasMember ? await db.fitnessSetup.findUnique({ where: { venueId: plan.venueId } }) : null

  const order = await createOrder({
    module, flow: startingMembership(isDue ? 'awaiting_payment' : 'active'), customerId: customer.id, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      if (rules.maxMembers) {
        await tx.$queryRaw`SELECT id FROM fitness_plans WHERE id = ${plan.id}::uuid FOR UPDATE`
        const sold = await tx.fitnessMembership.count({ where: { planId: plan.id, order: { status: { in: running } } } })
        if (sold >= rules.maxMembers) throw ApiError.conflict('This plan is sold out.', 'SOLD_OUT')
      }
      // A closure that is being saved waits for this, or this waits for it, so its days are never missed.
      await tx.$queryRaw`SELECT id FROM fitness_venues WHERE id = ${plan.venueId}::uuid FOR SHARE`
      const term = await termFor(plan, input.startDay, tx)
      await tx.fitnessMembership.create({
        data: {
          startDay: dates.startDay, endDay: toDate(term.endDay), closedDays: term.closedDays, orderId: id, venueId: plan.venueId, planId: plan.id, customerName: customer.name || 'Member', customerPhone: customer.phone,
          planName: plan.name, months: plan.months, joiningFeePaise, freezeDays: plan.freezeDays, includesClasses: plan.includesClasses,
          refundUnused: plan.refundUnused, commissionBps: setup?.renewalBps ?? rateOf(service, plan.venue), payBy: new Date(Date.now() + HOLD_MINUTES * MINUTE),
          paymentStatus: totalPaise === 0 ? 'not_needed' : offline ? 'offline' : 'due', rules: { create: { rules } },
          ...(upgradeFrom ? { upgrade: { create: { fromId: upgradeFrom, creditPaise } } } : {}),
        },
      })
      await coupons.use(tx, input.coupon, { orderId: id, venueId: plan.venueId, customerId: customer.id, pricePaise: priced.totalPaise, discountPaise })
      if (offline) await saveOffline(tx, offline, { orderId: id, venueId: plan.venueId, what: plan.name, customerName: customer.name || 'Member', amountPaise: totalPaise })
    },
  })
  await giveTraining(order.id)
  return get(mine, order.id)
}

/** A studio sells memberships for its classes, a gym for the gym. The rate and the approval are those of that service. */
function serviceOfPlan(plan: { venue: { services: { service: string }[] }; rules?: { rules: Prisma.JsonValue } | null }): ServiceId {
  const has = plan.venue.services.map(({ service }) => service as ServiceId)
  if (has.includes('gym_membership') || !has.length) return 'gym_membership'
  const { services } = rulesOf(plan)
  return has.find((one) => (services.length ? services.includes(one) : groupOf(one) === 'classes')) ?? 'gym_membership'
}

/** The training sessions a plan includes, once the membership runs. */
async function giveTraining(id: string) {
  const row = await db.fitnessMembership.findUnique({ where: { orderId: id }, include: { order: true, rules: true } })
  const { trainingSessions } = rulesOf(row ?? {})
  if (row && trainingSessions && row.order.status === 'active') await giveIncluded(row, row.order.customerId, trainingSessions)
}

/* ---------- Payments ---------- */

export const isMembership = async (tx: Tx, id: string) => (await tx.fitnessMembership.count({ where: { orderId: id } })) > 0

export async function membershipDue(tx: Tx, id: string) {
  const row = await tx.fitnessMembership.findUniqueOrThrow({ where: { orderId: id }, include: { order: true } })
  if (row.order.status !== 'awaiting_payment' || row.paymentStatus !== 'due' || row.payBy <= new Date()) {
    throw ApiError.conflict('There is nothing to pay for this membership.', 'NOTHING_TO_PAY')
  }
  return Number(row.order.totalPaise)
}

/** False when it was given up in the meantime: the money then goes to the customer's balance. */
export async function onMembershipPaid(tx: Tx, id: string, amountPaise: number) {
  const upgrade = await tx.fitnessUpgrade.findUnique({ where: { toId: id } })
  if (upgrade) {
    // Its unused value was taken off the price, so it must still be there.
    const old = await lock(tx, upgrade.fromId)
    if (old.order.status !== 'active') return false
  }
  const { count } = await tx.fitnessMembership.updateMany({
    where: { orderId: id, paymentStatus: 'due', order: { status: 'awaiting_payment', totalPaise: amountPaise } }, data: { paymentStatus: 'paid' },
  })
  return count > 0
}

/* ---------- Changing ---------- */

async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM fitness_memberships WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.fitnessMembership.findUniqueOrThrow({ where: { orderId: id }, include: parts })
}

/** The status it should have today. Undefined when it already has it. */
type Now = { status: string; paymentStatus: string } & Pick<ReturnType<typeof termOf>, 'startDay' | 'endDay' | 'freezeFrom' | 'freezeTo'>
export function nextStatus(row: Now, day: string): MembershipState | undefined {
  if (row.status === 'awaiting_payment') return row.paymentStatus === 'paid' ? 'active' : undefined
  if (row.status === 'frozen') return isFrozenOn(row, day) ? undefined : 'active'
  if (row.status !== 'active') return undefined
  if (day > row.endDay) return 'expired'
  return isFrozenOn(row, day) ? 'frozen' : undefined
}

/** Brings the status in line with the payment and the calendar. Safe to call at any time. */
export async function settle(id: string) {
  // Three at most: paid, then frozen or not, then over.
  for (let step = 0; step < 3; step++) {
    const row = await db.fitnessMembership.findUniqueOrThrow({ where: { orderId: id }, include: { order: true } })
    const to = nextStatus({ ...termOf(row), status: row.order.status, paymentStatus: row.paymentStatus }, today())
    if (!to) return
    await changeOrderStatus({ module, flow, id, to }).catch(alreadyMoved)
    if (row.order.status === 'awaiting_payment') {
      await finishUpgrade(id)
      await giveTraining(id)
      void tellVenue(row.venueId, id, 'New member', row.planName)
    }
  }
}

/** The old membership ends without money back, because its value is in the new one. Its bookings go to the new one. */
async function finishUpgrade(id: string) {
  const upgrade = await db.fitnessUpgrade.findUnique({ where: { toId: id }, include: { from: { include: { order: true } } } })
  if (!upgrade || !['active', 'frozen'].includes(upgrade.from.order.status)) return
  await db.fitnessBooking.updateMany({ where: { membershipId: upgrade.fromId, startsAt: { gt: new Date() } }, data: { membershipId: id } })
  await cancel(upgrade.fromId, undefined, 'It was upgraded to another plan.', () => 0).catch(alreadyMoved)
}

/** While an upgrade waits for its payment, the old membership must not be given back or frozen: its value would count twice. */
async function refuseDuringUpgrade(tx: Tx, id: string) {
  const isOpen = { order: { status: 'awaiting_payment' }, OR: [{ paymentStatus: 'paid' }, { paymentStatus: 'due', payBy: { gt: new Date() } }] }
  if (await tx.fitnessUpgrade.count({ where: { fromId: id, to: isOpen } })) {
    throw ApiError.conflict('You started an upgrade. Pay it, or cancel it first.', 'UPGRADE_OPEN')
  }
}

type Planned = ReturnType<typeof replan>
/** What is saved after the days changed. The reminder before the end is sent again. */
const datesOf = ({ startDay, endDay, frozenDays, closedDays }: Planned) => ({
  startDay: toDate(startDay), endDay: toDate(endDay), frozenDays, closedDays, remindedDays: null,
})
const movedBy = (before: Date, { endDay }: Planned) => (toDate(endDay).getTime() - before.getTime()) / DAY

/** A renewal that was already bought starts later, or earlier again, by the same number of days. */
async function moveLater(tx: Tx, row: Row, days: number) {
  const closed = closedOf(row.venue.closures)
  const next = await tx.fitnessMembership.findMany({
    where: { venueId: row.venueId, startDay: { gt: row.startDay }, order: { customerId: row.order.customerId, status: { in: running } } },
    orderBy: { startDay: 'asc' },
  })
  let shift = days
  for (const other of next) {
    const planned = replan(termOf(other, row.venue.closures), closed, { shift })
    await tx.fitnessMembership.update({ where: { orderId: other.orderId }, data: datesOf(planned) })
    shift = movedBy(other.endDay, planned)
  }
}

/**
 * Brings every running membership of a venue in line with its closed days. `before` are the closures it was counted
 * with. Returns those that now end earlier: classes booked after their last day have to go.
 */
export async function replanVenue(tx: Tx, venueId: string, before: Days[]) {
  await tx.$queryRaw`
    SELECT m.order_id FROM fitness_memberships m JOIN orders o ON o.id = m.order_id
    WHERE m.venue_id = ${venueId}::uuid AND o.status = ANY(${running}) ORDER BY m.order_id FOR UPDATE OF m`
  const closed = closedOf(await tx.fitnessVenueClosure.findMany({ where: { venueId } }))
  const rows = await tx.fitnessMembership.findMany({
    where: { venueId, order: { status: { in: running } } }, include: { order: { select: { customerId: true } } }, orderBy: { startDay: 'asc' },
  })
  const shifts = new Map<string, number>()
  const shorter: string[] = []
  const moved: { orderId: string; customerId: string; endDay: string }[] = []
  for (const row of rows) {
    const { customerId } = row.order
    const planned = replan({ ...termOf(row), closed: before }, closed, { shift: shifts.get(customerId) ?? 0 })
    const days = movedBy(row.endDay, planned)
    shifts.set(customerId, days)
    if (days < 0) shorter.push(row.orderId)
    if (days !== 0 || planned.closedDays !== row.closedDays) {
      await tx.fitnessMembership.update({ where: { orderId: row.orderId }, data: datesOf(planned) })
      moved.push({ orderId: row.orderId, customerId, endDay: planned.endDay })
    }
  }
  return { moved, shorter }
}

/** Classes booked for a day that is now after the end. */
export async function cancelAfterEnd(id: string, actorId: string) {
  const { endDay } = await find('all', id)
  await cancelAll({ membershipId: id, startsAt: { gte: new Date(startOfDay(fromDate(endDay)).getTime() + DAY) } }, 'The membership ends before this day.', actorId)
}

/** The last day moves by exactly the days it is frozen. Classes booked with it on those days are cancelled. */
export async function freeze(customerId: string, id: string, { from, to }: Freeze) {
  await find({ customerId }, id)
  await settle(id)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const term = termOf(row, row.venue.closures)
    const now = today()
    const days = daysWithout({ from, to }, term.closed)
    const left = row.freezeDays - row.frozenDays
    if (row.order.status !== 'active') throw ApiError.conflict('Only an active membership can be frozen.', 'NOT_ALLOWED')
    await refuseDuringUpgrade(tx, id)
    if (term.freezeTo && term.freezeTo >= now) throw ApiError.conflict('A freeze is already planned. End it first.', 'ALREADY_FROZEN')
    if (from < now) throw ApiError.validation({ from: 'Choose today or a later day.' })
    if (from < term.startDay || from > term.endDay) throw ApiError.validation({ from: 'Choose a day of your membership.' })
    if (!days) throw ApiError.validation({ from: 'The venue is closed on these days. Your membership already lasts longer for that.' })
    if (days > left) throw ApiError.validation({ to: left > 0 ? `You can freeze ${left} more ${left === 1 ? 'day' : 'days'}.` : 'You have no freeze days left.' })
    const planned = replan({ ...term, freezeFrom: from, freezeTo: to }, term.closed, { freeze: days })
    await tx.fitnessMembership.update({ where: { orderId: id }, data: { freezeFrom: toDate(from), freezeTo: toDate(to), ...datesOf(planned) } })
    await moveLater(tx, row, movedBy(row.endDay, planned))
  })
  await cancelAll(
    { membershipId: id, startsAt: { gte: startOfDay(from), lt: new Date(startOfDay(to).getTime() + DAY) } }, 'The membership is frozen on this day.', customerId
  )
  return get({ customerId }, id)
}

/** Ends a freeze today, or takes back one that is planned. The days that were not used are free to use again. */
export async function resume(customerId: string, id: string) {
  await find({ customerId }, id)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const term = termOf(row, row.venue.closures)
    const { freezeFrom, freezeTo } = term
    const now = today()
    if (!running.includes(row.order.status) || !freezeFrom || !freezeTo || freezeTo < now) {
      throw ApiError.conflict('This membership is not frozen.', 'NOT_FROZEN')
    }
    const wasUsed = freezeFrom < now
    const unused = daysWithout({ from: wasUsed ? now : freezeFrom, to: freezeTo }, term.closed)
    const left = wasUsed ? { freezeFrom, freezeTo: addDays(now, -1) } : { freezeFrom: null, freezeTo: null }
    const planned = replan({ ...term, ...left }, term.closed, { freeze: -unused })
    await tx.fitnessMembership.update({
      where: { orderId: id },
      data: { freezeFrom: left.freezeFrom && toDate(left.freezeFrom), freezeTo: left.freezeTo && toDate(left.freezeTo), ...datesOf(planned) },
    })
    await moveLater(tx, row, movedBy(row.endDay, planned))
  })
  await cancelAfterEnd(id, customerId)
  return get({ customerId }, id)
}

async function cancel(id: string, actorId: string | undefined, reason: string, refundOf: (row: Row) => number, isUpgradeSafe = true) {
  await changeOrderStatus({
    module, flow, id, to: 'cancelled', actorId, reason,
    alsoSave: async (tx, before) => {
      const row = { ...(await lock(tx, id)), order: before }
      if (!isUpgradeSafe) await refuseDuringUpgrade(tx, id)
      const refundPaise = refundOf(row)
      await tx.fitnessMembership.update({
        where: { orderId: id }, data: { refundPaise, ...(row.paymentStatus === 'due' ? { paymentStatus: 'not_needed' } : {}) },
      })
      await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `fitness-refund:${id}` })
    },
  })
  await cancelAll({ membershipId: id }, 'The membership has ended.', actorId)
}

export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find({ customerId }, id)
  await cancel(id, customerId, reason || 'Cancelled by the customer.', (row) => {
    const { canCancel, cancelRefundPaise } = cancelOf(row, today())
    if (!canCancel) throw ApiError.conflict('This membership cannot be cancelled. You can use it until it ends.', 'NOT_ALLOWED')
    return cancelRefundPaise
  }, false)
  return get({ customerId }, id)
}

/** The venue or an admin ends it: the unused days are given back, whatever the plan says. */
async function end(scope: Scope, id: string, actorId: string, reason: string) {
  const { order, venue } = await find(scope, id)
  await cancel(id, actorId, reason, (row) => membershipRefund(soldOf(row), today(), true))
  tell({ orderId: id, customerId: order.customerId }, `Your membership at ${venue.name} was ended`, reason)
  return get(scope, id)
}
export const endByVenue = (venueId: string, id: string, partnerId: string, reason: string) => end({ venueId }, id, partnerId, reason)

export async function endFor(id: string, staffId: string, reason: string) {
  const ended = await end('all', id, staffId, reason)
  await recordAudit(staffId, 'fitness.membership.end', 'fitness_membership', id, { reason, refundPaise: ended.refundPaise })
  return ended
}

/* ---------- The door ---------- */

/** At this venue, or at another one the plan names. The visit is counted while the membership is locked, so twice at once is once. */
export async function checkIn(venueId: string, id: string) {
  await settle(id)
  const row = await find('all', id)
  const rules = rulesOf(row)
  if (row.venueId !== venueId && !rules.branches.includes(venueId)) throw ApiError.notFound('Membership')
  if (!['active', 'frozen'].includes(row.order.status)) throw ApiError.conflict('This membership is not active.', 'NOT_ACTIVE')
  const day = today()
  const problem = membershipProblem(termOf(row, row.venue.closures), day)
  if (problem) throw ApiError.conflict(problem, 'NOT_NOW')
  const start = startOfDay(day)
  const now = new Date()
  return db.$transaction(async (tx) => {
    await lock(tx, id)
    const [visitsToday, inAll, slot] = await Promise.all([
      tx.fitnessVisit.count({ where: { orderId: id, createdAt: { gte: start } } }), rules.totalVisits ? tx.fitnessVisit.count({ where: { orderId: id } }) : 0,
      rules.needsSlot ? tx.fitnessBooking.count({ where: { venueId, membershipId: id, session: { category: 'gym_slot' }, startsAt: { lte: new Date(now.getTime() + CHECK_IN_BEFORE_MINUTES * MINUTE) }, endsAt: { gt: now }, order: { status: { in: ['confirmed', 'checked_in'] } } } }) : 1,
    ])
    const why = visitProblem(rules, { today: visitsToday, inAll, hasSlot: slot > 0 }, now)
    if (why) throw ApiError.conflict(why, 'NO_VISIT')
    return tx.fitnessVisit.create({ data: { venueId, orderId: id, customerName: row.customerName, what: row.planName } })
  })
}

/* ---------- What the clock does ---------- */

/** Told this many days before the last day, but not at night. */
const REMIND_DAYS = [7, 3, 1]
const REMIND_FROM_HOUR = 9
const hourIn = (at: Date) => Number(at.toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }))

async function endingSoon(now: Date) {
  if (hourIn(now) < REMIND_FROM_HOUR) return []
  const endsIn = (days: number) => ({ endDay: toDate(addDays(dayIn(now), days)), OR: [{ remindedDays: null }, { remindedDays: { gt: days } }] })
  return db.fitnessMembership.findMany({ where: { order: { status: 'active' }, OR: REMIND_DAYS.map(endsIn) }, include: parts, take: 500 })
}

async function remind(row: Row, now: Date) {
  const days = daysFrom(dayIn(now), fromDate(row.endDay)) - 1
  const { count } = await db.fitnessMembership.updateMany({
    where: { orderId: row.orderId, endDay: row.endDay, OR: [{ remindedDays: null }, { remindedDays: { gt: days } }] }, data: { remindedDays: days },
  })
  const { customerId } = row.order
  const isRenewed = await db.fitnessMembership.count({
    where: { venueId: row.venueId, startDay: { gt: row.startDay }, order: { customerId, status: { in: running } } },
  })
  if (count && !isRenewed) {
    tell({ orderId: row.orderId, customerId }, `Your membership ends ${days === 1 ? 'tomorrow' : `on ${dayName(fromDate(row.endDay))}`}`, `Renew at ${row.venue.name} to keep going without a break.`)
  }
}

export async function overdue(now = new Date()): Promise<(() => Promise<unknown>)[]> {
  const day = toDate(dayIn(now))
  const isPaid = { paymentStatus: { in: ['paid', 'offline', 'not_needed'] } }
  const [unpaid, changed, orphans, ending, upgraded] = await Promise.all([
    db.fitnessMembership.findMany({ where: { paymentStatus: 'due', payBy: { lt: now }, order: { status: 'awaiting_payment' } }, take: 500 }),
    db.fitnessMembership.findMany({
      where: {
        ...isPaid,
        OR: [
          { paymentStatus: 'paid', order: { status: 'awaiting_payment' } },
          { order: { status: 'active' }, endDay: { lt: day } },
          { order: { status: 'active' }, freezeFrom: { lte: day }, freezeTo: { gte: day } },
          { order: { status: 'frozen' }, freezeTo: { lt: day } },
          { order: { status: 'frozen' }, freezeTo: null },
        ],
      },
      take: 500,
    }),
    // A membership that ended while its bookings were being cancelled.
    db.fitnessBooking.findMany({
      where: { membership: { order: { status: 'cancelled' } }, order: { status: { in: ['awaiting_payment', 'waitlisted', 'confirmed'] } } },
      select: { membershipId: true }, distinct: ['membershipId'], take: 500,
    }),
    endingSoon(now),
    db.fitnessUpgrade.findMany({ where: { to: { order: { status: 'active' } }, from: { order: { status: { in: ['active', 'frozen'] } } } }, take: 500 }),
  ])
  return [
    ...unpaid.map(({ orderId }) => () =>
      cancel(orderId, undefined, 'It was not paid in time.', (row) => {
        if (row.paymentStatus !== 'due') throw ApiError.conflict('Paid in the meantime.', 'ORDER_CHANGED')
        return 0
      })
    ),
    ...changed.map(({ orderId }) => () => settle(orderId)),
    ...upgraded.map(({ toId }) => () => finishUpgrade(toId)),
    ...orphans.map(({ membershipId }) => () => cancelAll({ membershipId }, 'The membership has ended.')),
    ...ending.map((row) => () => remind(row, now)),
  ]
}
