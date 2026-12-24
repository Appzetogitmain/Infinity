import type { z } from 'zod'
import { couponSchema, type CouponDto, type couponInputSchema } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type FoodCoupon } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import * as coupons from './coupons.service'

/**
 * A restaurant's own coupons, for its owner. The routes have already checked that the restaurant is the caller's.
 * Everything here reads and writes only coupons of that one restaurant: a coupon without a restaurant works
 * everywhere and stays the admin's.
 */

const toDto = (row: FoodCoupon): CouponDto =>
  couponSchema.parse({
    ...row,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
  })

export const list = async (restaurantId: string) =>
  (await db.foodCoupon.findMany({ where: { restaurantId }, orderBy: { createdAt: 'desc' }, take: 200 })).map(toDto)

/** Makes a coupon, or changes the one with this id. The admin's coupons and other restaurants' are "not found". */
export async function save(
  restaurantId: string,
  id: string | null,
  ownerId: string,
  input: z.infer<typeof couponInputSchema>
) {
  if (id && !(await db.foodCoupon.count({ where: { id, restaurantId } }))) throw ApiError.notFound('Coupon')
  try {
    // The restaurant is set here whatever the input says, so a coupon can never leave this restaurant.
    return await coupons.save(id, ownerId, { ...input, restaurantId })
  } catch (error) {
    // Two people took the same code at the same moment: the database refused the second.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw ApiError.validation({ code: 'This code is already used.' })
    }
    throw error
  }
}

export async function setActive(restaurantId: string, id: string, ownerId: string, isActive: boolean) {
  const { count } = await db.foodCoupon.updateMany({ where: { id, restaurantId }, data: { isActive } })
  if (!count) throw ApiError.notFound('Coupon')
  await recordAudit(ownerId, 'food.coupon.update', 'food_coupon', id, { isActive })
  return toDto(await db.foodCoupon.findUniqueOrThrow({ where: { id } }))
}
