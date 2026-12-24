import { z } from 'zod'
import { decisionSchema, locationSchema, phoneSchema } from '../accounts'
import { paiseSchema } from '../orders'

/** Contracts for Food & Dining (M02). Money is whole paise; percentages are bps: 1550 is 15.5%. */
const price = paiseSchema.max(10_000_000, 'This price is too high.')
const bps = z.number().int().min(0).max(10_000)
const text = (max: number) => z.string().trim().max(max)
const imageSchema = z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(500)])
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')
const flag = z.stringbool().optional()

export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
export type Weekday = (typeof weekdays)[number]
export const mealTimes = ['breakfast', 'lunch', 'snacks', 'dinner', 'late_night'] as const
export const foodTypes = ['veg', 'egg', 'non_veg'] as const
export const dietaryTags = ['jain', 'vegan'] as const
export const approvalStatuses = ['pending', 'approved', 'rejected'] as const
const approval = { approvalStatus: z.enum(approvalStatuses), rejectionReason: z.string() }

/* ---------- Orders ---------- */

export const foodStates = [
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
export type FoodState = (typeof foodStates)[number]

/* ---------- Settings (admin) ---------- */

const tripSchema = z.object({
  basePaise: price.default(0),
  /** Kilometres the base covers. */
  includedKm: z.number().min(0).max(100).default(0),
  perKmPaise: price.default(0),
})

/** What a customer may cancel themselves. Copied onto each order when it is placed. */
export const cancelPolicySchema = z.object({
  allowAfterAccept: z.boolean().default(true),
  /** Minutes after the restaurant accepts. Null is no limit. */
  afterAcceptMinutes: z.number().int().min(1).max(120).nullable().default(null),
  stopWhenPreparing: z.boolean().default(false),
})
export type CancelPolicy = z.infer<typeof cancelPolicySchema>

export const foodSettingsSchema = z
  .object({
    gstBps: bps.default(0),
    platformFeePaise: price.default(0),
    platformFeeGstBps: bps.default(1800),
    delivery: z
      .object({
        customer: tripSchema.prefault({}),
        rider: tripSchema.prefault({}),
        minFeePaise: price.nullable().default(null),
        maxFeePaise: price.nullable().default(null),
      })
      .refine((d) => d.minFeePaise === null || d.maxFeePaise === null || d.maxFeePaise >= d.minFeePaise, {
        path: ['maxFeePaise'],
        message: 'The maximum must be at least the minimum.',
      })
      .prefault({}),
    freeDelivery: z
      .object({
        isEnabled: z.boolean().default(false),
        maxDistanceKm: z.number().positive().max(50).default(3),
        minOrderPaise: price.default(30_000),
      })
      .prefault({}),
    /** "platform" keeps a flat charge. "restaurant" uses the charge on each item and pays it to the restaurant. */
    packaging: z
      .object({
        isEnabled: z.boolean().default(false),
        mode: z.enum(['platform', 'restaurant']).default('platform'),
        chargePaise: price.default(0),
        /** 0 is once per order; 5 is one charge for every 5 items. */
        itemsPerCharge: z.number().int().min(0).max(999).default(0),
      })
      .prefault({}),
    riderIncentive: z
      .object({ isEnabled: z.boolean().default(false), minOrderPaise: price.default(0), bps: bps.default(0) })
      .prefault({}),
    /** 0 is no limit. */
    cashLimitPaise: price.default(0),
    maxQuantityPerItem: z.number().int().min(1).max(999).default(99),
    /** The furthest any restaurant delivers. */
    maxRadiusKm: z.number().min(1).max(100).default(20),
    /** An order nobody answers is cancelled after this many minutes. */
    unansweredMinutes: z.number().int().min(1).max(120).default(15),
    cancelPolicy: cancelPolicySchema.prefault({}),
  })
  .strict()
export type FoodSettings = z.infer<typeof foodSettingsSchema>

/* ---------- Restaurants ---------- */

const slotSchema = z.object({ open: time, close: time })
/** A close time at or before the open time runs past midnight. A missing day is closed; {} is always open. */
export const openingHoursSchema = z.partialRecord(z.enum(weekdays), z.array(slotSchema).max(5))
export const holidaysSchema = z
  .array(z.object({ date: z.iso.date(), slots: z.array(slotSchema).max(5).default([]) }))
  .max(60)
export type OpeningHours = z.infer<typeof openingHoursSchema>
export type Holidays = z.infer<typeof holidaysSchema>

/** What the owner can change at any time, also after approval. */
const operations = {
  description: text(500),
  coverImage: imageSchema,
  prepMinutes: z.number().int().min(5).max(180),
  openingHours: openingHoursSchema,
  holidays: holidaysSchema,
  serviceRadiusKm: z.number().min(1).max(100).nullable(),
}

export const createRestaurantSchema = z.object({
  name: text(120).min(2, 'Enter the restaurant name.'),
  ownerName: text(80).min(2, 'Enter the owner name.'),
  phone: phoneSchema,
  addressLine: text(200).min(3, 'Enter the address.'),
  area: text(100).default(''),
  city: text(80).min(2, 'Enter the city.'),
  state: text(80).min(2, 'Enter the state.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  location: locationSchema,
  cuisines: z.array(text(40).min(1)).max(20).default([]),
  isPureVeg: z.boolean().default(false),
  fssaiNumber: z.string().regex(/^\d{14}$/, 'An FSSAI number has 14 digits.'),
  gstNumber: z
    .union([z.literal(''), z.string().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a valid GST number.')])
    .default(''),
  priceIncludesGst: z.boolean().default(false),
  description: operations.description.default(''),
  coverImage: operations.coverImage.default(''),
  prepMinutes: operations.prepMinutes.default(30),
  openingHours: operations.openingHours.default({}),
  holidays: operations.holidays.default([]),
  serviceRadiusKm: operations.serviceRadiusKm.default(null),
})
export type CreateRestaurant = z.infer<typeof createRestaurantSchema>

export const updateRestaurantSchema = z
  .object({
    ...operations,
    isAcceptingOrders: z.boolean(),
    /** A break that ends by itself. 0 ends it now. */
    pauseMinutes: z.number().int().min(0).max(720),
  })
  .partial()
  .strict()

export const adminUpdateRestaurantSchema = z
  .object({ isActive: z.boolean(), commissionBps: bps, priceIncludesGst: z.boolean() })
  .partial()
  .strict()

export const restaurantSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  addressLine: z.string(),
  area: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  location: locationSchema,
  cuisines: z.array(z.string()),
  isPureVeg: z.boolean(),
  coverImage: z.string(),
  prepMinutes: z.number().int(),
  /** Can take an order right now. `closedReason` says why not. */
  isOpen: z.boolean(),
  closedReason: z.string(),
  /** Only when the request had a location. */
  distanceKm: z.number().nullable(),
})
export type RestaurantDto = z.infer<typeof restaurantSchema>

/** For the owner and the admin. */
export const ownedRestaurantSchema = restaurantSchema.extend({
  ownerName: z.string(),
  phone: z.string(),
  fssaiNumber: z.string(),
  gstNumber: z.string(),
  priceIncludesGst: z.boolean(),
  openingHours: openingHoursSchema,
  holidays: holidaysSchema,
  serviceRadiusKm: z.number().nullable(),
  isAcceptingOrders: z.boolean(),
  pausedUntil: z.iso.datetime().nullable(),
  isActive: z.boolean(),
  status: z.enum(approvalStatuses),
  rejectionReason: z.string(),
  commissionBps: z.number().int(),
  createdAt: z.iso.datetime(),
})
export type OwnedRestaurantDto = z.infer<typeof ownedRestaurantSchema>

export const browseRestaurantsSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    search: text(60).optional(),
    /** Only restaurants that sell something in this category. */
    categoryId: z.uuid().optional(),
    pureVeg: flag,
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    path: ['latitude'],
    message: 'Send both latitude and longitude.',
  })

/* ---------- Menu ---------- */

export const categoryInputSchema = z.object({
  name: text(60).min(2, 'Enter a name.'),
  image: imageSchema.default(''),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export const foodCategorySchema = categoryInputSchema.extend({ id: z.uuid(), restaurantId: z.uuid().nullable() })
export type FoodCategoryDto = z.infer<typeof foodCategorySchema>

export const addonInputSchema = z.object({ name: text(60).min(1, 'Enter a name.'), pricePaise: price })
export type AddonInput = z.infer<typeof addonInputSchema>
export const addonSchema = addonInputSchema.extend({
  id: z.uuid(),
  isAvailable: z.boolean(),
  ...approval,
  pendingEdit: addonInputSchema.nullable(),
})

const quantity = z.number().int().min(0).max(999)
export const itemInputSchema = z
  .object({
    categoryId: z.uuid('Choose a category.'),
    name: text(120).min(2, 'Enter a name.'),
    description: text(500).default(''),
    image: imageSchema.default(''),
    pricePaise: price,
    /** Null: use the restaurant's setting. */
    priceIncludesGst: z.boolean().nullable().default(null),
    foodType: z.enum(foodTypes),
    dietaryTags: z.array(z.enum(dietaryTags)).default([]),
    minQuantity: quantity.min(1).default(1),
    /** 0 is no limit. */
    maxQuantity: quantity.default(0),
    packagingPaise: price.default(0),
    packagingUnits: quantity.min(1).default(1),
    availableDays: z.array(z.enum(weekdays)).default([]),
    mealTimes: z.array(z.enum(mealTimes)).default([]),
    /** With sizes, the customer must choose one and pays its price. */
    variants: z
      .array(
        z.object({
          name: text(60).min(1, 'Enter a size name.'),
          pricePaise: price,
          minQuantity: quantity.min(1).nullable().default(null),
          maxQuantity: quantity.nullable().default(null),
        })
      )
      .max(20)
      .default([]),
    addonIds: z.array(z.uuid()).max(50).default([]),
  })
  .refine((item) => item.maxQuantity === 0 || item.maxQuantity >= item.minQuantity, {
    path: ['maxQuantity'],
    message: 'The maximum must be at least the minimum.',
  })
export type ItemInput = z.infer<typeof itemInputSchema>

export const availabilitySchema = z.object({ isAvailable: z.boolean() })

export const itemSchema = z.object({
  id: z.uuid(),
  restaurantId: z.uuid(),
  restaurantName: z.string(),
  categoryId: z.uuid(),
  name: z.string(),
  description: z.string(),
  image: z.string(),
  pricePaise: paiseSchema,
  priceIncludesGst: z.boolean().nullable(),
  foodType: z.enum(foodTypes),
  dietaryTags: z.array(z.string()),
  minQuantity: z.number().int(),
  maxQuantity: z.number().int(),
  packagingPaise: paiseSchema,
  packagingUnits: z.number().int(),
  availableDays: z.array(z.string()),
  mealTimes: z.array(z.string()),
  isAvailable: z.boolean(),
  isFreeDelivery: z.boolean(),
  variants: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      pricePaise: paiseSchema,
      minQuantity: z.number().int().nullable(),
      maxQuantity: z.number().int().nullable(),
    })
  ),
  addonIds: z.array(z.uuid()),
  ...approval,
  pendingEdit: itemInputSchema.nullable(),
})
export type ItemDto = z.infer<typeof itemSchema>

/** The whole menu as the owner sees it, with what is waiting for approval. */
export const ownerMenuSchema = z.object({
  categories: z.array(foodCategorySchema),
  items: z.array(itemSchema),
  addons: z.array(addonSchema),
})

/** The menu as a customer sees it. */
export const menuSchema = z.object({
  restaurant: restaurantSchema,
  categories: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      image: z.string(),
      items: z.array(
        itemSchema
          .pick({
            id: true, name: true, description: true, image: true, pricePaise: true, foodType: true, dietaryTags: true,
            minQuantity: true, maxQuantity: true, isAvailable: true, isFreeDelivery: true, variants: true,
          })
          .extend({ addons: z.array(z.object({ id: z.uuid(), name: z.string(), pricePaise: paiseSchema })) })
      ),
    })
  ),
})
export type MenuDto = z.infer<typeof menuSchema>

export const freeDeliverySchema = z.object({ isFreeDelivery: z.boolean() })
export { decisionSchema }

/* ---------- Coupons (admin) ---------- */

export const couponInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers.'),
    restaurantId: z.uuid().nullable().default(null),
    discountType: z.enum(['percent', 'flat']),
    percentBps: bps.default(0),
    flatPaise: price.default(0),
    maxDiscountPaise: price.default(0),
    minOrderPaise: price.default(0),
    isFirstOrderOnly: z.boolean().default(false),
    usageLimit: z.number().int().min(1).nullable().default(null),
    perUserLimit: z.number().int().min(1).nullable().default(null),
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((c) => (c.discountType === 'percent' ? c.percentBps > 0 : c.flatPaise > 0), {
    path: ['discountType'],
    message: 'Enter a discount above zero.',
  })
  .refine((c) => !c.startsAt || !c.endsAt || c.endsAt > c.startsAt, {
    path: ['endsAt'],
    message: 'The end must be after the start.',
  })
export const couponSchema = z.object({ ...couponInputSchema.shape, id: z.uuid(), usedCount: z.number().int() })
export type CouponDto = z.infer<typeof couponSchema>

/** A coupon as customers see it before they order. */
export const offerSchema = couponSchema.pick({
  code: true, discountType: true, percentBps: true, flatPaise: true, maxDiscountPaise: true, minOrderPaise: true,
  isFirstOrderOnly: true, endsAt: true,
})
export type OfferDto = z.infer<typeof offerSchema>
export const listOffersSchema = z.object({ restaurantId: z.uuid() })

/* ---------- Cart, quote and order ---------- */

export const addressSchema = z.object({
  label: text(40).default(''),
  line: text(200).min(3, 'Enter the address.'),
  landmark: text(100).default(''),
  city: text(80).min(2, 'Enter the city.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  location: locationSchema,
})
export type Address = z.infer<typeof addressSchema>

/** Prices are never sent: the server reads them from the menu. */
export const cartSchema = z.object({
  restaurantId: z.uuid(),
  location: locationSchema,
  lines: z
    .array(
      z.object({
        itemId: z.uuid(),
        variantId: z.uuid().nullable().default(null),
        quantity: z.number().int().min(1).max(999),
        addons: z.array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(10).default(1) })).max(30).default([]),
      })
    )
    .min(1, 'Your cart is empty.')
    .max(50, 'An order can have at most 50 different items.'),
  couponCode: z.string().trim().toUpperCase().max(20).default(''),
  tipPaise: paiseSchema.max(500_000).default(0),
})
export type Cart = z.infer<typeof cartSchema>

/** items - discount + packaging + gst + delivery + platformFee + platformFeeGst + tip + roundOff = total. */
export const billSchema = z.object({
  itemsPaise: paiseSchema,
  packagingPaise: paiseSchema,
  discountPaise: paiseSchema,
  gstPaise: paiseSchema,
  deliveryPaise: paiseSchema,
  /** The delivery fee that was waived, to show it struck through. */
  waivedDeliveryPaise: paiseSchema,
  platformFeePaise: paiseSchema,
  platformFeeGstPaise: paiseSchema,
  tipPaise: paiseSchema,
  roundOffPaise: z.number().int(),
  totalPaise: paiseSchema,
})
export type Bill = z.infer<typeof billSchema>

const soldAddonSchema = z.object({ name: z.string(), pricePaise: paiseSchema, quantity: z.number().int() })
export const soldLineSchema = z.object({
  itemId: z.uuid(),
  name: z.string(),
  variantName: z.string(),
  foodType: z.string(),
  pricePaise: paiseSchema,
  quantity: z.number().int(),
  addons: z.array(soldAddonSchema),
})
export type SoldLine = z.infer<typeof soldLineSchema>

export const quoteSchema = z.object({
  lines: z.array(soldLineSchema),
  bill: billSchema,
  distanceKm: z.number(),
  /** Empty when the order can be placed. */
  problem: z.string(),
  coupon: z.object({ code: z.string(), isApplied: z.boolean(), message: z.string() }).nullable(),
})
export type Quote = z.infer<typeof quoteSchema>

export const placeFoodOrderSchema = cartSchema.omit({ location: true }).extend({
  address: addressSchema,
  customerName: text(80).min(1, 'Enter your name.'),
  /** Online payment is added when core/payments exists. */
  paymentMethod: z.literal('cash'),
  /** The total the customer saw. The order is refused when prices changed since. */
  expectedTotalPaise: paiseSchema,
  note: text(300).default(''),
  sendCutlery: z.boolean().default(true),
})
export type PlaceFoodOrder = z.infer<typeof placeFoodOrderSchema>

export const foodOrderSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(foodStates),
  restaurant: z.object({ id: z.uuid(), name: z.string(), address: z.string(), phone: z.string(), location: locationSchema }),
  customer: z.object({ name: z.string(), /** Hidden from the restaurant. */ phone: z.string().nullable() }),
  address: addressSchema,
  distanceKm: z.number(),
  lines: z.array(soldLineSchema),
  bill: billSchema,
  note: z.string(),
  sendCutlery: z.boolean(),
  paymentMethod: z.string(),
  paymentStatus: z.string(),
  driver: z.object({ name: z.string(), phone: z.string(), vehicleNumber: z.string() }).nullable(),
  /** Only the customer gets it. They tell the driver at the door. */
  deliveryOtp: z.string().nullable(),
  /** Only the driver and the admin get it. */
  riderPayPaise: paiseSchema.nullable(),
  /** Only the restaurant and the admin get it, once delivered. */
  restaurantPaise: paiseSchema.nullable(),
  /** Statuses the person asking may choose next. */
  next: z.array(z.enum(foodStates)),
  events: z.array(z.object({ status: z.string(), reason: z.string().nullable(), at: z.iso.datetime() })),
  createdAt: z.iso.datetime(),
})
export type FoodOrderDto = z.infer<typeof foodOrderSchema>

export const listOrdersSchema = z.object({
  status: z.enum(foodStates).optional(),
  /** "live" is not finished yet. "discounted" was delivered with a coupon or free delivery. */
  group: z.enum(['live', 'discounted']).optional(),
  /** Orders older than this one, for the next page. */
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})

export const cancelOrderSchema = z.object({ reason: text(300).default('') })
export const changeFoodStatusSchema = z.object({
  to: z.enum(foodStates),
  reason: text(300).optional(),
  /** The customer's code, needed for "delivered". */
  otp: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.').optional(),
})
export type ChangeFoodStatus = z.infer<typeof changeFoodStatusSchema>

/* ---------- Admin ---------- */

export const foodSummarySchema = z.object({
  orders: z.number().int(),
  live: z.number().int(),
  delivered: z.number().int(),
  cancelled: z.number().int(),
  /** Totals of delivered orders. */
  revenuePaise: z.number().int(),
  commissionPaise: z.number().int(),
  restaurants: z.number().int(),
  restaurantRequests: z.number().int(),
  drivers: z.number().int(),
  driverRequests: z.number().int(),
  items: z.number().int(),
  itemRequests: z.number().int(),
  addons: z.number().int(),
  customers: z.number().int(),
})
export type FoodSummary = z.infer<typeof foodSummarySchema>


/** Leave `days` out for all time. */
export const foodReportQuerySchema = z.object({ days: z.coerce.number().int().min(1).max(3650).optional() })
const money = z.number().int()

export const foodReportSchema = z.object({
  /** Orders placed in the period, by status. A status with none is left out. */
  byStatus: z.partialRecord(z.enum(foodStates), z.number().int()),
  /** Delivered orders of each restaurant that has any. */
  restaurants: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      orders: z.number().int(),
      dishes: z.number().int(),
      itemsPaise: money,
      packagingPaise: money,
      discountPaise: money,
      gstPaise: money,
      deliveryPaise: money,
      waivedDeliveryPaise: money,
      platformFeePaise: money,
      platformFeeGstPaise: money,
      totalPaise: money,
      /** Who gets what. */
      restaurantPaise: money,
      commissionPaise: money,
      platformPaise: money,
    })
  ),
  /** Delivered orders of each delivery partner who has any. */
  riders: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      phone: z.string(),
      deliveries: z.number().int(),
      earnedPaise: money,
      cashPaise: money,
      /** From order to delivery, all orders together. */
      minutes: z.number(),
      overAnHour: z.number().int(),
    })
  ),
  customers: z.object({
    total: z.number().int(),
    new: z.number().int(),
    ordered: z.number().int(),
    /** Got more than one order in the period. */
    repeat: z.number().int(),
  }),
  /** How things are at this moment, whatever the period. */
  now: z.object({
    cashDuePaise: money,
    overAnHour: z.number().int(),
    ridersOnline: z.number().int(),
    restaurantsOpen: z.number().int(),
  }),
})
export type FoodReport = z.infer<typeof foodReportSchema>

export const listFoodCustomersSchema = z.object({
  blocked: z.stringbool().default(false),
  search: z.string().trim().max(80).default(''),
  /** Customers who joined before this one, for the next page. */
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export const foodCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  isActive: z.boolean(),
  orders: z.number().int(),
  spentPaise: money,
  createdAt: z.iso.datetime(),
})
export type FoodCustomer = z.infer<typeof foodCustomerSchema>

/* ---------- Texts the admin writes. Anyone may read them. ---------- */

const pageSchema = z.object({ title: text(120).default(''), content: text(50_000).default('') })
const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email.')]).default('')

export const foodContentSchemas = {
  'about-us': pageSchema,
  'terms-and-conditions': pageSchema,
  'privacy-policy': pageSchema,
  'cancellation-policy': pageSchema,
  'refund-policy': pageSchema,
  'delivery-policy': pageSchema,
  faq: pageSchema,
  'how-it-works': pageSchema,
  'restaurant-partner-terms': pageSchema,
  'delivery-partner-terms': pageSchema,
  'commission-policy': pageSchema,
  'packaging-policy': pageSchema,
  'business-setup': z.object({
    companyName: text(120).default(''),
    email: optionalEmail,
    phone: text(20).default(''),
    region: text(80).default(''),
    address: text(300).default(''),
    state: text(80).default(''),
    pincode: text(10).default(''),
  }),
  brand: z.object({
    brandName: text(80).default(''),
    logoUrl: z.union([z.literal(''), z.url({ protocol: /^https$/, error: 'Enter a link that starts with https://.' })]).default(''),
    supportEmail: optionalEmail,
    supportPhone: text(20).default(''),
    address: text(300).default(''),
  }),
}
export type FoodContentKey = keyof typeof foodContentSchemas
export const foodContentKeys = Object.keys(foodContentSchemas) as [FoodContentKey, ...FoodContentKey[]]
