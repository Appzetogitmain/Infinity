import { z } from 'zod'
import { categorySchema, packInputSchema, packSchema, productInputSchema, productSchema } from './index'
import { approvalStates } from './sellers'

/** Contracts for the admin's Grocery catalogue (M03) and the approval of what sellers change. Money is whole paise. */

const id = z.uuid()
const count = z.number().int()

/* ---------- Approval ---------- */

/** The parts of a product that wait for an admin when a seller changes them. The stock and "available" work at once. */
export const editFields = ['name', 'brand', 'description', 'image', 'categoryId', 'packs'] as const
export type EditField = (typeof editFields)[number]

/** A pack of a waiting change. One that is new gets its id at once, so the seller can change it again. */
const pendingPackSchema = z.object({ id, label: z.string(), pricePaise: count, mrpPaise: count, stock: count.nullable() })
export type PendingPack = z.infer<typeof pendingPackSchema>

/** What is kept in grocery_products.pending_edit: only the parts that differ from the live product. */
export const pendingEditSchema = z.object({
  status: z.enum(['pending', 'rejected']),
  rejectionReason: z.string().default(''),
  changes: z.object({
    name: z.string().optional(),
    brand: z.string().optional(),
    description: z.string().optional(),
    image: z.string().optional(),
    categoryId: id.optional(),
    packs: z.array(pendingPackSchema).optional(),
  }),
})
export type PendingEdit = z.infer<typeof pendingEditSchema>

/** A product as its seller sees it: their waiting change is already in it. */
export const sellerProductSchema = productSchema.extend({
  /** "pending": customers do not see it yet. */
  approvalStatus: z.enum(approvalStates),
  /** Why the product, or the last change to it, was rejected. */
  rejectionReason: z.string(),
  /** The state of a change to an approved product. Null: none. Customers buy the product as it was before the change. */
  edit: z.enum(['pending', 'rejected']).nullable(),
})
export type SellerProductDto = z.infer<typeof sellerProductSchema>

export const productRequestSchema = z.object({
  product: productSchema,
  storeName: z.string(),
  categoryName: z.string(),
  requestedAt: z.iso.datetime(),
  /** Empty for a new product. For a change: what is live next to what was asked for. */
  edits: z.array(z.object({ field: z.enum(editFields), before: z.string(), after: z.string() })),
})
export type ProductRequestDto = z.infer<typeof productRequestSchema>
/** The oldest requests first. `total` says how many wait. */
export const productRequestsSchema = z.object({ rows: z.array(productRequestSchema), total: count })

/** The request the admin looked at. A change sent since then is not approved with it. */
export const approveProductSchema = z.object({ requestedAt: z.iso.datetime() })
export const approveAllSchema = z.object({ storeId: id.optional(), /** Nothing sent after this moment is approved. */ until: z.iso.datetime() })
export const approvedSchema = z.object({ approved: count })

/* ---------- Products ---------- */

export const adminPackInputSchema = z
  .object({
    ...packInputSchema.shape,
    sku: z.string().trim().max(60).default(''),
    /** Null is the usual level. */
    lowStockAt: count.min(0).max(100_000).nullable().default(null),
    /** Left out: the count stays as it is, so a sale made meanwhile is not lost. */
    stock: count.min(0).max(100_000).nullable().optional(),
  })
  .refine((p) => p.mrpPaise === 0 || p.mrpPaise >= p.pricePaise, { path: ['mrpPaise'], message: 'The MRP cannot be below the price.' })
export const adminProductInputSchema = productInputSchema.extend({ packs: z.array(adminPackInputSchema).min(1, 'Add at least one pack size.').max(10) })
export type AdminProductInput = z.infer<typeof adminProductInputSchema>

export const adminProductSchema = productSchema.extend({
  packs: z.array(packSchema.extend({ sku: z.string(), lowStockAt: count.nullable() })),
  storeName: z.string(),
  categoryName: z.string(),
  approvalStatus: z.enum(approvalStates),
  /** What the price adjustments did to its prices so far. */
  priceAdjustBps: count,
})
export type AdminProductDto = z.infer<typeof adminProductSchema>

export const PRODUCT_PAGE = 20
export const listAdminProductsSchema = z.object({
  search: z.string().trim().max(60).optional(),
  storeId: id.optional(),
  categoryId: id.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
export const adminProductsSchema = z.object({ rows: z.array(adminProductSchema), total: count })
export const removedSchema = z.object({ /** False: it was ordered before, so it was only switched off. */ deleted: z.boolean() })

/* ---------- Categories ---------- */

export const adminCategorySchema = categorySchema.extend({ productCount: count, subCount: count })
export type AdminCategoryDto = z.infer<typeof adminCategorySchema>
