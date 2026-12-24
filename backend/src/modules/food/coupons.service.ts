import type { z } from 'zod'
import { couponSchema, offerSchema, type CouponDto, type OfferDto, type couponInputSchema } from '@contracts/food'
import { adminCouponSchema, type AdminCouponDto } from '@contracts/food/marketing'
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

/** The coupons an admin keeps out of the app's list. */
const hiddenIds = async () => (await db.foodHiddenCoupon.findMany({ select: { couponId: true } })).map((row) => row.couponId)

export async function list(): Promise<AdminCouponDto[]> {
  const [rows, hidden] = await Promise.all([
    db.foodCoupon.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
    hiddenIds(),
  ])
  return rows.map((row) => adminCouponSchema.parse({ ...toDto(row), isListed: !hidden.includes(row.id) }))
}

/** Coupons the app lists for this restaurant now. The quote still checks the rest, such as the minimum order. */
export async function offers(restaurantId: string): Promise<OfferDto[]> {
  const now = new Date()
  const rows = await db.foodCoupon.findMany({
    where: {
      isActive: true,
      id: { notIn: await hiddenIds() },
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

/** Lists a coupon in the app, or hides it. A hidden code still works at checkout. */
export async function setListed(id: string, staffId: string, isListed: boolean) {
  if (!(await db.foodCoupon.count({ where: { id } }))) throw ApiError.notFound('Coupon')
  if (isListed) await db.foodHiddenCoupon.deleteMany({ where: { couponId: id } })
  else await db.foodHiddenCoupon.createMany({ data: [{ couponId: id }], skipDuplicates: true })
  await recordAudit(staffId, 'food.coupon.list', 'food_coupon', id, { isListed })
}

/** Only a coupon that no order used: an order keeps pointing at its coupon. */
export async function remove(id: string, staffId: string) {
  const { count } = await db.foodCoupon.deleteMany({ where: { id, orders: { none: {} } } })
  if (!count) {
    if (!(await db.foodCoupon.count({ where: { id } }))) throw ApiError.notFound('Coupon')
    throw ApiError.conflict('Orders have used this coupon, so it cannot be deleted. Switch it off instead.', 'COUPON_USED')
  }
  await db.foodHiddenCoupon.deleteMany({ where: { couponId: id } })
  await recordAudit(staffId, 'food.coupon.delete', 'food_coupon', id)
}
