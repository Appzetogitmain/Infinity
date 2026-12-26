import {
  DAYS_AHEAD, HOLD_MINUTES, type BuyMembership, type Freeze, type MembershipDto, type MembershipQuote, type MembershipState,
} from '@contracts/fitness'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Account, FitnessPlan, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, cancelAll } from './bookings.service'
import { membershipFlow as flow } from './fitness.flow'
import {
  DAY, MINUTE, addDays, dayIn, daysFrom, fromDate, isFrozenOn, lastDay, membershipProblem, membershipRefund, startOfDay, toDate,
} from './rules'
import { termOf } from './terms'

/** Memberships of a gym or studio. Every one is an order of the module "fitness". */

const module = 'fitness'
type Tx = Prisma.TransactionClient
type Customer = Pick<Account, 'id' | 'name' | 'phone'>

const parts = { order: true, venue: true } satisfies Prisma.FitnessMembershipInclude
type Row = Prisma.FitnessMembershipGetPayload<{ include: typeof parts }>
const running = ['awaiting_payment', 'active', 'frozen']
const today = () => dayIn(new Date())

/* ---------- Reading ---------- */

const soldOf = (row: Row) => ({
  ...termOf(row), totalPaise: row.paymentStatus === 'paid' ? Number(row.order.totalPaise) : 0, joiningFeePaise: row.joiningFeePaise, months: row.months,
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
  const hasFreeze = isRunning && term.freezeFrom && term.freezeTo && term.freezeTo >= day
  return {
    id: row.orderId,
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
  return toDto(await find(scope, id))
}
export const list = async (scope: Scope, status?: MembershipState) =>
  (
    await db.fitnessMembership.findMany({
      where: { AND: [within(scope), status ? { order: { status } } : {}] }, include: parts, orderBy: { createdAt: 'desc' }, take: 500,
    })
  ).map(toDto)

/* ---------- Buying ---------- */

async function planOnSale(id: string) {
  const plan = await db.fitnessPlan.findFirst({ where: { id, isActive: true, venue: { isActive: true } }, include: { venue: true } })
  if (!plan) throw ApiError.notFound('Plan')
  return plan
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
    where: { venueId: plan.venueId, paymentStatus: 'paid', order: { customerId, status: { in: ['active', 'frozen', 'expired'] } } },
  })
  const joiningFeePaise = before ? 0 : plan.joiningFeePaise
  const creditPaise = upgradeFrom ? await creditFor(customerId, plan, startDay, upgradeFrom) : 0
  return {
    pricePaise: plan.pricePaise, joiningFeePaise, creditPaise, totalPaise: plan.pricePaise + joiningFeePaise - creditPaise, startDay, endDay: lastDay(startDay, plan.months),
  }
}
export const quote = async (customerId: string, planId: string, startDay: string, upgradeFrom?: string) =>
  priceFor(customerId, await planOnSale(planId), startDay, upgradeFrom)

/** Also a renewal: that is a new membership which starts the day after the old one ends. */
export async function buy(customer: Customer, input: BuyMembership, idempotencyKey: string) {
  const mine = { customerId: customer.id }
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { ...mine, idempotencyKey } } })
  if (earlier) return get(mine, earlier.id)

  const plan = await planOnSale(input.planId)
  const { upgradeFrom } = input
  const { totalPaise, joiningFeePaise, creditPaise, endDay } = await priceFor(customer.id, plan, input.startDay, upgradeFrom)
  if (totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const dates = { startDay: toDate(input.startDay), endDay: toDate(endDay) }
  const other = await db.fitnessMembership.findFirst({
    where: { ...(upgradeFrom ? { orderId: { not: upgradeFrom } } : {}), venueId: plan.venueId, startDay: { lte: dates.endDay }, endDay: { gte: dates.startDay }, order: { ...mine, status: { in: running } } },
  })
  if (other) {
    throw ApiError.conflict(`You already have a membership here until ${fromDate(other.endDay)}. Start the new one after that.`, 'ALREADY_MEMBER')
  }

  const order = await createOrder({
    module, flow, customerId: customer.id, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await tx.fitnessMembership.create({
        data: {
          ...dates, orderId: id, venueId: plan.venueId, planId: plan.id, customerName: customer.name || 'Member', customerPhone: customer.phone,
          planName: plan.name, months: plan.months, joiningFeePaise, freezeDays: plan.freezeDays, includesClasses: plan.includesClasses,
          refundUnused: plan.refundUnused, commissionBps: plan.venue.commissionBps, payBy: new Date(Date.now() + HOLD_MINUTES * MINUTE),
          ...(upgradeFrom ? { upgrade: { create: { fromId: upgradeFrom, creditPaise } } } : {}),
        },
      })
    },
  })
  return get(mine, order.id)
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
export function nextStatus(row: { status: string; paymentStatus: string } & ReturnType<typeof termOf>, day: string): MembershipState | undefined {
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
    if (row.order.status === 'awaiting_payment') await finishUpgrade(id)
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

/** A renewal that was already bought starts later, or earlier again, by the same number of days. */
async function moveLater(tx: Tx, row: Row, days: number) {
  const next = await tx.fitnessMembership.findMany({
    where: { venueId: row.venueId, startDay: { gt: row.startDay }, order: { customerId: row.order.customerId, status: { in: running } } },
  })
  for (const other of next) {
    await tx.fitnessMembership.update({
      where: { orderId: other.orderId },
      data: { startDay: toDate(addDays(fromDate(other.startDay), days)), endDay: toDate(addDays(fromDate(other.endDay), days)) },
    })
  }
}

/** The last day moves by exactly the days it is frozen. Classes booked with it on those days are cancelled. */
export async function freeze(customerId: string, id: string, { from, to }: Freeze) {
  await find({ customerId }, id)
  await settle(id)
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const term = termOf(row)
    const now = today()
    const days = daysFrom(from, to)
    const left = row.freezeDays - row.frozenDays
    if (row.order.status !== 'active') throw ApiError.conflict('Only an active membership can be frozen.', 'NOT_ALLOWED')
    await refuseDuringUpgrade(tx, id)
    if (term.freezeTo && term.freezeTo >= now) throw ApiError.conflict('A freeze is already planned. End it first.', 'ALREADY_FROZEN')
    if (from < now) throw ApiError.validation({ from: 'Choose today or a later day.' })
    if (from < term.startDay || from > term.endDay) throw ApiError.validation({ from: 'Choose a day of your membership.' })
    if (days > left) throw ApiError.validation({ to: left > 0 ? `You can freeze ${left} more ${left === 1 ? 'day' : 'days'}.` : 'You have no freeze days left.' })
    await tx.fitnessMembership.update({
      where: { orderId: id },
      data: { freezeFrom: toDate(from), freezeTo: toDate(to), frozenDays: { increment: days }, endDay: toDate(addDays(term.endDay, days)) },
    })
    await moveLater(tx, row, days)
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
    const { freezeFrom, freezeTo, endDay } = termOf(row)
    const now = today()
    if (!running.includes(row.order.status) || !freezeFrom || !freezeTo || freezeTo < now) {
      throw ApiError.conflict('This membership is not frozen.', 'NOT_FROZEN')
    }
    const wasUsed = freezeFrom < now
    const unused = daysFrom(wasUsed ? now : freezeFrom, freezeTo)
    await tx.fitnessMembership.update({
      where: { orderId: id },
      data: {
        freezeFrom: wasUsed ? row.freezeFrom : null, freezeTo: wasUsed ? toDate(addDays(now, -1)) : null,
        frozenDays: { decrement: unused }, endDay: toDate(addDays(endDay, -unused)),
      },
    })
    await moveLater(tx, row, -unused)
  })
  // Booked for a day that is now after the end.
  const { endDay } = await find({ customerId }, id)
  await cancelAll({ membershipId: id, startsAt: { gte: new Date(startOfDay(fromDate(endDay)).getTime() + DAY) } }, 'The membership ends before this day.', customerId)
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

/** An admin ends it for a dispute: the unused days are given back, whatever the plan says. */
export async function endFor(id: string, staffId: string, reason: string) {
  await find('all', id)
  await cancel(id, staffId, reason, (row) => membershipRefund(soldOf(row), today(), true), false)
  const ended = await get('all', id)
  await recordAudit(staffId, 'fitness.membership.end', 'fitness_membership', id, { reason, refundPaise: ended.refundPaise })
  return ended
}

/* ---------- The door ---------- */

export async function checkIn(scope: Scope, id: string) {
  await settle(id)
  const row = await find(scope, id)
  if (!['active', 'frozen'].includes(row.order.status)) throw ApiError.conflict('This membership is not active.', 'NOT_ACTIVE')
  const problem = membershipProblem(termOf(row), today())
  if (problem) throw ApiError.conflict(problem, 'NOT_NOW')
  return db.fitnessVisit.create({ data: { venueId: row.venueId, orderId: id, customerName: row.customerName, what: row.planName } })
}

/* ---------- What the clock does ---------- */

export async function overdue(now = new Date()): Promise<(() => Promise<unknown>)[]> {
  const day = toDate(dayIn(now))
  const isPaid = { paymentStatus: 'paid' }
  const [unpaid, changed, orphans, upgraded] = await Promise.all([
    db.fitnessMembership.findMany({ where: { paymentStatus: 'due', payBy: { lt: now }, order: { status: 'awaiting_payment' } }, take: 500 }),
    db.fitnessMembership.findMany({
      where: {
        ...isPaid,
        OR: [
          { order: { status: 'awaiting_payment' } },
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
  ]
}
