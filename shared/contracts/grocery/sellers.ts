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

/* ---------- Sign-up documents ---------- */

export const signUpDocumentSchema = z.object({
  /** Made from the first name it had, and then never changed. */
  key: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, 'The name must start with a letter.'),
  label: z.string().trim().min(2, 'Enter a name of 2 letters or more.').max(60),
  isRequired: z.boolean(),
  /** Switched off: not asked for. */
  isActive: z.boolean(),
  asksNumber: z.boolean(),
  numberLabel: z.string().trim().max(60),
  asksExpiry: z.boolean(),
  /** Only asked of stores that sell food. */
  foodOnly: z.boolean(),
})
export type SignUpDocument = z.infer<typeof signUpDocumentSchema>

/** These can be renamed, made optional or switched off, but not removed. */
export const builtInDocuments: Record<string, string> = {
  pan: 'Built in. Used for payouts.',
  gst: 'Built in. Used for GST tax invoices.',
  fssai: 'Built in. The food licence.',
}

export const defaultDocuments: SignUpDocument[] = [
  { key: 'pan', label: 'PAN card', isRequired: true, isActive: true, asksNumber: true, numberLabel: 'PAN number', asksExpiry: false, foodOnly: false },
  { key: 'gst', label: 'GST certificate', isRequired: false, isActive: true, asksNumber: true, numberLabel: 'GST number', asksExpiry: false, foodOnly: false },
  { key: 'fssai', label: 'FSSAI licence', isRequired: true, isActive: true, asksNumber: true, numberLabel: 'FSSAI number', asksExpiry: true, foodOnly: true },
]

/** "Shop licence" → "shop_licence" */
export const documentKey = (label: string) =>
  label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'd$1')
    .slice(0, 40)

/** The whole list, in the order the seller sees it. */
export const signUpDocumentsSchema = z
  .array(signUpDocumentSchema)
  .max(20, 'At most 20 documents.')
  .refine((list) => new Set(list.map(({ key }) => key)).size === list.length, 'Two documents have the same name. Give each its own name.')
  .refine((list) => Object.keys(builtInDocuments).every((key) => list.some((d) => d.key === key)), 'PAN, GST and FSSAI can be switched off, not removed.')
  .transform((list) => list.map((d) => ({ ...d, isRequired: d.isActive && d.isRequired, numberLabel: d.asksNumber ? d.numberLabel : '' })))
