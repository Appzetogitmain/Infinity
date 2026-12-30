import { z } from 'zod'
import { paiseSchema } from '../orders'

/** Discount codes for visits and products of salons. The platform pays for the discount, not the salon. */

/** What a customer typed. Empty: no coupon. */
export const couponCodeSchema = z.string().trim().toUpperCase().max(20).default('')
export const couponUses = ['all', 'visit', 'product'] as const
const price = paiseSchema.max(10_000_000, 'This amount is too high.')
const limit = z.number().int().min(1).max(1_000_000).nullable().default(null)

export const beautyCouponInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers.'),
    /** Null: every salon. */
    salonId: z.uuid().nullable().default(null),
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
export type BeautyCouponInput = z.infer<typeof beautyCouponInputSchema>
export const beautyCouponSchema = z.object({
  ...beautyCouponInputSchema.shape,
  id: z.uuid(),
  salonName: z.string(),
  /** Bookings and orders that were not cancelled. */
  usedCount: z.number().int(),
})
export type BeautyCouponDto = z.infer<typeof beautyCouponSchema>

/** A coupon as customers see it. */
export const beautyOfferSchema = z.object({
  code: z.string(), discountType: z.enum(['percent', 'flat']), percentBps: z.number().int(), flatPaise: z.number().int(),
  maxDiscountPaise: z.number().int(), minOrderPaise: z.number().int(), isFirstOrderOnly: z.boolean(),
})
export type BeautyOfferDto = z.infer<typeof beautyOfferSchema>

const use = z.enum(['visit', 'product'])
export const listBeautyOffersSchema = z.object({ salonId: z.uuid(), usedFor: use })
export const checkCouponSchema = z.object({
  code: z.string().trim().toUpperCase().min(1, 'Enter a code.').max(20),
  salonId: z.uuid(),
  usedFor: use,
  /** The services or products, without travel or delivery. */
  amountPaise: paiseSchema,
})
export type CheckCoupon = z.infer<typeof checkCouponSchema>
/** Without a discount, `message` says why. */
export const couponAnswerSchema = z.object({ code: z.string(), discountPaise: z.number().int(), message: z.string() })
export type CouponAnswer = z.infer<typeof couponAnswerSchema>
