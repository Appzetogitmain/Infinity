import type { z } from 'zod'
import type { Bill } from '@contracts/grocery'
import {
  LOW_STOCK,
  type OwnedStoreDto,
  type RegisterStore,
  type storeOrdersSchema,
  type StoreProductInput,
  type StoreSummary,
} from '@contracts/grocery/partner'
import { db } from '@/config/database'
import type { GroceryStore, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { browseCategories, listProducts, toProductDto, withPacks } from './catalog.service'
import { finalStates } from './grocery.flow'
import * as orders from './orders.service'
import { closedReason } from './pricing'

/** The seller's side of Grocery: everything here is limited to the stores of the partner who is signed in. */

const MAX_STORES = 20
const MAX_PRODUCTS = 2000

/* ---------- Stores ---------- */

const counted = { _count: { select: { products: true } } } satisfies Prisma.GroceryStoreInclude
type StoreRow = GroceryStore & { _count: { products: number } }

function toOwnedDto(row: StoreRow): OwnedStoreDto {
  const reason = row.isActive ? closedReason(row) : 'This store is waiting for an admin to switch it on.'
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
    rating: row.ratingCount ? Math.round((row.ratingSum / row.ratingCount) * 10) / 10 : 0,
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

/** A new store is hidden and takes no orders until an admin switches it on under "All Sellers". */
export async function register(ownerId: string, { location, ...input }: RegisterStore) {
  if ((await db.groceryStore.count({ where: { ownerId } })) >= MAX_STORES) {
    throw ApiError.conflict(`One login can have at most ${MAX_STORES} stores.`, 'TOO_MANY_STORES')
  }
  const data = { ...input, ...location, ownerId, isActive: false, isAcceptingOrders: false }
  return toOwnedDto(await db.groceryStore.create({ data, include: counted }))
}

export async function updateOwn(ownerId: string, id: string, { location, ...input }: RegisterStore) {
  const { count } = await db.groceryStore.updateMany({ where: { id, ownerId }, data: { ...input, ...location } })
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
    throw ApiError.conflict('Your store is waiting for approval. You can take orders once an admin switches it on.', 'NOT_APPROVED')
  }
  return toOwnedDto(await ownStore(ownerId, id))
}

/* ---------- Catalogue ---------- */

/** The categories are shared by all stores and kept by the admin. */
export const categories = () => browseCategories()

export const products = (storeId: string) => listProducts(storeId)

async function ownProduct(storeId: string, id: string) {
  const row = await db.groceryProduct.findFirst({ where: { id, storeId }, include: withPacks })
  if (!row) throw ApiError.notFound('Product')
  return row
}

/** Packs that keep their id keep their place in carts. Those left out are removed. */
export async function saveProduct(storeId: string, id: string | null, { packs, ...input }: StoreProductInput) {
  const [category, old, count] = await Promise.all([
    db.groceryCategory.findUnique({ where: { id: input.categoryId }, include: { parent: true } }),
    id ? ownProduct(storeId, id) : null,
    id ? 0 : db.groceryProduct.count({ where: { storeId } }),
  ])
  // A product may stay in a category the admin has hidden since, but cannot be moved into one.
  const isShown = category?.isActive && category.parent?.isActive !== false
  if (!category || (!isShown && category.id !== old?.categoryId)) throw ApiError.validation({ categoryId: 'Choose a category.' })
  if (count >= MAX_PRODUCTS) throw ApiError.conflict(`A store can have at most ${MAX_PRODUCTS} products.`, 'TOO_MANY_PRODUCTS')
  const own = new Set(old?.packs.map((pack) => pack.id))
  if (packs.some((pack) => pack.id && !own.has(pack.id))) throw ApiError.validation({ packs: 'A pack size is not of this product.' })

  const rows = packs.map((pack, sortOrder) => ({ ...pack, sortOrder }))
  const fields = ({ label, pricePaise, mrpPaise, stock, sortOrder }: (typeof rows)[number]) =>
    ({ label, pricePaise, mrpPaise, stock, sortOrder })
  const fresh = rows.filter((pack) => !pack.id).map(fields)
  const row = old
    ? await db.groceryProduct.update({
        where: { id: old.id },
        data: {
          ...input,
          packs: {
            deleteMany: { id: { notIn: rows.flatMap((pack) => pack.id ?? []) } },
            update: rows.flatMap((pack) => (pack.id ? [{ where: { id: pack.id }, data: fields(pack) }] : [])),
            create: fresh,
          },
        },
        include: withPacks,
      })
    : await db.groceryProduct.create({ data: { ...input, storeId, packs: { create: fresh } }, include: withPacks })
  return toProductDto(row)
}

export async function setAvailable(storeId: string, id: string, isAvailable: boolean) {
  const { count } = await db.groceryProduct.updateMany({ where: { id, storeId }, data: { isAvailable } })
  if (!count) throw ApiError.notFound('Product')
  return toProductDto(await ownProduct(storeId, id))
}

/** Sets how many of one pack are on the shelf. Null stops the counting. Answers with the whole product. */
export async function setStock(storeId: string, packId: string, stock: number | null) {
  const { count } = await db.groceryPack.updateMany({ where: { id: packId, product: { storeId } }, data: { stock } })
  const row = count
    ? await db.groceryProduct.findFirst({ where: { storeId, packs: { some: { id: packId } } }, include: withPacks })
    : null
  if (!row) throw ApiError.notFound('Pack size')
  return toProductDto(row)
}

/** A product that was ordered before is part of those orders, so it is only switched off. */
export async function removeProduct(storeId: string, id: string) {
  await ownProduct(storeId, id)
  if (await db.groceryOrderItem.findFirst({ where: { productId: id }, select: { id: true } })) {
    await db.groceryProduct.updateMany({ where: { id, storeId }, data: { isAvailable: false } })
    return { deleted: false }
  }
  await db.$transaction([
    db.groceryFavorite.deleteMany({ where: { kind: 'product', targetId: id } }),
    db.groceryProduct.deleteMany({ where: { id, storeId } }),
  ])
  return { deleted: true }
}

/* ---------- Orders ---------- */

/** The store never sees the customer's delivery code: it has to ask for it at the door. */
export const storeScope = (storeId: string, actorId: string, where: Prisma.GroceryOrderWhereInput = {}): orders.Scope => ({
  viewer: 'store',
  where: { AND: [{ storeId }, where] },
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
      where: { storeId, createdAt: { gte: startOfDayInIndia(now) } },
      select: { bill: true, order: { select: { status: true } } },
      take: 5000,
    }),
    db.groceryOrder.count({ where: { storeId, order: { status: 'created' } } }),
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
