import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { addressSchema, type Address } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'

/** Contracts for Grocery & Daily Needs (M03). Money is whole paise; percentages are bps: 1550 is 15.5%. */
const price = paiseSchema.max(10_000_000, 'This price is too high.')
const bps = z.number().int().min(0).max(10_000)
const text = (max: number) => z.string().trim().max(max)
const image = imageSchema
const time = z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')])

export const storeTypes = ['grocery', 'kirana', 'supermarket', 'pet', 'electronics', 'stationery', 'general'] as const

export const groceryStates = [
  'created',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'reached_pickup',
  'picked_up',
  'reached_drop',
  'delivered',
  'cancelled_by_customer',
  'cancelled_by_restaurant',
  'cancelled_by_admin',
] as const
export type GroceryState = (typeof groceryStates)[number]

/* ---------- Settings (admin) ---------- */

export const grocerySettingsSchema = z
  .object({
    /** Added on top of the product prices. 0 when prices already include tax. */
    gstBps: bps.default(0),
    platformFeePaise: price.default(0),
    platformFeeGstBps: bps.default(1800),
    delivery: z
      .object({
        basePaise: price.default(0),
        /** Kilometres the base covers. */
        includedKm: z.number().min(0).max(100).default(0),
        perKmPaise: price.default(0),
        /** Delivery is free from this order value. 0 is never. */
        freeAbovePaise: price.default(0),
      })
      .prefault({}),
    /** 0 is no limit. */
    cashLimitPaise: price.default(0),
    maxQuantityPerItem: z.number().int().min(1).max(999).default(20),
    /** The furthest any store delivers. */
    maxRadiusKm: z.number().min(1).max(100).default(10),
    /** An order nobody accepts is cancelled after this many minutes. */
    unansweredMinutes: z.number().int().min(1).max(120).default(15),
  })
  .strict()
export type GrocerySettings = z.infer<typeof grocerySettingsSchema>

/* ---------- Stores ---------- */

export const storeInputSchema = z.object({
  name: text(120).min(2, 'Enter the store name.'),
  storeType: z.enum(storeTypes).default('grocery'),
  ownerName: text(80).min(2, 'Enter the owner name.'),
  phone: phoneSchema,
  addressLine: text(200).min(3, 'Enter the address.'),
  area: text(100).default(''),
  city: text(80).min(2, 'Enter the city.'),
  state: text(80).min(2, 'Enter the state.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  location: locationSchema,
  image: image.default(''),
  /** Both empty: always open. A close time at or before the open time runs past midnight. */
  openTime: time.default(''),
  closeTime: time.default(''),
  deliveryMinutes: z.number().int().min(5).max(180).default(30),
  minOrderPaise: price.default(0),
  serviceRadiusKm: z.number().min(1).max(100).nullable().default(null),
  commissionBps: bps.default(0),
  isAcceptingOrders: z.boolean().default(true),
  isActive: z.boolean().default(true),
})
export type StoreInput = z.infer<typeof storeInputSchema>

export const storeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  storeType: z.enum(storeTypes),
  addressLine: z.string(),
  area: z.string(),
  city: z.string(),
  image: z.string(),
  /** The average of its reviews, from 1 to 5 with one decimal. 0: not rated yet. */
  rating: z.number().default(0),
  ratingCount: z.number().int().default(0),
  deliveryMinutes: z.number().int(),
  minOrderPaise: paiseSchema,
  isOpen: z.boolean(),
  closedReason: z.string(),
  /** Only when the request had a location. */
  distanceKm: z.number().nullable(),
})
export type StoreDto = z.infer<typeof storeSchema>

export const adminStoreSchema = z.object({ ...storeInputSchema.shape, id: z.uuid(), productCount: z.number().int(), createdAt: z.iso.datetime() })
export type AdminStoreDto = z.infer<typeof adminStoreSchema>

export const browseStoresSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    /** Matches the store name or a product it sells. */
    search: text(60).optional(),
    categoryId: z.uuid().optional(),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    path: ['latitude'],
    message: 'Send both latitude and longitude.',
  })

/* ---------- Catalog ---------- */

export const categoryInputSchema = z.object({
  name: text(60).min(2, 'Enter a name.'),
  /** Empty for a main category. Only two levels. */
  parentId: z.uuid().nullable().default(null),
  image: image.default(''),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export const categorySchema = categoryInputSchema.extend({ id: z.uuid() })
export type CategoryDto = z.infer<typeof categorySchema>
export type CategoryInput = z.infer<typeof categoryInputSchema>

/** One pack size. Stock null is not counted. */
export const packInputSchema = z
  .object({
    id: z.uuid().optional(),
    label: text(40).min(1, 'Enter the pack size, such as 500 g.'),
    pricePaise: price.min(1, 'Enter a price.'),
    /** 0 is no MRP to show. */
    mrpPaise: price.default(0),
    stock: z.number().int().min(0).max(100_000).nullable().default(null),
  })
  .refine((p) => p.mrpPaise === 0 || p.mrpPaise >= p.pricePaise, { path: ['mrpPaise'], message: 'The MRP cannot be below the price.' })

export const productInputSchema = z.object({
  storeId: z.uuid('Choose a store.'),
  categoryId: z.uuid('Choose a category.'),
  name: text(120).min(2, 'Enter a name.'),
  brand: text(60).default(''),
  description: text(500).default(''),
  image: image.default(''),
  isAvailable: z.boolean().default(true),
  packs: z.array(packInputSchema).min(1, 'Add at least one pack size.').max(10),
})
export type ProductInput = z.infer<typeof productInputSchema>

export const packSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  pricePaise: paiseSchema,
  mrpPaise: paiseSchema,
  stock: z.number().int().nullable(),
})
export const productSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  categoryId: z.uuid(),
  name: z.string(),
  brand: z.string(),
  description: z.string(),
  image: z.string(),
  isAvailable: z.boolean(),
  packs: z.array(packSchema),
})
export type ProductDto = z.infer<typeof productSchema>
export type PackDto = z.infer<typeof packSchema>

/** One store's shelf as the customer sees it. */
export const shelfSchema = z.object({
  store: storeSchema,
  /** Only those that have a product here, parents included. */
  categories: z.array(categorySchema),
  products: z.array(productSchema),
})
export type ShelfDto = z.infer<typeof shelfSchema>

/* ---------- Saved stores and products ---------- */

export const favoriteKinds = ['store', 'product'] as const
export const favoriteSchema = z.object({ kind: z.enum(favoriteKinds), id: z.uuid() })
export type Favorite = z.infer<typeof favoriteSchema>
/** Everything the customer saved, with what is needed to show it. Gone stores and products are left out. */
export const favoritesSchema = z.object({
  ids: z.array(favoriteSchema),
  stores: z.array(storeSchema),
  products: z.array(z.object({ product: productSchema, store: storeSchema })),
})
export type FavoritesDto = z.infer<typeof favoritesSchema>

/* ---------- Reviews ---------- */

export const reviewInputSchema = z.object({
  rating: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  comment: text(500).default(''),
})
export const reviewSchema = z.object({
  id: z.uuid(),
  customerName: z.string(),
  rating: z.number().int(),
  comment: z.string(),
  createdAt: z.iso.datetime(),
})
export type ReviewDto = z.infer<typeof reviewSchema>

/* ---------- Cart and order ---------- */

export { addressSchema, type Address }

/** Prices are never sent: the server reads them from the catalog. */
export const cartSchema = z.object({
  storeId: z.uuid(),
  location: locationSchema,
  lines: z
    .array(z.object({ packId: z.uuid(), quantity: z.number().int().min(1).max(999) }))
    .min(1, 'Your cart is empty.')
    .max(60, 'An order can have at most 60 different products.')
    .refine((lines) => new Set(lines.map((l) => l.packId)).size === lines.length, 'A product is listed twice.'),
  couponCode: z.string().trim().toUpperCase().max(20).optional(),
})
export type Cart = z.infer<typeof cartSchema>

/** items + gst + delivery + platformFee + platformFeeGst - discount + roundOff = total. */
export const billSchema = z.object({
  itemsPaise: paiseSchema,
  /** How much less than the MRP the items cost. Already taken off. */
  savedPaise: paiseSchema,
  gstPaise: paiseSchema,
  deliveryPaise: paiseSchema,
  waivedDeliveryPaise: paiseSchema,
  platformFeePaise: paiseSchema,
  platformFeeGstPaise: paiseSchema,
  roundOffPaise: z.number().int(),
  totalPaise: paiseSchema,
  /** Taken off by a coupon. The platform bears it: the store's part is counted from the items. */
  discountPaise: paiseSchema.default(0),
  couponCode: z.string().default(''),
  /** Goes to the customer's wallet when the order is delivered. */
  cashbackPaise: paiseSchema.default(0),
  cashbackOfferId: z.string().default(''),
})
export type Bill = z.infer<typeof billSchema>

export const soldLineSchema = z.object({
  productId: z.uuid(),
  packId: z.uuid(),
  name: z.string(),
  packLabel: z.string(),
  pricePaise: paiseSchema,
  quantity: z.number().int(),
})
export type SoldLine = z.infer<typeof soldLineSchema>

export const quoteSchema = z.object({
  lines: z.array(soldLineSchema),
  bill: billSchema,
  distanceKm: z.number(),
  /** Empty when the order can be placed. */
  problem: z.string(),
  /** What became of the coupon code that was sent. Empty when none was. */
  coupon: z.object({ code: z.string(), isApplied: z.boolean(), message: z.string() }).nullable().default(null),
})
export type Quote = z.infer<typeof quoteSchema>

export const placeGroceryOrderSchema = cartSchema.omit({ location: true }).extend({
  address: addressSchema,
  customerName: text(80).min(1, 'Enter your name.'),
  /** An online order goes to the store once it is paid through core/payments. */
  paymentMethod: z.enum(['cash', 'online']),
  /** The total the customer saw. The order is refused when prices changed since. */
  expectedTotalPaise: paiseSchema,
  note: text(300).default(''),
})
export type PlaceGroceryOrder = z.infer<typeof placeGroceryOrderSchema>

export const groceryOrderSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(groceryStates),
  store: z.object({ id: z.uuid(), name: z.string(), address: z.string(), phone: z.string() }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  address: addressSchema,
  distanceKm: z.number(),
  lines: z.array(soldLineSchema),
  bill: billSchema,
  note: z.string(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
  /** Only the customer gets it. They tell the delivery person at the door. */
  deliveryOtp: z.string().nullable(),
  /** What the customer said about it, once it is delivered and rated. */
  review: z.object({ rating: z.number().int(), comment: z.string() }).nullable().default(null),
  /** The delivery partner who took it. Null while the store delivers it itself or nobody has yet. */
  driver: z.object({ name: z.string(), phone: z.string(), vehicleNumber: z.string() }).nullable().default(null),
  /** Only the delivery partner and the admin get it. */
  riderPayPaise: z.number().int().nullable().default(null),
  /** Where the store is. */
  storeLocation: z.object({ latitude: z.number(), longitude: z.number() }).nullable().default(null),
  /** When delivery partners were last asked to take it. A later time rings their phones again. */
  askedAt: z.iso.datetime().nullable().default(null),
  /** Statuses the person asking may choose next. */
  next: z.array(z.enum(groceryStates)),
  events: z.array(z.object({ status: z.string(), reason: z.string().nullable(), at: z.iso.datetime() })),
  createdAt: z.iso.datetime(),
})
export type GroceryOrderDto = z.infer<typeof groceryOrderSchema>

export const listOrdersSchema = z.object({
  status: z.enum(groceryStates).optional(),
  /** "live" is not finished yet. */
  group: z.enum(['live']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})

export const cancelOrderSchema = z.object({ reason: text(300).default('') })
export const changeGroceryStatusSchema = z.object({
  to: z.enum(groceryStates),
  reason: text(300).optional(),
  /** The customer's code, needed for "delivered". */
  otp: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.').optional(),
})
export type ChangeGroceryStatus = z.infer<typeof changeGroceryStatusSchema>

export const grocerySummarySchema = z.object({
  orders: z.number().int(),
  live: z.number().int(),
  delivered: z.number().int(),
  cancelled: z.number().int(),
  revenuePaise: z.number().int(),
  commissionPaise: z.number().int(),
  stores: z.number().int(),
  products: z.number().int(),
  outOfStock: z.number().int(),
  customers: z.number().int(),
})
export type GrocerySummary = z.infer<typeof grocerySummarySchema>
