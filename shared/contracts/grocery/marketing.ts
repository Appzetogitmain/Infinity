import { z } from 'zod'
import { imageSchema } from '../files'

/**
 * Coupons, banners, campaigns and cashback offers of Grocery. An admin makes them.
 * Days are days in India such as "2026-12-24", and both the first and the last one count.
 */

const text = (max: number) => z.string().trim().max(max)
const money = z.number().int().min(0).max(10_000_000, 'This amount is too high.')
const bps = z.number().int().min(0).max(10_000, 'This cannot be more than 100%.')
const limit = z.number().int().min(1).max(10_000_000).nullable().default(null)
const day = z.iso.date('Choose a day.')
/** Empty: no first or no last day. */
const days = { startDay: day.nullable().default(null), endDay: day.nullable().default(null) }
const inOrder = (d: { startDay: string | null; endDay: string | null }) => !d.startDay || !d.endDay || d.startDay <= d.endDay
const wrongOrder = { path: ['endDay'], message: 'The last day is before the first day.' }

/* ---------- Coupons ---------- */

const discount = {
  discountType: z.enum(['percent', 'flat']),
  /** Hundredths of a percent. Only for "percent". */
  percentBps: bps.default(0),
  /** Only for "flat". */
  flatPaise: money.default(0),
  /** The most a "percent" gives. 0 is no cap. */
  maxDiscountPaise: money.default(0),
}
const hasDiscount = (d: { discountType: string; percentBps: number; flatPaise: number }) =>
  (d.discountType === 'percent' ? d.percentBps : d.flatPaise) > 0
const noDiscount = { path: ['discountType'], message: 'Enter the discount.' }

export const couponInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers.'),
    /** Empty: works at every store. */
    storeId: z.uuid().nullable().default(null),
    ...discount,
    minOrderPaise: money.default(0),
    isFirstOrderOnly: z.boolean().default(false),
    /** Empty: no limit. */
    usageLimit: limit,
    perUserLimit: limit,
    ...days,
    /** Off: the code still works, but it is not in the list customers see. */
    showInCart: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .refine(hasDiscount, noDiscount)
  .refine(inOrder, wrongOrder)
export type CouponInput = z.infer<typeof couponInputSchema>
export const couponSchema = z.object({ ...couponInputSchema.shape, id: z.uuid(), usedCount: z.number().int() })
export type CouponDto = z.infer<typeof couponSchema>

/** A coupon as customers see it before they order. */
export const offerSchema = couponSchema.pick({
  code: true,
  discountType: true,
  percentBps: true,
  flatPaise: true,
  maxDiscountPaise: true,
  minOrderPaise: true,
  isFirstOrderOnly: true,
  endDay: true,
})
export type OfferDto = z.infer<typeof offerSchema>

/* ---------- Banners ---------- */

export const bannerLinkTypes = ['none', 'store', 'category'] as const
export const bannerInputSchema = z
  .object({
    title: text(80).min(2, 'Enter a title.'),
    image: imageSchema.refine((image) => image !== '', 'Upload the picture.'),
    /** What a tap opens. */
    linkType: z.enum(bannerLinkTypes).default('none'),
    linkId: z.uuid().nullable().default(null),
    ...days,
    sortOrder: z.number().int().min(0).max(10_000).default(0),
    isActive: z.boolean().default(true),
  })
  .refine((b) => b.linkType === 'none' || b.linkId, { path: ['linkId'], message: 'Choose what the banner opens.' })
  .refine(inOrder, wrongOrder)
export type BannerInput = z.infer<typeof bannerInputSchema>
export const adminBannerSchema = z.object({ ...bannerInputSchema.shape, id: z.uuid() })
export type AdminBannerDto = z.infer<typeof adminBannerSchema>
/** A banner as customers get it. */
export const bannerSchema = adminBannerSchema.pick({ id: true, title: true, image: true, linkType: true, linkId: true })
export type BannerDto = z.infer<typeof bannerSchema>

/* ---------- Campaigns ---------- */

/** "basic" is a named period. "product" sells one pack at a special price in that period. */
export const campaignKinds = ['basic', 'product'] as const
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')

export const campaignInputSchema = z
  .object({
    kind: z.enum(campaignKinds),
    title: text(80).min(2, 'Enter a title.'),
    startDay: day,
    endDay: day,
    /** It runs between these two times on every one of its days. */
    startTime: time,
    endTime: time,
    /** Only for "product". */
    packId: z.uuid().nullable().default(null),
    pricePaise: money.default(0),
    isActive: z.boolean().default(true),
  })
  .refine(inOrder, wrongOrder)
  .refine((c) => c.startTime < c.endTime, { path: ['endTime'], message: 'The end time must be after the start time.' })
  .refine((c) => c.kind === 'basic' || c.packId, { path: ['packId'], message: 'Choose a product.' })
  .refine((c) => c.kind === 'basic' || c.pricePaise > 0, { path: ['pricePaise'], message: 'Enter the campaign price.' })
export type CampaignInput = z.infer<typeof campaignInputSchema>
export const listCampaignsSchema = z.object({ kind: z.enum(campaignKinds) })
export const campaignSchema = z.object({
  ...campaignInputSchema.shape,
  id: z.uuid(),
  /** The pack of a product campaign. Empty for a basic one, or when the pack was removed since. */
  product: z.object({ name: z.string(), packLabel: z.string(), storeName: z.string(), pricePaise: z.number().int() }).nullable(),
})
export type CampaignDto = z.infer<typeof campaignSchema>

/** A named period as customers see it while it runs. */
export const liveCampaignSchema = campaignSchema.pick({ id: true, title: true, endDay: true, endTime: true })
export type LiveCampaignDto = z.infer<typeof liveCampaignSchema>

/* ---------- Cashback ---------- */

export const cashbackInputSchema = z
  .object({
    title: text(120).min(2, 'Give the offer a title.'),
    ...discount,
    minOrderPaise: money.default(0),
    perUserLimit: limit,
    isFirstOrderOnly: z.boolean().default(false),
    ...days,
    isActive: z.boolean().default(true),
  })
  .refine(hasDiscount, { path: ['discountType'], message: 'Enter the cashback.' })
  .refine(inOrder, wrongOrder)
export type CashbackInput = z.infer<typeof cashbackInputSchema>
export const cashbackSchema = z.object({ ...cashbackInputSchema.shape, id: z.uuid() })
export type CashbackDto = z.infer<typeof cashbackSchema>
