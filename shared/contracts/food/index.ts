import { z } from 'zod'
import { decisionSchema, locationSchema, phoneSchema } from '../accounts'
import { addressSchema, type Address } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'

/** Contracts for Food & Dining (M02). Money is whole paise; percentages are bps: 1550 is 15.5%. */
const price = paiseSchema.max(10_000_000, 'This price is too high.')
const bps = z.number().int().min(0).max(10_000)
const text = (max: number) => z.string().trim().max(max)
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
  logo: z.string().default(''),
  /** The average of its reviews, from 1 to 5 with one decimal. 0: not rated yet. */
  rating: z.number().default(0),
  ratingCount: z.number().int().default(0),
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
/** A new name and photo of an approved category, waiting for an admin. */
export const categoryEditSchema = z.object({ name: z.string(), image: z.string() })
export const foodCategorySchema = categoryInputSchema.extend({
  id: z.uuid(),
  restaurantId: z.uuid().nullable(),
  // The defaults are for an API from before categories were approved.
  approvalStatus: z.enum(approvalStatuses).default('approved'),
  rejectionReason: z.string().default(''),
  pendingEdit: categoryEditSchema.nullable().default(null),
})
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
    /** The price before a discount, shown struck through. 0: no discount. */
    mrpPaise: price.default(0),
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
  .refine((item) => item.mrpPaise === 0 || item.mrpPaise > item.pricePaise, {
    path: ['mrpPaise'],
    message: 'The price before the discount must be higher than the price.',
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
  mrpPaise: paiseSchema.default(0),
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
  /** Set by an admin: shown first among the popular dishes. */
  isRecommended: z.boolean().default(false),
  /** Set by an admin: listed in the 99 Store. */
  inStore99: z.boolean().default(false),
  /** Set by an admin, for "Shop by brand". */
  brandId: z.uuid().nullable().default(null),
  brandName: z.string().default(''),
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

/** A dish as a customer sees it. */
export const menuItemSchema = itemSchema
  .pick({
    id: true, name: true, description: true, image: true, pricePaise: true, mrpPaise: true, foodType: true, dietaryTags: true,
    minQuantity: true, maxQuantity: true, isAvailable: true, isFreeDelivery: true, isRecommended: true, inStore99: true, variants: true,
  })
  .extend({ addons: z.array(z.object({ id: z.uuid(), name: z.string(), pricePaise: paiseSchema })) })
export type MenuItemDto = z.infer<typeof menuItemSchema>

/** The menu as a customer sees it. */
export const menuSchema = z.object({
  restaurant: restaurantSchema,
  categories: z.array(z.object({ id: z.uuid(), name: z.string(), image: z.string(), items: z.array(menuItemSchema) })),
})
export type MenuDto = z.infer<typeof menuSchema>

/* ---------- The first page of Food: dishes from the restaurants that deliver to a place ---------- */

/** A dish with the restaurant that sells it, ready to be added to the cart. */
export const dishSchema = z.object({ item: menuItemSchema, restaurant: restaurantSchema })
export type DishDto = z.infer<typeof dishSchema>

export const dishKinds = ['popular', 'deals', 'budget', 'store99'] as const
export const browseDishesSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    kind: z.enum(dishKinds).default('popular'),
    /** For "budget": dishes up to this price. */
    maxPaise: z.coerce.number().int().min(100).max(10_000_000).optional(),
    /** Words in the name of the dish. */
    search: text(60).optional(),
    categoryId: z.uuid().optional(),
    /** Only dishes of this brand. */
    brandId: z.uuid().optional(),
    veg: z.stringbool().optional(),
    limit: z.coerce.number().int().min(1).max(60).default(20),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    path: ['latitude'],
    message: 'Send both latitude and longitude.',
  })
export type BrowseDishes = z.infer<typeof browseDishesSchema>

/* ---------- Banners: pictures with words on the first page ---------- */

/** What a tap opens: nothing, a restaurant (its id), a shared category (its id) or a search (the words). */
export const bannerLinkTypes = ['none', 'restaurant', 'category', 'search'] as const
/** Where the words stand on the picture. */
export const bannerTextPositions = [
  'top-left', 'top-center', 'top-right',
  'center-left', 'center-center', 'center-right',
  'bottom-left', 'bottom-center', 'bottom-right',
] as const

/** A banner as customers get it. The words have defaults, so an answer from an older server still fits. */
export const bannerSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  image: z.string(),
  badge: z.string().default(''),
  subtitle: z.string().default(''),
  /** The words on the button. Empty: no button. */
  ctaText: z.string().default(''),
  textPosition: z.enum(bannerTextPositions).default('center-left'),
  /** "#RRGGBB", or empty for the app's own colour. */
  accentColor: z.string().default(''),
  linkType: z.enum(bannerLinkTypes),
  linkValue: z.string(),
})
export type BannerDto = z.infer<typeof bannerSchema>

export const bannerInputSchema = z
  .object({
    title: text(80).default(''),
    image: imageSchema.refine((image) => image !== '', 'Choose a picture.'),
    badge: text(24).default(''),
    subtitle: text(120).default(''),
    ctaText: text(20).default(''),
    textPosition: z.enum(bannerTextPositions).default('center-left'),
    accentColor: z.string().regex(/^(#[0-9a-fA-F]{6})?$/, 'Use a colour such as #E23744.').default(''),
    linkType: z.enum(bannerLinkTypes).default('none'),
    linkValue: text(120).default(''),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(10_000).default(0),
    /** Shown only between these two moments. Null: no limit on that side. */
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
  })
  .refine((b) => !['restaurant', 'category'].includes(b.linkType) || z.uuid().safeParse(b.linkValue).success, {
    path: ['linkValue'],
    message: 'Choose what the banner opens.',
  })
  .refine((b) => b.linkType !== 'search' || b.linkValue.length > 0, {
    path: ['linkValue'],
    message: 'Enter the words to search for.',
  })
  .refine((b) => !b.startsAt || !b.endsAt || b.endsAt > b.startsAt, {
    path: ['endsAt'],
    message: 'The end must be after the start.',
  })
export type BannerInput = z.infer<typeof bannerInputSchema>
/** A banner as the admin sees it, also when it is switched off or its time has passed. */
export const adminBannerSchema = z.object({ ...bannerInputSchema.shape, id: z.uuid() })
export type AdminBannerDto = z.infer<typeof adminBannerSchema>

/* ---------- Brands of dishes, for "Shop by brand" ---------- */

export const brandInputSchema = z.object({
  name: text(60).min(2, 'Enter a name.'),
  logo: imageSchema.default(''),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type BrandInput = z.infer<typeof brandInputSchema>
/** For the admin. `itemCount` is how many dishes carry the brand. */
export const brandSchema = brandInputSchema.extend({ id: z.uuid(), itemCount: z.number().int() })
export type BrandDto = z.infer<typeof brandSchema>
/** A brand as customers get it. */
export const publicBrandSchema = brandSchema.pick({ id: true, name: true, logo: true })
export type PublicBrandDto = z.infer<typeof publicBrandSchema>

/* ---------- Saved restaurants and dishes ---------- */

export const favoriteKinds = ['restaurant', 'item'] as const
export const favoriteSchema = z.object({ kind: z.enum(favoriteKinds), id: z.uuid() })
export type Favorite = z.infer<typeof favoriteSchema>
/** Everything the customer saved, with what is needed to show it. Gone restaurants and dishes are left out. */
export const favoritesSchema = z.object({
  ids: z.array(favoriteSchema),
  restaurants: z.array(restaurantSchema),
  dishes: z.array(dishSchema),
})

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

/** A review as the admin sees it. A hidden one is not shown to customers and does not count in the rating. */
export const adminReviewSchema = reviewSchema.extend({
  restaurantId: z.uuid(),
  restaurantName: z.string(),
  orderNumber: z.string(),
  isHidden: z.boolean(),
})
export type AdminReviewDto = z.infer<typeof adminReviewSchema>
export const listAdminReviewsSchema = z.object({ restaurantId: z.uuid().optional() })
export const reviewHiddenSchema = z.object({ isHidden: z.boolean() })

export const freeDeliverySchema = z.object({ isFreeDelivery: z.boolean() })
/** The marks only an admin sets on a dish. Send the ones to change. */
export const itemFlagsSchema = z
  .object({ isRecommended: z.boolean().optional(), inStore99: z.boolean().optional() })
  .strict()
  .refine((flags) => flags.isRecommended !== undefined || flags.inStore99 !== undefined, { message: 'Nothing to change.' })
export type ItemFlags = z.infer<typeof itemFlagsSchema>
/** Null takes the brand off the dish. */
export const itemBrandSchema = z.object({ brandId: z.uuid().nullable() })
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

export { addressSchema, type Address }

/** Prices are never sent: the server reads them from the menu. */
export const cartSchema = z.object({
  restaurantId: z.uuid(),
  /** The customer collects the food at the restaurant: no delivery fee, no tip and no delivery partner. */
  isTakeaway: z.boolean().default(false),
  /** Where it goes. Only a takeaway can do without. */
  location: locationSchema.optional(),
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
  /** Not needed for a takeaway, and not kept. */
  address: addressSchema.optional(),
  customerName: text(80).min(1, 'Enter your name.'),
  /** "wallet" takes the money from the customer's balance as the order is placed. */
  paymentMethod: z.enum(['cash', 'wallet']),
  /** The total the customer saw. The order is refused when prices changed since. */
  expectedTotalPaise: paiseSchema,
  note: text(300).default(''),
  sendCutlery: z.boolean().default(true),
})
export type PlaceFoodOrder = z.infer<typeof placeFoodOrderSchema>

/** Where an order on its way is. Only its customer gets it, and only while it is not finished. */
export const foodTrackSchema = z.object({
  /** Until the food is at the door. Null when nobody can say. */
  minutes: z.number().int().nullable(),
  /** The last place of the delivery partner. Null without one, or when it is too old. */
  rider: locationSchema.extend({ at: z.iso.datetime() }).nullable(),
  /** Where the delivery partner is riding to now. Null while they stand at the restaurant or at the door. */
  leg: z.enum(['to_restaurant', 'to_customer']).nullable(),
  /** The road of this leg in Google's encoding. Empty when it is not known. */
  road: z.string(),
})
export type FoodTrack = z.infer<typeof foodTrackSchema>

export const foodOrderSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(foodStates),
  restaurant: z.object({ id: z.uuid(), name: z.string(), address: z.string(), phone: z.string(), location: locationSchema }),
  customer: z.object({ name: z.string(), /** Hidden from the restaurant. */ phone: z.string().nullable() }),
  /** The customer collects it. `address` is then that of the restaurant, and there is no driver and no code. */
  isTakeaway: z.boolean().default(false),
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
  /** What the customer said about it, once they have. */
  review: z.object({ rating: z.number().int(), comment: z.string() }).nullable().default(null),
  /** When delivery partners were last asked to take it. A later time rings their phones again. */
  askedAt: z.iso.datetime().nullable().default(null),
  /** Only with one order, for its customer. Lists leave it out. */
  track: foodTrackSchema.nullable().default(null),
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

/* ---------- Payouts and cash (admin) ---------- */

export const payoutParties = ['restaurant', 'driver'] as const
export type PayoutParty = (typeof payoutParties)[number]
/** "pay_out": the platform paid the party. "collect": the party handed cash to the platform. */
export const payoutDirections = ['pay_out', 'collect'] as const
export type PayoutDirection = (typeof payoutDirections)[number]
export const payoutMethods = ['cash', 'bank', 'upi'] as const
const day = z.iso.date()

/** One payment to a restaurant or a driver, or cash a driver handed in. */
export const payoutInputSchema = z
  .object({
    party: z.enum(payoutParties),
    /** The restaurant's id, or the driver's account id. */
    partyId: z.uuid(),
    direction: z.enum(payoutDirections),
    amountPaise: z.number().int().min(1, 'Enter an amount above zero.').max(2_000_000_000, 'This amount is too high.'),
    method: z.enum(payoutMethods),
    /** The bank or UPI number of the payment. */
    reference: text(80).default(''),
    note: text(300).default(''),
    /** The days the payment is for. Both or neither. */
    periodFrom: day.nullable().default(null),
    periodTo: day.nullable().default(null),
    /** Allows more than is due or owed. It needs a note that says why. */
    force: z.boolean().default(false),
  })
  .refine((p) => p.party === 'driver' || p.direction === 'pay_out', {
    path: ['direction'],
    message: 'A restaurant holds no cash of ours. Only a payout can be recorded.',
  })
  .refine((p) => !p.force || p.note.length >= 3, { path: ['note'], message: 'Say why this is more than the balance.' })
  .refine((p) => !p.periodFrom === !p.periodTo, { path: ['periodTo'], message: 'Give both days, or neither.' })
  .refine((p) => !p.periodFrom || !p.periodTo || p.periodFrom <= p.periodTo, {
    path: ['periodTo'],
    message: 'The last day is before the first.',
  })
export type PayoutInput = z.infer<typeof payoutInputSchema>

export const reversePayoutSchema = z.object({ note: text(300).min(3, 'Say why this entry is taken back.') })

/** A row of the ledger. Rows are never changed: a mistake is taken back by a new row. */
export const payoutSchema = z.object({
  id: z.uuid(),
  party: z.enum(payoutParties),
  partyId: z.uuid(),
  direction: z.enum(payoutDirections),
  /** Below zero in a row that takes another back. */
  amountPaise: money,
  method: z.enum(payoutMethods),
  reference: z.string(),
  note: z.string(),
  periodFrom: day.nullable(),
  periodTo: day.nullable(),
  /** The row this one takes back. */
  reversesId: z.uuid().nullable(),
  /** Another row took this one back. */
  isReversed: z.boolean(),
  /** The staff member who recorded it. Empty when that account is gone. */
  createdByName: z.string(),
  createdAt: z.iso.datetime(),
})
export type PayoutDto = z.infer<typeof payoutSchema>

export const listPayoutsSchema = z.object({
  party: z.enum(payoutParties),
  partyId: z.uuid(),
  /** Rows recorded before this one, for the next page. */
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
})

const restaurantMoney = {
  /** What its delivered orders brought it. */
  earnedPaise: money,
  paidPaise: money,
  /** Still to pay. */
  duePaise: money,
  /** Paid above what it earned. Only after a forced payout. */
  overpaidPaise: money,
}
export const restaurantBalanceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  orders: z.number().int(),
  ...restaurantMoney,
})
export type RestaurantBalance = z.infer<typeof restaurantBalanceSchema>
export const restaurantBalancesSchema = z.object({
  rows: z.array(restaurantBalanceSchema),
  totals: z.object(restaurantMoney),
})

const driverMoney = {
  /** Cash the driver took from customers on delivered orders. */
  cashPaise: money,
  /** Their pay for those trips, with tips. They keep it out of the cash. */
  tripPayPaise: money,
  /** Cash they gave to the platform. */
  handedInPaise: money,
  /** Trip pay the platform paid them. */
  paidPaise: money,
  /** Cash of ours still in their hands. */
  owesPaise: money,
  /** Trip pay the cash did not cover. Never above zero together with `owesPaise`. */
  duePaise: money,
}
export const driverBalanceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  deliveries: z.number().int(),
  ...driverMoney,
})
export type DriverBalance = z.infer<typeof driverBalanceSchema>
export const driverBalancesSchema = z.object({ rows: z.array(driverBalanceSchema), totals: z.object(driverMoney) })

/** Days in Indian time, both included. At most a year. */
export const reconciliationQuerySchema = z
  .object({ from: day, to: day })
  .refine((q) => q.from <= q.to, { path: ['to'], message: 'The last day is before the first.' })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= 366 * 86_400_000, {
    path: ['to'],
    message: 'Choose at most one year.',
  })
export type ReconciliationQuery = z.infer<typeof reconciliationQuerySchema>

const reconciliationMoney = {
  /** Orders delivered. */
  orders: z.number().int(),
  /** Cash drivers took from customers. */
  cashPaise: money,
  tripPayPaise: money,
  handedInPaise: money,
  paidToDriversPaise: money,
  /** How much more of our cash drivers held after these days: cash - trip pay - handed in + paid to them. */
  heldChangePaise: money,
  /** Earned by restaurants. */
  restaurantPaise: money,
  paidToRestaurantsPaise: money,
  commissionPaise: money,
  /** What is left for the platform. Below zero when it paid for coupons or free delivery. */
  platformPaise: money,
}
export const reconciliationSchema = z.object({
  from: day,
  to: day,
  /** Days on which something happened, the newest first. */
  days: z.array(z.object({ day, ...reconciliationMoney })),
  totals: z.object(reconciliationMoney),
  /** Balances when the last day ended, counted from the very first order. */
  atEnd: z.object({
    withDriversPaise: money,
    dueToDriversPaise: money,
    dueToRestaurantsPaise: money,
  }),
})
export type Reconciliation = z.infer<typeof reconciliationSchema>

/* ---------- A restaurant's own earnings (its owner) ---------- */

/** Days in Indian time, both included. At most a year. */
export const restaurantEarningsQuerySchema = reconciliationQuerySchema
export type RestaurantEarningsQuery = z.infer<typeof restaurantEarningsQuerySchema>

/** A row of the ledger as the restaurant sees it: without the staff member who recorded it. */
export const restaurantPayoutSchema = payoutSchema.pick({
  id: true,
  amountPaise: true,
  method: true,
  reference: true,
  note: true,
  periodFrom: true,
  periodTo: true,
  reversesId: true,
  isReversed: true,
  createdAt: true,
})
export type RestaurantPayout = z.infer<typeof restaurantPayoutSchema>

const earningsMoney = {
  /** Orders delivered. */
  orders: z.number().int(),
  /** The dishes of those orders as on the bill, before tax, packaging and discounts. */
  foodPaise: money,
  commissionPaise: money,
  /** What the restaurant gets for them. */
  restaurantPaise: money,
}
export const restaurantEarningsSchema = z.object({
  /** Earned, paid and due are counted from the very first order, whatever days are asked for. */
  ...restaurantMoney,
  /** The ledger of this restaurant, the newest row first. At most 200 rows. */
  payouts: z.array(restaurantPayoutSchema),
  from: day,
  to: day,
  /** Every day asked for, the newest first. A day without a delivered order is all zeros. */
  days: z.array(z.object({ day, ...earningsMoney })),
  totals: z.object(earningsMoney),
})
export type RestaurantEarnings = z.infer<typeof restaurantEarningsSchema>

/* ---------- Texts the admin writes. Anyone may read them. ---------- */

const pageSchema = z.object({ title: text(120).default(''), content: text(50_000).default('') })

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
}
export type FoodContentKey = keyof typeof foodContentSchemas
export const foodContentKeys = Object.keys(foodContentSchemas) as [FoodContentKey, ...FoodContentKey[]]
