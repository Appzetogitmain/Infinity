import { z } from 'zod'
import { locationSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'

/** Home Service & Repairs (M04). Money is whole paise, times are UTC. */

export const homeServiceStates = [
  'created',
  'confirmed',
  'assigned',
  'on_the_way',
  'in_progress',
  'work_done',
  'completed',
  'cancelled_by_customer',
  'cancelled_by_admin',
] as const
export type HomeServiceState = (typeof homeServiceStates)[number]

export const homeServiceStateNames: Record<HomeServiceState, string> = {
  created: 'Booked',
  confirmed: 'Confirmed',
  assigned: 'Professional assigned',
  on_the_way: 'On the way',
  in_progress: 'In progress',
  work_done: 'Work done',
  completed: 'Completed',
  cancelled_by_customer: 'Cancelled',
  cancelled_by_admin: 'Cancelled by us',
}

/** Visits are planned on the clock of India, wherever the server runs. */
export const HOME_SERVICE_UTC_OFFSET_MINUTES = 330

const id = z.uuid()
const name = z.string().trim().min(2, 'Enter at least 2 characters.').max(80)
const paise = z.number().int().min(0).max(100_000_000)
const sortOrder = z.number().int().min(0).max(10_000).default(0)

/* ---------- Catalogue ---------- */

export const hsCategoryInputSchema = z.object({
  name,
  image: imageSchema.default(''),
  bannerImage: imageSchema.default(''),
  description: z.string().trim().max(1000).default(''),
  badge: z.string().trim().max(20).default(''),
  isActive: z.boolean().default(true),
  isComingSoon: z.boolean().default(false),
  sortOrder,
  /** Set when the category is shown inside a box, such as "Electrician / Plumber". */
  parentId: id.nullable().default(null),
})
export type HsCategoryInput = z.infer<typeof hsCategoryInputSchema>
export const hsCategorySchema = hsCategoryInputSchema.extend({ id, serviceCount: z.number().int() })
export type HsCategory = z.infer<typeof hsCategorySchema>

export const hsGroupInputSchema = z.object({
  categoryId: id,
  name,
  image: imageSchema.default(''),
  isActive: z.boolean().default(true),
  sortOrder,
})
export type HsGroupInput = z.infer<typeof hsGroupInputSchema>
export const hsGroupSchema = hsGroupInputSchema.extend({ id })
export type HsGroup = z.infer<typeof hsGroupSchema>

/** An option of a service with its own price, such as "Power switch" of a switch repair. */
export const hsOptionSchema = z.object({
  id: z.string().min(1).max(40),
  title: z.string().trim().min(1).max(120),
  group: z.string().trim().max(80).default(''),
  description: z.string().trim().max(500).default(''),
  image: imageSchema.default(''),
  pricePaise: paise,
  isActive: z.boolean().default(true),
})
export type HsOption = z.infer<typeof hsOptionSchema>

/** A section of the page of a service. `data` depends on the type. */
export const hsBlockTypes = [
  'whats_included', 'whats_not_included', 'process', 'please_note', 'faq', 'warranty', 'rate_card', 'image_gallery', 'banner_slider', 'before_after', 'reviews',
] as const
export const hsBlockSchema = z.object({ type: z.enum(hsBlockTypes), data: z.record(z.string(), z.unknown()) })
export type HsBlock = z.infer<typeof hsBlockSchema>

export const hsDetailsSchema = z.object({
  /** "minute" is priced by time, "consultation" is a visit that ends with a price. */
  kind: z.enum(['standard', 'multi_visit', 'minute', 'consultation']).default('standard'),
  options: z.array(hsOptionSchema).max(60).default([]),
  blocks: z.array(hsBlockSchema).max(30).default([]),
  visits: z.array(z.object({ title: z.string().max(120), daysAfter: z.number().int().min(0).max(400), minutes: z.number().int().min(0).max(1440) })).max(24).default([]),
  /** Of a "minute" service, for every 10 minutes above its duration. */
  extraTenMinutesPaise: paise.default(0),
  /** Shown until customers have rated it here. */
  startRating: z.number().min(0).max(5).default(0),
  startRatingCount: z.string().max(20).default(''),
})
export type HsDetails = z.infer<typeof hsDetailsSchema>

export const hsServiceInputSchema = z
  .object({
    categoryId: id,
    groupId: id.nullable().default(null),
    name,
    description: z.string().trim().max(1000).default(''),
    image: imageSchema.default(''),
    /** 0 when the price comes from its options. */
    pricePaise: paise,
    /** The crossed-out price. 0 shows none. */
    originalPricePaise: paise.default(0),
    durationMinutes: z.number().int().min(0).max(1440).default(0),
    includes: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    isActive: z.boolean().default(true),
    isPopular: z.boolean().default(false),
    sortOrder,
    details: hsDetailsSchema.default(hsDetailsSchema.parse({})),
  })
  .refine((s) => !s.isActive || s.pricePaise >= 100 || s.details.kind === 'consultation' || s.details.options.some((o) => o.isActive && o.pricePaise > 0), {
    path: ['pricePaise'],
    message: 'Give a price, or an option with a price, before you switch it on.',
  })
  .refine((s) => !s.originalPricePaise || s.originalPricePaise >= s.pricePaise, {
    path: ['originalPricePaise'],
    message: 'This must be at least the price.',
  })
export type HsServiceInput = z.infer<typeof hsServiceInputSchema>
export const hsServiceSchema = z.object({
  id,
  categoryId: id,
  groupId: id.nullable(),
  name: z.string(),
  description: z.string(),
  image: z.string(),
  pricePaise: paise,
  originalPricePaise: paise,
  durationMinutes: z.number().int(),
  includes: z.array(z.string()),
  isActive: z.boolean(),
  isPopular: z.boolean(),
  sortOrder: z.number().int(),
  ratingSum: z.number().int(),
  ratingCount: z.number().int(),
  details: hsDetailsSchema,
})
export type HsService = z.infer<typeof hsServiceSchema>

export const hsBannerInputSchema = z.object({
  title: z.string().trim().max(80).default(''),
  image: imageSchema.refine((v) => v !== '', 'Add a picture.'),
  categoryId: id.nullable().default(null),
  isActive: z.boolean().default(true),
  sortOrder,
})
export type HsBannerInput = z.infer<typeof hsBannerInputSchema>
export const hsBannerSchema = z.object({
  id,
  title: z.string(),
  image: z.string(),
  categoryId: id.nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
})
export type HsBanner = z.infer<typeof hsBannerSchema>

export const hsHomeSchema = z.object({
  banners: z.array(hsBannerSchema),
  categories: z.array(hsCategorySchema),
  popular: z.array(hsServiceSchema),
})
export type HsHome = z.infer<typeof hsHomeSchema>

export const hsCategoryPageSchema = z.object({
  category: hsCategorySchema,
  /** The banners that open this category. They are the picture at its top. */
  banners: z.array(hsBannerSchema),
  groups: z.array(hsGroupSchema),
  services: z.array(hsServiceSchema),
})
export type HsCategoryPage = z.infer<typeof hsCategoryPageSchema>

/* ---------- Settings and visit times ---------- */

export const hsSettingsSchema = z
  .object({
    openHour: z.number().int().min(0).max(23).default(9),
    closeHour: z.number().int().min(1).max(24).default(19),
    slotMinutes: z.number().int().min(30).max(240).default(60),
    /** How many days ahead can be booked, today included. */
    daysAhead: z.number().int().min(1).max(30).default(7),
    /** The soonest a visit can start after booking. */
    leadMinutes: z.number().int().min(0).max(2880).default(120),
    visitFeePaise: paise.default(4900),
    /** No visit fee from this items total. 0 means the fee is always charged. */
    freeVisitFromPaise: paise.default(49900),
    cashEnabled: z.boolean().default(true),
    onlineEnabled: z.boolean().default(true),
    /** The cities that are served. None means everywhere. */
    /** A visit as soon as possible, for a fee. */
    instantEnabled: z.boolean().default(false),
    instantFeePaise: paise.default(9900),
    instantHours: z.number().int().min(1).max(12).default(4),
    /** The most of a booking that can be paid from the balance when booking. */
    maxWalletPercent: z.number().int().min(0).max(100).default(100),
    /** Our share of every finished job of a professional who has the Vendor app. */
    commissionPercent: z.number().int().min(0).max(90).default(20),
    supportPhone: z.string().trim().max(20).default(''),
    supportWhatsapp: z.string().trim().max(20).default(''),
    supportEmail: z.string().trim().max(100).default(''),
    serviceCities: z.array(z.string().trim().min(2).max(80)).max(200).default([]),
    /** Each level of a professional has its own commission. */
    levelsEnabled: z.boolean().default(false),
    levels: z
      .array(z.object({ name: z.string().trim().min(2).max(40), commissionPercent: z.number().int().min(0).max(90), minJobs: z.number().int().min(0).max(100_000), minRating: z.number().min(0).max(5) }))
      .length(3)
      .default([
        { name: 'Gold Partner', commissionPercent: 10, minJobs: 50, minRating: 4.7 },
        { name: 'Silver Partner', commissionPercent: 15, minJobs: 15, minRating: 4.2 },
        { name: 'Bronze Partner', commissionPercent: 20, minJobs: 0, minRating: 0 },
      ]),
    /** Credits a professional pays for each accepted job. 0 is off. */
    creditsPerJob: z.number().int().min(0).max(1000).default(0),
    /** No jobs before the training test is passed. */
    trainingRequired: z.boolean().default(false),
    trainingPassPercent: z.number().int().min(1).max(100).default(50),
    /** A professional cannot go offline alone: an admin has to allow the time away. */
    offlineNeedsApproval: z.boolean().default(false),
    /** Share of a finished booking that goes to the customer's Infinity balance. 0 is off. */
    rewardPercent: z.number().int().min(0).max(20).default(0),
    /** Given to both sides when a friend's first booking is finished. 0 is off. */
    referrerBonusPaise: paise.default(0),
    friendBonusPaise: paise.default(0),
  })
  .refine((s) => s.closeHour > s.openHour, { path: ['closeHour'], message: 'Close after you open.' })
export type HsSettings = z.infer<typeof hsSettingsSchema>

export const hsSlotDaySchema = z.object({
  /** "2026-12-28" */
  date: z.string(),
  times: z.array(z.iso.datetime()),
})
export const hsSlotsSchema = z.object({
  days: z.array(hsSlotDaySchema),
  cashEnabled: z.boolean(),
  onlineEnabled: z.boolean(),
})
export type HsSlots = z.infer<typeof hsSlotsSchema>

/* ---------- Booking ---------- */

/* ---------- Coupons ---------- */

const couponCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers.')

export const hsCouponInputSchema = z
  .object({
    code: couponCode,
    title: z.string().trim().max(120).default(''),
    percent: z.number().int().min(0).max(100).default(0),
    flatPaise: paise.default(0),
    maxDiscountPaise: paise.default(0),
    minItemsPaise: paise.default(0),
    perCustomer: z.number().int().min(0).max(100).default(1),
    isActive: z.boolean().default(true),
    expiresAt: z.iso.datetime().nullable().default(null),
  })
  .refine((c) => c.percent > 0 !== c.flatPaise > 0, { path: ['percent'], message: 'Give either a percent or an amount.' })
export type HsCouponInput = z.infer<typeof hsCouponInputSchema>
export const hsCouponSchema = z.object({
  id,
  code: z.string(),
  title: z.string(),
  percent: z.number().int(),
  flatPaise: paise,
  maxDiscountPaise: paise,
  minItemsPaise: paise,
  perCustomer: z.number().int(),
  isActive: z.boolean(),
  expiresAt: z.iso.datetime().nullable(),
})
export type HsCoupon = z.infer<typeof hsCouponSchema>
export const hsCouponsSchema = z.array(hsCouponSchema)

export const hsCartSchema = z.object({
  couponCode: z.string().trim().toUpperCase().max(20).default(''),
  /** The zone of the visit, for its prices. When booking, the place on the map decides. */
  zoneId: id.nullable().default(null),
  isInstant: z.boolean().default(false),
  items: z
    .array(
      z.object({
        serviceId: id,
        quantity: z.number().int().min(1).max(10),
        /** The chosen options. Each adds its price. */
        optionIds: z.array(z.string().max(40)).max(30).default([]),
        /** False when only the options are booked, not the service itself. */
        withBase: z.boolean().default(true),
        /** Of a "minute" service. */
        minutes: z.number().int().min(0).max(1440).default(0),
      })
    )
    .min(1, 'Your cart is empty.')
    .max(30),
})
export type HsCart = z.infer<typeof hsCartSchema>

export const hsItemSchema = z.object({
  serviceId: id,
  name: z.string(),
  image: z.string(),
  pricePaise: paise,
  originalPricePaise: paise,
  quantity: z.number().int(),
  options: z.array(z.string()).default([]),
  categoryId: z.string().default(''),
  /** How many of them a plan pays for. */
  planQuantity: z.number().int().default(0),
})
export type HsItem = z.infer<typeof hsItemSchema>

export const hsBillSchema = z.object({
  items: z.array(hsItemSchema),
  itemsPaise: paise,
  savingsPaise: paise,
  visitFeePaise: paise,
  instantFeePaise: paise,
  couponCode: z.string(),
  discountPaise: paise,
  /** Paid by the plan of the customer. */
  planPaise: paise.default(0),
  totalPaise: paise,
})
export type HsBill = z.infer<typeof hsBillSchema>

export const hsBookSchema = hsCartSchema.extend({
  address: addressSchema.extend({ location: locationSchema }),
  contactName: z.string().trim().min(2, 'Enter your name.').max(80),
  scheduledAt: z.iso.datetime(),
  paymentMethod: z.enum(['cash', 'online']),
  note: z.string().trim().max(300).default(''),
  /** How much of it to take from the balance now. */
  walletPaise: paise.default(0),
  /** What the screen showed. The booking is refused when the price changed. */
  expectedTotalPaise: paise,
})
export type HsBook = z.infer<typeof hsBookSchema>

/** Work added at the visit. */
export const hsExtraSchema = z.object({ name: z.string().trim().min(2).max(80), pricePaise: paise.min(100), quantity: z.number().int().min(1).max(50) })
export type HsExtra = z.infer<typeof hsExtraSchema>
export const hsExtrasAnswerSchema = z.object({ accept: z.boolean() })

export const hsCancelSchema = z.object({ reason: z.string().trim().max(200).default('') })
export const hsRescheduleSchema = z.object({ scheduledAt: z.iso.datetime() })
export const hsReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  review: z.string().trim().max(500).default(''),
})
export type HsReviewInput = z.infer<typeof hsReviewSchema>

export const hsProfessionalInputSchema = z.object({
  name,
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit phone number.'),
  categoryIds: z.array(id).max(50).default([]),
  isActive: z.boolean().default(true),
  level: z.number().int().min(1).max(3).default(3),
  zoneIds: z.array(id).max(100).default([]),
})
export type HsProfessionalInput = z.infer<typeof hsProfessionalInputSchema>
export const hsProfessionalSchema = z.object({
  id,
  name: z.string(),
  phone: z.string(),
  categoryIds: z.array(id),
  isActive: z.boolean(),
  openJobs: z.number().int(),
  /** True when they use the Vendor app. */
  hasApp: z.boolean(),
  isOnline: z.boolean(),
  city: z.string(),
  level: z.number().int(),
  /** What the finished jobs and ratings would give. */
  earnedLevel: z.number().int(),
  zoneIds: z.array(id),
  credits: z.number().int(),
  subscriptionEndsAt: z.iso.datetime().nullable(),
  trainingScore: z.number().int().nullable(),
  jobsDone: z.number().int(),
  rating: z.number(),
})
export type HsProfessional = z.infer<typeof hsProfessionalSchema>

export const hsBookingSchema = z.object({
  id,
  status: z.enum(homeServiceStates),
  createdAt: z.iso.datetime(),
  scheduledAt: z.iso.datetime(),
  contactName: z.string(),
  phone: z.string(),
  address: addressSchema,
  note: z.string(),
  paymentMethod: z.enum(['cash', 'online']),
  isPaid: z.boolean(),
  bill: hsBillSchema,
  professional: z
    .object({
      id,
      name: z.string(),
      phone: z.string(),
      photo: z.string(),
      /** Where they are, while on the way. */
      location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
    })
    .nullable(),
  /** The helper who comes in place of the professional. */
  worker: z.object({ name: z.string(), phone: z.string() }).nullable(),
  isInstant: z.boolean(),
  walletPaise: paise,
  extras: z.array(hsExtraSchema),
  extrasPaise: paise,
  extrasStatus: z.enum(['none', 'asked', 'accepted', 'refused']),
  /** What is still to be paid: online now, or in cash at the visit. */
  duePaise: paise,
  cancelReason: z.string(),
  rating: z.number().int().nullable(),
  review: z.string(),
  /** What the person asking may still do. */
  canCancel: z.boolean(),
  canReschedule: z.boolean(),
  canReview: z.boolean(),
  /** What the customer tells the professional. Empty while it is not needed. */
  startCode: z.string(),
  doneCode: z.string(),
})
export type HsBooking = z.infer<typeof hsBookingSchema>
export const hsBookingsSchema = z.array(hsBookingSchema)

/* ---------- Admin ---------- */

export const hsAssignSchema = z.object({ professionalId: id })
export const hsStatusSchema = z.object({
  to: z.enum(['confirmed', 'on_the_way', 'in_progress', 'work_done', 'completed', 'cancelled_by_admin']),
  reason: z.string().trim().max(200).default(''),
})
export type HsStatusInput = z.infer<typeof hsStatusSchema>

export const hsAdminBookingSchema = hsBookingSchema.extend({
  /** The statuses the admin may choose now. */
  next: z.array(z.enum(homeServiceStates)),
  canAssign: z.boolean(),
  /** Professionals who refused it or gave it back. */
  refusals: z.number().int(),
  isBookedByAdmin: z.boolean(),
})
export type HsAdminBooking = z.infer<typeof hsAdminBookingSchema>
export const hsAdminBookingsSchema = z.array(hsAdminBookingSchema)

export const hsDashboardSchema = z.object({
  bookings: z.number().int(),
  open: z.number().int(),
  completed: z.number().int(),
  cancelled: z.number().int(),
  todayVisits: z.number().int(),
  revenuePaise: z.number().int(),
  services: z.number().int(),
  professionals: z.number().int(),
  openAlerts: z.number().int(),
  openLeaves: z.number().int(),
})
export type HsDashboard = z.infer<typeof hsDashboardSchema>

export const hsGroupsSchema = z.array(hsGroupSchema)
export const hsCategoriesSchema = z.array(hsCategorySchema)
export const hsServicesSchema = z.array(hsServiceSchema)
export const hsBannersSchema = z.array(hsBannerSchema)
export const hsProfessionalsSchema = z.array(hsProfessionalSchema)

/* ---------- Rewards and notifications ---------- */

export const hsReferralInputSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, 'Enter the 6 letters of the code.'),
})

export const hsRewardsSchema = z.object({
  code: z.string(),
  balancePaise: z.number().int(),
  earnedPaise: z.number().int(),
  friendsJoined: z.number().int(),
  rewardPercent: z.number().int(),
  referrerBonusPaise: paise,
  friendBonusPaise: paise,
  /** True while a friend's code can still be entered. */
  canUseCode: z.boolean(),
  entries: z.array(z.object({ id, amountPaise: z.number().int(), title: z.string(), createdAt: z.iso.datetime() })),
})
export type HsRewards = z.infer<typeof hsRewardsSchema>

export const hsNotificationsSchema = z.array(
  z.object({ id, bookingId: id.nullable(), title: z.string(), body: z.string(), createdAt: z.iso.datetime() })
)

export const hsReferralsSchema = z.array(
  z.object({ friend: z.string(), referrer: z.string(), createdAt: z.iso.datetime(), rewardedAt: z.iso.datetime().nullable() })
)

/* ---------- The professional, in the Vendor app ---------- */

export const hsMeSchema = z.object({
  id,
  name: z.string(),
  phone: z.string(),
  photo: z.string(),
  city: z.string(),
  categoryIds: z.array(id),
  isOnline: z.boolean(),
  isActive: z.boolean(),
  balancePaise: z.number().int(),
  commissionPercent: z.number().int(),
  rating: z.number(),
  ratingCount: z.number().int(),
  categories: z.array(z.object({ id, name: z.string() })),
  levelName: z.string(),
  credits: z.number().int(),
  creditsPerJob: z.number().int(),
  subscriptionEndsAt: z.iso.datetime().nullable(),
  trainingRequired: z.boolean(),
  trainingScore: z.number().int().nullable(),
  isTrained: z.boolean(),
  offlineNeedsApproval: z.boolean(),
})
export type HsMe = z.infer<typeof hsMeSchema>
export const hsMeInputSchema = z
  .object({ name, city: z.string().trim().max(80), categoryIds: z.array(id).max(50), isOnline: z.boolean() })
  .partial()
export type HsMeInput = z.infer<typeof hsMeInputSchema>

/** A job as the professional sees it. The phone and the exact address only after accepting. */
export const hsJobSchema = z.object({
  id,
  status: z.enum(homeServiceStates),
  isMine: z.boolean(),
  createdAt: z.iso.datetime(),
  scheduledAt: z.iso.datetime(),
  isInstant: z.boolean(),
  customerName: z.string(),
  phone: z.string(),
  address: z.string(),
  area: z.string(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  note: z.string(),
  items: z.array(hsItemSchema),
  totalPaise: paise,
  extras: z.array(hsExtraSchema),
  extrasPaise: paise,
  extrasStatus: z.enum(['none', 'asked', 'accepted', 'refused']),
  /** To take from the customer in cash. */
  collectPaise: paise,
  /** What the professional gets for it. */
  earnPaise: paise,
  rating: z.number().int().nullable(),
  review: z.string(),
  worker: z.object({ id, name: z.string(), phone: z.string() }).nullable(),
})
export type HsJob = z.infer<typeof hsJobSchema>
export const hsJobsSchema = z.array(hsJobSchema)

export const hsJobStepSchema = z.object({
  to: z.enum(['on_the_way', 'in_progress', 'work_done', 'completed']),
  /** The code of the customer: to start the work, and to finish it. */
  code: z.string().trim().max(4).default(''),
})
export type HsJobStep = z.infer<typeof hsJobStepSchema>
export const hsJobExtrasSchema = z.object({ extras: z.array(hsExtraSchema).min(1).max(20) })

export const hsEarningsSchema = z.object({
  balancePaise: z.number().int(),
  askedPaise: z.number().int(),
  entries: z.array(z.object({ id, amountPaise: z.number().int(), title: z.string(), createdAt: z.iso.datetime() })),
  withdrawals: z.array(z.object({ id, amountPaise: paise, status: z.string(), note: z.string(), createdAt: z.iso.datetime() })),
})
export type HsEarnings = z.infer<typeof hsEarningsSchema>
export const hsWithdrawSchema = z.object({
  amountPaise: paise.min(10_000, 'Ask for at least Rs 100.'),
  payTo: z.string().trim().min(5, 'Enter a UPI id or bank details.').max(300),
})

export const hsWithdrawalsSchema = z.array(
  z.object({ id, name: z.string(), phone: z.string(), amountPaise: paise, payTo: z.string(), status: z.string(), note: z.string(), createdAt: z.iso.datetime() })
)
export const hsWithdrawalAnswerSchema = z.object({ paid: z.boolean(), note: z.string().trim().max(200).default('') })

/* ---------- Texts and sections the admin writes ---------- */

export const hsContentKeys = ['home', 'about', 'cancellation', 'help', 'privacy', 'terms', 'interior'] as const
export type HsContentKey = (typeof hsContentKeys)[number]
export const hsContentSchema = z.record(z.string(), z.unknown())

/* ---------- Zones ---------- */

const pointSchema = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
export const hsZoneInputSchema = z.object({
  name,
  polygon: z.array(pointSchema).min(3, 'Mark at least 3 corners on the map.').max(200),
  isActive: z.boolean().default(true),
  /** Shown as "coming soon": nothing can be booked. */
  isComingSoon: z.boolean().default(false),
  isPaused: z.boolean().default(false),
  pausedMessage: z.string().trim().max(200).default(''),
  cashEnabled: z.boolean().default(true),
  onlineEnabled: z.boolean().default(true),
  /** "<service>" or "<service>:<option>" to paise. */
  prices: z.record(z.string().max(90), paise).default({}),
  sortOrder,
})
export type HsZoneInput = z.infer<typeof hsZoneInputSchema>
export const hsZoneSchema = hsZoneInputSchema.extend({ id })
export type HsZone = z.infer<typeof hsZoneSchema>
export const hsZonesSchema = z.array(hsZoneSchema)

/** What the app asks for a place: whether we come there. */
export const hsPlaceSchema = z.object({
  isServed: z.boolean(),
  isComingSoon: z.boolean(),
  isPaused: z.boolean(),
  message: z.string(),
  zone: z.object({ id, name: z.string(), cashEnabled: z.boolean(), onlineEnabled: z.boolean() }).nullable(),
})
export type HsPlace = z.infer<typeof hsPlaceSchema>

/* ---------- Plans and vouchers ---------- */

export const hsPlanInputSchema = z.object({
  name,
  tagline: z.string().trim().max(120).default(''),
  description: z.string().trim().max(1000).default(''),
  pricePaise: paise.min(100, 'Give a price.'),
  days: z.number().int().min(1).max(730),
  freeServiceIds: z.array(id).max(100).default([]),
  usesEach: z.number().int().min(1).max(100).default(1),
  freeVisits: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder,
})
export type HsPlanInput = z.infer<typeof hsPlanInputSchema>
export const hsPlanSchema = hsPlanInputSchema.extend({ id, services: z.array(z.string()), buyers: z.number().int() })
export type HsPlan = z.infer<typeof hsPlanSchema>
export const hsPlansSchema = z.array(hsPlanSchema)
export const hsMyPlanSchema = z
  .object({ id, name: z.string(), endsAt: z.iso.datetime(), freeVisits: z.boolean(), services: z.array(z.object({ id, name: z.string(), left: z.number().int() })) })
  .nullable()
export type HsMyPlan = z.infer<typeof hsMyPlanSchema>
export const hsPlanBuyersSchema = z.array(z.object({ id, phone: z.string(), customer: z.string(), name: z.string(), paidPaise: paise, createdAt: z.iso.datetime(), endsAt: z.iso.datetime() }))

export const hsVoucherInputSchema = z.object({
  code: couponCode,
  amountPaise: paise.min(100, 'Give an amount.'),
  uses: z.number().int().min(1).max(1_000_000),
  isActive: z.boolean().default(true),
  expiresAt: z.iso.datetime().nullable().default(null),
})
export type HsVoucherInput = z.infer<typeof hsVoucherInputSchema>
export const hsVouchersSchema = z.array(hsVoucherInputSchema.extend({ id, code: z.string(), used: z.number().int() }))
export const hsRedeemSchema = z.object({ code: couponCode })

/* ---------- More for professionals ---------- */

export const hsPackInputSchema = z
  .object({
    kind: z.enum(['credits', 'subscription']),
    name,
    description: z.string().trim().max(500).default(''),
    pricePaise: paise,
    credits: z.number().int().min(0).max(100_000).default(0),
    days: z.number().int().min(0).max(730).default(0),
    isActive: z.boolean().default(true),
    sortOrder,
  })
  .refine((p) => (p.kind === 'credits' ? p.credits > 0 : p.days > 0), { path: ['credits'], message: 'Say how many credits or days it gives.' })
export type HsPackInput = z.infer<typeof hsPackInputSchema>
export const hsPackSchema = z.object({
  id, kind: z.enum(['credits', 'subscription']), name: z.string(), description: z.string(), pricePaise: paise, credits: z.number().int(), days: z.number().int(), isActive: z.boolean(), sortOrder: z.number().int(),
})
export type HsPack = z.infer<typeof hsPackSchema>
export const hsPacksSchema = z.array(hsPackSchema)
export const hsCreditsSchema = z.object({
  credits: z.number().int(),
  subscriptionEndsAt: z.iso.datetime().nullable(),
  balancePaise: z.number().int(),
  packs: hsPacksSchema,
  entries: z.array(z.object({ id, amount: z.number().int(), title: z.string(), createdAt: z.iso.datetime() })),
})
export type HsCredits = z.infer<typeof hsCreditsSchema>
export const hsGiveCreditsSchema = z.object({ amount: z.number().int().min(-10_000).max(10_000).refine((n) => n !== 0, 'Give a number.'), title: z.string().trim().min(3).max(120) })

export const hsWorkerInputSchema = z.object({ name, phone: hsProfessionalInputSchema.shape.phone, isActive: z.boolean().default(true) })
export type HsWorkerInput = z.infer<typeof hsWorkerInputSchema>
export const hsWorkersSchema = z.array(z.object({ id, name: z.string(), phone: z.string(), isActive: z.boolean(), professional: z.string(), jobs: z.number().int() }))
export const hsSendWorkerSchema = z.object({ workerId: id.nullable() })

export const hsLeaveInputSchema = z
  .object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime(), reason: z.string().trim().max(300).default('') })
  .refine((l) => Date.parse(l.endsAt) > Date.parse(l.startsAt), { path: ['endsAt'], message: 'The end is before the start.' })
export type HsLeaveInput = z.infer<typeof hsLeaveInputSchema>
export const hsLeavesSchema = z.array(
  z.object({ id, professional: z.string(), phone: z.string(), startsAt: z.iso.datetime(), endsAt: z.iso.datetime(), reason: z.string(), status: z.string(), note: z.string(), createdAt: z.iso.datetime() })
)
export const hsLeaveAnswerSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(200).default('') })

export const hsVideoInputSchema = z.object({ title: name, description: z.string().trim().max(500).default(''), url: z.url({ protocol: /^https$/ }).max(500), isActive: z.boolean().default(true), sortOrder })
export type HsVideoInput = z.infer<typeof hsVideoInputSchema>
export const hsQuestionInputSchema = z
  .object({ text: z.string().trim().min(5).max(300), options: z.array(z.string().trim().min(1).max(200)).min(2).max(6), answer: z.number().int().min(0).max(5), isActive: z.boolean().default(true), sortOrder })
  .refine((q) => q.answer < q.options.length, { path: ['answer'], message: 'Choose the right answer.' })
export type HsQuestionInput = z.infer<typeof hsQuestionInputSchema>
const videoSchema = z.object({ id, title: z.string(), description: z.string(), url: z.string(), isActive: z.boolean(), sortOrder: z.number().int() })
export const hsAdminTrainingSchema = z.object({
  videos: z.array(videoSchema),
  questions: z.array(z.object({ id, text: z.string(), options: z.array(z.string()), answer: z.number().int(), isActive: z.boolean(), sortOrder: z.number().int() })),
})
export type HsAdminTraining = z.infer<typeof hsAdminTrainingSchema>
/** For the professional: without the right answers. */
export const hsTrainingSchema = z.object({
  videos: z.array(videoSchema),
  questions: z.array(z.object({ id, text: z.string(), options: z.array(z.string()) })),
  score: z.number().int().nullable(),
  passPercent: z.number().int(),
  isPassed: z.boolean(),
  /** After a failed test there is a day to learn. */
  nextTryAt: z.iso.datetime().nullable(),
})
export type HsTraining = z.infer<typeof hsTrainingSchema>
export const hsTestSchema = z.object({ answers: z.array(z.object({ id, option: z.number().int().min(0).max(5) })).max(200) })

/* ---------- Emergencies, messages, map ---------- */

export const hsSosSchema = z.object({ location: pointSchema.nullable().default(null), bookingId: id.nullable().default(null) })
export type HsSos = z.infer<typeof hsSosSchema>
export const hsAlertsSchema = z.array(
  z.object({
    id, role: z.enum(['customer', 'partner']), name: z.string(), phone: z.string(), bookingId: id.nullable(), location: pointSchema.nullable(), createdAt: z.iso.datetime(), resolvedAt: z.iso.datetime().nullable(), note: z.string(),
  })
)
export const hsResolveSchema = z.object({ note: z.string().trim().max(300).default('') })

export const hsNoticeInputSchema = z.object({ audience: z.enum(['customers', 'professionals']), title: z.string().trim().min(3).max(80), body: z.string().trim().min(3).max(300) })
export type HsNoticeInput = z.infer<typeof hsNoticeInputSchema>
export const hsNoticesSchema = z.array(hsNoticeInputSchema.extend({ id, createdAt: z.iso.datetime() }))

export const hsLiveSchema = z.object({
  professionals: z.array(z.object({ id, name: z.string(), phone: z.string(), isOnline: z.boolean(), location: pointSchema, seenAt: z.iso.datetime(), jobId: id.nullable() })),
  jobs: z.array(z.object({ id, status: z.enum(homeServiceStates), customer: z.string(), professional: z.string(), scheduledAt: z.iso.datetime(), location: pointSchema })),
})
export type HsLive = z.infer<typeof hsLiveSchema>
export const hsHeatSchema = z.array(z.object({ location: pointSchema, kind: z.enum(['open', 'done', 'lost']) }))

/** An admin books for a customer who calls. Paid in cash after the work. */
export const hsAdminBookSchema = z.object({
  phone: hsProfessionalInputSchema.shape.phone,
  contactName: z.string().trim().min(2, 'Enter the name.').max(80),
  items: hsCartSchema.shape.items,
  couponCode: hsCartSchema.shape.couponCode,
  address: addressSchema.extend({ location: locationSchema }),
  scheduledAt: z.iso.datetime(),
  note: z.string().trim().max(300).default(''),
  expectedTotalPaise: paise,
  professionalId: id.nullable().default(null),
})
export type HsAdminBook = z.infer<typeof hsAdminBookSchema>
export const hsAdminQuoteSchema = hsAdminBookSchema.pick({ phone: true, items: true, couponCode: true }).extend({ location: pointSchema.nullable().default(null) })
