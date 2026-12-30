import type { z } from 'zod'
import {
  bannerSchema,
  type AdminReviewDto,
  type BannerDto,
  type BrowseDishes,
  type DishDto,
  type Favorite,
  type ReviewDto,
  type reviewInputSchema,
} from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { inCategory, shownCategory } from './categories'
import { changed } from './changes'
import { menuParts, onSale, toMenuItem } from './menu.service'
import { browse, toRestaurantDto } from './restaurants.service'
import { getStore99 } from './store99.service'

/** What the first page of Food shows besides the restaurants: dishes to order at once, banners, saved things and reviews. */

const lowestPrice = ({ item }: DishDto) =>
  item.variants.length ? Math.min(...item.variants.map((size) => size.pricePaise)) : item.pricePaise
const percentOff = ({ item }: DishDto) => (item.mrpPaise > item.pricePaise ? (item.mrpPaise - item.pricePaise) / item.mrpPaise : 0)

/**
 * Dishes from the open restaurants that deliver to a place.
 * "popular": the recommended ones first, then one from each restaurant in turn, the nearest restaurant first.
 * "deals": the biggest discount first. "budget": up to `maxPaise`, the dearest first. "store99": the 99 Store.
 */
export async function dishes(query: BrowseDishes): Promise<DishDto[]> {
  const shelf = query.kind === 'store99' ? await getStore99() : null
  if (shelf && !shelf.isActive) return []
  const shops = (await browse({ latitude: query.latitude, longitude: query.longitude })).filter((shop) => shop.isOpen)
  if (!shops.length) return []
  const shopOf = new Map(shops.map((shop) => [shop.id, shop]))
  const rows = await db.foodItem.findMany({
    where: {
      ...onSale,
      restaurantId: { in: [...shopOf.keys()] },
      isAvailable: true,
      ...(query.veg ? { foodType: 'veg' } : {}),
      ...(query.categoryId ? { category: { ...shownCategory, ...inCategory(query.categoryId) } } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
      ...(query.kind === 'store99' ? { inStore99: true } : {}),
      ...(query.kind === 'deals' ? { mrpPaise: { gt: 0 } } : {}),
    },
    include: menuParts,
    orderBy: [{ isRecommended: 'desc' }, { updatedAt: 'desc' }],
    take: 600,
  })
  const all = rows
    .map((row) => ({ item: toMenuItem(row), restaurant: shopOf.get(row.restaurantId)! }))
    .filter(({ item }) => item.isAvailable) // not served at this hour

  const pick = (): DishDto[] => {
    if (query.kind === 'deals') return all.filter((dish) => percentOff(dish) > 0).sort((a, b) => percentOff(b) - percentOff(a))
    if (query.kind === 'budget') {
      const most = query.maxPaise ?? 14_900
      return all.filter((dish) => lowestPrice(dish) <= most).sort((a, b) => lowestPrice(b) - lowestPrice(a))
    }
    // A dish that became dearer than the shelf allows leaves it by itself.
    if (shelf) return all.filter((dish) => shelf.maxPricePaise === null || lowestPrice(dish) <= shelf.maxPricePaise)
    if (query.search || query.brandId) return all
    const first = all.filter(({ item }) => item.isRecommended)
    const perShop = shops.map((shop) => all.filter(({ item, restaurant }) => restaurant.id === shop.id && !item.isRecommended))
    const rest: DishDto[] = []
    for (let turn = 0; perShop.some((list) => list.length > turn); turn++) {
      for (const list of perShop) {
        const dish = list[turn]
        if (dish) rest.push(dish)
      }
    }
    return [...first, ...rest]
  }
  return pick().slice(0, query.limit)
}

export async function banners(now = new Date()): Promise<BannerDto[]> {
  const rows = await db.foodBanner.findMany({
    where: {
      isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 20,
  })
  // The contract keeps only what the app draws: the picture, the words on it and what a tap opens.
  return rows.map((row) => bannerSchema.parse(row))
}

/* ---------- Saved restaurants and dishes ---------- */

export async function favorites(customerId: string) {
  const rows = await db.foodFavorite.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, take: 500 })
  const idsOf = (kind: string) => rows.filter((row) => row.kind === kind).map((row) => row.targetId)
  const [shops, items] = await Promise.all([
    db.foodRestaurant.findMany({ where: { id: { in: idsOf('restaurant') }, status: 'approved', isActive: true } }),
    db.foodItem.findMany({
      where: { ...onSale, id: { in: idsOf('item') }, restaurant: { status: 'approved', isActive: true } },
      include: { ...menuParts, restaurant: true },
    }),
  ])
  return {
    ids: rows.map(({ kind, targetId }) => ({ kind: kind as Favorite['kind'], id: targetId })),
    restaurants: shops.map((shop) => toRestaurantDto(shop)),
    dishes: items.map((item) => ({ item: toMenuItem(item), restaurant: toRestaurantDto(item.restaurant) })),
  }
}

export async function saveFavorite(customerId: string, { kind, id }: Favorite) {
  const exists =
    kind === 'restaurant'
      ? await db.foodRestaurant.count({ where: { id, status: 'approved', isActive: true } })
      : await db.foodItem.count({ where: { ...onSale, id } })
  if (!exists) throw ApiError.notFound(kind === 'restaurant' ? 'Restaurant' : 'Dish')
  const key = { customerId, kind, targetId: id }
  await db.foodFavorite.upsert({ where: { customerId_kind_targetId: key }, create: key, update: {} })
  return { kind, id }
}

export async function removeFavorite(customerId: string, { kind, id }: Favorite) {
  await db.foodFavorite.deleteMany({ where: { customerId, kind, targetId: id } })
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

/** One review for each delivered order, by the customer who ordered it. It counts in the restaurant's rating at once. */
export async function addReview(customerId: string, orderId: string, { rating, comment }: z.infer<typeof reviewInputSchema>) {
  const order = await db.foodOrder.findFirst({ where: { orderId, order: { customerId } }, include: { order: true, review: true } })
  if (!order) throw ApiError.notFound('Order')
  if (order.order.status !== 'delivered') throw ApiError.conflict('You can rate an order once it is delivered.', 'NOT_DELIVERED')
  if (order.review) throw ApiError.conflict('You have already rated this order.', 'ALREADY_REVIEWED')
  const [review] = await db.$transaction([
    db.foodReview.create({
      data: { orderId, restaurantId: order.restaurantId, customerId, customerName: order.customerName, rating, comment },
    }),
    db.foodRestaurant.update({
      where: { id: order.restaurantId },
      data: { ratingSum: { increment: rating }, ratingCount: { increment: 1 } },
    }),
  ])
  changed() // the open apps show the new rating at once
  return toReviewDto(review)
}

export const reviews = async (restaurantId: string) =>
  (
    await db.foodReview.findMany({ where: { restaurantId, isHidden: false }, orderBy: { createdAt: 'desc' }, take: 50 })
  ).map(toReviewDto)

/* ---------- Reviews, for the admin ---------- */

const reviewParts = {
  restaurant: { select: { name: true } },
  order: { select: { number: true } },
} satisfies Prisma.FoodReviewInclude

const toAdminReview = (row: Prisma.FoodReviewGetPayload<{ include: typeof reviewParts }>): AdminReviewDto => ({
  ...toReviewDto(row),
  restaurantId: row.restaurantId,
  restaurantName: row.restaurant.name,
  orderNumber: row.order.number,
  isHidden: row.isHidden,
})

/** The newest reviews, hidden ones too. */
export const adminReviews = async (restaurantId?: string) =>
  (
    await db.foodReview.findMany({
      where: restaurantId ? { restaurantId } : {},
      include: reviewParts,
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
  ).map(toAdminReview)

/** Hides a review from customers, or shows it again. A hidden review does not count in the restaurant's rating. */
export async function setReviewHidden(id: string, staffId: string, isHidden: boolean) {
  const review = await db.foodReview.findUnique({ where: { id } })
  if (!review) throw ApiError.notFound('Review')
  const isFlipped = await db.$transaction(async (tx) => {
    // Only the request that really flips it moves the totals, so two clicks at once cannot count twice.
    const { count } = await tx.foodReview.updateMany({ where: { id, isHidden: !isHidden }, data: { isHidden } })
    if (!count) return false
    // Hiding takes its stars out of the restaurant's totals; showing puts them back.
    const sign = isHidden ? -1 : 1
    await tx.foodRestaurant.update({
      where: { id: review.restaurantId },
      data: { ratingSum: { increment: sign * review.rating }, ratingCount: { increment: sign } },
    })
    return true
  })
  if (isFlipped) await recordAudit(staffId, isHidden ? 'food.review.hide' : 'food.review.show', 'food_review', id)
  return toAdminReview(await db.foodReview.findUniqueOrThrow({ where: { id }, include: reviewParts }))
}
