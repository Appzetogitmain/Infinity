import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import { deliveryPayOf } from '@contracts/captain-pay'
import type {
  Address,
  Bill,
  Cart,
  ChangeGroceryStatus,
  GroceryOrderDto,
  GroceryState,
  GrocerySummary,
  listOrdersSchema,
  PlaceGroceryOrder,
  Quote,
  SoldLine,
} from '@contracts/grocery'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { riderCalls } from '@/core/dispatch/calls'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { readyDriver } from '@/core/partners-kyc/drivers'
import { postDelivery } from '@/core/payments/captain-wallet'
import { postEntry } from '@/core/payments/wallet'
import { getCaptainPay } from '@/core/settings/captain-pay'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getLimits } from './delivery.service'
import { applyCoupon, bestCashback, campaignPrices } from './marketing.service'
import {
  cancelledStates,
  finalStates,
  groceryFlow as flow,
  isCancelled,
  nextStates,
  releaseFlow,
  waitingForDriver,
  type Actor,
} from './grocery.flow'
import { askPartners, closeStore, closePartners, tellStore } from './push'
import { closedReason, computeBill, distanceKm, share } from './pricing'
import { getSettings } from './settings.service'
import { onShelf, radiusOf } from './stores.service'
import { assertPaymentChoice } from '@/core/settings/payment-modes'

const module = 'grocery'
const OTP_TRIES = 5
/** Rs 10 lakh. */
const MAX_ORDER_PAISE = 100_000_000
/** A delivery partner is offered orders from stores this near. */
const OFFER_KM = 10
/** An older position no longer says where the delivery partner is. */
const FRESH_LOCATION = 10 * 60_000

const calls = riderCalls()
/** Who a delivery request is pushed to: the same partners who would see it in the app. */
const reach = { radiusKm: OFFER_KM, maxAgeMs: FRESH_LOCATION }

const parts = {
  order: { include: { events: { orderBy: { createdAt: 'asc' } } } },
  store: true,
  items: { orderBy: { sortOrder: 'asc' } },
  review: true,
} satisfies Prisma.GroceryOrderInclude
type Row = Prisma.GroceryOrderGetPayload<{ include: typeof parts }>
type Driver = { name: string; phone: string; vehicleNumber: string }

/** When the store accepted it. */
const acceptedAt = (row: Row) => row.order.events.find((event) => event.toStatus === 'confirmed')?.createdAt ?? null

type Payment = { paymentMethod: string; paymentStatus: string }
/** An online order the customer still has to pay. Until then it can only be cancelled. */
const isUnpaid = ({ paymentMethod, paymentStatus }: Payment) => paymentMethod === 'online' && paymentStatus === 'due'
/** Leaves out online orders that were never paid: the store does not hear of them. */
export const reachedStore: Prisma.GroceryOrderWhereInput = {
  NOT: { paymentMethod: 'online', paymentStatus: { in: ['due', 'not_needed'] } },
}

function toDto(row: Row, viewer: Actor, driver: Driver | null): GroceryOrderDto {
  const status = row.order.status as GroceryState
  return {
    id: row.orderId,
    number: row.number,
    status,
    store: {
      id: row.storeId,
      name: row.store.name,
      address: [row.store.addressLine, row.store.area, row.store.city].filter(Boolean).join(', '),
      phone: row.store.phone,
    },
    customer: { name: row.customerName, phone: row.customerPhone },
    address: row.address as Address,
    distanceKm: row.distanceKm,
    lines: row.items.map(({ productId, packId, name, packLabel, pricePaise, quantity }) => ({
      productId,
      packId,
      name,
      packLabel,
      pricePaise,
      quantity,
    })),
    bill: row.bill as Bill,
    note: row.note,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    deliveryOtp: viewer === 'customer' && !finalStates.includes(status) ? row.deliveryOtp : null,
    review: row.review && !row.review.isHidden ? { rating: row.review.rating, comment: row.review.comment } : null,
    driver,
    riderPayPaise: viewer === 'admin' || viewer === 'driver' ? row.riderPayPaise : null,
    storeLocation: { latitude: row.store.latitude, longitude: row.store.longitude },
    askedAt: calls.askedAt(row.orderId, acceptedAt(row))?.toISOString() ?? null,
    next: nextStates(viewer, status, !!row.driverId).filter((to) => !isUnpaid(row) || isCancelled(to)),
    events: row.order.events.map((event) => ({
      status: event.toStatus,
      reason: event.reason,
      at: event.createdAt.toISOString(),
    })),
    createdAt: row.createdAt.toISOString(),
  }
}

async function toDtos(rows: Row[], viewer: Actor) {
  const ids = [...new Set(rows.flatMap((row) => row.driverId ?? []))]
  const drivers = ids.length
    ? await db.driver.findMany({ where: { accountId: { in: ids } }, include: { account: true } })
    : []
  const byId = new Map(
    drivers.map((d) => [d.accountId, { name: d.account.name, phone: d.account.phone, vehicleNumber: d.vehicleNumber }])
  )
  return rows.map((row) => toDto(row, viewer, (row.driverId && byId.get(row.driverId)) || null))
}

/** Limits every read and change to the orders of the person asking. */
export type Scope = { viewer: Actor; where: Prisma.GroceryOrderWhereInput; actorId?: string }
export const customerScope = (id: string): Scope => ({ viewer: 'customer', where: { order: { customerId: id } }, actorId: id })
export const driverScope = (id: string): Scope => ({ viewer: 'driver', where: { driverId: id }, actorId: id })
export const adminScope = (id: string): Scope => ({ viewer: 'admin', where: {}, actorId: id })

async function find({ where }: Scope, orderId: string) {
  const row = await db.groceryOrder.findFirst({ where: { AND: [where, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Order')
  return row
}

export const get = async (scope: Scope, id: string) => (await toDtos([await find(scope, id)], scope.viewer))[0]!

export async function list({ viewer, where }: Scope, { status, group, limit }: z.infer<typeof listOrdersSchema>) {
  const rows = await db.groceryOrder.findMany({
    where: {
      AND: [where, status ? { order: { status } } : {}, group ? { order: { status: { notIn: finalStates } } } : {}],
    },
    include: parts,
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return toDtos(rows, viewer)
}

/** One page of orders, the newest first, and how many there are in all. */
export async function listPage({ viewer, where }: Scope, page: number, limit: number) {
  const [rows, total] = await Promise.all([
    db.groceryOrder.findMany({
      where,
      include: parts,
      orderBy: [{ createdAt: 'desc' }, { orderId: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.groceryOrder.count({ where }),
  ])
  return { orders: await toDtos(rows, viewer), total }
}

/* ---------- Pricing and placing ---------- */

/** Everything the customer sees before "Place order", and exactly what the order is made from. */
export async function priceCart(cart: Cart, customerId?: string) {
  const [settings, store, packs, special] = await Promise.all([
    getSettings(),
    db.groceryStore.findFirst({ where: { id: cart.storeId, isActive: true } }),
    db.groceryPack.findMany({
      where: { id: { in: cart.lines.map((l) => l.packId) }, product: { storeId: cart.storeId, ...onShelf } },
      include: { product: true },
    }),
    campaignPrices(cart.lines.map((l) => l.packId)),
  ])
  if (!store) throw ApiError.notFound('Store')
  const byId = new Map(packs.map((pack) => [pack.id, pack]))

  let savedPaise = 0
  const lines: SoldLine[] = cart.lines.map(({ packId, quantity }) => {
    const pack = byId.get(packId)
    if (!pack) throw ApiError.conflict('A product in your cart is no longer sold.', 'ITEM_UNAVAILABLE')
    const name = `${pack.product.name} (${pack.label})`
    if (quantity > settings.maxQuantityPerItem) {
      throw new ApiError(400, `You can order at most ${settings.maxQuantityPerItem} of "${name}".`, 'MAX_QUANTITY')
    }
    if (pack.stock !== null && quantity > pack.stock) {
      const left = pack.stock ? `Only ${pack.stock} of "${name}" left.` : `"${name}" is out of stock.`
      throw ApiError.conflict(left, 'OUT_OF_STOCK')
    }
    // A running campaign sells the pack for less. The normal price then counts as its MRP when it has none.
    const pricePaise = Math.min(pack.pricePaise, special.get(packId) ?? pack.pricePaise)
    const mrpPaise = pack.mrpPaise || pack.pricePaise
    if (mrpPaise > pricePaise) savedPaise += (mrpPaise - pricePaise) * quantity
    return { productId: pack.productId, packId, name: pack.product.name, packLabel: pack.label, pricePaise, quantity }
  })
  const itemsPaise = lines.reduce((sum, line) => sum + line.pricePaise * line.quantity, 0)
  if (itemsPaise > MAX_ORDER_PAISE) throw new ApiError(400, 'This order is too large. Please order less.', 'ORDER_TOO_LARGE')

  const km = distanceKm(store, cart.location)
  const radius = radiusOf(store, settings.maxRadiusKm)
  const tooSmall = itemsPaise < store.minOrderPaise
  const extras = { discountPaise: 0, couponCode: '', cashbackPaise: 0, cashbackOfferId: '' }
  let coupon: Quote['coupon'] = null
  if (customerId) {
    const buyer = { customerId, storeId: store.id, itemsPaise }
    if (cart.couponCode) {
      const { discountPaise, message } = await applyCoupon(db, cart.couponCode, buyer)
      coupon = { code: cart.couponCode, isApplied: discountPaise > 0, message }
      if (discountPaise) Object.assign(extras, { discountPaise, couponCode: cart.couponCode })
    }
    Object.assign(extras, await bestCashback(db, buyer))
  }
  const quote: Quote = {
    lines,
    bill: computeBill(settings, itemsPaise, savedPaise, km, extras),
    coupon,
    distanceKm: km,
    problem:
      closedReason(store) ||
      (km > radius ? `This store delivers up to ${radius} km. This address is ${km} km away.` : '') ||
      (tooSmall ? `The minimum order here is Rs ${store.minOrderPaise / 100}.` : ''),
  }
  return { quote, settings, store, itemsPaise }
}

/** No 0/O or 1/I, so the number can be read out on the phone. */
const letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newNumber = () => `G${Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join('')}`

export async function place(customer: Account, input: PlaceGroceryOrder, idempotencyKey: string) {
  // A repeat gets the first order back, even when the stock or the prices changed in between.
  const earlier = await db.order.findUnique({
    where: { customerId_idempotencyKey: { customerId: customer.id, idempotencyKey } },
    include: { grocery: true },
  })
  if (earlier) {
    if (earlier.grocery?.storeId !== input.storeId) {
      throw ApiError.conflict('This request key was already used for a different order.', 'IDEMPOTENCY_MISMATCH')
    }
    return get(customerScope(customer.id), earlier.id)
  }

  await assertPaymentChoice(input.paymentMethod)
  const isCash = input.paymentMethod === 'cash'
  if (isCash && (await db.groceryCashBlock.findUnique({ where: { customerId: customer.id } }))) {
    throw ApiError.conflict('Cash on delivery is not available on this account. Please contact support.', 'CASH_BLOCKED')
  }
  const { quote, settings, store, itemsPaise } = await priceCart({ ...input, location: input.address.location }, customer.id)
  if (quote.coupon && !quote.coupon.isApplied) throw ApiError.conflict(quote.coupon.message, 'COUPON_NOT_VALID')
  if (quote.problem) throw ApiError.conflict(quote.problem, 'CANNOT_DELIVER')
  const { totalPaise } = quote.bill
  if (totalPaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('Prices changed since you opened your cart. Please check the new total.', 'PRICE_CHANGED')
  }
  if (isCash && settings.cashLimitPaise && totalPaise > settings.cashLimitPaise) {
    throw ApiError.conflict(`Cash on delivery is available up to Rs ${settings.cashLimitPaise / 100}.`, 'CASH_LIMIT')
  }
  // The one rule of Global > Captain Commission, once it is saved. Until then, Grocery's own amount.
  const { delivery } = await getCaptainPay()
  const riderPayPaise = delivery ? deliveryPayOf(delivery, quote.distanceKm, itemsPaise) : (await getLimits()).riderPayPaise

  const { id } = await createOrder({
    module,
    flow,
    customerId: customer.id,
    totalPaise,
    idempotencyKey,
    alsoSave: async (tx, order) => {
      // Takes the stock only if enough is left, so two orders cannot both get the last one.
      for (const line of quote.lines) {
        const { count } = await tx.groceryPack.updateMany({
          where: { id: line.packId, OR: [{ stock: null }, { stock: { gte: line.quantity } }] },
          data: { stock: { decrement: line.quantity } },
        })
        if (!count) throw ApiError.conflict(`"${line.name}" just went out of stock.`, 'OUT_OF_STOCK')
      }
      const { couponCode, cashbackOfferId } = quote.bill
      if (couponCode || cashbackOfferId) {
        // Two orders of one customer wait for each other, so a limit per customer cannot be passed twice.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`grocery_offer|${customer.id}`}))`
        const buyer = { customerId: customer.id, storeId: store.id, itemsPaise, without: order.id }
        if (couponCode) {
          const again = await applyCoupon(tx, couponCode, buyer)
          if (!again.discountPaise) throw ApiError.conflict(again.message, 'COUPON_NOT_VALID')
          const { count } = await tx.groceryCoupon.updateMany({
            where: { code: couponCode, OR: [{ usageLimit: null }, { usageLimit: { gt: tx.groceryCoupon.fields.usedCount } }] },
            data: { usedCount: { increment: 1 } },
          })
          if (!count) throw ApiError.conflict('This coupon has reached its usage limit.', 'COUPON_NOT_VALID')
        }
        if (cashbackOfferId && (await bestCashback(tx, buyer)).cashbackPaise !== quote.bill.cashbackPaise) {
          throw ApiError.conflict('Offers changed since you opened your cart. Please check again.', 'PRICE_CHANGED')
        }
      }
      await tx.groceryOrder.create({
        data: {
          orderId: order.id,
          number: newNumber(),
          storeId: store.id,
          customerName: input.customerName,
          customerPhone: customer.phone,
          address: input.address,
          distanceKm: quote.distanceKm,
          note: input.note,
          bill: quote.bill,
          paymentMethod: input.paymentMethod,
          paymentStatus: 'due',
          deliveryOtp: String(randomInt(10_000)).padStart(4, '0'),
          commissionPaise: share(itemsPaise, store.commissionBps),
          riderPayPaise,
          items: { create: quote.lines.map((line, sortOrder) => ({ ...line, sortOrder })) },
        },
      })
    },
  })
  // An online order waits for the payment. See onPaid.
  if (isCash) void tellStore(id)
  return get(customerScope(customer.id), id)
}

/* ---------- Paying online ---------- */

/** What core/payments asks before it starts a payment. */
export async function amountDue(tx: Prisma.TransactionClient, orderId: string) {
  const row = await tx.groceryOrder.findUnique({ where: { orderId }, include: { order: true } })
  if (!row || !isUnpaid(row)) throw ApiError.conflict('There is nothing to pay for this order.', 'NOTHING_TO_PAY')
  return Number(row.order.totalPaise)
}

/** False when the order was paid already or cancelled in the meantime: the money then goes to the customer's balance. */
export async function onPaid(tx: Prisma.TransactionClient, orderId: string, amountPaise: number) {
  const { count } = await tx.groceryOrder.updateMany({
    where: { orderId, paymentMethod: 'online', paymentStatus: 'due', order: { totalPaise: amountPaise } },
    data: { paymentStatus: 'paid' },
  })
  // ponytail: a second later, when the payment is saved. If the server stops in that second the store only sees it in its list.
  if (count) setTimeout(() => void tellStore(orderId), 1000)
  return count > 0
}

/* ---------- Changing ---------- */

/** Counts wrong codes. After five the order can only be cancelled, so nobody can try all 10,000. */
async function checkDeliveryCode(row: Row, otp?: string) {
  if (!otp) throw ApiError.validation({ otp: "Enter the customer's 4-digit code." })
  const counted = await db.groceryOrder.update({ where: { orderId: row.orderId }, data: { otpAttempts: { increment: 1 } } })
  if (counted.otpAttempts > OTP_TRIES) throw new ApiError(429, 'Too many wrong codes for this order.', 'OTP_LOCKED')
  if (otp !== row.deliveryOtp) {
    throw new ApiError(400, 'This code is wrong. Ask the customer for the code in their app.', 'OTP_WRONG')
  }
}

export async function changeStatus(scope: Scope, id: string, { to, reason, otp }: ChangeGroceryStatus) {
  const row = await find(scope, id)
  if (!nextStates(scope.viewer, row.order.status as GroceryState, !!row.driverId).includes(to)) {
    throw ApiError.conflict('This change is no longer possible.', 'NOT_ALLOWED')
  }
  if (to === 'delivered') await checkDeliveryCode(row, otp)

  await changeOrderStatus({
    module,
    flow,
    id,
    to,
    actorId: scope.actorId,
    reason,
    alsoSave: async (tx, order) => {
      const { driverId, ...payment } = await lockOrder(tx, id)
      if (scope.viewer === 'driver' && driverId !== scope.actorId) {
        throw ApiError.conflict('This order is no longer yours.', 'NOT_ALLOWED')
      }
      // Checked again on the status the change really starts from, and on who has the order now.
      if (!nextStates(scope.viewer, order.status as GroceryState, !!driverId).includes(to)) {
        throw ApiError.conflict('This change is no longer possible.', 'NOT_ALLOWED')
      }
      if (isUnpaid(payment) && !isCancelled(to)) throw ApiError.conflict('The customer has not paid this order yet.', 'NOT_PAID')
      const { couponCode, cashbackPaise } = row.bill as Partial<Bill>
      if (to === 'delivered') {
        const done = await tx.groceryOrder.update({ where: { orderId: id }, data: { paymentStatus: 'paid' } })
        if (driverId) {
          const cashPaise = done.paymentMethod === 'cash' ? Number(order.totalPaise) : 0
          await postDelivery(tx, { driverId, orderId: id, payPaise: done.riderPayPaise, cashPaise })
        }
        if (cashbackPaise) {
          await postEntry(tx, {
            accountId: order.customerId,
            amountPaise: cashbackPaise,
            kind: 'cashback',
            reference: `grocery-cashback:${id}`,
          })
        }
      }
      if (isCancelled(to)) {
        const isPaid = payment.paymentStatus === 'paid'
        await tx.groceryOrder.update({ where: { orderId: id }, data: { paymentStatus: isPaid ? 'refunded' : 'not_needed' } })
        if (isPaid) {
          await postEntry(tx, {
            accountId: order.customerId,
            amountPaise: Number(order.totalPaise),
            kind: 'refund',
            reference: `grocery-refund:${id}`,
          })
        }
        // The coupon can be used again.
        if (couponCode) {
          await tx.groceryCoupon.updateMany({ where: { code: couponCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } })
        }
        // Back on the shelf. A pack that is not counted, or was removed, is left alone.
        for (const line of row.items) {
          await tx.groceryPack.updateMany({
            where: { id: line.packId, stock: { not: null } },
            data: { stock: { increment: line.quantity } },
          })
        }
      }
    },
  })
  const from = row.order.status as GroceryState
  if (from === 'created') void closeStore(id)
  if (from === 'created' && to === 'confirmed') void askPartners(id, reach)
  if (isCancelled(to) && !row.driverId && waitingForDriver.includes(from)) void closePartners(id, reach)
  return get(scope, id)
}

/**
 * Locks the grocery order until the transaction ends and says who has it and how it is paid. So a delivery partner
 * cannot take or give back an order while it is being moved, and a payment cannot arrive in between.
 */
async function lockOrder(tx: Prisma.TransactionClient, orderId: string) {
  const [row] = await tx.$queryRaw<({ driverId: string | null } & Payment)[]>`
    SELECT driver_id AS "driverId", payment_method AS "paymentMethod", payment_status AS "paymentStatus" FROM grocery_orders WHERE order_id = ${orderId}::uuid FOR UPDATE`
  return row ?? { driverId: null, paymentMethod: '', paymentStatus: '' }
}

/* ---------- Delivery partners ---------- */

/** What this delivery partner holds and has not finished. One at a time. */
const unfinished = (accountId: string): Prisma.GroceryOrderWhereInput => ({
  driverId: accountId,
  order: { status: { notIn: finalStates } },
})

/** Someone who does not hold the order does not need the customer's number, and can change nothing. */
const notHeld = (order: GroceryOrderDto): GroceryOrderDto => ({
  ...order,
  customer: { ...order.customer, phone: '' },
  next: [],
})

/** Accepted orders near the partner that nobody has taken, nearest first. None while the partner holds one. */
export async function offers(accountId: string) {
  const { latitude, longitude, locatedAt } = await readyDriver(accountId, 'grocery')
  if (latitude === null || longitude === null || !locatedAt || Date.now() - locatedAt.getTime() > FRESH_LOCATION) {
    throw ApiError.conflict('Turn on location to see orders near you.', 'LOCATION_NEEDED')
  }
  if (await db.groceryOrder.count({ where: unfinished(accountId) })) return []
  const rows = await db.groceryOrder.findMany({
    where: { driverId: null, order: { status: { in: waitingForDriver } } },
    include: parts,
    orderBy: { createdAt: 'asc' },
    take: 500,
  })
  const near = rows
    .filter((row) => !calls.hasGivenBack(row.orderId, accountId))
    .map((row) => ({ row, km: distanceKm(row.store, { latitude, longitude }) }))
    .filter(({ km }) => km <= OFFER_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, 20)
  return (await toDtos(near.map(({ row }) => row), 'driver')).map(notHeld)
}

/** Only one delivery partner gets the order, even when several tap at the same moment. */
export async function accept(accountId: string, id: string) {
  await readyDriver(accountId, 'grocery')
  const taken = () => ApiError.conflict('This order is no longer available.', 'ORDER_TAKEN')
  await db.$transaction(async (tx) => {
    // Two accepts by one partner wait for each other, so they cannot end up holding two orders.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`grocery_driver|${accountId}`}))`
    if (await tx.groceryOrder.count({ where: { ...unfinished(accountId), orderId: { not: id } } })) {
      throw ApiError.conflict('Finish the order you have before you take another.', 'HAS_ORDER')
    }
    if ((await lockOrder(tx, id)).driverId) throw taken()
    // Read after the lock, so a move the store made in the meantime is seen.
    if (!(await tx.order.count({ where: { id, module, status: { in: waitingForDriver } } }))) throw taken()
    await tx.groceryOrder.update({ where: { orderId: id }, data: { driverId: accountId } })
  })
  void closePartners(id, reach, accountId)
  return get(driverScope(accountId), id)
}

/** The partner gives the order back before taking it from the store. It waits for another partner again. */
export async function release(accountId: string, id: string, reason: string) {
  const row = await find(driverScope(accountId), id)
  const cannot = () => ApiError.conflict('You can give an order back only before you pick it up.', 'CANNOT_RELEASE')
  const letGo = async (tx: Prisma.TransactionClient) => {
    const { count } = await tx.groceryOrder.updateMany({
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
      // First, so that a move by the same partner waits. Then the status is read.
      await letGo(tx)
      const { status } = await tx.order.findUniqueOrThrow({ where: { id }, select: { status: true } })
      if (!waitingForDriver.includes(status as GroceryState)) throw cannot()
    })
  }
  calls.giveBack(id, accountId)
  void askPartners(id, { ...reach, skip: (other) => calls.hasGivenBack(id, other) })
  logger.info({ orderId: id, accountId, reason }, 'A delivery partner gave an order back')
  return notHeld((await toDtos([await find({ viewer: 'driver', where: {} }, id)], 'driver'))[0]!)
}

/** The store asks the delivery partners again, while nobody has taken the order. */
export async function resend(scope: Scope, id: string) {
  const row = await find(scope, id)
  if (row.driverId || !waitingForDriver.includes(row.order.status as GroceryState)) {
    throw ApiError.conflict('This order is not waiting for a delivery partner.', 'NOT_WAITING')
  }
  calls.resend(id, acceptedAt(row))
  void askPartners(id, { ...reach, skip: (other) => calls.hasGivenBack(id, other) })
  return get(scope, id)
}

/** Cancels orders nobody accepted or paid. The time of an online order starts again when it is paid. Runs every minute in the worker. */
export async function cancelUnanswered() {
  const { unansweredMinutes } = await getSettings()
  const since = new Date(Date.now() - unansweredMinutes * 60_000)
  const rows = await db.groceryOrder.findMany({
    where: { order: { status: 'created', payments: { none: { paidAt: { gte: since } } } }, createdAt: { lt: since } },
    select: { orderId: true, paymentMethod: true, paymentStatus: true },
    take: 100,
  })
  let cancelled = 0
  for (const { orderId, ...payment } of rows) {
    try {
      const reason = isUnpaid(payment) ? 'It was not paid in time.' : 'The store did not answer in time.'
      await changeStatus({ viewer: 'system', where: {} }, orderId, { to: 'cancelled_by_admin', reason })
      cancelled++
    } catch (error) {
      // Someone else was faster. Anything else is a real failure.
      if (!(error instanceof ApiError)) throw error
    }
  }
  return cancelled
}

export async function summary(): Promise<GrocerySummary> {
  const [orders, live, delivered, cancelled, revenue, commission, stores, products, outOfStock, customers] = await Promise.all([
    db.order.count({ where: { module } }),
    db.order.count({ where: { module, status: { notIn: finalStates } } }),
    db.order.count({ where: { module, status: 'delivered' } }),
    db.order.count({ where: { module, status: { in: cancelledStates } } }),
    db.order.aggregate({ where: { module, status: 'delivered' }, _sum: { totalPaise: true } }),
    db.groceryOrder.aggregate({ where: { order: { status: 'delivered' } }, _sum: { commissionPaise: true } }),
    db.groceryStore.count({ where: { isActive: true } }),
    db.groceryProduct.count(),
    db.groceryPack.count({ where: { stock: 0 } }),
    db.order.groupBy({ by: ['customerId'], where: { module } }),
  ])
  return {
    orders,
    live,
    delivered,
    cancelled,
    revenuePaise: Number(revenue._sum.totalPaise ?? 0),
    commissionPaise: commission._sum.commissionPaise ?? 0,
    stores,
    products,
    outOfStock,
    customers: customers.length,
  }
}
