import { randomInt } from 'node:crypto'
import type { Address } from '@contracts/addresses'
import { billSchema, type Bill, type ClaimDto, type Found, type ItemDto, type OrderCard, type OrderDto, type QuoteDto, type ServiceId, type TaskDto, type Unit } from '@contracts/laundry'
import { services } from '@contracts/laundry/catalog'
import { canAskBack, canCancel, isOver, type LaundryState, type Leg } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { postEntry } from '@/core/payments/wallet'
import type { LaundryOrder, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { cancelRefund } from './rules'

/** Reading an order, and the money and codes that every step needs. */

export const MODULE = 'laundry'
export type Tx = Prisma.TransactionClient
/** An older position says nothing about where a rider is now. */
const FRESH = 10 * 60_000

export const refuse = (message: string, code = 'NOT_POSSIBLE') => ApiError.conflict(message, code)
export const newCode = () => String(randomInt(0, 10_000)).padStart(4, '0')
export const newNumber = (letters: string) => `${letters}${randomInt(10_000_000, 99_999_999)}`

/** A case that was decided can be looked at once more, for some days. */
const REVIEW_FOR = 7 * 24 * 3_600_000
export const caseParts = { reviewOf: { select: { number: true, decision: true, decisionNote: true, refundPaise: true } }, review: { select: { id: true } } } as const satisfies Prisma.LaundryClaimInclude
export type Case = Prisma.LaundryClaimGetPayload<{ include: typeof caseParts }>
export const canReview = (row: Pick<Case, 'status' | 'decidedAt' | 'reviewOfId' | 'review'>) =>
  ['decided', 'closed'].includes(row.status) && row.decidedAt !== null && !row.reviewOfId && !row.review && Date.now() - row.decidedAt.getTime() < REVIEW_FOR

export const whole = {
  order: { include: { events: { orderBy: { createdAt: 'asc' } } } }, shop: true, items: { orderBy: { createdAt: 'asc' }, include: { bag: true } }, bagList: { orderBy: { code: 'asc' } }, quotes: { orderBy: { version: 'desc' } },
  tasks: { orderBy: { createdAt: 'asc' } }, appointments: { orderBy: { startAt: 'asc' } }, claims: { orderBy: { createdAt: 'desc' }, include: caseParts }, review: true, rewashOf: { select: { number: true } },
} as const satisfies Prisma.LaundryOrderInclude
export type Whole = Prisma.LaundryOrderGetPayload<{ include: typeof whole }>
export const small = { order: true, shop: true, items: { select: { service: true } } } as const satisfies Prisma.LaundryOrderInclude
type Small = Prisma.LaundryOrderGetPayload<{ include: typeof small }>

/** Only an order that this person may see: `where` always names the customer, the shop or the rider. */
export async function findOrder(where: Prisma.LaundryOrderWhereInput, orderId: string, client: Tx = db): Promise<Whole> {
  const row = await client.laundryOrder.findFirst({ where: { ...where, orderId }, include: whole })
  if (!row) throw ApiError.notFound('Order')
  return row
}
export async function lock(tx: Tx, orderId: string): Promise<LaundryOrder> {
  await tx.$queryRaw`SELECT order_id FROM laundry_orders WHERE order_id = ${orderId}::uuid FOR UPDATE`
  return tx.laundryOrder.findUniqueOrThrow({ where: { orderId } })
}

/* ---------- Money ---------- */

type Sums = Pick<LaundryOrder, 'servicePaise' | 'pickupPaise' | 'returnPaise' | 'platformPaise' | 'discountPaise' | 'spentPaise'>
export const totalOf = (row: Sums) => row.servicePaise - row.discountPaise + row.pickupPaise + row.returnPaise + row.platformPaise + row.spentPaise
export const billOfRow = (row: Sums): Bill => ({
  servicePaise: row.servicePaise + row.spentPaise, pickupPaise: row.pickupPaise, returnPaise: row.returnPaise, platformPaise: row.platformPaise, discountPaise: row.discountPaise, totalPaise: totalOf(row),
})
export const keptOf = ({ paidPaise, refundPaise }: Pick<LaundryOrder, 'paidPaise' | 'refundPaise'>) => paidPaise - refundPaise
export const dueOf = (row: Sums & Pick<LaundryOrder, 'paidPaise' | 'refundPaise'>) => Math.max(0, totalOf(row) - keptOf(row))

/**
 * Brings the money in line with the bill of now: what was paid too much goes to the customer's wallet, once. Money that
 * the shop took itself is given back by the shop.
 */
export async function settleExcess(tx: Tx, orderId: string, note: string) {
  const row = await tx.laundryOrder.findUniqueOrThrow({ where: { orderId }, include: { order: { select: { customerId: true } } } })
  await tx.order.update({ where: { id: orderId }, data: { totalPaise: totalOf(row) } })
  const online = row.paidPaise - row.offlinePaise - row.refundPaise
  const amountPaise = Math.min(Math.max(0, keptOf(row) - totalOf(row)), Math.max(0, online))
  if (!amountPaise) return 0
  const refundPaise = row.refundPaise + amountPaise
  await tx.laundryOrder.update({ where: { orderId }, data: { refundPaise } })
  // The sum so far is part of the reference, so repeating the same step books nothing twice.
  await postEntry(tx, { accountId: row.order.customerId, amountPaise, kind: 'refund', reference: `laundry:refund:${orderId}:${refundPaise}`, note })
  return amountPaise
}

/** Nothing was done: the bill falls to the trip fee that was shown before booking, and plan and coupon are free again. */
export async function undoBill(tx: Tx, orderId: string, tripFeePaise: number, note: string) {
  await tx.laundryOrder.update({ where: { orderId }, data: { servicePaise: 0, preferencePaise: 0, pickupPaise: tripFeePaise, returnPaise: 0, platformPaise: 0, discountPaise: 0, coveredPaise: 0 } })
  await tx.laundryPlanUse.updateMany({ where: { orderId, status: 'held' }, data: { status: 'released', day: null } })
  await tx.laundryCouponUse.deleteMany({ where: { orderId } })
  return settleExcess(tx, orderId, note)
}

export const closeTasks = (tx: Tx, orderId: string) =>
  tx.laundryTask.updateMany({ where: { orderId, status: { in: ['open', 'assigned', 'arrived'] } }, data: { status: 'cancelled', doneAt: new Date() } })

/** Work may start: paid, covered by a plan, or the customer agreed to pay in cash. */
export const canStart = (row: Sums & Pick<LaundryOrder, 'paidPaise' | 'refundPaise' | 'payBy'>) => dueOf(row) === 0 || row.payBy === 'cash'

/* ---------- What the apps see ---------- */

const iso = (date: Date) => date.toISOString()
export const itemDto = (row: Whole['items'][number]): ItemDto => ({
  id: row.id, rateId: row.rateId, service: row.service as ServiceId, name: row.name, unit: row.unit as Unit, pricePaise: row.pricePaise, declared: row.declared, accepted: row.accepted, received: row.received, packed: row.packed,
  returned: row.returned, missing: row.missing, linePaise: row.linePaise, coveredBy: row.coveredBy, tag: row.tag, color: row.color, material: row.material, condition: row.condition, photos: row.photos,
  components: row.components as ItemDto['components'], isAccepted: row.isAccepted, refusal: row.refusal, stage: row.stage as ItemDto['stage'], isRework: row.isRework, isChecked: row.isChecked, staffId: row.staffId, bagCode: row.bag?.code ?? '',
})
export const quoteDto = (row: Whole['quotes'][number]): QuoteDto => ({
  version: row.version, status: row.status as QuoteDto['status'], oldPaise: row.oldPaise, totalPaise: row.totalPaise, bill: billSchema.parse(row.bill), dueAt: iso(row.dueAt), reason: row.reason, risk: row.risk, photos: row.photos, answer: row.answer,
  createdAt: iso(row.createdAt), lines: row.lines as QuoteDto['lines'],
})
export const claimDto = (row: Case, orderNumber: string): ClaimDto => ({
  id: row.id, number: row.number, orderId: row.orderId, orderNumber, problem: row.problem as ClaimDto['problem'], itemIds: row.itemIds, details: row.details, photos: row.photos, status: row.status as ClaimDto['status'], shopAnswer: row.shopAnswer,
  decision: row.decision as ClaimDto['decision'], decisionNote: row.decisionNote, refundPaise: row.refundPaise, nextUpdateAt: iso(row.nextUpdateAt), createdAt: iso(row.createdAt),
  reviewOf: row.reviewOf?.number ?? '', canReview: canReview(row),
})
const titleOf = (items: readonly { service: string }[]) => [...new Set(items.map(({ service }) => services[service as ServiceId].name))].join(', ')

export function cardDto(row: Small | Whole): OrderCard {
  const status = row.order.status as LaundryState
  return {
    id: row.orderId, number: row.number, status, kind: row.kind as OrderCard['kind'], origin: row.origin as OrderCard['origin'],
    shop: { id: row.shopId, name: row.shop.name, phone: row.shop.phone, photo: row.shop.photos[0] ?? '', address: [row.shop.addressLine, row.shop.area, row.shop.city].filter(Boolean).join(', ') },
    title: titleOf(row.items), startAt: iso(row.startAt), dueAt: iso(row.dueAt), isLate: !isOver(status) && status !== 'delivered' && row.dueAt.getTime() + 2 * 3_600_000 < Date.now(), isExpress: row.isExpress,
    totalPaise: totalOf(row), duePaise: isOver(status) && status !== 'completed' ? 0 : dueOf(row), createdAt: iso(row.createdAt),
  }
}

/** Names and phones of captains and of the shop's own riders. */
export async function ridersOf(tasks: readonly { driverId: string | null; staffId: string | null }[]) {
  const ids = tasks.flatMap(({ driverId }) => driverId ?? [])
  const staffIds = tasks.flatMap(({ staffId }) => staffId ?? [])
  const [drivers, staff, owners] = await Promise.all([
    ids.length ? db.driver.findMany({ where: { accountId: { in: ids } }, include: { account: { select: { name: true, phone: true } } } }) : [],
    staffIds.length ? db.laundryStaff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true, phone: true } }) : [],
    // An owner who drives has no row among the staff.
    staffIds.length ? db.account.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true, phone: true } }) : [],
  ])
  return (task: { driverId: string | null; staffId: string | null; status: string }): TaskDto['rider'] => {
    const driver = drivers.find(({ accountId }) => accountId === task.driverId)
    const isMoving = ['assigned', 'arrived', 'carrying'].includes(task.status)
    if (driver) {
      const isFresh = isMoving && driver.latitude !== null && driver.longitude !== null && driver.locatedAt !== null && Date.now() - driver.locatedAt.getTime() < FRESH
      return { name: driver.account.name, phone: isMoving ? driver.account.phone : '', location: isFresh ? { latitude: driver.latitude!, longitude: driver.longitude! } : null }
    }
    const own = [...staff, ...owners].find(({ id }) => id === task.staffId)
    return own ? { name: own.name, phone: isMoving ? own.phone : '', location: null } : null
  }
}

export const isRunning = (status: string) => ['open', 'assigned', 'arrived', 'carrying'].includes(status)

/** Until somebody stands at that door, or has the bags in hand. */
export function canChangeAddress(row: Whole, leg: Leg) {
  const status = row.order.status as LaundryState
  const now = row.tasks.findLast((task) => task.leg === leg && isRunning(task.status))?.status
  if (leg === 'pickup') return row.pickupAddress !== null && canCancel(status) && now !== 'arrived' && now !== 'carrying'
  return row.returnAddress !== null && row.returnBy !== 'counter' && !isOver(status) && !['out_for_delivery', 'returning', 'delivered'].includes(status) && now !== 'carrying'
}

/** `forCustomer`: the codes are only for the person who has to say them at the door. */
export async function orderDto(row: Whole, forCustomer: boolean): Promise<OrderDto> {
  const status = row.order.status as LaundryState
  const riderOf = await ridersOf(row.tasks)
  const isOnTheWay = row.tasks.some(({ leg, status: at }) => leg === 'pickup' && (at === 'assigned' || at === 'arrived'))
  const lastDone = row.order.events.findLast(({ toStatus }) => toStatus === 'delivered' || toStatus === 'completed')
  return {
    ...cardDto(row), pickupBy: row.pickupBy as OrderDto['pickupBy'], returnBy: row.returnBy as OrderDto['returnBy'], pickupAddress: row.pickupAddress as Address | null, returnAddress: row.returnAddress as Address | null, isFirm: row.isFirm,
    bags: row.bags, preferences: row.preferences as OrderDto['preferences'], note: row.note, photos: row.photos, firstDueAt: iso(row.firstDueAt), bill: billOfRow(row), preferencePaise: row.preferencePaise, coveredPaise: row.coveredPaise,
    estimatePaise: row.estimatePaise, payBy: row.payBy as OrderDto['payBy'], paidPaise: row.paidPaise, refundPaise: row.refundPaise, startCode: forCustomer && ['accepted', 'arrived', 'awaiting_approval', 'confirmed'].includes(status) ? row.startCode : '',
    spendLimitPaise: row.spendLimitPaise, spentPaise: row.spentPaise, subscriptionId: row.subscriptionId, rewashOf: row.rewashOf?.number ?? '', items: row.items.map(itemDto),
    bagList: row.bagList.map(({ code, kind, holder, rack, isMissing }) => ({ code, kind: kind as 'in', holder: holder as 'shop', rack: forCustomer ? '' : rack, isMissing })), quotes: row.quotes.map(quoteDto),
    tasks: row.tasks.map((task) => ({
      id: task.id, leg: task.leg as 'pickup', attempt: task.attempt, by: task.by as 'own', status: task.status as 'open', windowAt: iso(task.windowAt), bagCodes: task.bagCodes, failReason: task.failReason, rider: riderOf(task),
      // The pickup code ends when the bags are collected. A return has its own.
      code: forCustomer && isRunning(task.status) && !(task.leg === 'pickup' && task.status === 'carrying') ? task.code : '', doneAt: task.doneAt?.toISOString() ?? null,
    })),
    appointments: row.appointments.map((one) => ({ id: one.id, kind: one.kind as 'measure', place: one.place as 'shop', startAt: iso(one.startAt), status: one.status as 'planned', notes: one.notes })),
    claims: row.claims.map((claim) => claimDto(claim, row.number)), review: row.review && { stars: row.review.stars, text: row.review.text }, hasSplitConsent: row.hasSplitConsent,
    found: (row.found as Found[]).map(({ name, photos, at }) => ({ name, photos, at })),
    events: row.order.events.map(({ toStatus, reason, createdAt }) => ({ status: toStatus as LaundryState, reason: reason ?? '', at: iso(createdAt) })),
    can: {
      cancel: canCancel(status) && row.origin === 'app', askBack: canAskBack(status), move: canCancel(status) && !isOnTheWay, pay: dueOf(row) > 0 && isPayable(status), answer: status === 'awaiting_approval' && row.quotes[0]?.status === 'sent',
      claim: Boolean(lastDone) || ['ready', 'out_for_delivery', 'returned'].includes(status), review: status === 'completed' || status === 'delivered' ? !row.review : false,
      pickupAddress: canChangeAddress(row, 'pickup'), returnAddress: canChangeAddress(row, 'return'),
    },
    cancelRefundPaise: cancelRefund(keptOf(row), status, row.tripFeePaise, isOnTheWay), tripFeePaise: row.tripFeePaise,
  }
}

/** While a quote waits for an answer, nobody pays the old bill. */
export const isPayable = (status: LaundryState) => !isOver(status) && !['awaiting_approval', 'return_requested', 'returning'].includes(status) ? true : status === 'completed'

export async function peopleOf(ids: readonly string[]) {
  const rows = await db.account.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true, phone: true } })
  return new Map(rows.map((row) => [row.id, row]))
}
/** Someone at the counter has no account here: their name and phone are on the order. */
export const personOf = (row: Pick<LaundryOrder, 'origin' | 'guestName' | 'guestPhone'> & { order: { customerId: string } }, people: Awaited<ReturnType<typeof peopleOf>>) =>
  row.guestPhone ? { name: row.guestName, phone: row.guestPhone } : { name: people.get(row.order.customerId)?.name || 'Customer', phone: people.get(row.order.customerId)?.phone ?? '' }
