import type { z } from 'zod'
import type { buyPlanSchema, scheduleSchema, SubscriptionDto, Window } from '@contracts/laundry'
import type { Address } from '@contracts/addresses'
import { db } from '@/config/database'
import { addDays, dateOf } from '@/core/booking/hours'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { LaundryPlan, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import type { SellPlan } from '@contracts/laundry/partner'
import { recordAudit } from '@/core/audit/audit'
import type { Access } from './access'
import { commissionOf, getSettings } from './settings.service'
import { dayText, live, mustSellShop, timesOf, toDay } from './shops.service'
import { isOpenOn } from './rules'
import { MODULE, refuse, type Tx } from './store'
import { tellAccount } from './tell'

/** Plans that customers buy. A plan is an order of its own, and each pickup is one more order that takes from it. */

export const planFlow = {
  initial: 'awaiting_payment', transitions: { awaiting_payment: ['active', 'expired', 'cancelled'], active: ['ended', 'cancelled'], ended: [], cancelled: [], expired: [] },
} as const

const parts = { order: true, shop: { include: { closures: true } }, uses: { orderBy: { createdAt: 'desc' }, include: { order: { select: { number: true } } } } } as const satisfies Prisma.LaundrySubscriptionInclude
type Row = Prisma.LaundrySubscriptionGetPayload<{ include: typeof parts }>

const daysBetween = (from: string, to: string) => Math.round((toDay(to).getTime() - toDay(from).getTime()) / 86_400_000)

/** The next repeating pickup that is not skipped. */
export function nextPickup(row: Pick<Row, 'weekdays' | 'hour' | 'skipped' | 'startDay' | 'endDay' | 'pausedFrom' | 'shop'>, from: string): Window | null {
  if (!row.weekdays.length || row.pausedFrom) return null
  const times = timesOf(row.shop)
  for (let day = from > dayText(row.startDay) ? from : dayText(row.startDay); day <= dayText(row.endDay); day = addDays(day, 1)) {
    if (row.weekdays.includes(toDay(day).getUTCDay()) && !row.skipped.includes(day) && isOpenOn(times, day)) return { day, hour: row.hour }
  }
  return null
}

function dto(row: Row): SubscriptionDto {
  const real = row.uses.filter(({ status }) => status !== 'released')
  const used = (field: 'grams' | 'pieces' | 'pickups') => real.reduce((sum, use) => sum + use[field], 0)
  const today = dateOf(Date.now())
  const taken = new Set(real.flatMap(({ day }) => (day ? dayText(day) : [])))
  let next = row.order.status === 'active' ? nextPickup(row, addDays(today, 1)) : null
  while (next && taken.has(next.day)) next = nextPickup(row, addDays(next.day, 1))
  return {
    id: row.orderId, shop: { id: row.shopId, name: row.shop.name }, name: row.name, status: row.order.status as SubscriptionDto['status'], totalPaise: Number(row.order.totalPaise), startDay: dayText(row.startDay), endDay: dayText(row.endDay),
    daysLeft: Math.max(0, daysBetween(today, dayText(row.endDay)) + 1), grams: row.grams, usedGrams: used('grams'), pieces: row.pieces, usedPieces: used('pieces'), pickups: row.pickups, usedPickups: used('pickups'), extraKgPaise: row.extraKgPaise,
    isPaused: row.pausedFrom !== null, pausedDays: row.pausedDays, maxPauseDays: row.maxPauseDays, weekdays: row.weekdays, hour: row.hour, address: row.address as Address | null, skipped: row.skipped.filter((day) => day >= today), nextPickup: next,
    uses: row.uses.map((use) => ({ orderId: use.orderId, number: use.order.number, grams: use.grams, pieces: use.pieces, pickups: use.pickups, status: use.status, at: use.createdAt.toISOString() })),
  }
}

async function find(customerId: string, id: string) {
  const row = await db.laundrySubscription.findFirst({ where: { orderId: id, customerId }, include: parts })
  if (!row) throw ApiError.notFound('Plan')
  return row
}
export const get = async (customerId: string, id: string) => dto(await find(customerId, id))
export const list = async (customerId: string) =>
  (await db.laundrySubscription.findMany({ where: { customerId, order: { status: { notIn: ['expired'] } } }, include: parts, orderBy: { createdAt: 'desc' }, take: 50 })).map(dto)
export async function currentPlan(customerId: string) {
  const row = await db.laundrySubscription.findFirst({ where: { customerId, order: { status: 'active' }, endDay: { gte: toDay(dateOf(Date.now())) } }, include: parts, orderBy: { endDay: 'asc' } })
  return row && dto(row)
}

export async function buy(customerId: string, planId: string, input: z.infer<typeof buyPlanSchema>, idempotencyKey: string) {
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return get(customerId, before.id)
  const plan = await db.laundryPlan.findFirst({ where: { id: planId, isActive: true } })
  if (!plan) throw ApiError.notFound('Plan')
  const [, settings, service, earlier] = await Promise.all([
    mustSellShop(plan.shopId), getSettings(), db.laundryService.findFirst({ where: { shopId: plan.shopId, service: 'subscription', ...live } }), db.laundrySubscription.count({ where: { customerId, shopId: plan.shopId, isPaid: true } }),
  ])
  if (!service) throw refuse('This shop does not sell plans at the moment.', 'SERVICE_OFF')
  if (plan.pricePaise !== input.expectedPaise) throw refuse('The price has changed. Please look at it again.', 'PRICE_CHANGED')
  checkStart(input.startDay)
  const commissionBps = earlier > 0 ? settings.renewalBps : commissionOf(settings, 'subscription', service.commissionBps)
  const order = await createOrder({
    module: MODULE, flow: planFlow, customerId, totalPaise: plan.pricePaise, idempotencyKey,
    alsoSave: async (tx, { id }) => void (await tx.laundrySubscription.create({ data: { ...copyOf(plan, input.startDay), orderId: id, customerId, isRenewal: earlier > 0, commissionBps } })),
  })
  return get(customerId, order.id)
}
function checkStart(startDay: string) {
  const today = dateOf(Date.now())
  if (startDay < today || startDay > addDays(today, 30)) throw ApiError.validation({ startDay: 'Choose a day in the next 30 days.' })
}
/** What the plan has today. A later change of the plan does not reach it. */
const copyOf = ({ id, shopId, name, grams, pieces, pickups, extraKgPaise, maxPauseDays, days }: LaundryPlan, startDay: string) => ({
  planId: id, shopId, name, grams, pieces, pickups, extraKgPaise, maxPauseDays, startDay: toDay(startDay), endDay: toDay(addDays(startDay, days - 1)),
})

/** Sold and paid at the counter. The money is with the shop, so there is no commission and nothing for us to pay out. */
export async function sell(access: Access, planId: string, { phone, startDay, method }: SellPlan, idempotencyKey: string) {
  const plan = await db.laundryPlan.findFirst({ where: { id: planId, shopId: access.shopId, isActive: true } })
  if (!plan) throw ApiError.notFound('Plan')
  if (!(await db.laundryService.count({ where: { shopId: access.shopId, service: 'subscription', ...live } }))) throw refuse('An admin has to approve Subscription Laundry first.', 'SERVICE_OFF')
  checkStart(startDay)
  const customer = await db.account.findFirst({ where: { role: 'customer', phone }, select: { id: true } })
  if (!customer) throw ApiError.validation({ phone: 'Ask the customer to log in once to the Infinity app with this number. The plan is used there.' })
  const order = await createOrder({
    module: MODULE, flow: planFlow, customerId: customer.id, totalPaise: plan.pricePaise, idempotencyKey: `counter:${access.shopId}:${idempotencyKey}`,
    alsoSave: async (tx, { id }) => void (await tx.laundrySubscription.create({ data: { ...copyOf(plan, startDay), orderId: id, customerId: customer.id, offlineMethod: method, commissionBps: 0 } })),
  })
  // Repeating the request finds it active already.
  await db.$transaction((tx) => onPlanPaid(tx, order.id, plan.pricePaise))
  await recordAudit(access.accountId, 'laundry.plan.sell', 'laundry_subscription', order.id, { method })
  tellAccount(customer.id, order.id, `Your plan ${plan.name} is active`, 'Book your first pickup in the app.')
  return order.id
}

/** Days for repeating pickups. Each one becomes an order the day before, and only when it costs nothing more. */
export async function schedule(customerId: string, id: string, input: z.infer<typeof scheduleSchema>) {
  const row = await find(customerId, id)
  if (row.order.status !== 'active') throw refuse('This plan is not active.')
  const times = timesOf(row.shop)
  if (input.weekdays.some((day) => times.daysOff.includes(day))) throw ApiError.validation({ weekdays: 'The shop is closed on one of these days.' })
  await db.laundrySubscription.update({ where: { orderId: id }, data: { weekdays: input.weekdays, hour: input.hour, ...(input.address ? { address: input.address } : {}) } })
  return get(customerId, id)
}
export async function skip(customerId: string, id: string, day: string, isSkipped: boolean) {
  const row = await find(customerId, id)
  if (day <= dateOf(Date.now())) throw refuse('It is too late for this day. You can cancel the order.', 'TOO_LATE')
  if (isSkipped && row.uses.some((use) => use.status !== 'released' && use.day && dayText(use.day) === day)) throw refuse('This pickup is booked already. Cancel its order.', 'ALREADY_BOOKED')
  const skipped = new Set(row.skipped)
  skipped[isSkipped ? 'add' : 'delete'](day)
  await db.laundrySubscription.update({ where: { orderId: id }, data: { skipped: [...skipped].sort().slice(-60) } })
  return get(customerId, id)
}

/** The plan ends later by the days it was paused, up to what the plan allows. */
export async function pause(customerId: string, id: string) {
  const row = await find(customerId, id)
  if (row.order.status !== 'active' || row.pausedFrom) throw refuse('This plan cannot be paused now.')
  if (row.pausedDays >= row.maxPauseDays) throw refuse(row.maxPauseDays ? 'All pause days of this plan are used.' : 'This plan cannot be paused.', 'NO_PAUSE')
  await db.laundrySubscription.updateMany({ where: { orderId: id, pausedFrom: null }, data: { pausedFrom: toDay(dateOf(Date.now())) } })
  return get(customerId, id)
}
export async function resume(customerId: string, id: string) {
  await endPause(await find(customerId, id))
  return get(customerId, id)
}
async function endPause(row: Pick<Row, 'orderId' | 'pausedFrom' | 'pausedDays' | 'maxPauseDays' | 'endDay'>) {
  if (!row.pausedFrom) throw refuse('This plan is not paused.')
  const days = Math.min(daysBetween(dayText(row.pausedFrom), dateOf(Date.now())), row.maxPauseDays - row.pausedDays)
  await db.laundrySubscription.updateMany({ where: { orderId: row.orderId, pausedFrom: row.pausedFrom }, data: { pausedFrom: null, pausedDays: { increment: days }, endDay: toDay(addDays(dayText(row.endDay), days)) } })
}

/** All of the money while nothing of it was used, otherwise the share of the pickups that are left. */
export const planRefund = ({ totalPaise, pickups, used }: { totalPaise: number; pickups: number; used: number }) => (used ? Math.floor((totalPaise * Math.max(0, pickups - used)) / Math.max(1, pickups)) : totalPaise)

export async function cancel(id: string, where: Prisma.LaundrySubscriptionWhereInput, actorId: string, reason: string) {
  const row = await db.laundrySubscription.findFirst({ where: { orderId: id, ...where }, include: { order: true } })
  if (!row) throw ApiError.notFound('Plan')
  await changeOrderStatus({
    module: MODULE, flow: planFlow, id, to: 'cancelled', actorId, reason,
    alsoSave: async (tx, order) => {
      await tx.$queryRaw`SELECT order_id FROM laundry_subscriptions WHERE order_id = ${id}::uuid FOR UPDATE`
      if (await tx.laundryPlanUse.count({ where: { subscriptionId: id, status: 'held' } })) throw refuse('An order on this plan is still open. Finish or cancel it first.', 'PLAN_IN_USE')
      // Money that the shop took is given back by the shop.
      if (!row.isPaid || row.offlineMethod) return
      const { _sum } = await tx.laundryPlanUse.aggregate({ where: { subscriptionId: id, status: 'used' }, _sum: { pickups: true } })
      const refundPaise = planRefund({ totalPaise: Number(order.totalPaise), pickups: row.pickups, used: _sum.pickups ?? 0 })
      await tx.laundrySubscription.update({ where: { orderId: id }, data: { refundPaise } })
      await postEntry(tx, { accountId: row.customerId, amountPaise: refundPaise, kind: 'refund', reference: `laundry:plan:${id}`, note: `Plan ${row.name} was cancelled` })
    },
  })
}

/* ---------- Paying ---------- */

export const isPlan = async (tx: Tx, orderId: string) => (await tx.laundrySubscription.count({ where: { orderId } })) > 0
export async function planDue(tx: Tx, orderId: string) {
  const { status, totalPaise } = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
  if (status !== 'awaiting_payment') throw refuse('This plan cannot be paid now.', 'NOT_PAYABLE')
  return Number(totalPaise)
}
/** Same money and same state in one step. False when the plan was given up: the money then goes to the wallet. */
export async function onPlanPaid(tx: Tx, orderId: string, amountPaise: number) {
  const { count } = await tx.order.updateMany({ where: { id: orderId, status: 'awaiting_payment', totalPaise: amountPaise }, data: { status: 'active', version: { increment: 1 } } })
  if (!count) return false
  await tx.orderEvent.create({ data: { orderId, fromStatus: 'awaiting_payment', toStatus: 'active' } })
  await tx.laundrySubscription.update({ where: { orderId }, data: { isPaid: true } })
  return true
}

/* ---------- By the clock ---------- */

/** Plans that nobody paid, that are over, or whose pause is used up. */
export async function overdue(): Promise<(() => Promise<unknown>)[]> {
  const today = toDay(dateOf(Date.now()))
  const [unpaid, over, paused] = await Promise.all([
    db.laundrySubscription.findMany({ where: { order: { status: 'awaiting_payment', createdAt: { lt: new Date(Date.now() - 30 * 60_000) } } }, select: { orderId: true }, take: 100 }),
    db.laundrySubscription.findMany({ where: { order: { status: 'active' }, pausedFrom: null, endDay: { lt: today } }, select: { orderId: true }, take: 100 }),
    db.laundrySubscription.findMany({ where: { order: { status: 'active' }, pausedFrom: { not: null } }, take: 500 }),
  ])
  const to = (id: string, state: string) => () => changeOrderStatus({ module: MODULE, flow: planFlow, id, to: state })
  return [
    ...unpaid.map(({ orderId }) => to(orderId, 'expired')), ...over.map(({ orderId }) => to(orderId, 'ended')),
    ...paused.filter((row) => daysBetween(dayText(row.pausedFrom!), dayText(today)) >= row.maxPauseDays - row.pausedDays).map((row) => () => endPause(row)),
  ]
}

/** Repeating pickups of tomorrow that have no order yet. */
export async function pickupsToBook() {
  const day = addDays(dateOf(Date.now()), 1)
  const rows = await db.laundrySubscription.findMany({
    where: { order: { status: 'active' }, pausedFrom: null, weekdays: { has: toDay(day).getUTCDay() }, startDay: { lte: toDay(day) }, endDay: { gte: toDay(day) }, NOT: { skipped: { has: day } }, uses: { none: { day: toDay(day) } } },
    include: { shop: { include: { closures: true } } }, take: 500,
  })
  return rows.filter((row) => row.address && isOpenOn(timesOf(row.shop), day)).map((row) => ({ row, day }))
}
