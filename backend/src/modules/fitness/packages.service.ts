import { HOLD_MINUTES } from '@contracts/fitness'
import type { BuyOffer, OfferDto, OfferInput, PackageDto, ServiceId } from '@contracts/fitness/services'
import { serviceIds } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { boxAround, type Point } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, cancelAll } from './bookings.service'
import * as coupons from './coupons.service'
import { membershipFlow as flow, startingMembership } from './fitness.flow'
import { saveOffline, type Offline } from './offline'
import { MINUTE, addDays, dayIn, fromDate, packageRefund, toDate } from './rules'
import { mustOffer, mustSell, rateOf } from './services.service'
import { tell, tellVenue } from './tell'
import { NEAR_KM, kmBetween } from './venues.service'

/** Offers of a venue, and the packages customers bought of them. A place in a batch is a package too. */

const module = 'fitness'
type Tx = Prisma.TransactionClient
export type Customer = Pick<Account, 'id' | 'name' | 'phone'>
const MAX_OFFERS = 100
const today = () => dayIn(new Date())
const brief = { select: { id: true, name: true, area: true, city: true, image: true, latitude: true, longitude: true } } as const
export const placeOf = ({ id, name, area, city, image }: { id: string; name: string; area: string; city: string; image: string }) => ({ id, name, area, city, image })

/* ---------- Offers ---------- */

const withVenue = { venue: brief } satisfies Prisma.FitnessOfferInclude
type OfferRow = Prisma.FitnessOfferGetPayload<{ include: typeof withVenue }>
const offerDto = (row: OfferRow, from: Point | null = null): OfferDto => ({
  id: row.id, service: row.service as ServiceId, name: row.name, about: row.about, sessions: row.sessions, validDays: row.validDays, pricePaise: row.pricePaise, isTrial: row.isTrial,
  needsAcceptance: row.needsAcceptance, isActive: row.isActive, venue: placeOf(row.venue), distanceKm: from && kmBetween(row.venue, from),
})

/** What customers can buy: only of services that are on sale. */
const isOnSale = {
  isActive: true,
  OR: serviceIds.map((service) => ({ service, venue: { isActive: true, services: { some: { service, isOn: true, approvalStatus: 'approved' } } } })),
} satisfies Prisma.FitnessOfferWhereInput

export async function browseOffers({ service, venueId, isTrial, from }: { service?: ServiceId | undefined; venueId?: string | undefined; isTrial?: boolean | undefined; from: Point | null }) {
  const rows = await db.fitnessOffer.findMany({
    where: {
      AND: [isOnSale, from && !venueId ? { venue: boxAround(from, NEAR_KM) } : {}], ...(service ? { service } : {}), ...(venueId ? { venueId } : {}), ...(isTrial === undefined ? {} : { isTrial }),
    },
    include: withVenue, orderBy: [{ sessions: 'asc' }, { pricePaise: 'asc' }], take: 200,
  })
  const list = rows.map((row) => offerDto(row, from))
  return from ? list.sort((a, b) => a.distanceKm! - b.distanceKm!) : list
}
export const listOffers = async (venueId: string) =>
  (await db.fitnessOffer.findMany({ where: { venueId }, include: withVenue, orderBy: [{ isActive: 'desc' }, { service: 'asc' }, { sessions: 'asc' }] })).map((row) => offerDto(row))

/** Whoever bought it keeps what they bought: a change is for new sales only. */
export async function saveOffer(venueId: string, id: string | null, input: OfferInput) {
  await mustOffer(venueId, input.service)
  if (id) {
    const before = await db.fitnessOffer.findFirst({ where: { id, venueId } })
    if (!before) throw ApiError.notFound('Offer')
    if (before.service !== input.service) throw ApiError.validation({ service: 'This cannot be changed. Make a new offer.' })
    return offerDto(await db.fitnessOffer.update({ where: { id }, data: input, include: withVenue }))
  }
  if ((await db.fitnessOffer.count({ where: { venueId } })) >= MAX_OFFERS) throw ApiError.conflict(`At most ${MAX_OFFERS} offers.`, 'TOO_MANY')
  return offerDto(await db.fitnessOffer.create({ data: { ...input, venueId }, include: withVenue }))
}

/* ---------- Packages ---------- */

const parts = { order: true, venue: brief, batch: { select: { startsAt: true } } } satisfies Prisma.FitnessPackageInclude
type Row = Prisma.FitnessPackageGetPayload<{ include: typeof parts }>

function cancelOf(row: Row) {
  if (row.order.status === 'awaiting_payment' && row.paymentStatus === 'due') return { canCancel: true, cancelRefundPaise: 0 }
  const hasBegun = row.batch !== null && row.batch.startsAt <= new Date()
  const canCancel = row.order.status === 'active' && row.used === 0 && !hasBegun && row.paymentStatus !== 'offline'
  return { canCancel, cancelRefundPaise: canCancel ? refundOf(row, false) : 0 }
}
const refundOf = (row: Row, isVenue: boolean) =>
  row.paymentStatus === 'paid' ? packageRefund({ totalPaise: Number(row.order.totalPaise), refundPaise: row.refundPaise, sessions: row.sessions, used: row.used }, isVenue) : 0

const toDto = (row: Row): PackageDto => ({
  id: row.orderId, status: row.order.status as PackageDto['status'], venue: placeOf(row.venue), service: row.service as ServiceId, name: row.name, batchId: row.batchId,
  sessions: row.sessions, used: row.used, left: row.order.status === 'active' && !row.batchId ? row.sessions - row.used : 0, startDay: fromDate(row.startDay), endDay: fromDate(row.endDay),
  totalPaise: Number(row.order.totalPaise), refundPaise: row.refundPaise, paymentStatus: row.paymentStatus as PackageDto['paymentStatus'],
  deadlineAt: row.order.status === 'awaiting_payment' ? row.payBy.toISOString() : null, ...cancelOf(row),
  customer: { name: row.customerName, phone: row.customerPhone }, createdAt: row.createdAt.toISOString(),
})

export type Scope = { customerId: string } | { venueId: string } | 'all'
const within = (scope: Scope): Prisma.FitnessPackageWhereInput => (scope === 'all' ? {} : 'customerId' in scope ? { order: { customerId: scope.customerId } } : scope)
async function find(scope: Scope, id: string) {
  const row = await db.fitnessPackage.findFirst({ where: { AND: [{ orderId: id }, within(scope)] }, include: parts })
  if (!row) throw ApiError.notFound('Package')
  return row
}
export async function get(scope: Scope, id: string) {
  await find(scope, id)
  await settle(id)
  return toDto(await find(scope, id))
}
export const list = async (scope: Scope) => (await db.fitnessPackage.findMany({ where: within(scope), include: parts, orderBy: { createdAt: 'desc' }, take: 300 })).map(toDto)

type Sale = {
  customer: Customer; venueId: string; service: ServiceId; name: string; sessions: number; startDay: string; endDay: string; pricePaise: number; expectedPaise: number; commissionBps: number
  offerId?: string; batchId?: string; coupon?: string; offline?: Offline | undefined; key: string
  /** Runs with the order, such as taking a place in the batch. */
  alsoSave?: (tx: Tx) => Promise<void>
}
/** Every package is made here, so the price, the coupon and the place are always saved together. */
export async function sell({ customer, venueId, pricePaise, expectedPaise, coupon = '', offline, key, alsoSave, offerId, batchId, ...what }: Sale) {
  const mine = { customerId: customer.id }
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { ...mine, idempotencyKey: key } } })
  if (earlier) return get(mine, earlier.id)
  const { discountPaise, totalPaise } = await coupons.quote(customer.id, coupon, venueId, pricePaise)
  if (totalPaise !== expectedPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const isDue = totalPaise > 0 && !offline
  const customerName = customer.name || 'Member'
  const order = await createOrder({
    module, flow: startingMembership(isDue ? 'awaiting_payment' : 'active'), ...mine, totalPaise, idempotencyKey: key,
    alsoSave: async (tx, { id }) => {
      await alsoSave?.(tx)
      await tx.fitnessPackage.create({
        data: {
          orderId: id, venueId, offerId: offerId ?? null, batchId: batchId ?? null, customerName, customerPhone: customer.phone, service: what.service, name: what.name, sessions: what.sessions,
          startDay: toDate(what.startDay), endDay: toDate(what.endDay), commissionBps: what.commissionBps, paymentStatus: totalPaise === 0 ? 'not_needed' : offline ? 'offline' : 'due',
          payBy: new Date(Date.now() + HOLD_MINUTES * MINUTE),
        },
      })
      await coupons.use(tx, coupon, { orderId: id, venueId, ...mine, pricePaise, discountPaise })
      if (offline) await saveOffline(tx, offline, { orderId: id, venueId, what: what.name, customerName, amountPaise: totalPaise })
    },
  })
  return get(mine, order.id)
}

export async function buy(customer: Customer, input: BuyOffer, key: string, offline?: Offline) {
  const offer = await db.fitnessOffer.findFirst({ where: { id: input.offerId, ...isOnSale }, include: { venue: true } })
  if (!offer) throw ApiError.notFound('Offer')
  const service = await mustSell(offer.venueId, offer.service as ServiceId)
  const startDay = today()
  return sell({
    customer, venueId: offer.venueId, offerId: offer.id, service: offer.service as ServiceId, name: offer.name, sessions: offer.sessions, startDay, endDay: addDays(startDay, offer.validDays - 1),
    pricePaise: offer.pricePaise, expectedPaise: input.expectedTotalPaise, commissionBps: rateOf(service, offer.venue), coupon: input.coupon, offline, key,
    alsoSave: async (tx) => {
      if (!offer.isTrial) return
      // One trial of a service for each customer. The account is locked, so two taps cannot get two.
      await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${customer.id}::uuid FOR UPDATE`
      const had = await tx.fitnessPackage.count({ where: { venueId: offer.venueId, service: offer.service, offer: { isTrial: true }, order: { customerId: customer.id, status: { not: 'cancelled' } } } })
      if (had) throw ApiError.conflict('You already had a trial of this here.', 'TRIAL_USED')
    },
  })
}

/** The training sessions that come with a membership. Made once, however often it is called. */
export async function giveIncluded(membership: { orderId: string; venueId: string; customerName: string; customerPhone: string; startDay: Date; endDay: Date; planName: string }, customerId: string, sessions: number) {
  await sell({
    customer: { id: customerId, name: membership.customerName, phone: membership.customerPhone }, venueId: membership.venueId, service: 'personal_training', name: `${membership.planName}: included training`,
    sessions, startDay: fromDate(membership.startDay), endDay: fromDate(membership.endDay), pricePaise: 0, expectedPaise: 0, commissionBps: 0, key: `included:${membership.orderId}`,
  })
}

/* ---------- Payments ---------- */

export const isPackage = async (tx: Tx, id: string) => (await tx.fitnessPackage.count({ where: { orderId: id } })) > 0
export async function packageDue(tx: Tx, id: string) {
  const row = await tx.fitnessPackage.findUniqueOrThrow({ where: { orderId: id }, include: { order: true } })
  if (row.order.status !== 'awaiting_payment' || row.paymentStatus !== 'due' || row.payBy <= new Date()) throw ApiError.conflict('There is nothing to pay for this package.', 'NOTHING_TO_PAY')
  return Number(row.order.totalPaise)
}
/** False when it was given up in the meantime: the money then goes to the customer's balance. */
export async function onPackagePaid(tx: Tx, id: string, amountPaise: number) {
  const { count } = await tx.fitnessPackage.updateMany({ where: { orderId: id, paymentStatus: 'due', order: { status: 'awaiting_payment', totalPaise: amountPaise } }, data: { paymentStatus: 'paid' } })
  return count > 0
}

/* ---------- Changing ---------- */

/** Brings the status in line with the payment and the calendar. Safe to call at any time. */
export async function settle(id: string) {
  const row = await db.fitnessPackage.findUniqueOrThrow({ where: { orderId: id }, include: { order: true } })
  const move = (to: string) => changeOrderStatus({ module, flow, id, to }).catch(alreadyMoved)
  if (row.order.status === 'awaiting_payment' && row.paymentStatus === 'paid') {
    await move('active')
    void tellVenue(row.venueId, id, row.batchId ? 'New student' : 'New package', row.name)
  } else if (row.order.status === 'active' && today() > fromDate(row.endDay)) await move('expired')
}

async function cancel(id: string, actorId: string | undefined, reason: string, refund: (row: Row) => number) {
  await changeOrderStatus({
    module, flow, id, to: 'cancelled', actorId, reason,
    alsoSave: async (tx, before) => {
      const { batchId } = await tx.fitnessPackage.findUniqueOrThrow({ where: { orderId: id }, select: { batchId: true } })
      // Always the batch before the package, as when it is sold.
      if (batchId) await tx.$queryRaw`SELECT id FROM fitness_batches WHERE id = ${batchId}::uuid FOR UPDATE`
      await tx.$queryRaw`SELECT order_id FROM fitness_packages WHERE order_id = ${id}::uuid FOR UPDATE`
      const row = { ...(await tx.fitnessPackage.findUniqueOrThrow({ where: { orderId: id }, include: parts })), order: before }
      const refundPaise = refund(row)
      await tx.fitnessPackage.update({ where: { orderId: id }, data: { refundPaise: { increment: refundPaise }, ...(row.paymentStatus === 'due' ? { paymentStatus: 'not_needed' } : {}) } })
      await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `fitness-refund:${id}` })
      if (batchId) await tx.fitnessBatch.update({ where: { id: batchId }, data: { held: { decrement: 1 } } })
    },
  })
  await cancelAll({ extra: { packageId: id } }, 'The package has ended.', actorId)
}

export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find({ customerId }, id)
  await cancel(id, customerId, reason || 'Cancelled by the customer.', (row) => {
    const { canCancel, cancelRefundPaise } = cancelOf(row)
    if (!canCancel) throw ApiError.conflict('Sessions of this package are already booked or used, so it cannot be cancelled.', 'NOT_ALLOWED')
    return cancelRefundPaise
  })
  return get({ customerId }, id)
}
/** The venue or an admin ends it. What was not used goes back, also for sessions that were booked but not held. */
export async function endFor(scope: Scope, id: string, actorId: string, reason: string) {
  const { order, name } = await find(scope, id)
  // Upcoming sessions first: their credits come back and are then paid back.
  await cancelAll({ extra: { packageId: id } }, reason, actorId)
  await cancel(id, actorId, reason, (row) => refundOf(row, true))
  tell({ orderId: id, customerId: order.customerId }, `${name} was ended`, reason)
  return get(scope, id)
}

export async function overdue(now = new Date()): Promise<(() => Promise<unknown>)[]> {
  const day = toDate(dayIn(now))
  const [unpaid, changed] = await Promise.all([
    db.fitnessPackage.findMany({ where: { paymentStatus: 'due', payBy: { lt: now }, order: { status: 'awaiting_payment' } }, select: { orderId: true }, take: 500 }),
    db.fitnessPackage.findMany({ where: { OR: [{ paymentStatus: 'paid', order: { status: 'awaiting_payment' } }, { endDay: { lt: day }, order: { status: 'active' } }] }, select: { orderId: true }, take: 500 }),
  ])
  return [
    ...unpaid.map(({ orderId }) => () => cancel(orderId, undefined, 'It was not paid in time.', (row) => {
      if (row.paymentStatus !== 'due') throw ApiError.conflict('Paid in the meantime.', 'ORDER_CHANGED')
      return 0
    })),
    ...changed.map(({ orderId }) => () => settle(orderId)),
  ]
}
