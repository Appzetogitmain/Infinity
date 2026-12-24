import { randomInt } from 'node:crypto'
import type { z } from 'zod'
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
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { cancelledStates, finalStates, groceryFlow as flow, isCancelled, nextStates, type Actor } from './grocery.flow'
import { closedReason, computeBill, distanceKm, share } from './pricing'
import { getSettings } from './settings.service'
import { onShelf, radiusOf } from './stores.service'

const module = 'grocery'
const OTP_TRIES = 5
/** Rs 10 lakh. */
const MAX_ORDER_PAISE = 100_000_000

const parts = {
  order: { include: { events: { orderBy: { createdAt: 'asc' } } } },
  store: true,
  items: { orderBy: { sortOrder: 'asc' } },
  review: true,
} satisfies Prisma.GroceryOrderInclude
type Row = Prisma.GroceryOrderGetPayload<{ include: typeof parts }>

function toDto(row: Row, viewer: Actor): GroceryOrderDto {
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
    next: nextStates(viewer, status),
    events: row.order.events.map((event) => ({
      status: event.toStatus,
      reason: event.reason,
      at: event.createdAt.toISOString(),
    })),
    createdAt: row.createdAt.toISOString(),
  }
}

/** Limits every read and change to the orders of the person asking. */
export type Scope = { viewer: Actor; where: Prisma.GroceryOrderWhereInput; actorId?: string }
export const customerScope = (id: string): Scope => ({ viewer: 'customer', where: { order: { customerId: id } }, actorId: id })
export const adminScope = (id: string): Scope => ({ viewer: 'admin', where: {}, actorId: id })

async function find({ where }: Scope, orderId: string) {
  const row = await db.groceryOrder.findFirst({ where: { AND: [where, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Order')
  return row
}

export const get = async (scope: Scope, id: string) => toDto(await find(scope, id), scope.viewer)

export async function list({ viewer, where }: Scope, { status, group, limit }: z.infer<typeof listOrdersSchema>) {
  const rows = await db.groceryOrder.findMany({
    where: {
      AND: [where, status ? { order: { status } } : {}, group ? { order: { status: { notIn: finalStates } } } : {}],
    },
    include: parts,
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return rows.map((row) => toDto(row, viewer))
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
  return { orders: rows.map((row) => toDto(row, viewer)), total }
}

/* ---------- Pricing and placing ---------- */

/** Everything the customer sees before "Place order", and exactly what the order is made from. */
export async function priceCart(cart: Cart) {
  const [settings, store, packs] = await Promise.all([
    getSettings(),
    db.groceryStore.findFirst({ where: { id: cart.storeId, isActive: true } }),
    db.groceryPack.findMany({
      where: { id: { in: cart.lines.map((l) => l.packId) }, product: { storeId: cart.storeId, ...onShelf } },
      include: { product: true },
    }),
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
    if (pack.mrpPaise > pack.pricePaise) savedPaise += (pack.mrpPaise - pack.pricePaise) * quantity
    return { productId: pack.productId, packId, name: pack.product.name, packLabel: pack.label, pricePaise: pack.pricePaise, quantity }
  })
  const itemsPaise = lines.reduce((sum, line) => sum + line.pricePaise * line.quantity, 0)
  if (itemsPaise > MAX_ORDER_PAISE) throw new ApiError(400, 'This order is too large. Please order less.', 'ORDER_TOO_LARGE')

  const km = distanceKm(store, cart.location)
  const radius = radiusOf(store, settings.maxRadiusKm)
  const tooSmall = itemsPaise < store.minOrderPaise
  const quote: Quote = {
    lines,
    bill: computeBill(settings, itemsPaise, savedPaise, km),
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

  // Cash is the only way to pay, so a customer an admin blocked from it cannot order.
  if (await db.groceryCashBlock.findUnique({ where: { customerId: customer.id } })) {
    throw ApiError.conflict('Cash on delivery is not available on this account. Please contact support.', 'CASH_BLOCKED')
  }
  const { quote, settings, store, itemsPaise } = await priceCart({ ...input, location: input.address.location })
  if (quote.problem) throw ApiError.conflict(quote.problem, 'CANNOT_DELIVER')
  const { totalPaise } = quote.bill
  if (totalPaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('Prices changed since you opened your cart. Please check the new total.', 'PRICE_CHANGED')
  }
  if (settings.cashLimitPaise && totalPaise > settings.cashLimitPaise) {
    throw ApiError.conflict(`Cash on delivery is available up to Rs ${settings.cashLimitPaise / 100}.`, 'CASH_LIMIT')
  }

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
          items: { create: quote.lines.map((line, sortOrder) => ({ ...line, sortOrder })) },
        },
      })
    },
  })
  return get(customerScope(customer.id), id)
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
  if (!nextStates(scope.viewer, row.order.status as GroceryState).includes(to)) {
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
      // Checked again on the status the change really starts from.
      if (!nextStates(scope.viewer, order.status as GroceryState).includes(to)) {
        throw ApiError.conflict('This change is no longer possible.', 'NOT_ALLOWED')
      }
      if (to === 'delivered') await tx.groceryOrder.update({ where: { orderId: id }, data: { paymentStatus: 'paid' } })
      if (isCancelled(to)) {
        await tx.groceryOrder.update({ where: { orderId: id }, data: { paymentStatus: 'not_needed' } })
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
  return get(scope, id)
}

/** Cancels orders nobody accepted. Runs every minute in the worker. */
export async function cancelUnanswered() {
  const { unansweredMinutes } = await getSettings()
  const rows = await db.groceryOrder.findMany({
    where: { order: { status: 'created' }, createdAt: { lt: new Date(Date.now() - unansweredMinutes * 60_000) } },
    select: { orderId: true },
    take: 100,
  })
  let cancelled = 0
  for (const { orderId } of rows) {
    try {
      const reason = 'The store did not answer in time.'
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
