import { z } from 'zod'
import { couponInputSchema, couponSchema } from './index'

/** Contracts for a restaurant's own coupons (M02), as its owner makes and sees them in the Vendor app. */

/** What an owner fills in. The restaurant is not asked for: it is always the owner's own. */
export const partnerCouponInputSchema = z.object(couponInputSchema.shape).omit({ restaurantId: true })
export type PartnerCouponInput = z.input<typeof partnerCouponInputSchema>

/**
 * Checks an owner's coupon by every rule of the admin's coupon and ties it to this restaurant.
 * A restaurant sent in the body is replaced, so an owner can never make a coupon for all restaurants or for another one.
 */
export const restaurantCouponSchema = (restaurantId: string) =>
  z.preprocess((body) => (typeof body === 'object' && body !== null ? { ...body, restaurantId } : body), couponInputSchema)

/** Switches one coupon on or off. */
export const couponSwitchSchema = z.object({ isActive: z.boolean() }).strict()

export const partnerCouponsSchema = z.array(couponSchema)
