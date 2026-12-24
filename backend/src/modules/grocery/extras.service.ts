import type { z } from 'zod'
import type { Favorite, FavoritesDto, ReviewDto, reviewInputSchema } from '@contracts/grocery'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { toProductDto, withPacks } from './catalog.service'
import { toStoreDto } from './stores.service'

/** What a customer keeps and says: the stores and products saved with the heart, and the reviews of delivered orders. */

/* ---------- Saved stores and products ---------- */

/** A product a customer can still find: its store is open to customers and its category, with the main one, is shown. */
const listed = {
  approvalStatus: 'approved',
  store: { isActive: true },
  category: { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] },
} satisfies Prisma.GroceryProductWhereInput

export async function favorites(customerId: string): Promise<FavoritesDto> {
  const rows = await db.groceryFavorite.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 500 })
  const idsOf = (kind: string) => rows.filter((row) => row.kind === kind).map((row) => row.targetId)
  const [stores, products] = await Promise.all([
    db.groceryStore.findMany({ where: { id: { in: idsOf('store') }, isActive: true } }),
    db.groceryProduct.findMany({ where: { ...listed, id: { in: idsOf('product') } }, include: { ...withPacks, store: true } }),
  ])
  // The one saved last comes first.
  const place = new Map(rows.map((row, i) => [row.targetId, i]))
  const bySaved = (a: { id: string }, b: { id: string }) => place.get(a.id)! - place.get(b.id)!
  return {
    ids: rows.map(({ kind, targetId }) => ({ kind: kind as Favorite['kind'], id: targetId })),
    stores: stores.sort(bySaved).map((store) => toStoreDto(store)),
    products: products.sort(bySaved).map((product) => ({ product: toProductDto(product), store: toStoreDto(product.store) })),
  }
}

export async function saveFavorite(customerId: string, { kind, id }: Favorite) {
  const exists =
    kind === 'store'
      ? await db.groceryStore.count({ where: { id, isActive: true } })
      : await db.groceryProduct.count({ where: { ...listed, id } })
  if (!exists) throw ApiError.notFound(kind === 'store' ? 'Store' : 'Product')
  const key = { customerId, kind, targetId: id }
  await db.groceryFavorite.upsert({ where: { customerId_kind_targetId: key }, create: key, update: {} })
  return { kind, id }
}

export async function removeFavorite(customerId: string, { kind, id }: Favorite) {
  await db.groceryFavorite.deleteMany({ where: { customerId, kind, targetId: id } })
  return { kind, id }
}

/* ---------- Reviews ---------- */

const toReviewDto = (row: { id: string; customerName: string; rating: number; comment: string; createdAt: Date }): ReviewDto => ({
  id: row.id,
  customerName: row.customerName,
  rating: row.rating,
  comment: row.comment,
  createdAt: row.createdAt.toISOString(),
})

/** One review for each delivered order, by the customer who ordered it. It counts in the store's rating at once. */
export async function addReview(customerId: string, orderId: string, { rating, comment }: z.infer<typeof reviewInputSchema>) {
  const order = await db.groceryOrder.findFirst({ where: { orderId, order: { customerId } }, include: { order: true, review: true } })
  if (!order) throw ApiError.notFound('Order')
  if (order.order.status !== 'delivered') throw ApiError.conflict('You can rate an order once it is delivered.', 'NOT_DELIVERED')
  if (order.review) throw ApiError.conflict('You have already rated this order.', 'ALREADY_REVIEWED')
  // Both or neither: a second review of the same order fails on its unique order and adds nothing to the totals.
  const [review] = await db.$transaction([
    db.groceryReview.create({
      data: { orderId, storeId: order.storeId, customerId, customerName: order.customerName, rating, comment },
    }),
    db.groceryStore.update({
      where: { id: order.storeId },
      data: { ratingSum: { increment: rating }, ratingCount: { increment: 1 } },
    }),
  ])
  return toReviewDto(review)
}

export const reviews = async (storeId: string) =>
  (await db.groceryReview.findMany({ where: { storeId, isHidden: false }, orderBy: { createdAt: 'desc' }, take: 50 })).map(
    toReviewDto
  )
