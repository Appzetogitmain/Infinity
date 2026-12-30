import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { dayExceptionsSchema, weekHoursSchema } from '../booking'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import { couponCodeSchema } from './coupons'

// By name: `npm run dev` of the backend does not find names behind `export *`.
export {
  planKinds, planInputSchema, planSchema, productInputSchema, productSchema, courseInputSchema, courseSchema,
  shopSchema, marketSchema, shopItemSchema, shopItemUpdateSchema, buySchema, saleKinds, saleStates, saleSchema, listSalesSchema, handOverSchema, endSaleSchema,
} from './shop'
export type {
  PlanKind, PlanInput, PlanDto, ProductInput, ProductDto, CourseInput, CourseDto, ShopDto, MarketDto, ShopItemDto, Buy, SaleKind, SaleState,
  SaleDto, ListSales,
} from './shop'

/** Contracts for Beauty, Salon & Spa (M11). What a salon sells besides visits is in shop.ts. Money is whole paise; percentages are bps: 1550 is 15.5%. */
const price = paiseSchema.max(10_000_000, 'This price is too high.')
const bps = z.number().int().min(0).max(10_000)
const text = (max: number) => z.string().trim().max(max)
const minutes = (max: number) => z.number().int().min(0).max(max)
const unique = (ids: string[]) => new Set(ids).size === ids.length

export const approvalStatuses = ['pending', 'approved', 'rejected'] as const
export const genders = ['men', 'women', 'all'] as const
export const staffLevels = ['junior', 'senior', 'expert'] as const
export type StaffLevel = (typeof staffLevels)[number]
/** The kinds of service: F01, F10, F02, F03, F08, F06, F07, F05 and F13. */
export const serviceCategories = ['hair', 'hair_treatment', 'skin', 'makeup', 'bridal', 'nails', 'grooming', 'spa', 'laser'] as const
export type ServiceCategory = (typeof serviceCategories)[number]
/** Spa and laser are only done in a room, skin care and bridal in both, and everything else at a chair. */
export const placeKinds = ['chair', 'room'] as const
export type PlaceKind = (typeof placeKinds)[number]
/** What the professional confirms: clean tools before the start, or a new blade before the end. */
export const safetyChecks = ['none', 'tools', 'blade'] as const

export const beautyStates = [
  'awaiting_payment', 'requested', 'confirmed', 'rescheduled', 'on_the_way', 'checked_in', 'in_service',
  'completed', 'no_show', 'expired', 'declined', 'cancelled',
] as const
export type BeautyState = (typeof beautyStates)[number]

/* ---------- Settings (admin) ---------- */

export const beautySettingsSchema = z
  .object({
    /** Commission on the first completed visit of a customer to a salon, and on later ones. */
    newCustomerBps: bps.default(0),
    repeatCustomerBps: bps.default(0),
    /** Cancelling this long before the visit is free. */
    freeCancelHours: z.number().int().min(0).max(72).default(4),
    /** The part of the price that is kept after that, and when the customer does not come. */
    lateFeeBps: bps.default(0),
    payWithinMinutes: z.number().int().min(3).max(60).default(10),
    /** Working minutes the salon has to answer. */
    answerWithinMinutes: z.number().int().min(5).max(240).default(30),
    /** Minutes the customer has to accept a new time from the salon. */
    moveAnswerMinutes: z.number().int().min(5).max(1440).default(30),
    patchTestHours: z.number().int().min(0).max(168).default(24),
    slotStepMinutes: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30)]).default(15),
    maxDaysAhead: z.number().int().min(1).max(180).default(60),
    /** Weddings are planned long before. */
    bridalDaysAhead: z.number().int().min(1).max(540).default(365),
    /** Commission on products and courses. A visit of a package has the commission of a visit. */
    productBps: bps.default(0),
    courseBps: bps.default(0),
    /** Home delivery of products: what the customer pays, what the delivery partner gets, and how far. 0 km: no home delivery. */
    deliveryFeePaise: paiseSchema.max(100_000, 'At most ₹1,000.').default(0),
    riderPayPaise: paiseSchema.max(100_000, 'At most ₹1,000.').default(0),
    deliveryKm: z.number().int().min(0).max(50).default(0),
    /** The least a salon owner can ask to be paid. */
    minWithdrawalPaise: paiseSchema.min(100, 'At least ₹1.').max(10_000_000, 'At most ₹1,00,000.').default(10_000),
  })
  .strict()
export type BeautySettings = z.infer<typeof beautySettingsSchema>

/* ---------- Banners on the first page of the Customer app ---------- */

export const beautyBannerLinks = ['none', 'category', 'salon'] as const
/** A picture that an admin uploads, with words on it. Without a title it is shown as it is. */
export const beautyBannerSchema = z
  .object({
    id: z.uuid(),
    image: imageSchema.refine((image) => image !== '', 'Upload the picture.'),
    badge: text(30).default(''),
    title: text(40).default(''),
    subtitle: text(60).default(''),
    buttonText: text(20).default(''),
    /** What a tap opens, and the category or the id of the salon. */
    linkType: z.enum(beautyBannerLinks).default('none'),
    linkValue: z.string().max(40).default(''),
    isActive: z.boolean().default(true),
  })
  .refine(
    ({ linkType, linkValue }) =>
      linkType === 'none' || (linkType === 'category' ? (serviceCategories as readonly string[]).includes(linkValue) : z.uuid().safeParse(linkValue).success),
    { path: ['linkValue'], message: 'Choose what the banner opens.' }
  )
export type BeautyBanner = z.infer<typeof beautyBannerSchema>
/** All banners in the order they are shown. */
export const beautyBannersSchema = z.array(beautyBannerSchema).max(10, 'At most 10 banners.').refine((list) => unique(list.map(({ id }) => id)), 'Each banner needs its own id.')

/* ---------- Salon ---------- */

const salonDetails = {
  name: text(120).min(2, 'Enter the salon name.'),
  ownerName: text(80).min(2, 'Enter the owner name.'),
  phone: phoneSchema,
  addressLine: text(200).min(3, 'Enter the address.'),
  area: text(100).default(''),
  city: text(80).min(2, 'Enter the city.'),
  state: text(80).min(2, 'Enter the state.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  location: locationSchema,
  gstNumber: z
    .union([z.literal(''), z.string().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a valid GST number.')])
    .default(''),
  serves: z.enum(genders),
}
/** Visits at the home of the customer (F09). The salon sets how far it goes and what the way costs. */
const homeVisits = {
  offersHome: z.boolean(),
  /** One amount for each visit, on its own line of the bill. */
  travelPaise: paiseSchema.max(1_000_000, 'This price is too high.'),
  homeRadiusKm: z.number().int().min(1).max(50),
  /** Kept free before and after the visit. */
  travelMinutes: minutes(180),
}
const salonOperations = {
  description: text(500),
  photos: z.array(imageSchema.refine((image) => image !== '', 'Add a photo.')).max(10),
  hours: weekHoursSchema,
  exceptions: dayExceptionsSchema,
  /** Off: the salon answers every booking itself. */
  autoConfirm: z.boolean(),
  ...homeVisits,
}
export const salonInputSchema = z.object({
  ...salonDetails,
  description: salonOperations.description.default(''),
  photos: salonOperations.photos.default([]),
  hours: salonOperations.hours.refine((week) => Object.values(week).some((day) => day?.length), 'Enter the opening hours.'),
})
export type SalonInput = z.infer<typeof salonInputSchema>
export const salonUpdateSchema = z.object({ ...salonOperations, isAcceptingBookings: z.boolean() }).partial().strict()

/** The licence for laser and other clinic treatments (F13). An admin checks it. */
export const clinicInputSchema = z.object({
  licenceNumber: text(60).min(3, 'Enter the licence number.'),
  licenceUntil: z.iso.date(),
  practitioner: text(80).min(2, 'Enter who is responsible.'),
  qualification: text(120).min(2, 'Enter the qualification.'),
  registrationNumber: text(60).min(2, 'Enter the registration number.'),
  /** A link to the licence. */
  document: imageSchema.default(''),
})
export type ClinicInput = z.infer<typeof clinicInputSchema>
export const adminSalonUpdateSchema = z
  /** Null: the commission of the settings. */
  .object({ isActive: z.boolean(), commissionBps: bps.nullable() })
  .partial()
  .strict()

export const salonSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  addressLine: z.string(),
  area: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  location: locationSchema,
  serves: z.enum(genders),
  photos: z.array(z.string()),
  hours: weekHoursSchema,
  /** The average of its reviews with one decimal. 0: not rated yet. */
  rating: z.number(),
  ratingCount: z.number().int(),
  isAcceptingBookings: z.boolean(),
  /** The lowest price of its services. Null: none yet. */
  fromPaise: z.number().int().nullable(),
  offersHome: z.boolean(),
  travelPaise: z.number().int(),
  homeRadiusKm: z.number().int(),
  /** Has a checked licence that is still valid. */
  isClinic: z.boolean(),
  distanceKm: z.number().nullable(),
  // With defaults, so an answer of an older server still fits.
  /** The kinds of service it offers, in the order of the list above. */
  categories: z.array(z.enum(serviceCategories)).default([]),
  /** The most its packages and memberships save. 0: nothing. */
  offerBps: z.number().int().default(0),
})
export type SalonDto = z.infer<typeof salonSchema>
export const ownedSalonSchema = salonSchema.extend({
  ownerName: z.string(),
  phone: z.string(),
  gstNumber: z.string(),
  exceptions: dayExceptionsSchema,
  autoConfirm: z.boolean(),
  isActive: z.boolean(),
  status: z.enum(approvalStatuses),
  rejectionReason: z.string(),
  commissionBps: z.number().int().nullable(),
  travelMinutes: z.number().int(),
  clinic: clinicInputSchema.nullable(),
  /** Empty: no licence was sent. */
  clinicStatus: z.enum(['', ...approvalStatuses]),
  clinicReason: z.string(),
  createdAt: z.iso.datetime(),
})
export type OwnedSalonDto = z.infer<typeof ownedSalonSchema>

export const browseSalonsSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().min(1).max(50).default(15),
    search: text(60).optional(),
    category: z.enum(serviceCategories).optional(),
    serves: z.enum(genders).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    /** Only salons that come to the customer. */
    atHome: z.enum(['true', 'false']).optional(),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    path: ['latitude'],
    message: 'Send both latitude and longitude.',
  })

/* ---------- Services ---------- */

/** A choice with its own price and time, such as "Short hair" or "Roots". */
const serviceOptionSchema = z.object({
  id: z.string().min(1).max(40),
  label: text(60).min(1, 'Enter a name.'),
  pricePaise: price,
  minutes: z.number().int().min(5, 'At least 5 minutes.').max(600),
})
/** Something extra, such as "Remove old gel". */
const serviceAddonSchema = z.object({
  id: z.string().min(1).max(40),
  label: text(60).min(1, 'Enter a name.'),
  pricePaise: price,
  minutes: minutes(240),
})
const optionList = z.array(serviceOptionSchema).min(1, 'Add at least one price.').max(12)
const addonList = z.array(serviceAddonSchema).max(20)
const oneIdEach = (list: { id: string }[]) => unique(list.map(({ id }) => id))

export const serviceInputSchema = z
  .object({
    category: z.enum(serviceCategories),
    name: text(80).min(2, 'Enter a name.'),
    description: text(500).default(''),
    image: imageSchema.default(''),
    forWhom: z.enum(genders).default('all'),
    options: optionList.refine(oneIdEach, 'Two prices have the same id.'),
    addons: addonList.refine(oneIdEach, 'Two extras have the same id.').default([]),
    /** Added to the price for a more experienced professional. */
    levelExtraPaise: z.object({ senior: price.default(0), expert: price.default(0) }).prefault({}),
    /** Waiting time after the first part, such as colour that works in, and the work after it. */
    gapMinutes: minutes(240).default(0),
    finishMinutes: minutes(240).default(0),
    isGapFree: z.boolean().default(false),
    cleanupMinutes: minutes(120).default(0),
    needsPatchTest: z.boolean().default(false),
    safetyCheck: z.enum(safetyChecks).default('none'),
    /** What is used, so an allergy can warn the staff. */
    products: z.array(text(80).min(1)).max(30).default([]),
    /** Days after the visit in which a repair is free. 0: none. */
    repairDays: z.number().int().min(0).max(30).default(0),
    /** Can also be done at the home of the customer. */
    isAtHome: z.boolean().default(false),
    /** The part that is paid when booking, such as for a wedding. Kept when the customer cancels later than the days below. */
    advanceBps: bps.default(0),
    freeCancelDays: z.number().int().min(0).max(180).default(0),
    /** This service is a combo of these. Its price is never above their sum. */
    comboOf: z.array(z.uuid()).max(6).refine(unique, 'A service is in the combo twice.').default([]),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(10_000).default(0),
  })
  .refine((s) => s.gapMinutes > 0 || (s.finishMinutes === 0 && !s.isGapFree), {
    path: ['gapMinutes'],
    message: 'Enter the waiting time, or leave the work after it empty.',
  })
  .refine((s) => s.advanceBps > 0 || s.freeCancelDays === 0, { path: ['freeCancelDays'], message: 'Enter the advance first.' })
  .refine((s) => !(s.isAtHome && s.category === 'laser'), { path: ['isAtHome'], message: 'Laser is only done at the clinic.' })
  .refine((s) => s.comboOf.length !== 1, { path: ['comboOf'], message: 'A combo has at least two services.' })
export type ServiceInput = z.infer<typeof serviceInputSchema>
export const serviceSchema = z.object({
  id: z.uuid(),
  salonId: z.uuid(),
  category: z.enum(serviceCategories),
  name: z.string(),
  description: z.string(),
  image: z.string(),
  forWhom: z.enum(genders),
  options: z.array(serviceOptionSchema),
  addons: z.array(serviceAddonSchema),
  levelExtraPaise: z.object({ senior: z.number().int(), expert: z.number().int() }),
  gapMinutes: z.number().int(),
  finishMinutes: z.number().int(),
  isGapFree: z.boolean(),
  cleanupMinutes: z.number().int(),
  needsPatchTest: z.boolean(),
  safetyCheck: z.enum(safetyChecks),
  products: z.array(z.string()),
  repairDays: z.number().int(),
  isAtHome: z.boolean(),
  advanceBps: z.number().int(),
  freeCancelDays: z.number().int(),
  comboOf: z.array(z.uuid()),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
})
export type ServiceDto = z.infer<typeof serviceSchema>

/* ---------- Chairs and staff ---------- */

export const chairInputSchema = z.object({ name: text(40).min(1, 'Enter a name.'), kind: z.enum(placeKinds).default('chair'), isActive: z.boolean().default(true) })
export const chairSchema = z.object({ id: z.uuid(), name: z.string(), kind: z.enum(placeKinds), isActive: z.boolean() })
export type ChairDto = z.infer<typeof chairSchema>

export const staffInputSchema = z.object({
  name: text(80).min(2, 'Enter the name.'),
  photo: imageSchema.default(''),
  gender: z.enum(['male', 'female', 'other']),
  level: z.enum(staffLevels).default('junior'),
  about: text(300).default(''),
  /** Needed for laser, such as "Certified laser technician". */
  qualification: text(120).default(''),
  /** The services this person can do. */
  serviceIds: z.array(z.uuid()).max(300).refine(unique, 'A service is in the list twice.').default([]),
  /** Null: the opening hours of the salon. */
  hours: weekHoursSchema.nullable().default(null),
  isActive: z.boolean().default(true),
})
export type StaffInput = z.infer<typeof staffInputSchema>
/** What a customer sees. */
export const staffSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  photo: z.string(),
  gender: z.enum(['male', 'female', 'other']),
  level: z.enum(staffLevels),
  about: z.string(),
  qualification: z.string(),
  serviceIds: z.array(z.uuid()),
})
export type StaffDto = z.infer<typeof staffSchema>
export const ownedStaffSchema = staffSchema.extend({
  hours: weekHoursSchema.nullable(),
  exceptions: dayExceptionsSchema,
  isActive: z.boolean(),
})
export type OwnedStaffDto = z.infer<typeof ownedStaffSchema>
export const staffAvailabilitySchema = z.object({ hours: weekHoursSchema.nullable(), exceptions: dayExceptionsSchema })

export const salonPageSchema = z.object({
  salon: salonSchema,
  services: z.array(serviceSchema),
  staff: z.array(staffSchema),
})
export type SalonPageDto = z.infer<typeof salonPageSchema>

/* ---------- Slots and booking ---------- */

export const visitItemSchema = z.object({
  serviceId: z.uuid(),
  optionId: z.string().min(1).max(40),
  addonIds: z.array(z.string().min(1).max(40)).max(20).refine(unique, 'An extra is chosen twice.').default([]),
  /** Null: anyone who can do it. */
  staffId: z.uuid().nullable().default(null),
})
export type VisitItem = z.infer<typeof visitItemSchema>
export const visitPlaces = ['salon', 'home'] as const
const visit = { salonId: z.uuid(), items: z.array(visitItemSchema).min(1, 'Choose a service.').max(8) }
const terms = {
  place: z.enum(visitPlaces).default('salon'),
  /** A package or membership of the customer that pays for services or makes them cheaper. */
  saleId: z.uuid().nullable().default(null),
}

export const slotSearchSchema = z.object({ ...visit, ...terms, date: z.iso.date() })
export const slotSchema = z.object({
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** The price can differ with the experience of the person. */
  totalPaise: z.number().int(),
  /** The part that must be paid when booking. */
  advancePaise: z.number().int(),
  staffIds: z.array(z.uuid()),
})
export type SlotDto = z.infer<typeof slotSchema>
export const slotListSchema = z.object({
  slots: z.array(slotSchema),
  /** Why there are none, in words for the customer. */
  emptyReason: z.string(),
})
export type SlotListDto = z.infer<typeof slotListSchema>

export const healthAnswersSchema = z.object({
  allergies: text(300).default(''),
  /** Laser, peels or strong products lately. */
  recentTreatments: text(300).default(''),
  skinType: z.enum(['', 'normal', 'dry', 'oily', 'combination', 'sensitive']).default(''),
  pastColour: text(300).default(''),
})
export const bookVisitSchema = z
  .object({
    ...visit,
    ...terms,
    /** Only for a visit at home. */
    address: addressSchema.nullable().default(null),
    startAt: z.iso.datetime(),
    payBy: z.enum(['online', 'salon']),
    couponCode: couponCodeSchema,
    /** What the customer saw. A different price now is refused. */
    expectedTotalPaise: paiseSchema,
    health: healthAnswersSchema.prefault({}),
    note: text(500).default(''),
    isForChild: z.boolean().default(false),
    adultPresent: z.boolean().default(false),
    /** The salon may keep notes about hair, skin and style for the next visit. */
    mayKeepNotes: z.boolean().default(false),
  })
  .refine((b) => b.place === 'salon' || b.address, { path: ['address'], message: 'Choose your address.' })
  .refine((b) => !b.isForChild || b.adultPresent, { path: ['adultPresent'], message: 'An adult must be with the child.' })
export type BookVisit = z.infer<typeof bookVisitSchema>

export const bookRepairSchema = z.object({ itemId: z.uuid(), startAt: z.iso.datetime() })
export const repairSlotsSchema = z.object({ itemId: z.uuid(), date: z.iso.date() })

export const walkInSchema = z.object({
  items: visit.items,
  /** Null: the next free time today. */
  startAt: z.iso.datetime().nullable().default(null),
  name: text(80).min(1, 'Enter a name.'),
  phone: z.union([z.literal(''), phoneSchema]).default(''),
  health: healthAnswersSchema.prefault({}),
})
export type WalkIn = z.infer<typeof walkInSchema>

export const moveVisitSchema = z.object({ startAt: z.iso.datetime(), staffId: z.uuid().nullable().default(null), reason: text(300).default('') })
export type MoveVisit = z.infer<typeof moveVisitSchema>
export const cancelVisitSchema = z.object({ reason: text(300).default('') })

/* ---------- The visit itself ---------- */

export const patchResults = ['passed', 'reacted', 'exception'] as const
export const itemStates = ['planned', 'proposed', 'refused', 'started', 'done'] as const

export const startItemSchema = z.object({ toolsCleaned: z.boolean().default(false) })
export const patchTestSchema = z
  .object({ result: z.enum(patchResults), note: text(300).default('') })
  .refine((p) => p.result !== 'exception' || p.note.length >= 5, {
    path: ['note'],
    message: 'Write why the test is not needed.',
  })
export const finishItemSchema = z.object({
  newBlade: z.boolean().default(false),
  /** What was really used. Needed for skin services. */
  products: z.array(z.object({ name: text(80).min(1), batch: text(40).default('') })).max(30).default([]),
  /** The colour formula, the style, a small cut and what was done. */
  record: text(1000).default(''),
  aftercare: text(500).default(''),
})
export type FinishItem = z.infer<typeof finishItemSchema>

/** An extra service, or another choice for a service that has not started. The customer must agree. */
export const proposeItemSchema = visitItemSchema.extend({ replacesId: z.uuid().nullable().default(null) })
export const answerItemSchema = z.object({ isAccepted: z.boolean() })
export const closeBillSchema = z.object({
  /** How the rest was paid at the salon. Null: nothing was left to pay. */
  paidBy: z.enum(['cash', 'upi', 'card']).nullable().default(null),
  suggestedNextDate: z.iso.date().nullable().default(null),
})

export const appointmentItemSchema = z.object({
  id: z.uuid(),
  serviceId: z.uuid(),
  category: z.enum(serviceCategories),
  name: z.string(),
  option: z.string(),
  addons: z.array(z.string()),
  staff: z.object({ id: z.uuid(), name: z.string() }),
  chair: z.string(),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  pricePaise: z.number().int(),
  /** One visit of a package pays for it. */
  isFromPlan: z.boolean(),
  state: z.enum(itemStates),
  replacesId: z.uuid().nullable(),
  needsPatchTest: z.boolean(),
  patchTest: z.object({ result: z.enum(patchResults), note: z.string() }).nullable(),
  safetyCheck: z.enum(safetyChecks),
  /** Products of this service that match an allergy of the customer. Only for the salon. */
  allergyWarnings: z.array(z.string()),
  products: z.array(z.object({ name: z.string(), batch: z.string() })),
  aftercare: z.string(),
  /** A free repair can be booked until then. */
  repairUntil: z.iso.datetime().nullable(),
})
export type AppointmentItemDto = z.infer<typeof appointmentItemSchema>

export const appointmentSchema = z.object({
  id: z.uuid(),
  /** Short and easy to say at the desk. */
  number: z.string(),
  status: z.enum(beautyStates),
  salon: z.object({ id: z.uuid(), name: z.string(), addressLine: z.string(), phone: z.string(), location: locationSchema }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  isWalkIn: z.boolean(),
  isRepair: z.boolean(),
  place: z.enum(visitPlaces),
  address: addressSchema.nullable(),
  /** Part of the total. */
  travelPaise: z.number().int(),
  /** Paid when booking, and kept when the customer cancels late. Part of the total. */
  advancePaise: z.number().int(),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  items: z.array(appointmentItemSchema),
  /** What the customer pays, after the coupon. */
  totalPaise: z.number().int(),
  couponCode: z.string().default(''),
  couponPaise: z.number().int().default(0),
  paidPaise: z.number().int(),
  duePaise: z.number().int(),
  payBy: z.enum(['online', 'salon']),
  refundPaise: z.number().int(),
  /** Kept if the customer cancels now. Null: it can no longer be cancelled. */
  cancelFeePaise: z.number().int().nullable(),
  /** Until when somebody must pay or answer. */
  answerBy: z.iso.datetime().nullable(),
  health: healthAnswersSchema,
  note: z.string(),
  isForChild: z.boolean(),
  /** Who asked for a new time while the status is "rescheduled". The other one answers. */
  movedBy: z.enum(['', 'customer', 'salon']),
  /** The customer allows this salon to keep notes about them. */
  mayKeepNotes: z.boolean(),
  reason: z.string(),
  suggestedNextDate: z.string().nullable(),
  isReviewed: z.boolean(),
  createdAt: z.iso.datetime(),
})
export type AppointmentDto = z.infer<typeof appointmentSchema>

export const listVisitsSchema = z.object({
  status: z.enum(beautyStates).optional(),
  /** Visits on this date. */
  date: z.iso.date().optional(),
  salonId: z.uuid().optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type ListVisits = z.infer<typeof listVisitsSchema>

/** What the salon may do to a visit. Starting and ending happen on each service. */
export const salonStepSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('confirmed') }),
  /** Only for a visit at home. */
  z.object({ to: z.literal('on_the_way') }),
  z.object({ to: z.literal('checked_in') }),
  z.object({ to: z.literal('no_show') }),
  z.object({ to: z.literal('declined'), reason: text(300).min(3, 'Enter a reason.') }),
  z.object({ to: z.literal('cancelled'), reason: text(300).min(3, 'Enter a reason.') }),
])
export type SalonStep = z.infer<typeof salonStepSchema>

/** Closes the salon on a date, for example after a power cut. */
export const closeDaySchema = z.object({
  date: z.iso.date(),
  reason: text(120).min(3, 'Enter a reason.'),
  /** Also cancels every visit of that day, with the full price back. */
  cancelVisits: z.boolean().default(false),
})
export const affectedVisitsSchema = z.object({ visits: z.array(appointmentSchema) })

export const clientNoteInputSchema = z.object({ allergies: text(300).default(''), formula: text(1000).default(''), style: text(1000).default('') })
export const clientNoteSchema = clientNoteInputSchema.extend({ updatedAt: z.iso.datetime() })

/* ---------- Reviews, money ---------- */

export const beautyReviewInputSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(1000).default('') })
export const beautyReviewSchema = z.object({
  id: z.uuid(),
  customerName: z.string(),
  rating: z.number().int(),
  comment: z.string(),
  createdAt: z.iso.datetime(),
})
export type BeautyReviewDto = z.infer<typeof beautyReviewSchema>

export const salonDaySchema = z.object({
  date: z.iso.date(),
  visits: z.number().int(),
  salesPaise: z.number().int(),
  /** Parts of the sales: visits of packages, and products and courses. */
  planPaise: z.number().int(),
  shopPaise: z.number().int(),
  /** Paid through the app, and at the salon. Together they are the sales. */
  onlinePaise: z.number().int(),
  salonPaise: z.number().int(),
  commissionPaise: z.number().int(),
  /** Online money less commission. Below zero is what the salon owes the platform. */
  balancePaise: z.number().int(),
  noShows: z.number().int(),
})
export type SalonDayDto = z.infer<typeof salonDaySchema>
