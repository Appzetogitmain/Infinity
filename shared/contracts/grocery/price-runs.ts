import { z } from 'zod'

/** Contracts for changing the prices of many Grocery products at once (M03). Money is whole paise, percentages are bps. */

const id = z.uuid()
const count = z.number().int()

export const MIN_RUN_BPS = -5000
export const MAX_RUN_BPS = 10_000

export const priceScopeSchema = z.object({
  percentBps: count
    .min(MIN_RUN_BPS, 'Prices can go down by at most 50% at once.')
    .max(MAX_RUN_BPS, 'Prices can go up by at most 100% at once.')
    .refine((bps) => bps !== 0, 'Enter a percent other than 0.'),
  /** Left out: every store, city or category. */
  storeId: id.optional(),
  city: z.string().trim().min(1).max(80).optional(),
  categoryId: id.optional(),
})
export type PriceScope = z.infer<typeof priceScopeSchema>

/** `key` is made once for each press of the button: sent again, it is the same run. */
export const applyPricesSchema = priceScopeSchema.extend({
  key: id,
  /** The number of products the preview showed. The run is refused when it would now change another number. */
  expectedProducts: count.min(1),
})
export type ApplyPrices = z.infer<typeof applyPricesSchema>

export const pricePreviewSchema = z.object({
  products: count,
  packs: count,
  /** Left alone: all changes together would pass -90% or +300%, or a price would be too high or below 1 paisa. */
  skipped: count,
  samples: z.array(z.object({ name: z.string(), storeName: z.string(), packs: count, pricePaise: count, nextPaise: count })),
})
export type PricePreview = z.infer<typeof pricePreviewSchema>

export const priceRunSchema = z.object({
  id,
  percentBps: count,
  storeName: z.string(),
  city: z.string(),
  categoryName: z.string(),
  productsChanged: count,
  productsSkipped: count,
  by: z.string(),
  /** This row is the undo of another one. */
  isUndo: z.boolean(),
  isReverted: z.boolean(),
  canRevert: z.boolean(),
  createdAt: z.iso.datetime(),
})
export type PriceRunDto = z.infer<typeof priceRunSchema>

export const priceHistorySchema = z.object({
  runs: z.array(priceRunSchema),
  /** Stores whose products are on an adjustment now. `netBps` is the most common one, `products` have it. */
  standing: z.array(z.object({ storeId: id, storeName: z.string(), netBps: count, products: count, total: count, isMixed: z.boolean() })),
})
