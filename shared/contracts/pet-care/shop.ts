import { z } from 'zod'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { daySchema, paymentStatuses, sizes, species } from './index'

/**
 * Contracts for pet food (M08-F08) and accessories (M08-F09). A product and its variants are one shared record, checked by our team.
 * Sellers put their price and their batches on a variant, so one page of a product lists all sellers. An order has one seller.
 * Money is whole paise, weight whole grams, a neck whole millimetres and a length whole centimetres.
 */

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()
const photo = imageSchema.refine((image) => image !== '', 'Choose a photo.')

/* ---------- Settings ---------- */

export const shopSettings = z.object({
  /** The stock is held this long while the owner pays. */
  payMinutes: z.number().int().min(5).max(120).default(10),
  /** A seller packs an order within this time, or it is rejected and the money goes back. */
  packHours: z.number().int().min(1).max(168).default(24),
  /** Food with less than this left is not sold. */
  minDaysLeft: z.number().int().min(0).max(365).default(30),
  /** Food with less than this left shows its date clearly. */
  soonDays: z.number().int().min(0).max(730).default(90),
  returnDays: z.number().int().min(0).max(60).default(7),
})
export const shopSettingFields: SettingField<keyof z.infer<typeof shopSettings>>[] = [
  { key: 'payMinutes', label: 'Time to pay (minutes)', kind: 'count', min: 5, max: 120, note: 'The stock is held for so long.' },
  { key: 'packHours', label: 'Time to pack (hours)', kind: 'count', min: 1, max: 168, note: 'After that the owner gets the money back.' },
  { key: 'minDaysLeft', label: 'Food is hidden with less left than (days)', kind: 'count', max: 365 },
  { key: 'soonDays', label: 'The date is shown clearly under (days)', kind: 'count', max: 730 },
  { key: 'returnDays', label: 'Return or exchange within (days)', kind: 'count', max: 60 },
]

/* ---------- Statuses ---------- */

export const shopOrderStates = [
  'awaiting_payment', 'placed', 'packed', 'shipped', 'delivered', 'return_requested', 'returned', 'completed', 'rejected', 'cancelled',
] as const
export type ShopOrderState = (typeof shopOrderStates)[number]

/* ---------- The shared product ---------- */

export const productKinds = ['food', 'accessory'] as const
export type ProductKind = (typeof productKinds)[number]
export const foodCategories = ['dry', 'wet', 'treat', 'prescription'] as const
export const accessoryCategories = ['collar', 'toy', 'bed'] as const
export const productCategories = [...foodCategories, ...accessoryCategories] as const
export type ProductCategory = (typeof productCategories)[number]
export const categoryNames: Record<ProductCategory, string> = {
  dry: 'Dry food', wet: 'Wet food', treat: 'Treats', prescription: 'Prescription diet', collar: 'Collars', toy: 'Toys', bed: 'Beds',
}
export const kindOfCategory = (category: ProductCategory): ProductKind => ((foodCategories as readonly string[]).includes(category) ? 'food' : 'accessory')

export const lifeStages = ['young', 'adult', 'senior'] as const
export type LifeStage = (typeof lifeStages)[number]
export const lifeStageNames: Record<LifeStage, string> = { young: 'Young', adult: 'Adult', senior: 'Senior' }
/** What a pet can be allergic to. The allergies of a profile are free words, so they are compared with these and with the ingredients. */
export const allergens = ['chicken', 'beef', 'lamb', 'fish', 'egg', 'dairy', 'wheat', 'corn', 'soy'] as const
export type Allergen = (typeof allergens)[number]
export const chewStrengths = ['light', 'medium', 'strong'] as const

const range = { min: z.number().int().min(1), max: z.number().int().max(1_000_000) }
/** A size or colour of a product. Each has its own price and stock at every seller. */
export const variantInputSchema = z.object({
  /** Only when our team edits a product: which saved variant this is, so that its sellers stay with it. */
  id: z.uuid().optional(),
  /** "3 kg", or "Red, medium" */
  name: text(60).min(1, 'Enter the size or weight.'),
  colour: text(30).default(''),
  /** "M" */
  size: text(20).default(''),
  barcode: z.string().trim().regex(/^(\d{8}|\d{12,14})?$/, 'A barcode has 8, 12, 13 or 14 digits.').default(''),
  image: imageSchema.default(''),
  /** Food only, for the price per kg. */
  netGrams: z.number().int().min(1).max(100_000).nullable().default(null),
  /** A collar: the neck it fits. */
  neckMm: z.object(range).nullable().default(null),
  /** The weight of the pet it is made for. */
  petGrams: z.object(range).nullable().default(null),
  /** A bed: the length of the pet it fits. */
  lengthCm: z.object(range).nullable().default(null),
})
export type VariantInput = z.infer<typeof variantInputSchema>

export const productInputSchema = z
  .object({
    category: z.enum(productCategories),
    name: text(120).min(2, 'Enter the name.'),
    brand: text(60).min(1, 'Enter the brand.'),
    about: text(1000).default(''),
    images: z.array(photo).max(6).default([]),
    species: z.array(z.enum(species)).min(1, 'Choose the animals.'),
    /** The breed sizes it is for. Empty: all. */
    sizes: z.array(z.enum(sizes)).default([]),
    /** Empty: all ages. */
    stages: z.array(z.enum(lifeStages)).default([]),
    /** Food only: as printed on the pack. */
    ingredients: text(2000).default(''),
    allergens: z.array(z.enum(allergens)).default([]),
    /** Accessories only. */
    material: text(120).default(''),
    chewStrength: z.enum(['', ...chewStrengths]).default(''),
    isWashable: z.boolean().default(false),
    /** Shows a choking warning for small pets. */
    hasSmallParts: z.boolean().default(false),
    /** How to measure, and what to watch out for. */
    sizeGuide: text(1000).default(''),
    safetyNote: text(500).default(''),
    variants: z.array(variantInputSchema).min(1, 'Add a size or weight.').max(40),
  })
  .superRefine((v, context) => {
    const wrong = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    const isFood = kindOfCategory(v.category) === 'food'
    if (isFood && !v.ingredients) wrong('ingredients', 'Enter the ingredients as printed on the pack.')
    if (isFood && v.variants.some(({ netGrams }) => !netGrams)) wrong('variants', 'Enter the weight of each pack.')
    if (v.category === 'collar' && (!v.sizeGuide || v.variants.some(({ neckMm }) => !neckMm))) wrong('sizeGuide', 'A collar needs a size guide and the neck each size fits.')
    if (v.category === 'bed' && (!v.sizeGuide || v.variants.some(({ lengthCm }) => !lengthCm))) wrong('sizeGuide', 'A bed needs a size guide and the length each size fits.')
    if (v.category === 'toy' && !v.chewStrength) wrong('chewStrength', 'Choose how strongly the pet may chew.')
    if (v.variants.some((one) => [one.neckMm, one.petGrams, one.lengthCm].some((r) => r && r.max < r.min))) wrong('variants', 'The largest value is below the smallest.')
  })
export type ProductInput = z.infer<typeof productInputSchema>

export const variantSchema = z.object({ ...variantInputSchema.shape, id: z.uuid() })
export type VariantDto = z.infer<typeof variantSchema>
export const productStatuses = ['pending', 'approved', 'rejected'] as const
export const productSchema = z.object({
  ...productInputSchema.shape,
  id: z.uuid(),
  kind: z.enum(productKinds),
  variants: z.array(variantSchema),
  /** Customers see it only when our team has approved it. */
  status: z.enum(productStatuses),
  rejectionReason: z.string(),
  createdAt: at,
})
export type ProductDto = z.infer<typeof productSchema>

/* ---------- What a customer finds ---------- */

export const browseProductsSchema = z.object({
  /** Left out by someone who only looks around: then everything is shown, without warnings about a pet. */
  petId: z.uuid().optional(),
  kind: z.enum(productKinds).optional(),
  category: z.enum(productCategories).optional(),
  search: text(60).default(''),
  sort: z.enum(['price', 'per_kg', 'name']).default('price'),
})
/** What this pet must be careful with. "allergy" names the allergens that match its profile. */
export const productWarningSchema = z.object({ kind: z.enum(['allergy', 'choking', 'prescription', 'expires_soon', 'size']), text: z.string() })
export type ProductWarning = z.infer<typeof productWarningSchema>
export const productCardSchema = z.object({
  id: z.uuid(), kind: z.enum(productKinds), category: z.enum(productCategories), name: z.string(), brand: z.string(), image: z.string(),
  /** The cheapest seller, without delivery. */
  fromPaise: paise,
  /** The cheapest price for 1 kg. Null for accessories. */
  perKgPaise: paise.nullable(),
  sellers: z.number().int(),
  warnings: z.array(productWarningSchema),
})
export type ProductCard = z.infer<typeof productCardSchema>

export const offerSchema = z.object({
  id: z.uuid(),
  seller: z.object({ id: z.uuid(), name: z.string(), city: z.string(), rating: z.number(), ratingCount: z.number().int() }),
  pricePaise: paise,
  deliveryPaise: paise,
  /** One piece with its delivery. The sellers are sorted by this. */
  totalPaise: paise,
  deliveryDays: z.number().int(),
  perKgPaise: paise.nullable(),
  /** Food: the date on the pack that would be sent. */
  expiresOn: daySchema.nullable(),
  /** So many can be bought now, at most 10. */
  available: z.number().int(),
})
export type OfferDto = z.infer<typeof offerSchema>

export const vetNoteSchema = z.object({ id: z.uuid(), petId: z.uuid(), vetName: z.string(), validUntil: daySchema, uploadedAt: at })
export type VetNoteDto = z.infer<typeof vetNoteSchema>
/** The words beside the file, which is in the field "file". It is a private paper: only the seller of an order with it and our team see it. */
export const uploadVetNoteSchema = z.object({ petId: z.uuid(), vetName: text(120).min(2, 'Enter the vet.'), validUntil: daySchema })

export const productPageSchema = z.object({
  product: productSchema,
  warnings: z.array(productWarningSchema),
  /** The size that fits the latest neck, length or weight of the pet. */
  suggestion: z.object({ variantId: z.uuid(), why: z.string() }).nullable(),
  /** What the profile lacks for a suggestion. */
  missing: z.enum(['neck', 'length', 'weight']).nullable(),
  /** All sellers of each variant, the cheapest total first. */
  offers: z.array(z.object({ variantId: z.uuid(), offers: z.array(offerSchema) })),
  /** A pack that ends before this day shows its date clearly. It depends on the size and the seller, so it is not among the warnings here. */
  soonBefore: daySchema,
  needsVetNote: z.boolean(),
  /** A note of this pet that is still valid. */
  vetNote: vetNoteSchema.nullable(),
})
export type ProductPage = z.infer<typeof productPageSchema>
export const vetNotesQuerySchema = z.object({ petId: z.uuid() })
export const productPageQuerySchema = z.object({ petId: z.uuid().optional() })

/* ---------- Buying ---------- */

export const MAX_QUANTITY = 10
const items = z
  .array(z.object({ offerId: z.uuid(), quantity: z.number().int().min(1).max(MAX_QUANTITY) }))
  .min(1, 'Your basket is empty.').max(20).refine((list) => new Set(list.map(({ offerId }) => offerId)).size === list.length, 'A product is there twice.')
export const quoteShopSchema = z.object({ petId: z.uuid(), items })
export type QuoteShop = z.infer<typeof quoteShopSchema>
export const shopQuoteSchema = z.object({
  seller: z.object({ id: z.uuid(), name: z.string(), deliveryDays: z.number().int() }),
  lines: z.array(z.object({
    offerId: z.uuid(), productId: z.uuid(), variantId: z.uuid(), name: z.string(), variant: z.string(), image: z.string(), quantity: z.number().int(), pricePaise: paise,
    /** Fewer than asked for. Another seller of the same variant is offered with the new price. It is never changed without asking. */
    available: z.number().int(), other: offerSchema.nullable(),
    warnings: z.array(productWarningSchema),
  })),
  itemsPaise: paise, deliveryPaise: paise, totalPaise: paise,
  needsVetNote: z.boolean(), vetNote: vetNoteSchema.nullable(),
  /** Everything is there, so it can be ordered. */
  canOrder: z.boolean(),
})
export type ShopQuote = z.infer<typeof shopQuoteSchema>

export const buyProductsSchema = z.object({
  ...quoteShopSchema.shape,
  address: addressSchema,
  /** The owner read the allergy warning. Without it such an order is refused. */
  isWarningRead: z.boolean().default(false),
  vetNoteId: z.uuid().nullable().default(null),
  expectedTotalPaise: paiseSchema,
})
export type BuyProducts = z.infer<typeof buyProductsSchema>

/* ---------- Returns, exchanges and safety ---------- */

export const returnReasons = ['wrong_size', 'wrong_item', 'damaged', 'not_needed', 'pet_refuses'] as const
export type ReturnReason = (typeof returnReasons)[number]
export const returnReasonNames: Record<ReturnReason, string> = {
  wrong_size: 'Wrong size', wrong_item: 'Not what I ordered', damaged: 'Arrived damaged', not_needed: 'I do not need it', pet_refuses: 'My pet does not like it',
}
/** One return for an order. An exchange is for the wrong size only, once, into another variant of the same product and seller. */
export const askReturnSchema = z.object({
  kind: z.enum(['return', 'exchange']),
  lineId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  reason: z.enum(returnReasons),
  note: text(500).default(''),
  photos: z.array(photo).max(6).default([]),
  /** Food: still sealed. Accessories: clean and unused. Only a damaged or wrong item may come back without it. */
  isUnused: z.boolean(),
  /** The variant that is wanted instead. */
  offerId: z.uuid().nullable().default(null),
}).refine((v) => (v.kind === 'exchange') === (v.offerId !== null), { path: ['offerId'], message: 'Choose the size you want instead.' })
export type AskReturn = z.infer<typeof askReturnSchema>
/** "timed_out": the seller agreed and never said that it came back, so the owner got the money. */
export const returnStatuses = ['requested', 'approved', 'received', 'rejected', 'timed_out'] as const
export const shopReturnSchema = z.object({
  kind: z.enum(['return', 'exchange']), lineId: z.uuid(), quantity: z.number().int(), reason: z.enum(returnReasons), note: z.string(), photos: z.array(z.string()),
  status: z.enum(returnStatuses),
  /** What the seller answered. */
  answer: z.string(),
  /** The exchange: what is sent instead, and how. */
  wanted: z.string(), carrier: z.string(), trackingNumber: z.string(),
  refundPaise: paise, createdAt: at,
})
export type ShopReturn = z.infer<typeof shopReturnSchema>

export const safetyKinds = ['ill', 'broke', 'other'] as const
export const safetyReportInputSchema = z.object({ lineId: z.uuid(), kind: z.enum(safetyKinds), note: text(1000).min(3, 'Write what happened.'), photos: z.array(photo).max(6).default([]) })
export type SafetyReportInput = z.infer<typeof safetyReportInputSchema>

/* ---------- An order ---------- */

export const fits = ['small', 'right', 'large'] as const
export const shopReviewSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(500).default(''), fit: z.enum(fits).nullable().default(null) })
export type ShopReview = z.infer<typeof shopReviewSchema>

export const shopOrderSchema = z.object({
  id: z.uuid(),
  status: z.enum(shopOrderStates),
  pet: z.object({ id: z.uuid(), name: z.string(), species: z.enum(species) }),
  seller: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), city: z.string() }),
  lines: z.array(z.object({
    id: z.uuid(), offerId: z.uuid(), productId: z.uuid(), variantId: z.uuid(), category: z.enum(productCategories), name: z.string(), variant: z.string(), image: z.string(),
    quantity: z.number().int(), pricePaise: paise,
    /** The batches it comes from, for the seller and for a safety report. */
    batches: z.array(z.object({ code: z.string(), expiresOn: daySchema.nullable(), quantity: z.number().int() })),
    /** Our team stopped a batch of this line. The owner must not use it. */
    isStopped: z.boolean(),
  })),
  address: addressSchema,
  itemsPaise: paise, deliveryPaise: paise, totalPaise: paise, paidPaise: paise, duePaise: paise, refundPaise: paise,
  paymentStatus: z.enum(paymentStatuses),
  canPayOnline: z.boolean(),
  payBy: at.nullable(),
  /** The seller packs it before this. */
  packBy: at.nullable(),
  vetNote: vetNoteSchema.nullable(),
  carrier: z.string(), trackingNumber: z.string(),
  packedAt: at.nullable(), shippedAt: at.nullable(), deliveredAt: at.nullable(),
  /** The last day for a return or exchange. Null: it did not arrive yet, or nothing can come back. */
  returnUntil: daySchema.nullable(),
  /** Lines that can come back now. A used toy and opened food never can, except when damaged or wrong. */
  returnableLineIds: z.array(z.uuid()),
  return: shopReturnSchema.nullable(),
  canCancel: z.boolean(),
  cancelReason: z.string(),
  review: z.object({ rating: z.number().int(), comment: z.string(), fit: z.enum(fits).nullable() }).nullable(),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: at,
})
export type ShopOrderDto = z.infer<typeof shopOrderSchema>
/** Our team ends an order. `isBack` is needed for one that was sent: only a parcel that is back at the seller can be sold again. */
export const endShopOrderSchema = z.object({ note: text(500).min(3, 'Write the reason.'), isBack: z.boolean().optional() })
export type EndShopOrder = z.infer<typeof endShopOrderSchema>
export const listShopOrdersSchema = z.object({ status: z.enum(shopOrderStates).optional() })

/* ---------- The seller ---------- */

export const shopTermsSchema = z.object({
  deliveryPaise: paiseSchema.max(1_000_000).default(0),
  /** Free delivery from this amount. 0: never free. */
  freeFromPaise: paiseSchema.max(10_000_000).default(0),
  deliveryDays: z.number().int().min(1, 'At least 1 day.').max(30).default(4),
})
export type ShopTerms = z.infer<typeof shopTermsSchema>
export const catalogueQuerySchema = z.object({ search: text(60).default(''), category: z.enum(productCategories).optional() })

export const offerInputSchema = z.object({ variantId: z.uuid(), pricePaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000), isActive: z.boolean().default(true) })
export type OfferInput = z.infer<typeof offerInputSchema>
/** Food needs the date on the pack. For accessories it is null. */
export const batchInputSchema = z.object({ code: text(60).min(1, 'Enter the batch.'), expiresOn: daySchema.nullable().default(null), stock: z.number().int().min(0).max(100_000) })
export type BatchInput = z.infer<typeof batchInputSchema>
/** `seenStock` is what the seller saw. When pieces were sold since, the new number is refused with STOCK_CHANGED. */
export const changeBatchSchema = z.object({ ...batchInputSchema.shape, seenStock: z.number().int().min(0) })
export type ChangeBatch = z.infer<typeof changeBatchSchema>
export const ownedOfferSchema = z.object({
  id: z.uuid(), pricePaise: paise, isActive: z.boolean(),
  product: productSchema.pick({ id: true, name: true, brand: true, category: true, kind: true, status: true, rejectionReason: true }),
  variant: variantSchema,
  batches: z.array(z.object({ id: z.uuid(), code: z.string(), expiresOn: daySchema.nullable(), stock: z.number().int(), isStopped: z.boolean(), isExpiring: z.boolean() })),
  /** What customers can buy now, without batches that end too soon or were stopped. */
  available: z.number().int(),
})
export type OwnedOffer = z.infer<typeof ownedOfferSchema>

export const packOrderSchema = z.object({ isChecked: z.literal(true, 'Check the size, the colour and the date on the pack first.'), isVetNoteChecked: z.boolean().default(false) })
export const shipOrderSchema = z.object({ carrier: text(60).min(2, 'Enter who brings it.'), trackingNumber: text(60).default('') })
/** Rejecting a return needs a reason. "received": the item is back, and the money or the other size goes out. */
export const answerReturnSchema = z.object({ action: z.enum(['approve', 'reject', 'received']), answer: text(300).default(''), carrier: text(60).default(''), trackingNumber: text(60).default('') })
export type AnswerReturn = z.infer<typeof answerReturnSchema>
/** Why things come back, for the last 90 days, with how often a size was too small or too large. */
export const returnStatsSchema = z.array(z.object({
  product: z.string(), variant: z.string(), sold: z.number().int(), returned: z.number().int(), reasons: z.record(z.string(), z.number().int()), tooSmall: z.number().int(), tooLarge: z.number().int(),
}))
export type ReturnStats = z.infer<typeof returnStatsSchema>

/* ---------- The admin panel ---------- */

export const listProductsSchema = z.object({ status: z.enum(productStatuses).optional() })
export const adminProductSchema = z.object({ ...productSchema.shape, suggestedBy: z.string(), offers: z.number().int() })
export type AdminProduct = z.infer<typeof adminProductSchema>
export const safetyReportSchema = z.object({
  id: z.uuid(), orderId: z.uuid(), kind: z.enum(safetyKinds), note: z.string(), photos: z.array(z.string()), product: z.string(), variant: z.string(),
  seller: z.object({ name: z.string(), phone: z.string() }), customer: z.object({ name: z.string(), phone: z.string() }), pet: z.string(),
  batches: z.array(z.object({ id: z.uuid(), code: z.string(), isStopped: z.boolean(), /** Other orders with this batch. */ others: z.number().int(), reports: z.number().int() })),
  status: z.enum(['open', 'closed']), resolution: z.string(), createdAt: at,
})
export type SafetyReport = z.infer<typeof safetyReportSchema>
export const closeReportSchema = z.object({ resolution: text(1000).min(3, 'Write what was done.') })
export const stopBatchSchema = z.object({ isStopped: z.boolean(), reason: text(300).min(3, 'Write why.') })

/*
 * The API, under /pet-care.
 * Customer: GET /shop/products (browseProductsSchema → productCard[]), GET /shop/products/:id?petId (→ productPage),
 *   GET /shop/vet-notes?petId (→ vetNote[]), POST /shop/vet-notes (form with "file" → vetNote), POST /shop/quote (→ shopQuote),
 *   POST /shop/orders (buyProducts → shopOrder), GET /shop/orders, GET /shop/orders/:id, POST /shop/orders/:id/cancel {reason}, /return, /safety, /review (→ shopOrder)
 * Partner, under /partner/providers/:providerId: GET and PUT /shop/terms, GET /shop/catalogue (→ product[]), POST /shop/products (productInput → product, waits for our team),
 *   GET /shop/offers (→ ownedOffer[]), PUT /shop/offers (offerInput → ownedOffer, one for each variant), POST /shop/offers/:id/batches, PUT /shop/batches/:id (batchInput → ownedOffer),
 *   GET /shop/orders, GET /shop/orders/:id, POST /shop/orders/:id/pack, /ship, /delivered, /reject {reason}, /cancel {reason}, /answer-return (→ shopOrder),
 *   POST /shop/orders/:id/seen (→ shopOrder, changes nothing: for the button of the push card), GET /shop/orders/:id/vet-note (the file), GET /shop/returns (→ returnStats)
 * Admin: GET and POST /admin/shop/products, PUT /admin/shop/products/:id, POST /admin/shop/products/:id/decision (decisionSchema), GET /admin/shop/orders,
 *   POST /admin/shop/orders/:id/cancel {note}, GET /admin/shop/safety, POST /admin/shop/safety/:id/close, POST /admin/shop/batches/:id/stop, GET /admin/shop/orders/:id/vet-note
 */
