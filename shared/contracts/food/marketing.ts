import { z } from 'zod'
import { paiseSchema } from '../orders'
import { couponSchema } from './index'

/** Contracts for cashback offers, referral rewards and which coupons the app lists (M02). Money is whole paise. */
const price = paiseSchema.max(10_000_000, 'This amount is too high.')

/* ---------- Coupons ---------- */

/** A coupon as the admin sees it. Hidden from the app's list, the code still works for those who know it. */
export const adminCouponSchema = couponSchema.extend({ isListed: z.boolean() })
export type AdminCouponDto = z.infer<typeof adminCouponSchema>
export const couponListedSchema = z.object({ isListed: z.boolean() }).strict()

/* ---------- Cashback offers ---------- */

export const cashbackInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the offer a title.').max(120),
    /** "percent" of the item total, or a "flat" amount. */
    cashbackType: z.enum(['percent', 'flat']),
    percentBps: z.number().int().min(0).max(10_000, 'Cashback can be at most 100%.').default(0),
    flatPaise: price.default(0),
    /** The most one order can earn with a percentage. 0 is no cap. */
    maxCashbackPaise: price.default(0),
    minOrderPaise: price.default(0),
    /** Times one customer can earn it. Null is no limit. */
    perUserLimit: z.number().int().min(1).max(100_000).nullable().default(null),
    isFirstOrderOnly: z.boolean().default(false),
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((o) => (o.cashbackType === 'percent' ? o.percentBps > 0 : o.flatPaise > 0), {
    path: ['cashbackType'],
    message: 'Enter a cashback above zero.',
  })
  .refine((o) => !o.startsAt || !o.endsAt || Date.parse(o.endsAt) > Date.parse(o.startsAt), {
    path: ['endsAt'],
    message: 'The end must be after the start.',
  })
export type CashbackInput = z.infer<typeof cashbackInputSchema>
export const cashbackOfferSchema = z.object({ ...cashbackInputSchema.shape, id: z.uuid() })
export type CashbackOfferDto = z.infer<typeof cashbackOfferSchema>

/* ---------- Refer and earn ---------- */

/** How many invites one person can be paid for. 0 pays nobody. */
const limit = z.number().int().min(0).max(100_000).default(0)

export const referralSettingsSchema = z.object({
  customerRewardPaise: price.default(0),
  /** For the new customer who was invited. */
  friendRewardPaise: price.default(0),
  customerLimit: limit,
  driverRewardPaise: price.default(0),
  driverLimit: limit,
  restaurantRewardPaise: price.default(0),
  restaurantLimit: limit,
})
export type ReferralSettings = z.infer<typeof referralSettingsSchema>
