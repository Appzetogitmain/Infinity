import type { z } from 'zod'
import { couponSchema, offerSchema, type CouponDto, type OfferDto, type couponInputSchema } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodCoupon } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Coupons are made by the admin and paid for by the platform, not the restaurant. */
const toDto = (row: FoodCoupon): CouponDto =>
  couponSchema.parse({
    ...row,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
  })

export const list = async () =>
  (await db.foodCoupon.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })).map(toDto)

/** Coupons a customer could use at this restaurant now. The quote still checks the rest, such as the minimum order. */
export async function offers(restaurantId: string): Promise<OfferDto[]> {
  const now = new Date()
  const rows = await db.foodCoupon.findMany({
    where: {
      isActive: true,
      AND: [
        { OR: [{ restaurantId: null }, { restaurantId }] },
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { OR: [{ usageLimit: null }, { usageLimit: { gt: db.foodCoupon.fields.usedCount } }] },
      ],
    },
    orderBy: { minOrderPaise: 'asc' },
    take: 50,
  })
  return rows.map((row) => offerSchema.parse(toDto(row)))
}

export async function save(id: string | null, staffId: string, input: z.infer<typeof couponInputSchema>) {
  const [sameCode, restaurant] = await Promise.all([
    db.foodCoupon.findUnique({ where: { code: input.code } }),
    input.restaurantId ? db.foodRestaurant.count({ where: { id: input.restaurantId } }) : 1,
  ])
  if (sameCode && sameCode.id !== id) throw ApiError.validation({ code: 'This code is already used.' })
  if (!restaurant) throw ApiError.validation({ restaurantId: 'Choose a restaurant.' })
  if (id && !(await db.foodCoupon.count({ where: { id } }))) throw ApiError.notFound('Coupon')

  const coupon = id
    ? await db.foodCoupon.update({ where: { id }, data: input })
    : await db.foodCoupon.create({ data: input })
  await recordAudit(staffId, id ? 'food.coupon.update' : 'food.coupon.create', 'food_coupon', coupon.id, input)
  return toDto(coupon)
}
