import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import {
  cancelPolicySchema,
  type Address,
  type Bill,
  type ChangeFoodStatus,
  type FoodOrderDto,
  type FoodState,
  type FoodSummary,
  type listOrdersSchema,
  type PlaceFoodOrder,
  type SoldLine,
} from '@contracts/food'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { riderCalls } from '@/core/dispatch/calls'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postDelivery } from '@/core/payments/captain-wallet'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { readyDriver } from '@/core/partners-kyc/drivers'
import type { Account, FoodRestaurant, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { share } from './bill'
import { bulkTerms, refusedOrders } from './bulk.service'
import {
  cancelledStates,
  cancelProblem,
  finalStates,
  flowOf,
  isCancelled,
  mayMove,
  nextStates,
  releaseFlow,
  waitingForDriver,
} from './food.flow'
import type { Actor } from './food.flow'
import { askPartners, closeRestaurant, closePartners, tellRestaurant } from './push'
import { distanceKm, judgeCoupon } from './pricing'
import { couponHistory, priceCart } from './quote.service'
import { getSettings } from './settings.service'
import { legOf, minutesLeft, riderRoads } from './track'
import { assertPaymentMode } from '@/core/settings/payment-modes'

const module = 'food'
const OTP_TRIES = 5
const OTP_LOCK = 10 * 60_000
/** A driver is offered orders from restaurants this near. */
const OFFER_KM = 10
/** An older position no longer says where the driver is. */
const FRESH_LOCATION = 10 * 60_000

const calls = riderCalls()
const roadOf = riderRoads()
/** Who a delivery request is pushed to: the same partners who would see it in the app. */
const reach = { radiusKm: OFFER_KM, maxAgeMs: FRESH_LOCATION }

const parts = {
  order: { include: { events: { orderBy: { createdAt: 'asc' } } } },
  restaurant: true,
  items: { orderBy: { sortOrder: 'asc' } },
  review: true,
} satisfies Prisma.FoodOrderInclude
type Row = Prisma.FoodOrderGetPayload<{ include: typeof parts }>
type Driver = { name: string; phone: string; vehicleNumber: string }

/** Each person sees only what they need. */
function toDto(row: Row, viewer: Actor, driver: Driver | null): FoodOrderDto {
  const status = row.order.status as FoodState
  const isAdmin = viewer === 'admin'
  return {
    id: row.orderId,
    number: row.number,
    status,
    restaurant: {
      id: row.restaurantId,
      name: row.restaurant.name,
      address: [row.restaurant.addressLine, row.restaurant.area, row.restaurant.city].filter(Boolean).join(', '),
      phone: row.restaurant.phone,
      location: { latitude: row.restaurant.latitude, longitude: row.restaurant.longitude },
    },
    customer: { name: row.customerName, phone: viewer === 'restaurant' ? null : row.customerPhone },
    isTakeaway: row.isTakeaway,
    address: row.address as Address,
    distanceKm: row.distanceKm,
    lines: row.items.map(({ itemId, name, variantName, foodType, pricePaise, quantity, addons }) => ({
      itemId,
      name,
      variantName,
      foodType,
      pricePaise,
      quantity,
      addons: addons as SoldLine['addons'],
    })),
    bill: row.bill as Bill,
    note: row.note,
    sendCutlery: row.sendCutlery,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    review: row.review && !row.review.isHidden ? { rating: row.review.rating, comment: row.review.comment } : null,
    driver,
    deliveryOtp: viewer === 'customer' && !row.isTakeaway && !finalStates.includes(status) ? row.deliveryOtp : null,
    riderPayPaise: isAdmin || viewer === 'driver' ? row.riderPayPaise : null,
    restaurantPaise: isAdmin || viewer === 'restaurant' ? row.restaurantPaise : null,
    next: viewer === 'customer' && cancelProblem(cancelPolicySchema.parse(row.cancelPolicy), status, row.acceptedAt)
      ? []
      : nextStates(viewer, status, row.isTakeaway),
    events: row.order.events.map((event) => ({
      status: event.toStatus,
      reason: event.reason,
      at: event.createdAt.toISOString(),
    })),
    askedAt: calls.askedAt(row.orderId, row.acceptedAt)?.toISOString() ?? null,
    track: null,
    createdAt: row.createdAt.toISOString(),
  }
}

async function toDtos(rows: Row[], viewer: Actor) {
  const ids = [...new Set(rows.flatMap((row) => row.driverId ?? []))]
  const drivers = await db.driver.findMany({ where: { accountId: { in: ids } }, include: { account: true } })
  const byId = new Map(
    drivers.map((d) => [d.accountId, { name: d.account.name, phone: d.account.phone, vehicleNumber: d.vehicleNumber }])
  )
  return rows.map((row) => toDto(row, viewer, (row.driverId && byId.get(row.driverId)) || null))
}

/** Limits every read and change to the orders of the person asking. */
export type Scope = { viewer: Actor; where: Prisma.FoodOrderWhereInput; actorId?: string }
export const customerScope = (id: string): Scope => ({ viewer: 'customer', where: { order: { customerId: id } }, actorId: id })
export const restaurantScope = (restaurantId: string, actorId: string): Scope => ({
  viewer: 'restaurant',
  where: { restaurantId },
  actorId,
})
export const driverScope = (id: string): Scope => ({ viewer: 'driver', where: { driverId: id }, actorId: id })
export const adminScope = (id: string): Scope => ({ viewer: 'admin', where: {}, actorId: id })

async function find({ where }: Scope, orderId: string) {
  const row = await db.foodOrder.findFirst({ where: { AND: [where, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Order')
  return row
}

export const get = async (scope: Scope, id: string) => (await toDtos([await find(scope, id)], scope.viewer))[0]!

/** One order for its customer, with where the food is while it is on its way. */
export async function follow(customerId: string, id: string): Promise<FoodOrderDto> {
  const row = await find(customerScope(customerId), id)
  const order = (await toDtos([row], 'customer'))[0]!
  if (finalStates.includes(order.status)) return order

  const place = row.driverId
    ? await db.driver.findUnique({ where: { accountId: row.driverId }, select: { latitude: true, longitude: true, locatedAt: true } })
    : null
  const isKnown = place?.locatedAt && Date.now() - place.locatedAt.getTime() <= FRESH_LOCATION
  const rider =
    isKnown && place.latitude !== null && place.longitude !== null
      ? { latitude: place.latitude, longitude: place.longitude, at: place.locatedAt!.toISOString() }
      : null
  const leg = legOf(order.status, row.driverId !== null)
  const goal = leg === 'to_restaurant' ? order.restaurant.location : order.address.location
  const way = rider && leg
    ? await roadOf(`${id}|${row.driverId}|${leg}`, { latitude: rider.latitude, longitude: rider.longitude }, goal)
    : null
  const minutes = minutesLeft({
    status: order.status,
    acceptedAt: row.acceptedAt,
    pickedUpAt: row.order.events.filter((event) => event.toStatus === 'picked_up').at(-1)?.createdAt ?? null,
    prepMinutes: row.restaurant.prepMinutes,
    distanceKm: row.distanceKm,
    hasRider: row.driverId !== null,
    isTakeaway: row.isTakeaway,
    legMinutes: way?.minutes ?? null,
  })
  return { ...order, track: { minutes, rider, leg, road: way?.polyline ?? '' } }
}

const groups: Record<'live' | 'discounted', Prisma.FoodOrderWhereInput> = {
  live: { order: { status: { notIn: finalStates } } },
  discounted: {
    order: { status: 'delivered' },
    OR: [{ couponId: { not: null } }, { bill: { path: ['waivedDeliveryPaise'], gt: 0 } }],
  },
}

export async function list({ viewer, where }: Scope, { status, group, before, limit }: z.infer<typeof listOrdersSchema>) {
  const rows = await db.foodOrder.findMany({
    where: {
      AND: [
        where,
        status ? { order: { status } } : {},
        group ? groups[group] : {},
        before ? { createdAt: { lt: new Date(before) } } : {},
      ],
    },
    include: parts,
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return toDtos(rows, viewer)
}

/** These orders, in the order of `ids`. */
export async function listByIds({ viewer, where }: Scope, ids: string[]) {
  const rows = await db.foodOrder.findMany({ where: { AND: [where, { orderId: { in: ids } }] }, include: parts })
  const orders = new Map((await toDtos(rows, viewer)).map((order) => [order.id, order]))
  return ids.flatMap((id) => orders.get(id) ?? [])
}

/* ---------- Placing ---------- */

/** No 0/O or 1/I, so the number can be read out on the phone. */
const letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newNumber = () => `F${Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join('')}`

/**
 * Counts one use of the coupon. The update locks the coupon row, so the limits checked after it
 * hold even when many orders arrive together. If a limit is passed the whole order is undone.
 */
async function useCoupon(
  tx: Prisma.TransactionClient,
  couponId: string,
  use: { customerId: string; restaurantId: string; itemsPaise: number }
) {
  const coupon = await tx.foodCoupon.update({ where: { id: couponId }, data: { usedCount: { increment: 1 } } })
  const { previousOrders, timesUsed } = await couponHistory(tx, use.customerId, coupon)
  const { message } = judgeCoupon(
    { ...coupon, usedCount: coupon.usedCount - 1 },
    // The order being placed is already saved, so it is not a previous one.
    { ...use, previousOrders: previousOrders - 1, timesUsed }
  )
  if (message) throw ApiError.conflict(message, 'COUPON_REFUSED')
}

export async function place(customer: Account, input: PlaceFoodOrder, idempotencyKey: string) {
  // A repeat gets the first order back, even when the menu or the prices changed in between.
  const earlier = await db.order.findUnique({
    where: { customerId_idempotencyKey: { customerId: customer.id, idempotencyKey } },
    include: { food: true },
  })
  if (earlier) {
    if (earlier.food?.restaurantId !== input.restaurantId) {
      throw ApiError.conflict('This request key was already used for a different order.', 'IDEMPOTENCY_MISMATCH')
    }
    return get(customerScope(customer.id), earlier.id)
  }

  const priced = await priceCart(customer.id, { ...input, location: input.address?.location })
  const { quote, settings, restaurant, coupon, itemsPaise } = priced
  if (quote.problem) throw ApiError.conflict(quote.problem, 'CANNOT_DELIVER')
  if (quote.coupon && !quote.coupon.isApplied) throw ApiError.conflict(quote.coupon.message, 'COUPON_REFUSED')
  const { isTakeaway } = input
  const { totalPaise } = quote.bill
  if (totalPaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('Prices changed since you opened your cart. Please check the new total.', 'PRICE_CHANGED')
  }
  await assertPaymentMode(input.paymentMethod)
  const byWallet = input.paymentMethod === 'wallet'
  if (!byWallet && settings.cashLimitPaise && totalPaise > settings.cashLimitPaise) {
    throw ApiError.conflict(`${isTakeaway ? 'Paying in cash' : 'Cash on delivery'} is available up to Rs ${settings.cashLimitPaise / 100}.`, 'CASH_LIMIT')
  }

  const bulk = await bulkTerms({ itemsPaise, lines: quote.lines })

  const { id } = await createOrder({
    module,
    flow: flowOf(isTakeaway),
    customerId: customer.id,
    totalPaise,
    idempotencyKey,
    alsoSave: async (tx, order) => {
      // In the same transaction as the order: no order is left unpaid, and no money is taken without one.
      if (byWallet) await payByWallet(tx, customer.id, order.id, totalPaise)
      if (coupon) await useCoupon(tx, coupon.id, { customerId: customer.id, restaurantId: restaurant.id, itemsPaise })
      await tx.foodOrder.create({
        data: {
          orderId: order.id,
          number: newNumber(),
          restaurantId: restaurant.id,
          customerName: input.customerName,
          customerPhone: customer.phone,
          isTakeaway,
          // The restaurant is not told where someone lives who comes to collect.
          address: isTakeaway ? pickupAddress(restaurant) : input.address!, // priceCart refuses a delivery without one
          distanceKm: quote.distanceKm,
          note: input.note,
          sendCutlery: input.sendCutlery,
          bill: quote.bill,
          couponId: coupon?.id,
          paymentMethod: input.paymentMethod,
          paymentStatus: byWallet ? 'paid' : 'due',
          deliveryOtp: String(randomInt(10_000)).padStart(4, '0'),
          commissionBps: restaurant.commissionBps,
          cancelPolicy: settings.cancelPolicy,
          riderPayPaise: priced.riderPayPaise,
          ...split(priced, restaurant.commissionBps, settings.packaging.mode === 'restaurant'),
          items: {
            create: quote.lines.map(({ addons, ...line }, sortOrder) => ({ ...line, addons, sortOrder })),
          },
        },
      })
      if (bulk) await tx.foodBulkOrder.create({ data: { orderId: order.id, ...bulk } })
    },
  })
  void tellRestaurant(id)
  return get(customerScope(customer.id), id)
}

const pickupAddress = (shop: FoodRestaurant): Address => ({
  label: '',
  line: [shop.addressLine, shop.area].filter(Boolean).join(', ').slice(0, 200),
  landmark: '',
  city: shop.city,
  pincode: shop.pincode,
  location: { latitude: shop.latitude, longitude: shop.longitude },
})

async function payByWallet(tx: Prisma.TransactionClient, accountId: string, orderId: string, totalPaise: number) {
  await lockWallet(tx, accountId)
  if ((await balanceOf(accountId, tx)) < totalPaise) {
    throw ApiError.conflict('Your wallet balance is too low. Add money first.', 'BALANCE_TOO_LOW')
  }
  await postEntry(tx, { accountId, amountPaise: -totalPaise, kind: 'payment', reference: `food-pay:${orderId}` })
}

/**
 * Who gets what when the order is delivered. The restaurant gets its food and GST (and its own
 * packaging) less commission; the driver gets the trip pay; the platform keeps the rest. That is
 * below zero when the platform paid for a coupon or free delivery.
 */
function split(
  priced: Awaited<ReturnType<typeof priceCart>>,
  commissionBps: number,
  isRestaurantPackaging: boolean
) {
  const commissionPaise = share(priced.commissionBasePaise, commissionBps)
  const restaurantPaise =
    priced.foodValuePaise + (isRestaurantPackaging ? priced.packagingValuePaise : 0) - commissionPaise
  return {
    commissionPaise,
    restaurantPaise,
    platformPaise: priced.bill.totalPaise - restaurantPaise - priced.riderPayPaise,
  }
}

/* ---------- Changing ---------- */

/** Counts a wrong code. After five the driver waits ten minutes, so nobody can try all 10,000. */
async function checkDeliveryCode(row: Row, otp?: string) {
  if (row.otpLockedUntil && row.otpLockedUntil > new Date()) {
    throw new ApiError(429, 'Too many wrong codes. Try again in a few minutes.', 'OTP_LOCKED')
  }
  if (!otp) throw ApiError.validation({ otp: "Enter the customer's 4-digit code." })
  const counted = await db.foodOrder.update({
    where: { orderId: row.orderId },
    data: { otpAttempts: { increment: 1 } },
  })
  if (otp === row.deliveryOtp && counted.otpAttempts <= OTP_TRIES) return
  if (counted.otpAttempts >= OTP_TRIES) {
    await db.foodOrder.update({
      where: { orderId: row.orderId },
      data: { otpAttempts: 0, otpLockedUntil: new Date(Date.now() + OTP_LOCK) },
    })
  }
  throw new ApiError(400, 'This code is wrong. Ask the customer for the code in their app.', 'OTP_WRONG')
}

export async function changeStatus(scope: Scope, id: string, { to, reason, otp }: ChangeFoodStatus) {
  const row = await find(scope, id)
  if (!mayMove(scope.viewer, to, row.isTakeaway)) throw new ApiError(403, 'You cannot make this change.', 'NOT_ALLOWED')
  if (to === 'delivered' && !row.isTakeaway) await checkDeliveryCode(row, otp)

  await changeOrderStatus({
    module,
    flow: flowOf(row.isTakeaway),
    id,
    to,
    actorId: scope.actorId,
    reason,
    // Checked again here, on the status the change really starts from.
    alsoSave: async (tx, order) => {
      const from = order.status as FoodState
      if (scope.viewer === 'driver') {
        // Locks the row, so the order cannot be given back while it is being moved.
        const { count } = await tx.foodOrder.updateMany({
          where: { orderId: id, driverId: scope.actorId },
          data: { driverId: scope.actorId },
        })
        if (!count) throw ApiError.conflict('This order is no longer yours.', 'NOT_ALLOWED')
      }
      if (scope.viewer === 'customer') {
        const problem = cancelProblem(cancelPolicySchema.parse(row.cancelPolicy), from, row.acceptedAt)
        if (problem) throw ApiError.conflict(problem, 'CANNOT_CANCEL')
      }
      const now = new Date()
      if (from === 'created' && !isCancelled(to)) {
        await tx.foodOrder.update({ where: { orderId: id }, data: { acceptedAt: now } })
      }
      if (to === 'delivered') {
        const done = await tx.foodOrder.update({ where: { orderId: id }, data: { deliveredAt: now, paymentStatus: 'paid' } })
        if (done.driverId) {
          const cashPaise = done.paymentMethod === 'cash' ? Number(order.totalPaise) : 0
          await postDelivery(tx, { driverId: done.driverId, orderId: id, payPaise: done.riderPayPaise, cashPaise })
        }
      }
      if (isCancelled(to)) {
        const isRefund = row.paymentMethod === 'wallet'
        if (isRefund) {
          // The reference is unique, so an order is given back only once.
          await postEntry(tx, {
            accountId: order.customerId,
            amountPaise: Number(order.totalPaise),
            kind: 'refund',
            reference: `food-refund:${id}`,
          })
        }
        await tx.foodOrder.update({ where: { orderId: id }, data: { paymentStatus: isRefund ? 'refunded' : 'not_needed' } })
        if (row.couponId) {
          await tx.foodCoupon.update({ where: { id: row.couponId }, data: { usedCount: { decrement: 1 } } })
        }
      }
    },
  })
  const from = row.order.status as FoodState
  if (from === 'created') void closeRestaurant(id)
  if (row.isTakeaway) return get(scope, id) // no delivery partner was or will be asked
  if (from === 'created' && to === 'confirmed') void askPartners(id, reach)
  if (isCancelled(to) && !row.driverId && waitingForDriver.includes(from)) void closePartners(id, reach)
  return get(scope, id)
}

/* ---------- Drivers ---------- */

/** What this driver holds and has not finished. One at a time. */
const unfinished = (accountId: string): Prisma.FoodOrderWhereInput => ({
  driverId: accountId,
  order: { status: { notIn: finalStates } },
})

/** Someone who does not hold the order does not need the customer's number, and can change nothing. */
const notHeld = (order: FoodOrderDto): FoodOrderDto => ({
  ...order,
  customer: { ...order.customer, phone: null },
  next: [],
})

/** Accepted orders near the driver that nobody has taken, nearest first. None while the driver holds one. */
export async function offers(accountId: string) {
  const { latitude, longitude, locatedAt, vehicleType } = await readyDriver(accountId, 'food')
  if (latitude === null || longitude === null || !locatedAt || Date.now() - locatedAt.getTime() > FRESH_LOCATION) {
    throw ApiError.conflict('Turn on location to see orders near you.', 'LOCATION_NEEDED')
  }
  if (await db.foodOrder.count({ where: unfinished(accountId) })) return []
  const rows = await db.foodOrder.findMany({
    where: { driverId: null, isTakeaway: false, order: { status: { in: waitingForDriver } } },
    include: parts,
    orderBy: { createdAt: 'asc' },
    take: 500,
  })
  // A bulk order can be limited to bigger vehicles.
  const refused = await refusedOrders(vehicleType, rows.map((row) => row.orderId))
  const near = rows
    .filter((row) => !refused.has(row.orderId) && !calls.hasGivenBack(row.orderId, accountId))
    .map((row) => ({ row, km: distanceKm(row.restaurant, { latitude, longitude }) }))
    .filter(({ km }) => km <= OFFER_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, 20)
  return (await toDtos(near.map(({ row }) => row), 'driver')).map(notHeld)
}

/** Only one driver gets the order, even when several tap at the same moment. */
export async function accept(accountId: string, id: string) {
  const { vehicleType } = await readyDriver(accountId, 'food')
  if ((await refusedOrders(vehicleType, [id])).has(id)) {
    throw ApiError.conflict('This bulk order needs a different vehicle.', 'VEHICLE_NOT_ALLOWED')
  }
  await db.$transaction(async (tx) => {
    // Two accepts by one driver wait for each other, so they cannot end up holding two orders.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`food_driver|${accountId}`}))`
    if (await tx.foodOrder.count({ where: { ...unfinished(accountId), orderId: { not: id } } })) {
      throw ApiError.conflict('Finish the order you have before you take another.', 'HAS_ORDER')
    }
    const { count } = await tx.foodOrder.updateMany({
      where: { orderId: id, driverId: null, isTakeaway: false, order: { status: { in: waitingForDriver } } },
      data: { driverId: accountId },
    })
    if (!count) throw ApiError.conflict('This order is no longer available.', 'ORDER_TAKEN')
  })
  void closePartners(id, reach, accountId)
  return get(driverScope(accountId), id)
}

/** The driver gives the order back before taking the food. It waits for another driver again. */
export async function release(accountId: string, id: string, reason: string) {
  const row = await find(driverScope(accountId), id)
  const cannot = () => ApiError.conflict('You can give an order back only before you pick it up.', 'CANNOT_RELEASE')
  const letGo = async (tx: Prisma.TransactionClient) => {
    const { count } = await tx.foodOrder.updateMany({
      where: { orderId: id, driverId: accountId },
      data: { driverId: null },
    })
    if (!count) throw cannot()
  }

  if (row.order.status === 'reached_pickup') {
    const before = row.order.events.filter((event) => event.toStatus === 'reached_pickup').at(-1)?.fromStatus
    await changeOrderStatus({
      module,
      flow: releaseFlow,
      id,
      to: before ?? 'ready_for_pickup',
      actorId: accountId,
      reason,
      alsoSave: letGo,
    })
  } else {
    await db.$transaction(async (tx) => {
      // First, so that a move by the same driver waits. Then the status is read.
      await letGo(tx)
      const { status } = await tx.order.findUniqueOrThrow({ where: { id }, select: { status: true } })
      if (!waitingForDriver.includes(status as FoodState)) throw cannot()
    })
  }
  calls.giveBack(id, accountId)
  void askPartners(id, { ...reach, skip: (other) => calls.hasGivenBack(id, other) })
  logger.info({ orderId: id, accountId, reason }, 'A delivery partner gave an order back')
  return notHeld((await toDtos([await find({ viewer: 'driver', where: {} }, id)], 'driver'))[0]!)
}

/** The restaurant asks the drivers again, while nobody has taken the order. */
export async function resend(scope: Scope, id: string) {
  const row = await find(scope, id)
  if (row.isTakeaway || row.driverId || !waitingForDriver.includes(row.order.status as FoodState)) {
    throw ApiError.conflict('This order is not waiting for a delivery partner.', 'NOT_WAITING')
  }
  calls.resend(id, row.acceptedAt)
  void askPartners(id, { ...reach, skip: (other) => calls.hasGivenBack(id, other) })
  return get(scope, id)
}

/* ---------- System and admin ---------- */

/** Why the system cancels an order, a bulk one or any other. */
export const unansweredReasons = {
  bulk: 'The restaurant did not approve the bulk order in time.',
  usual: 'The restaurant did not answer in time.',
}

/** Cancels orders the restaurant never answered. Runs every minute in the worker. */
export async function cancelUnanswered() {
  const { unansweredMinutes } = await getSettings()
  // A bulk order can have its own time to answer.
  const rows = await db.$queryRaw<{ orderId: string; isBulk: boolean }[]>`
    SELECT f.order_id AS "orderId", b.approval_minutes IS NOT NULL AS "isBulk"
    FROM food_orders f
    JOIN orders o ON o.id = f.order_id
    LEFT JOIN food_bulk_orders b ON b.order_id = f.order_id
    WHERE o.status = 'created'
      AND f.created_at < ${new Date()}::timestamptz - make_interval(mins => COALESCE(b.approval_minutes, ${unansweredMinutes}::int))
    ORDER BY f.created_at
    LIMIT 100`
  let cancelled = 0
  for (const { orderId, isBulk } of rows) {
    try {
      const reason = isBulk ? unansweredReasons.bulk : unansweredReasons.usual
      await changeStatus({ viewer: 'system', where: {} }, orderId, { to: 'cancelled_by_admin', reason })
      cancelled++
    } catch (error) {
      // The restaurant or the customer was faster. Anything else is a real failure.
      if (!(error instanceof ApiError)) throw error
    }
  }
  return cancelled
}

export async function summary(): Promise<FoodSummary> {
  const module = 'food'
  const shown = { isDeleted: false }
  const [orders, live, delivered, cancelled, revenue, commission, restaurants, restaurantRequests, drivers, driverRequests, items, itemRequests, addons, customers] =
    await Promise.all([
      db.order.count({ where: { module } }),
      db.order.count({ where: { module, status: { notIn: finalStates } } }),
      db.order.count({ where: { module, status: 'delivered' } }),
      db.order.count({ where: { module, status: { in: cancelledStates } } }),
      db.order.aggregate({ where: { module, status: 'delivered' }, _sum: { totalPaise: true } }),
      db.foodOrder.aggregate({ where: { order: { status: 'delivered' } }, _sum: { commissionPaise: true } }),
      db.foodRestaurant.count({ where: { status: 'approved' } }),
      db.foodRestaurant.count({ where: { status: 'pending' } }),
      db.driver.count({ where: { status: 'approved' } }),
      db.driver.count({ where: { status: 'pending' } }),
      db.foodItem.count({ where: { ...shown, approvalStatus: 'approved' } }),
      db.foodItem.count({ where: { ...shown, approvalStatus: 'pending' } }),
      db.foodAddon.count({ where: { ...shown, approvalStatus: 'approved' } }),
      db.account.count({ where: { role: 'customer' } }),
    ])
  return {
    orders,
    live,
    delivered,
    cancelled,
    revenuePaise: Number(revenue._sum.totalPaise ?? 0),
    commissionPaise: commission._sum.commissionPaise ?? 0,
    restaurants,
    restaurantRequests,
    drivers,
    driverRequests,
    items,
    itemRequests,
    addons,
    customers,
  }
}
