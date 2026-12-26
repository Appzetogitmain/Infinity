import type { z } from 'zod'
import type { Bill } from '@contracts/grocery'
import {
  INSIGHT_ORDERS,
  LOW_STOCK,
  type InsightDay,
  type OwnedStoreDto,
  type RegisterStore,
  type StoreInsights,
  type StoreInsightsQuery,
  type storeOrdersSchema,
  type StoreProductInput,
  type StoreSummary,
} from '@contracts/grocery/partner'
import type { SellerProductDto } from '@contracts/grocery/products'
import { db } from '@/config/database'
import { Prisma, type GroceryStore } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import * as catalog from './catalog.service'
import { lockProduct, requirePacksOf, toProductDto, withPacks, writePacks } from './catalog.service'
import { finalStates } from './grocery.flow'
import * as orders from './orders.service'
import { closedReason } from './pricing'
import { changesOf, editOf, namedPacks, withEdit } from './product-approval'
import { lockPack, recordStock } from './stock.service'
import { ratingOf } from './stores.service'
import { dayRange } from './totals'

/** The seller's side of Grocery: everything here is limited to the stores of the partner who is signed in. */

const MAX_STORES = 20
const MAX_PRODUCTS = 2000

/* ---------- Stores ---------- */

const counted = { _count: { select: { products: true } } } satisfies Prisma.GroceryStoreInclude
type StoreRow = GroceryStore & { _count: { products: number } }

function toOwnedDto(row: StoreRow): OwnedStoreDto {
  const reason = row.isActive
    ? closedReason(row)
    : row.approvalStatus === 'rejected'
      ? `An admin did not approve this store: ${row.rejectionReason} Change the store's details to send it again.`
      : 'This store is waiting for an admin to switch it on.'
  return {
    id: row.id,
    name: row.name,
    storeType: row.storeType as OwnedStoreDto['storeType'],
    ownerName: row.ownerName,
    phone: row.phone,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    image: row.image,
    openTime: row.openTime,
    closeTime: row.closeTime,
    deliveryMinutes: row.deliveryMinutes,
    minOrderPaise: row.minOrderPaise,
    isActive: row.isActive,
    isAcceptingOrders: row.isAcceptingOrders,
    isOpen: !reason,
    closedReason: reason,
    commissionBps: row.commissionBps,
    rating: ratingOf(row),
    ratingCount: row.ratingCount,
    productCount: row._count.products,
    createdAt: row.createdAt.toISOString(),
  }
}

/** The store, only for its owner. Someone else's is "not found". */
export async function ownStore(ownerId: string, id: string) {
  const row = await db.groceryStore.findFirst({ where: { id, ownerId }, include: counted })
  if (!row) throw ApiError.notFound('Store')
  return row
}

export const listOwn = async (ownerId: string) =>
  (await db.groceryStore.findMany({ where: { ownerId }, include: counted, orderBy: { createdAt: 'asc' } })).map(toOwnedDto)

/** A new store is hidden and takes no orders until an admin approves it under "Seller Approvals". */
export async function register(ownerId: string, { location, ...input }: RegisterStore) {
  if ((await db.groceryStore.count({ where: { ownerId } })) >= MAX_STORES) {
    throw ApiError.conflict(`One login can have at most ${MAX_STORES} stores.`, 'TOO_MANY_STORES')
  }
  const data = { ...input, ...location, ownerId, isActive: false, isAcceptingOrders: false, approvalStatus: 'pending', requestedAt: new Date() }
  return toOwnedDto(await db.groceryStore.create({ data, include: counted }))
}

export async function updateOwn(ownerId: string, id: string, { location, ...input }: RegisterStore) {
  const [{ count }] = await db.$transaction([
    db.groceryStore.updateMany({ where: { id, ownerId }, data: { ...input, ...location } }),
    // A store that was rejected goes back to the admin with what was changed.
    db.groceryStore.updateMany({
      where: { id, ownerId, approvalStatus: 'rejected' },
      data: { approvalStatus: 'pending', rejectionReason: '', requestedAt: new Date() },
    }),
  ])
  if (!count) throw ApiError.notFound('Store')
  return toOwnedDto(await ownStore(ownerId, id))
}

/** Going online needs an active store. Going offline is always possible. */
export async function setAccepting(ownerId: string, id: string, isAcceptingOrders: boolean) {
  await ownStore(ownerId, id)
  const { count } = await db.groceryStore.updateMany({
    where: { id, ownerId, ...(isAcceptingOrders ? { isActive: true } : {}) },
    data: { isAcceptingOrders },
  })
  if (!count) {
    throw ApiError.conflict('Your store is waiting for approval. You can take orders once an admin approves it.', 'NOT_APPROVED')
  }
  return toOwnedDto(await ownStore(ownerId, id))
}

/* ---------- Catalogue ---------- */

/** The categories are shared by all stores and kept by the admin. */
export const categories = () => catalog.browseCategories()

type ProductRow = Prisma.GroceryProductGetPayload<{ include: typeof withPacks }>

/** With the seller's own waiting change in it, so the form shows what they typed last. */
function toSellerDto(row: ProductRow): SellerProductDto {
  const edit = editOf(row.pendingEdit)
  return {
    ...withEdit(toProductDto(row), edit),
    approvalStatus: row.approvalStatus as SellerProductDto['approvalStatus'],
    rejectionReason: row.rejectionReason || (edit?.rejectionReason ?? ''),
    edit: edit?.status ?? null,
  }
}

export const products = async (storeId: string) =>
  (await db.groceryProduct.findMany({ where: { storeId }, include: withPacks, orderBy: { name: 'asc' }, take: MAX_PRODUCTS })).map(toSellerDto)

async function ownProduct(storeId: string, id: string, client: Prisma.TransactionClient = db) {
  const row = await client.groceryProduct.findFirst({ where: { id, storeId }, include: withPacks })
  if (!row) throw ApiError.notFound('Product')
  return row
}

/** A product may stay in a category the admin has hidden since, but cannot be moved into one. */
async function requireCategory(id: string, now?: string) {
  const category = await db.groceryCategory.findUnique({ where: { id }, include: { parent: true } })
  const isShown = category?.isActive && category.parent?.isActive !== false
  if (!category || (!isShown && id !== now)) throw ApiError.validation({ categoryId: 'Choose a category.' })
}

/** Customers see it once an admin has approved it. */
export async function createProduct(storeId: string, { packs, ...input }: StoreProductInput) {
  await requireCategory(input.categoryId)
  if ((await db.groceryProduct.count({ where: { storeId } })) >= MAX_PRODUCTS) {
    throw ApiError.conflict(`A store can have at most ${MAX_PRODUCTS} products.`, 'TOO_MANY_PRODUCTS')
  }
  requirePacksOf(packs, new Set())
  const create = packs.map(({ label, pricePaise, mrpPaise, stock }, sortOrder) => ({ label, pricePaise, mrpPaise, stock, sortOrder }))
  const row = await db.groceryProduct.create({
    data: { ...input, storeId, approvalStatus: 'pending', requestedAt: new Date(), packs: { create } },
    include: withPacks,
  })
  return toSellerDto(row)
}

/**
 * An approved product stays on sale as it is: a new name, photo, category, price or pack size waits for an admin.
 * The stock and "available" work at once. A product that is not approved yet is simply changed, and waits again.
 */
export async function changeProduct(storeId: string, id: string, sellerId: string, { packs, ...input }: StoreProductInput) {
  await requireCategory(input.categoryId, (await ownProduct(storeId, id)).categoryId)
  const by = { reason: 'seller', actorId: sellerId } as const
  const row = await db.$transaction(async (tx) => {
    await lockProduct(tx, id)
    const old = await ownProduct(storeId, id, tx)
    const live = toProductDto(old)
    const edit = editOf(old.pendingEdit)
    requirePacksOf(packs, new Set([...live.packs, ...(edit?.changes.packs ?? [])].map((pack) => pack.id)))

    if (old.approvalStatus !== 'approved') {
      await tx.groceryProduct.update({
        where: { id },
        data: { ...input, approvalStatus: 'pending', rejectionReason: '', requestedAt: new Date() },
      })
      await writePacks(tx, id, packs, by)
      return ownProduct(storeId, id, tx)
    }

    const changes = changesOf(live, { ...input, packs: namedPacks(packs) })
    const next = Object.keys(changes).length ? { status: 'pending' as const, rejectionReason: '', changes } : null
    const isSame = JSON.stringify(next) === JSON.stringify(edit)
    await tx.groceryProduct.update({
      where: { id },
      data: { isAvailable: input.isAvailable, ...(isSame ? {} : { pendingEdit: next ?? Prisma.DbNull, requestedAt: next ? new Date() : null }) },
    })
    for (const { id: packId, stock } of packs) {
      const before = live.packs.find((pack) => pack.id === packId)
      if (!before || before.stock === stock) continue
      await tx.groceryPack.update({ where: { id: before.id }, data: { stock } })
      await recordStock(tx, { packId: before.id, before: before.stock, after: stock, ...by })
    }
    return ownProduct(storeId, id, tx)
  })
  return toSellerDto(row)
}

export async function setAvailable(storeId: string, id: string, isAvailable: boolean) {
  const { count } = await db.groceryProduct.updateMany({ where: { id, storeId }, data: { isAvailable } })
  if (!count) throw ApiError.notFound('Product')
  return toSellerDto(await ownProduct(storeId, id))
}

/** Sets how many of one pack are on the shelf. Null stops the counting. Answers with the whole product. */
export async function setStock(storeId: string, packId: string, sellerId: string, stock: number | null) {
  const row = await db.$transaction(async (tx) => {
    await lockPack(tx, packId)
    const pack = await tx.groceryPack.findFirst({ where: { id: packId, product: { storeId } } })
    if (!pack) return setWaitingStock(tx, storeId, packId, stock)
    await tx.groceryPack.update({ where: { id: packId }, data: { stock } })
    await recordStock(tx, { packId, before: pack.stock, after: stock, reason: 'seller', actorId: sellerId })
    return ownProduct(storeId, pack.productId, tx)
  })
  return toSellerDto(row)
}

/** The count of a pack size that still waits for an admin is kept in the waiting change. */
async function setWaitingStock(tx: Prisma.TransactionClient, storeId: string, packId: string, stock: number | null) {
  const found = await tx.groceryProduct.findFirst({
    where: { storeId, pendingEdit: { path: ['changes', 'packs'], array_contains: [{ id: packId }] } },
    select: { id: true },
  })
  if (!found) throw ApiError.notFound('Pack size')
  await lockProduct(tx, found.id)
  const edit = editOf((await ownProduct(storeId, found.id, tx)).pendingEdit)
  if (!edit?.changes.packs?.some((pack) => pack.id === packId)) throw ApiError.notFound('Pack size')
  const packs = edit.changes.packs.map((pack) => (pack.id === packId ? { ...pack, stock } : pack))
  await tx.groceryProduct.update({ where: { id: found.id }, data: { pendingEdit: { ...edit, changes: { ...edit.changes, packs } } } })
  return ownProduct(storeId, found.id, tx)
}

export async function removeProduct(storeId: string, id: string) {
  await ownProduct(storeId, id)
  return catalog.removeProduct(id)
}

/* ---------- Orders ---------- */

/** The store never sees the customer's delivery code: it has to ask for it at the door. */
export const storeScope = (storeId: string, actorId: string, where: Prisma.GroceryOrderWhereInput = {}): orders.Scope => ({
  viewer: 'store',
  where: { AND: [{ storeId }, orders.reachedStore, where] },
  actorId,
})

/** "past" is what is finished. Everything else is filtered the way the admin's list is. */
export function listOrders(storeId: string, actorId: string, { group, ...filters }: z.infer<typeof storeOrdersSchema>) {
  if (group === 'past') return orders.list(storeScope(storeId, actorId, { order: { status: { in: finalStates } } }), filters)
  return orders.list(storeScope(storeId, actorId), group ? { ...filters, group } : filters)
}

/* ---------- Home ---------- */

const DAY = 24 * 60 * 60_000
/** India is 5:30 ahead of UTC all year. */
const INDIA = 5.5 * 60 * 60_000

/** Midnight in India before `now`. */
export const startOfDayInIndia = (now: Date) => new Date(Math.floor((now.getTime() + INDIA) / DAY) * DAY - INDIA)

export async function summary(storeId: string, now = new Date()): Promise<StoreSummary> {
  const [today, waiting, inProgress, productCount, outOfStock, lowStock] = await Promise.all([
    db.groceryOrder.findMany({
      where: { storeId, ...orders.reachedStore, createdAt: { gte: startOfDayInIndia(now) } },
      select: { bill: true, order: { select: { status: true } } },
      take: 5000,
    }),
    db.groceryOrder.count({ where: { storeId, ...orders.reachedStore, order: { status: 'created' } } }),
    db.groceryOrder.count({ where: { storeId, order: { status: { notIn: ['created', ...finalStates] } } } }),
    db.groceryProduct.count({ where: { storeId } }),
    db.groceryProduct.count({ where: { storeId, packs: { some: { stock: 0 } } } }),
    db.groceryProduct.count({ where: { storeId, packs: { some: { stock: { gt: 0, lte: LOW_STOCK } } } } }),
  ])
  const delivered = today.filter(({ order }) => order.status === 'delivered')
  return {
    ordersToday: today.filter(({ order }) => !order.status.startsWith('cancelled')).length,
    deliveredToday: delivered.length,
    salesTodayPaise: delivered.reduce((sum, { bill }) => sum + (bill as Bill).itemsPaise, 0),
    waiting,
    inProgress,
    products: productCount,
    outOfStock,
    lowStock,
  }
}

/* ---------- Insights ---------- */

/** One order as the insights count it. */
export type CountedOrder = {
  createdAt: Date
  status: string
  itemsPaise: number
  totalPaise: number
  commissionPaise: number
  paymentMethod: string
  /** The delivery partner who took it. Empty when the store delivered it. */
  driverId?: string | null
  lines: { productId: string; name: string; quantity: number; pricePaise: number }[]
}

const TOP_PRODUCTS = 10
const UNSOLD_SHOWN = 50

/** The day in India a moment falls on, such as 2026-12-24. */
export const dayInIndia = (at: Date) => new Date(at.getTime() + INDIA).toISOString().slice(0, 10)

const noSums = () => ({ orders: 0, delivered: 0, cancelled: 0, salesPaise: 0, commissionPaise: 0, sharePaise: 0, cashPaise: 0 })

/** Money counts once the order is delivered: until then nothing was sold and no cash was taken. */
function addOrder(sums: ReturnType<typeof noSums>, order: CountedOrder) {
  if (order.status.startsWith('cancelled')) {
    sums.cancelled++
    return
  }
  sums.orders++
  if (order.status !== 'delivered') return
  sums.delivered++
  sums.salesPaise += order.itemsPaise
  sums.commissionPaise += order.commissionPaise
  sums.sharePaise += order.itemsPaise - order.commissionPaise
  // The cash is in the store's hands only when the store delivered the order itself.
  if (order.paymentMethod === 'cash' && !order.driverId) sums.cashPaise += order.totalPaise
}

/**
 * The numbers of one store for the days `from` to `to` in India. Nothing here reads the database, so it is
 * tested without one. Orders placed outside the days are not counted. `onSale` are the products customers can buy now.
 */
export function insightsOf(
  { from, to }: StoreInsightsQuery,
  orders: CountedOrder[],
  onSale: { id: string; name: string }[],
  isPartial = false
): StoreInsights {
  const days = new Map<string, InsightDay>()
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= Date.parse(`${to}T00:00:00Z`); at += DAY) {
    const day = new Date(at).toISOString().slice(0, 10)
    days.set(day, { day, ...noSums() })
  }
  const total = noSums()
  const sold = new Map<string, { productId: string; name: string; quantity: number; salesPaise: number; namedAt: number }>()

  for (const order of orders) {
    const day = days.get(dayInIndia(order.createdAt))
    if (!day) continue
    addOrder(day, order)
    addOrder(total, order)
    if (order.status !== 'delivered') continue
    for (const line of order.lines) {
      const row = sold.get(line.productId) ?? { productId: line.productId, name: line.name, quantity: 0, salesPaise: 0, namedAt: 0 }
      row.quantity += line.quantity
      row.salesPaise += line.quantity * line.pricePaise
      // A product that was renamed shows under the name it was last sold with.
      if (order.createdAt.getTime() >= row.namedAt) {
        row.name = line.name
        row.namedAt = order.createdAt.getTime()
      }
      sold.set(line.productId, row)
    }
  }

  const unsold = onSale.filter(({ id }) => !sold.has(id)).sort((a, b) => a.name.localeCompare(b.name))
  return {
    from,
    to,
    ...total,
    averageOrderPaise: total.delivered ? Math.round(total.salesPaise / total.delivered) : 0,
    days: [...days.values()],
    topProducts: [...sold.values()]
      .sort((a, b) => b.quantity - a.quantity || b.salesPaise - a.salesPaise || a.name.localeCompare(b.name))
      .slice(0, TOP_PRODUCTS)
      .map(({ productId, name, quantity, salesPaise }) => ({ productId, name, quantity, salesPaise })),
    unsold: unsold.slice(0, UNSOLD_SHOWN).map(({ id, name }) => ({ id, name })),
    unsoldCount: unsold.length,
    isPartial,
  }
}

/** Counted from the store's own orders, the newest first, so a very busy store loses its oldest days and is told so. */
export async function insights(storeId: string, range: StoreInsightsQuery): Promise<StoreInsights> {
  const [rows, onSale] = await Promise.all([
    db.groceryOrder.findMany({
      where: { storeId, ...orders.reachedStore, createdAt: dayRange(range) },
      select: {
        createdAt: true,
        bill: true,
        commissionPaise: true,
        paymentMethod: true,
        driverId: true,
        order: { select: { status: true } },
        items: { select: { productId: true, name: true, quantity: true, pricePaise: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: INSIGHT_ORDERS + 1,
    }),
    db.groceryProduct.findMany({ where: { storeId, isAvailable: true, approvalStatus: 'approved' }, select: { id: true, name: true } }),
  ])
  const counted = rows.slice(0, INSIGHT_ORDERS).map(({ bill, order, items, ...row }) => ({
    ...row,
    status: order.status,
    itemsPaise: (bill as Bill).itemsPaise,
    totalPaise: (bill as Bill).totalPaise,
    lines: items,
  }))
  return insightsOf(range, counted, onSale, rows.length > INSIGHT_ORDERS)
}
