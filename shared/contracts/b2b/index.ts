import { z } from 'zod'
import { imageSchema } from '../files'

/**
 * Contracts of B2B Procurement (M10). Money is whole paise. A price is for one unit, before GST and before freight.
 *
 * Buying at the listed price: order placed → supplier accepts → buyer pays → dispatched → received.
 * Buying with a quotation: request (RFQ) → quotations → negotiation → the buyer accepts one → an accepted order.
 */

const id = z.uuid()
const words = (max: number) => z.string().trim().max(max, `Use at most ${max} letters.`)
const name = words(120).min(2, 'Enter at least 2 letters.')
const paise = z.number().int().min(0)
const price = z.number().int().min(1, 'Enter a price.').max(1_000_000_000, 'This price is too high.')
const quantity = z.number().int().min(1, 'Enter a quantity.').max(10_000_000, 'This quantity is too high.')
const time = z.iso.datetime()
const phone = z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.')
const pincode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.')

/** The payment tables keep whole numbers up to about Rs 2.14 crore. */
export const B2B_MAX_ORDER_PAISE = 2_000_000_000

/** The states with the code that starts their GST numbers. */
export const gstStates = [
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'],
  ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'],
  ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'],
  ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'],
  ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'],
  ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman and Nicobar Islands'],
  ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'],
] as const
const stateCodes = gstStates.map(([code]) => code) as [string, ...string[]]
export const stateName = (code: string) => gstStates.find(([one]) => one === code)?.[1] ?? ''
const stateCode = z.enum(stateCodes, 'Choose the state.')

export const gstinSchema = z
  .string()
  .transform((text) => text.replace(/\s/g, '').toUpperCase())
  .pipe(z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'This is not a GST number.'))

export const b2bUnits = ['piece', 'kg', 'gram', 'litre', 'tonne', 'quintal', 'bag', 'box', 'carton', 'pack', 'dozen', 'metre', 'sq ft', 'roll', 'set', 'pair'] as const
export const gstRates = [0, 3, 5, 12, 18, 28, 40] as const
const gstPercent = z.number().refine((rate) => (gstRates as readonly number[]).includes(rate), 'Choose a GST rate.')

/** The categories a new installation starts with, from the module's brief. */
export const b2bStartCategories = [
  'Raw Materials', 'Wholesale', 'Bulk Grocery', 'Industrial Supplies', 'Office Supplies', 'Construction Materials',
  'Packaging Materials', 'Restaurant Supplies', 'Hotel Supplies', 'Medical Supplies', 'Electronic Components', 'Agricultural Supplies',
] as const

/* ---------- Catalogue ---------- */

export const b2bCategoryInputSchema = z.object({
  name,
  image: imageSchema.default(''),
  description: words(300).default(''),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type B2bCategoryInput = z.infer<typeof b2bCategoryInputSchema>
export const b2bCategorySchema = b2bCategoryInputSchema.extend({ id, productCount: z.number().int() })
export type B2bCategory = z.infer<typeof b2bCategorySchema>

export const b2bBannerInputSchema = z.object({
  title: words(80).default(''),
  subtitle: words(120).default(''),
  image: imageSchema.refine((image) => image !== '', 'Choose a picture.'),
  categoryId: id.nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type B2bBannerInput = z.infer<typeof b2bBannerInputSchema>
export const b2bBannerSchema = b2bBannerInputSchema.extend({ id })
export type B2bBanner = z.infer<typeof b2bBannerSchema>

/** From this quantity on, one unit costs this much. */
export const b2bTierSchema = z.object({ minQuantity: quantity, pricePaise: price })
export type B2bTier = z.infer<typeof b2bTierSchema>

const specSchema = z.object({ label: words(60).min(1, 'Enter a name.'), value: words(200).min(1, 'Enter a value.') })

export const b2bProductInputSchema = z
  .object({
    categoryId: id,
    name,
    brand: words(80).default(''),
    description: words(3000).default(''),
    images: z.array(imageSchema).max(8).default([]),
    unit: z.enum(b2bUnits),
    moq: quantity,
    /** The price at the minimum quantity. */
    pricePaise: price,
    tiers: z.array(b2bTierSchema).max(6, 'At most 6 price slabs.').default([]),
    gstPercent,
    hsn: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})$/, 'The HSN code has 4, 6 or 8 digits.'),
    stock: z.number().int().min(0).max(100_000_000),
    leadDays: z.number().int().min(0).max(365).default(3),
    specs: z.array(specSchema).max(20).default([]),
    isActive: z.boolean().default(true),
  })
  .superRefine(({ moq, pricePaise, tiers }, context) => {
    let before = { minQuantity: moq, pricePaise }
    tiers.forEach((tier) => {
      const isWrong = tier.minQuantity <= before.minQuantity || tier.pricePaise >= before.pricePaise
      if (isWrong) context.addIssue({ code: 'custom', message: 'Each price slab needs a higher quantity and a lower price than the one before.', path: ['tiers'] })
      before = tier
    })
  })
export type B2bProductInput = z.infer<typeof b2bProductInputSchema>

/** What one unit costs at this quantity. */
export const unitPriceOf = (product: { pricePaise: number; tiers: readonly B2bTier[] }, count: number) =>
  product.tiers.reduce((now, tier) => (count >= tier.minQuantity ? tier.pricePaise : now), product.pricePaise)

export const b2bReviewStates = ['pending', 'approved', 'rejected'] as const
export type B2bReviewState = (typeof b2bReviewStates)[number]
const reviewState = z.enum(b2bReviewStates)

export const b2bSupplierCardSchema = z.object({
  id,
  name: z.string(),
  logo: z.string(),
  city: z.string(),
  state: z.string(),
  isFeatured: z.boolean(),
  rating: z.number(),
  ratingCount: z.number().int(),
  productCount: z.number().int(),
})
export type B2bSupplierCard = z.infer<typeof b2bSupplierCardSchema>

export const b2bProductSchema = z.object({
  id,
  categoryId: id,
  categoryName: z.string(),
  supplier: b2bSupplierCardSchema.pick({ id: true, name: true, city: true, rating: true, ratingCount: true }),
  name: z.string(),
  brand: z.string(),
  description: z.string(),
  images: z.array(z.string()),
  unit: z.string(),
  moq: z.number().int(),
  pricePaise: paise,
  tiers: z.array(b2bTierSchema),
  gstPercent: z.number(),
  hsn: z.string(),
  stock: z.number().int(),
  leadDays: z.number().int(),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
  isFeatured: z.boolean(),
})
export type B2bProduct = z.infer<typeof b2bProductSchema>
/** The same with what only its supplier and the admin may know. */
export const b2bOwnProductSchema = b2bProductSchema.extend({ isActive: z.boolean(), status: reviewState, rejectionReason: z.string() })
export type B2bOwnProduct = z.infer<typeof b2bOwnProductSchema>

export const b2bSorts = ['popular', 'price_low', 'price_high', 'newest'] as const
export type B2bSort = (typeof b2bSorts)[number]
export const B2B_PAGE_SIZE = 20
export const b2bProductQuerySchema = z.object({
  q: words(60).default(''),
  category: id.optional(),
  supplier: id.optional(),
  sort: z.enum(b2bSorts).default('popular'),
  /** Only what can be ordered with this quantity or less. */
  maxMoq: z.coerce.number().int().min(1).optional(),
  page: z.coerce.number().int().min(0).max(500).default(0),
})
export type B2bProductQuery = z.infer<typeof b2bProductQuerySchema>
export const b2bProductPageSchema = z.object({ products: z.array(b2bProductSchema), hasMore: z.boolean() })

export const b2bSupplierPageSchema = b2bSupplierCardSchema.extend({
  about: z.string(),
  gstin: z.string(),
  since: time,
  reviews: z.array(z.object({ rating: z.number().int(), review: z.string(), createdAt: time })),
})
export type B2bSupplierPage = z.infer<typeof b2bSupplierPageSchema>
export const b2bSupplierQuerySchema = z.object({ q: words(60).default(''), category: id.optional() })

/* ---------- Settings ---------- */

export const b2bHomeSections = ['banners', 'categories', 'rfq', 'featured', 'suppliers', 'newest'] as const
export type B2bHomeSection = (typeof b2bHomeSections)[number]
const sectionSchema = z.object({ key: z.enum(b2bHomeSections), title: words(60), isShown: z.boolean() })
const startSections: z.infer<typeof sectionSchema>[] = [
  { key: 'banners', title: 'Banners', isShown: true },
  { key: 'categories', title: 'Shop by Category', isShown: true },
  { key: 'rfq', title: 'Need a better price?', isShown: true },
  { key: 'featured', title: 'Featured Products', isShown: true },
  { key: 'suppliers', title: 'Verified Suppliers', isShown: true },
  { key: 'newest', title: 'New Arrivals', isShown: true },
]

/** The words of the app's first page that are not the title of a section. An empty one is not shown. */
export const b2bHomeTextsSchema = z.object({
  title: words(40).min(1, 'Enter a title for the B2B page.').default('B2B Procurement'),
  subtitle: words(80).default('Buy in bulk from verified suppliers'),
  searchHint: words(60).default('Search products, brands and suppliers'),
  /** Under the search: a shield, a receipt and a coupon. */
  trust: z.tuple([words(24), words(24), words(24)]).default(['Verified suppliers', 'GST invoice', 'Bulk prices']),
  bannerButton: words(20).default('Shop now'),
  rfqText: words(200).default('Tell us what you need. Suppliers send their price, and you compare and negotiate.'),
  rfqButton: words(30).min(1, 'Enter the name of the quotation button.').default('Request quotations'),
})
export type B2bHomeTexts = z.infer<typeof b2bHomeTextsSchema>
export const b2bStartTexts = b2bHomeTextsSchema.parse({})

export const b2bSettingsSchema = z.object({
  /** Infinity's share of the goods, without GST and freight. */
  commissionPercent: z.number().min(0).max(50).default(5),
  onlineEnabled: z.boolean().default(true),
  bankTransferEnabled: z.boolean().default(false),
  /** The account buyers send a bank transfer to. */
  bankDetails: words(500).default(''),
  buyersNeedApproval: z.boolean().default(true),
  productsNeedApproval: z.boolean().default(true),
  /** A supplier who does not answer an order in this time loses it. */
  answerHours: z.number().int().min(1).max(720).default(48),
  /** An accepted order that is not paid in this time is cancelled. */
  payDays: z.number().int().min(1).max(60).default(5),
  maxSuppliersPerRfq: z.number().int().min(1).max(50).default(10),
  minWithdrawalPaise: paise.default(10_000),
  sections: z
    .array(sectionSchema)
    .refine((list) => new Set(list.map(({ key }) => key)).size === b2bHomeSections.length, 'Every section must be in the list once.')
    .default(startSections),
  texts: b2bHomeTextsSchema.default(b2bStartTexts),
})
export type B2bSettings = z.infer<typeof b2bSettingsSchema>

/** What the apps may know of the settings. The bank account is shown only on an order that waits for payment. */
export const b2bConfigSchema = b2bSettingsSchema.pick({ onlineEnabled: true, bankTransferEnabled: true, buyersNeedApproval: true, answerHours: true, payDays: true, maxSuppliersPerRfq: true })
export type B2bConfig = z.infer<typeof b2bConfigSchema>

export const b2bHomeSchema = z.object({
  texts: b2bHomeTextsSchema.default(b2bStartTexts),
  sections: z.array(sectionSchema),
  banners: z.array(b2bBannerSchema),
  categories: z.array(b2bCategorySchema),
  featured: z.array(b2bProductSchema),
  newest: z.array(b2bProductSchema),
  suppliers: z.array(b2bSupplierCardSchema),
})
export type B2bHome = z.infer<typeof b2bHomeSchema>

/* ---------- The buyer's business ---------- */

export const b2bAddressSchema = z.object({
  line: words(200).min(5, 'Enter the address.'),
  city: words(80).min(2, 'Enter the city.'),
  stateCode,
  pincode,
})
export type B2bAddress = z.infer<typeof b2bAddressSchema>

export const b2bBusinessTypes = ['Retailer', 'Wholesaler', 'Manufacturer', 'Restaurant', 'Hotel', 'Office', 'Contractor', 'Clinic or hospital', 'Farm', 'Other'] as const
export const b2bBuyerInputSchema = z
  .object({
    companyName: name,
    gstin: gstinSchema,
    businessType: z.enum(b2bBusinessTypes),
    contactName: name,
    email: z.union([z.literal(''), z.email('This is not an email address.')]).default(''),
    address: b2bAddressSchema,
  })
  .refine(({ gstin, address }) => gstin.startsWith(address.stateCode), { message: 'The first two digits of the GST number are those of another state.', path: ['gstin'] })
export type B2bBuyerInput = z.infer<typeof b2bBuyerInputSchema>
export const b2bBuyerSchema = z.object({
  companyName: z.string(),
  gstin: z.string(),
  businessType: z.string(),
  contactName: z.string(),
  email: z.string(),
  address: b2bAddressSchema,
  status: reviewState,
  rejectionReason: z.string(),
})
export type B2bBuyer = z.infer<typeof b2bBuyerSchema>
/** Null until the customer has registered their business. */
export const b2bMyBuyerSchema = b2bBuyerSchema.nullable()

/* ---------- Orders ---------- */

export const b2bOrderStates = ['placed', 'accepted', 'paid', 'dispatched', 'delivered', 'rejected', 'cancelled'] as const
export type B2bOrderState = (typeof b2bOrderStates)[number]
export const b2bOrderStateNames: Record<B2bOrderState, string> = {
  placed: 'Waiting for supplier',
  accepted: 'Waiting for payment',
  paid: 'Paid',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  rejected: 'Refused by supplier',
  cancelled: 'Cancelled',
}

export const b2bPaymentMethods = ['online', 'bank_transfer'] as const
export type B2bPaymentMethod = (typeof b2bPaymentMethods)[number]

export const b2bLineSchema = z.object({
  productId: id.nullable(),
  name: z.string(),
  image: z.string(),
  hsn: z.string(),
  unit: z.string(),
  quantity,
  pricePaise: paise,
  gstPercent: z.number(),
  amountPaise: paise,
  gstPaise: paise,
})
export type B2bLine = z.infer<typeof b2bLineSchema>

export const b2bBillSchema = z.object({ lines: z.array(b2bLineSchema), goodsPaise: paise, gstPaise: paise, freightPaise: paise, totalPaise: paise })
export type B2bBill = z.infer<typeof b2bBillSchema>

/** A cart is always for one supplier: each supplier gets their own purchase order. */
export const b2bCartSchema = z.object({
  supplierId: id,
  items: z
    .array(z.object({ productId: id, quantity }))
    .min(1, 'Your cart is empty.')
    .max(50)
    .refine((items) => new Set(items.map(({ productId }) => productId)).size === items.length, 'A product is in the cart twice.'),
})
export type B2bCart = z.infer<typeof b2bCartSchema>

const forOrder = {
  deliverTo: b2bAddressSchema,
  paymentMethod: z.enum(b2bPaymentMethods),
  /** The buyer's own number for this purchase. */
  poReference: words(40).default(''),
  note: words(500).default(''),
}
/** The total the buyer has seen. If prices moved since, the order is refused instead of costing more. */
export const b2bPlaceOrderSchema = b2bCartSchema.extend({ ...forOrder, expectedTotalPaise: paise })
export type B2bPlaceOrder = z.infer<typeof b2bPlaceOrderSchema>

const partySchema = z.object({ name: z.string(), gstin: z.string(), address: z.string(), stateCode: z.string(), phone: z.string() })
export type B2bParty = z.infer<typeof partySchema>

export const b2bOrderSchema = z.object({
  id,
  number: z.string(),
  status: z.enum(b2bOrderStates),
  createdAt: time,
  isFromQuote: z.boolean(),
  supplierId: id,
  supplier: partySchema,
  buyer: partySchema,
  deliverTo: b2bAddressSchema,
  poReference: z.string(),
  note: z.string(),
  bill: b2bBillSchema,
  paymentMethod: z.enum(b2bPaymentMethods),
  isPaid: z.boolean(),
  payBy: time.nullable(),
  /** Only for the buyer, while a bank transfer is waited for. */
  bankDetails: z.string(),
  /** "submitted" waits for the admin to find the money. */
  transferStatus: z.enum(['none', 'submitted', 'rejected']),
  transferReference: z.string(),
  transport: z.string(),
  trackingNumber: z.string(),
  dispatchedAt: time.nullable(),
  deliveredAt: time.nullable(),
  invoiceNumber: z.string(),
  invoiceDate: time.nullable(),
  cancelReason: z.string(),
  rating: z.number().int().nullable(),
  review: z.string(),
  history: z.array(z.object({ status: z.string(), at: time })),
})
export type B2bOrder = z.infer<typeof b2bOrderSchema>
export const b2bOrdersSchema = z.array(b2bOrderSchema)

export const b2bReasonSchema = z.object({ reason: words(200).min(3, 'Enter the reason.') })
export const b2bTransferSchema = z.object({ reference: words(60).min(6, 'Enter the UTR or reference number of the transfer.') })
export const b2bDispatchSchema = z.object({ transport: words(80).min(2, 'Enter who transports it.'), trackingNumber: words(60).default('') })
export const b2bReviewInputSchema = z.object({ rating: z.number().int().min(1).max(5), review: words(500).default('') })

/** GST is split in two halves inside one state, and is IGST between two states. */
export const isSameState = (order: { supplier: B2bParty; deliverTo: { stateCode: string } }) => order.supplier.stateCode === order.deliverTo.stateCode

/* ---------- RFQ, quotations and negotiation ---------- */

export const b2bRfqInputSchema = z.object({
  /** Asked from the page of a product. */
  productId: id.nullable().default(null),
  categoryId: id,
  title: name,
  details: words(2000).default(''),
  quantity,
  unit: z.enum(b2bUnits),
  targetPricePaise: price.nullable().default(null),
  deliverTo: b2bAddressSchema,
  /** The last day a supplier can answer, as "2027-01-31". */
  closesOn: z.iso.date('Choose the last day for quotations.'),
  supplierIds: z.array(id).min(1, 'Choose at least one supplier.').max(50),
})
export type B2bRfqInput = z.infer<typeof b2bRfqInputSchema>

export const b2bQuoteStates = ['sent', 'accepted', 'rejected'] as const
export const b2bQuoteInputSchema = z.object({
  pricePaise: price,
  gstPercent,
  hsn: z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})$/, 'The HSN code has 4, 6 or 8 digits.'),
  freightPaise: paise.max(100_000_000).default(0),
  leadDays: z.number().int().min(0).max(365),
  validUntil: z.iso.date('Choose until when the price is valid.'),
  message: words(500).default(''),
})
export type B2bQuoteInput = z.infer<typeof b2bQuoteInputSchema>

/** One line of the negotiation. Without a price it is only a message. */
export const b2bOfferSchema = z.object({ id, by: z.enum(['buyer', 'supplier']), pricePaise: paise.nullable(), message: z.string(), createdAt: time })
export type B2bOffer = z.infer<typeof b2bOfferSchema>
export const b2bCounterSchema = z
  .object({ pricePaise: price.nullable().default(null), message: words(500).default('') })
  .refine(({ pricePaise, message }) => pricePaise !== null || message !== '', { message: 'Enter a price or a message.', path: ['message'] })
export type B2bCounter = z.infer<typeof b2bCounterSchema>

export const b2bQuoteSchema = z.object({
  id,
  supplier: b2bSupplierCardSchema.pick({ id: true, name: true, city: true, rating: true, ratingCount: true }),
  status: z.enum(b2bQuoteStates),
  pricePaise: paise,
  gstPercent: z.number(),
  hsn: z.string(),
  freightPaise: paise,
  leadDays: z.number().int(),
  validUntil: time,
  /** With GST and freight, for the whole quantity. */
  totalPaise: paise,
  /** The price the buyer asked for last, while the supplier has not answered it. */
  counterPaise: paise.nullable(),
  offers: z.array(b2bOfferSchema),
  updatedAt: time,
})
export type B2bQuote = z.infer<typeof b2bQuoteSchema>

export const b2bRfqStates = ['open', 'awarded', 'closed'] as const
const rfqFields = {
  id,
  number: z.string(),
  status: z.enum(b2bRfqStates),
  title: z.string(),
  details: z.string(),
  categoryName: z.string(),
  quantity: z.number().int(),
  unit: z.string(),
  targetPricePaise: paise.nullable(),
  deliverTo: b2bAddressSchema,
  /** Until this moment suppliers can send their first quotation. */
  closesAt: time,
  createdAt: time,
  orderId: id.nullable(),
}
export const b2bRfqSchema = z.object({
  ...rfqFields,
  suppliers: z.array(z.object({ id, name: z.string(), answer: z.enum(['waiting', 'quoted', 'declined']) })),
  quotes: z.array(b2bQuoteSchema),
})
export type B2bRfq = z.infer<typeof b2bRfqSchema>
/** A supplier sees the company and the city of the buyer, and only their own quotation. */
export const b2bSupplierRfqSchema = z.object({
  ...rfqFields,
  buyerName: z.string(),
  answer: z.enum(['waiting', 'quoted', 'declined']),
  quote: b2bQuoteSchema.nullable(),
})
export type B2bSupplierRfq = z.infer<typeof b2bSupplierRfqSchema>

export const b2bAcceptQuoteSchema = z.object({ ...forOrder, expectedTotalPaise: paise }).omit({ deliverTo: true })
export type B2bAcceptQuote = z.infer<typeof b2bAcceptQuoteSchema>

/* ---------- The supplier, in the Vendor app ---------- */

export const b2bSupplierInputSchema = z
  .object({ name, about: words(1000).default(''), logo: imageSchema.default(''), gstin: gstinSchema, address: b2bAddressSchema })
  .refine(({ gstin, address }) => gstin.startsWith(address.stateCode), { message: 'The first two digits of the GST number are those of another state.', path: ['gstin'] })
export type B2bSupplierInput = z.infer<typeof b2bSupplierInputSchema>

export const b2bSupplierMeSchema = z.object({
  id,
  name: z.string(),
  about: z.string(),
  logo: z.string(),
  gstin: z.string(),
  /** Null until the supplier has completed their profile. Nothing can be sold before. */
  address: b2bAddressSchema.nullable(),
  isActive: z.boolean(),
  commissionPercent: z.number(),
  rating: z.number(),
  ratingCount: z.number().int(),
  balancePaise: z.number().int(),
  counts: z.object({ products: z.number().int(), newOrders: z.number().int(), toDispatch: z.number().int(), rfqs: z.number().int(), lowStock: z.number().int() }),
  monthSalesPaise: paise,
})
export type B2bSupplierMe = z.infer<typeof b2bSupplierMeSchema>
export const b2bStockSchema = z.object({ stock: z.number().int().min(0).max(100_000_000), isActive: z.boolean() })

export const b2bSupplierOrderSchema = b2bOrderSchema.extend({ commissionPaise: paise, earnPaise: paise })
export type B2bSupplierOrder = z.infer<typeof b2bSupplierOrderSchema>

export const b2bWithdrawalStates = ['asked', 'paid', 'refused'] as const
export const b2bWithdrawSchema = z.object({ amountPaise: price, payTo: words(300).min(5, 'Enter a UPI id or bank details.') })
export const b2bEarningsSchema = z.object({
  balancePaise: z.number().int(),
  minWithdrawalPaise: paise,
  entries: z.array(z.object({ id, amountPaise: z.number().int(), title: z.string(), createdAt: time })),
  withdrawals: z.array(z.object({ id, amountPaise: paise, status: z.enum(b2bWithdrawalStates), note: z.string(), createdAt: time })),
})
export type B2bEarnings = z.infer<typeof b2bEarningsSchema>

/* ---------- Admin ---------- */

export const b2bDecisionSchema = z
  .object({ approve: z.boolean(), reason: words(200).default('') })
  .refine(({ approve, reason }) => approve || reason.length >= 3, { message: 'Enter the reason.', path: ['reason'] })
export type B2bDecision = z.infer<typeof b2bDecisionSchema>

export const b2bAdminBuyerSchema = b2bBuyerSchema.extend({ accountId: id, phone: z.string(), createdAt: time, orders: z.number().int() })
export type B2bAdminBuyer = z.infer<typeof b2bAdminBuyerSchema>

export const b2bSupplierRulesSchema = z.object({ isActive: z.boolean(), isFeatured: z.boolean(), commissionPercent: z.number().min(0).max(50).nullable() })
export type B2bSupplierRules = z.infer<typeof b2bSupplierRulesSchema>
export const b2bAdminSupplierSchema = b2bSupplierCardSchema.extend({
  ...b2bSupplierRulesSchema.shape,
  phone: z.string(),
  gstin: z.string(),
  isComplete: z.boolean(),
  orders: z.number().int(),
  createdAt: time,
})
export type B2bAdminSupplier = z.infer<typeof b2bAdminSupplierSchema>

export const b2bAdminProductSchema = b2bOwnProductSchema.extend({ createdAt: time })
export type B2bAdminProduct = z.infer<typeof b2bAdminProductSchema>
export const b2bProductRulesSchema = z.object({ isFeatured: z.boolean(), categoryId: id })

export const b2bAdminOrderSchema = b2bSupplierOrderSchema.extend({ next: z.array(z.enum(b2bOrderStates)) })
export type B2bAdminOrder = z.infer<typeof b2bAdminOrderSchema>
export const b2bAdminStatusSchema = z.object({ to: z.enum(['delivered', 'cancelled']), reason: words(200).min(3, 'Enter the reason.') })
export const b2bTransferAnswerSchema = z.object({ received: z.boolean() })

export const b2bAdminRfqSchema = b2bRfqSchema.extend({ buyerName: z.string(), buyerPhone: z.string() })
export type B2bAdminRfq = z.infer<typeof b2bAdminRfqSchema>

export const b2bAdminWithdrawalSchema = z.object({
  id,
  supplierName: z.string(),
  phone: z.string(),
  amountPaise: paise,
  payTo: z.string(),
  status: z.enum(b2bWithdrawalStates),
  note: z.string(),
  createdAt: time,
})
export type B2bAdminWithdrawal = z.infer<typeof b2bAdminWithdrawalSchema>
export const b2bWithdrawalAnswerSchema = z.object({ paid: z.boolean(), note: words(200).default('') })

export const b2bDashboardSchema = z.object({
  days: z.number().int(),
  orders: z.number().int(),
  salesPaise: paise,
  commissionPaise: paise,
  openRfqs: z.number().int(),
  waiting: z.object({ buyers: z.number().int(), products: z.number().int(), transfers: z.number().int(), withdrawals: z.number().int() }),
  byStatus: z.array(z.object({ status: z.enum(b2bOrderStates), count: z.number().int() })),
  byDay: z.array(z.object({ day: z.iso.date(), orders: z.number().int(), salesPaise: paise })),
  topSuppliers: z.array(z.object({ id, name: z.string(), orders: z.number().int(), salesPaise: paise })),
  topProducts: z.array(z.object({ name: z.string(), quantity: z.number().int(), salesPaise: paise })),
})
export type B2bDashboard = z.infer<typeof b2bDashboardSchema>
