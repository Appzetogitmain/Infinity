import { z } from 'zod'
import { LOW_STOCK } from './partner'

/** Contracts for the admin's stock pages (M03): one row for every pack size of every store. */

const id = z.uuid()
const count = z.number().int()
const MAX = 100_000

export const stockStates = ['in', 'low', 'out', 'untracked'] as const
export type StockState = (typeof stockStates)[number]
/** "attention" is low or out. */
export const stockFilters = [...stockStates, 'attention'] as const
export type StockFilter = (typeof stockFilters)[number]

/** Null stock is not counted, and sold without a limit. */
export const stockState = (stock: number | null, lowStockAt: number | null): StockState =>
  stock === null ? 'untracked' : stock <= 0 ? 'out' : stock <= (lowStockAt ?? LOW_STOCK) ? 'low' : 'in'

export const STOCK_PAGE = 100
export const listStockSchema = z.object({
  search: z.string().trim().max(60).optional(),
  storeId: id.optional(),
  status: z.enum(stockFilters).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
export type ListStock = z.infer<typeof listStockSchema>

export const stockRowSchema = z.object({
  packId: id,
  productName: z.string(),
  packLabel: z.string(),
  image: z.string(),
  storeName: z.string(),
  categoryName: z.string(),
  sku: z.string(),
  stock: count.nullable(),
  lowStockAt: count.nullable(),
  /** False: switched off by the store or an admin. */
  isAvailable: z.boolean(),
})
export type StockRow = z.infer<typeof stockRowSchema>
export const stockListSchema = z.object({
  rows: z.array(stockRowSchema),
  /** Rows that match all filters. */
  total: count,
  /** Counted for the search and the store, whatever the status. */
  summary: z.object({ all: count, low: count, out: count, untracked: count }),
})
export type StockListDto = z.infer<typeof stockListSchema>

/** `set` writes a count (null stops the counting), `add` changes it by a number, `lowStockAt` sets when it is low. */
export const stockChangeSchema = z
  .object({
    packId: id.optional(),
    /** A sheet may name a pack by its code. */
    sku: z.string().trim().min(1).max(60).optional(),
    set: count.min(0, 'Stock is 0 or more.').max(MAX, 'This count is too high.').nullable().optional(),
    add: count.min(-MAX).max(MAX).optional(),
    lowStockAt: count.min(0, 'The low level is 0 or more.').max(MAX, 'This level is too high.').nullable().optional(),
  })
  .refine((c) => c.packId || c.sku, 'Say which pack size it is.')
  .refine((c) => c.set === undefined || c.add === undefined, 'Set the count or add to it, not both.')
export type StockChange = z.infer<typeof stockChangeSchema>

/** The most rows of one request. A longer sheet is sent in parts. */
export const STOCK_ROWS = 400
export const changeStockSchema = z.object({
  source: z.enum(['manual', 'bulk', 'sheet']),
  /** Only for a sheet: a code is looked for in this store. */
  storeId: id.optional(),
  /** Each row is checked by itself, so a wrong one does not stop the others. */
  rows: z.array(z.unknown()).min(1, 'Nothing to change.').max(STOCK_ROWS, `At most ${STOCK_ROWS} rows at once.`),
})
export type ChangeStock = z.infer<typeof changeStockSchema>
export const stockResultSchema = z.object({ changed: count, problems: z.array(z.object({ row: count, problem: z.string() })) })
export type StockResult = z.infer<typeof stockResultSchema>

export const stockHistorySchema = z.array(
  z.object({
    id: z.string(),
    at: z.iso.datetime(),
    delta: count,
    /** The count after it. Not known for a sale or a cancelled order. */
    after: count.nullable(),
    reason: z.enum(['sale', 'cancel', 'manual', 'bulk', 'sheet', 'form', 'seller', 'untracked']),
    /** Who changed it, or the order number. */
    by: z.string(),
  })
)
