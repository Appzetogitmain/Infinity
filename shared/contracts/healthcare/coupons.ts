import { z } from 'zod'
import { paiseSchema } from '../orders'

/** Discount codes for appointments. The platform pays for the discount, not the clinic. */

/** What a customer typed. Empty: no coupon. */
export const couponCodeSchema = z.string().trim().toUpperCase().max(20).default('')
/** "doctor": at the clinic and online. "care": care at home and check-ups. */
export const couponUses = ['all', 'doctor', 'care'] as const
const price = paiseSchema.max(10_000_000, 'This amount is too high.')
const limit = z.number().int().min(1).max(1_000_000).nullable().default(null)

export const healthCouponInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers.'),
    /** Null: every clinic. */
    placeId: z.uuid().nullable().default(null),
    usedFor: z.enum(couponUses).default('all'),
    discountType: z.enum(['percent', 'flat']),
    percentBps: z.number().int().min(0).max(10_000).default(0),
    flatPaise: price.default(0),
    /** The most a percentage can take off. 0: no limit. */
    maxDiscountPaise: price.default(0),
    minOrderPaise: price.default(0),
    isFirstOrderOnly: z.boolean().default(false),
    usageLimit: limit,
    perUserLimit: limit,
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    /** The app lists it. A hidden code still works. */
    isListed: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .refine((c) => (c.discountType === 'percent' ? c.percentBps > 0 : c.flatPaise > 0), { path: ['discountType'], message: 'Enter a discount above zero.' })
  .refine((c) => !c.startsAt || !c.endsAt || c.endsAt > c.startsAt, { path: ['endsAt'], message: 'The end must be after the start.' })
export type HealthCouponInput = z.infer<typeof healthCouponInputSchema>
export const healthCouponSchema = z.object({
  ...healthCouponInputSchema.shape,
  id: z.uuid(),
  placeName: z.string(),
  /** Appointments that were not cancelled. */
  usedCount: z.number().int(),
})
export type HealthCouponDto = z.infer<typeof healthCouponSchema>

/** A coupon as customers see it. */
export const healthCouponOfferSchema = z.object({
  code: z.string(), discountType: z.enum(['percent', 'flat']), percentBps: z.number().int(), flatPaise: z.number().int(),
  maxDiscountPaise: z.number().int(), minOrderPaise: z.number().int(), isFirstOrderOnly: z.boolean(),
})
export type HealthCouponOfferDto = z.infer<typeof healthCouponOfferSchema>

const use = z.enum(['doctor', 'care'])
export const listHealthCouponsSchema = z.object({ placeId: z.uuid(), usedFor: use })
export const checkCouponSchema = z.object({
  code: z.string().trim().toUpperCase().min(1, 'Enter a code.').max(20),
  placeId: z.uuid(),
  usedFor: use,
  amountPaise: paiseSchema,
})
export type CheckCoupon = z.infer<typeof checkCouponSchema>
/** Without a discount, `message` says why. */
export const couponAnswerSchema = z.object({ code: z.string(), discountPaise: z.number().int(), message: z.string() })
export type CouponAnswer = z.infer<typeof couponAnswerSchema>
