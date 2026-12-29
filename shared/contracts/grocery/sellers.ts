import { z } from 'zod'
import { adminStoreSchema } from './index'

/** Contracts for the admin's work with Grocery sellers (M03): approval, commission, reviews and the papers of a sign-up. */

export const approvalStates = ['pending', 'approved', 'rejected'] as const
export type ApprovalState = (typeof approvalStates)[number]

export const rejectSchema = z.object({ reason: z.string().trim().min(3, 'Enter a reason.').max(300) })

/* ---------- Sellers ---------- */

/** A store as the admin sees it. Customers see it when it is approved and `isActive`. */
export const adminSellerSchema = adminStoreSchema.extend({
  approvalStatus: z.enum(approvalStates),
  /** Why it was rejected. Empty otherwise. */
  rejectionReason: z.string(),
  /** When it was sent for approval, or added. */
  requestedAt: z.iso.datetime(),
  /** A seller's own registration, not one an admin added. */
  hasOwner: z.boolean(),
  rating: z.number(),
  ratingCount: z.number().int(),
})
export type AdminSellerDto = z.infer<typeof adminSellerSchema>

export const sellerCommissionSchema = z.object({ commissionBps: z.number().int().min(0).max(10_000) })

/* ---------- Reviews ---------- */

export const sellerReviewSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  storeName: z.string(),
  customerName: z.string(),
  comment: z.string(),
  rating: z.number().int(),
  createdAt: z.iso.datetime(),
})
export type SellerReviewDto = z.infer<typeof sellerReviewSchema>
/** The newest reviews. `total` says how many there are. */
export const sellerReviewsSchema = z.object({ rows: z.array(sellerReviewSchema), total: z.number().int() })
