import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'

/** Contracts for Fitness & Sports (M07), release 1: gyms, memberships, day passes and group classes. Money is whole paise. */

const price = paiseSchema.max(10_000_000, 'This price is too high.')
const text = (max: number) => z.string().trim().max(max)
const time = z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')])
/** A day in India, such as 2026-12-24. */
export const daySchema = z.iso.date('Choose a date.')

/* ---------- Rules everyone sees ---------- */

/** A place is held this long while the customer pays. */
export const HOLD_MINUTES = 10
/** Someone on the waitlist has this long to take a place that opened. */
export const OFFER_MINUTES = 30
/** Cancelling a class later than this gives nothing back. */
export const FREE_CANCEL_HOURS = 4
/** The door opens this long before a class, and closes this long after it started. */
export const CHECK_IN_BEFORE_MINUTES = 30
export const LATE_ENTRY_MINUTES = 10
/** A membership, a day pass or a renewal can start at most this many days ahead. */
export const DAYS_AHEAD = 30
export const MAX_GUESTS = 3

/* ---------- Statuses ---------- */

export const bookingStates = [
  'requested', 'awaiting_payment', 'waitlisted', 'confirmed', 'checked_in', 'completed', 'no_show', 'expired', 'cancelled',
] as const
export type BookingState = (typeof bookingStates)[number]

/** The brief also names "payment_due", for a renewal that is charged by itself. We have no automatic payments. */
export const membershipStates = ['awaiting_payment', 'active', 'frozen', 'expired', 'cancelled'] as const
export type MembershipState = (typeof membershipStates)[number]

/** "due" waits for money. "not_needed": free, covered by a membership, or given up before it was paid. */
export const paymentStatuses = ['due', 'paid', 'offline', 'not_needed'] as const
export type PaymentStatus = (typeof paymentStatuses)[number]

/* ---------- Gyms and studios ---------- */

export const venueTypes = ['gym', 'yoga', 'dance', 'studio', 'trainer', 'sports', 'pool'] as const
export type VenueType = (typeof venueTypes)[number]
export const venueTypeNames: Record<VenueType, string> = {
  gym: 'Gym', yoga: 'Yoga studio', dance: 'Zumba & dance', studio: 'Fitness studio', trainer: 'Personal trainer', sports: 'Sports & courts', pool: 'Swimming pool',
}

export const facilities = ['Cardio', 'Weights', 'Personal lockers', 'Showers', 'Parking', 'Air conditioning', 'Steam', 'Swimming pool', 'Women only hours', 'Drinking water'] as const

/** What a partner may say about their own venue. The commission stays with the admin. */
export const venueInputSchema = z
  .object({
    name: text(120).min(2, 'Enter the name.'),
    venueType: z.enum(venueTypes).default('gym'),
    about: text(600).default(''),
    ownerName: text(80).min(2, 'Enter the owner name.'),
    phone: phoneSchema,
    addressLine: text(200).min(3, 'Enter the address.'),
    area: text(100).default(''),
    city: text(80).min(2, 'Enter the city.'),
    state: text(80).min(2, 'Enter the state.'),
    pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
    location: locationSchema,
    image: imageSchema.default(''),
    facilities: z.array(z.enum(facilities)).max(facilities.length).default([]),
    /** Both empty: always open. */
    openTime: time.default(''),
    closeTime: time.default(''),
    /** One entry on one day. 0: no day pass is sold. */
    dayPassPaise: price.default(0),
  })
  .refine((v) => (v.openTime === '') === (v.closeTime === ''), {
    path: ['closeTime'], message: 'Enter both the opening and the closing time, or leave both empty.',
  })
export type VenueInput = z.infer<typeof venueInputSchema>

/** Days a venue is closed, such as for repairs. Both days are counted in, and memberships last that much longer. */
export const closedSchema = z.object({ from: daySchema, to: daySchema, reason: z.string() })
export type Closed = z.infer<typeof closedSchema>

export const venueSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  venueType: z.enum(venueTypes),
  about: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  area: z.string(),
  city: z.string(),
  location: locationSchema,
  image: z.string(),
  facilities: z.array(z.string()),
  openTime: z.string(),
  closeTime: z.string(),
  dayPassPaise: z.number().int(),
  /** What it offers and customers can book, by the id of the service. */
  services: z.array(z.string()).default([]),
  /** The cheapest plan for one month. Null: no plans. */
  fromPaise: z.number().int().nullable(),
  /** 0: not rated yet. */
  rating: z.number(),
  ratingCount: z.number().int(),
  distanceKm: z.number().nullable(),
  /** Closed now or later. The first one comes first. */
  closures: z.array(closedSchema).default([]),
})
export type VenueDto = z.infer<typeof venueSchema>

/** Visits, hours and what else a plan includes. */
export const planRulesSchema = z
  .object({
    /** Shown struck through. 0: none. */
    listPricePaise: price.default(0),
    /** 0: no limit. */
    visitsPerDay: z.number().int().min(0).max(10).default(1),
    totalVisits: z.number().int().min(0).max(1000).default(0),
    accessFrom: time.default(''),
    accessTo: time.default(''),
    /** The class services it includes, by their id. Empty with "includes classes": all of them. */
    services: z.array(z.string().max(40)).max(16).default([]),
    /** Personal training sessions that come with it. */
    trainingSessions: z.number().int().min(0).max(100).default(0),
    /** 0: no limit. */
    maxMembers: z.number().int().min(0).max(100_000).default(0),
    /** Members book a gym time before they come. */
    needsSlot: z.boolean().default(false),
    /** Other venues of the same owner that let the member in. */
    branches: z.array(z.uuid()).max(20).default([]),
  })
  .refine((r) => (r.accessFrom === '') === (r.accessTo === '') && r.accessFrom <= r.accessTo, { path: ['accessTo'], message: 'Enter both times, the earlier one first, or leave both empty.' })
export type PlanRules = z.infer<typeof planRulesSchema>
export const noRules: PlanRules = planRulesSchema.parse({})

export const planInputSchema = z.object({
  name: text(80).min(2, 'Enter the name of the plan.'),
  months: z.number().int().min(1, 'At least 1 month.').max(24, 'At most 24 months.'),
  pricePaise: price.min(100, 'Enter the price.'),
  /** Asked once, with the first membership at this venue. */
  joiningFeePaise: price.default(0),
  freezeDays: z.number().int().min(0).max(180, 'At most 180 days.').default(0),
  /** Members book group classes here without paying. */
  includesClasses: z.boolean().default(false),
  /** True: ending early gives the unused days back. Shown before payment. */
  refundUnused: z.boolean().default(false),
  isActive: z.boolean().default(true),
  /** Left out: they stay as they are. */
  rules: planRulesSchema.optional(),
})
export type PlanInput = z.infer<typeof planInputSchema>
export const planSchema = z.object({ ...planInputSchema.shape, rules: planRulesSchema.default(noRules), id: z.uuid() })
export type PlanDto = z.infer<typeof planSchema>

/* ---------- Classes ---------- */

/** Taught in batches, also to children. The customer says who will learn. */
export const lessonKinds = ['swimming', 'cricket', 'football', 'badminton', 'martial_arts'] as const
export const categories = ['yoga', 'zumba', 'aerobics', 'crossfit', 'pilates', 'meditation', 'dance', ...lessonKinds, 'gym_slot'] as const
export type Category = (typeof categories)[number]
export const categoryNames: Record<Category, string> = {
  yoga: 'Yoga', zumba: 'Zumba', aerobics: 'Aerobics', crossfit: 'CrossFit', pilates: 'Pilates',
  swimming: 'Swimming', cricket: 'Cricket', football: 'Football', badminton: 'Badminton',
  meditation: 'Meditation', dance: 'Dance fitness', martial_arts: 'Martial arts', gym_slot: 'Gym time',
}
export const isLesson = (kind: string) => (lessonKinds as readonly string[]).includes(kind)
/** Booked by the hour, not from a timetable: a court, and an hour with a trainer. */
export const slotKinds = ['court', 'training', 'coaching', 'weight', 'assessment', 'home'] as const
export const isSlot = (kind: string) => (slotKinds as readonly string[]).includes(kind)
export const sessionKinds = [...categories, ...slotKinds] as const
export type SessionKind = (typeof sessionKinds)[number]
export const kindNames: Record<SessionKind, string> = { ...categoryNames, court: 'Court', training: 'Personal training', coaching: 'Fitness coaching', weight: 'Weight management', assessment: 'Fitness assessment', home: 'Home training' }
export const levels = ['all', 'beginner', 'intermediate', 'advanced'] as const
export type Level = (typeof levels)[number]
export const levelNames: Record<Level, string> = {
  all: 'All levels', beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced',
}
/** "after_introduction": only for someone who finished an introduction of the same kind of class. */
export const entries = ['open', 'introduction', 'after_introduction'] as const
export type Entry = (typeof entries)[number]

export const sessionSchema = z.object({
  id: z.uuid(),
  venue: z.object({ id: z.uuid(), name: z.string(), area: z.string(), city: z.string(), image: z.string() }),
  name: z.string(),
  category: z.enum(sessionKinds),
  level: z.enum(levels),
  entry: z.enum(entries),
  isOnline: z.boolean(),
  /** Who can take part. Null: no limit on that side. Without a lower limit it is for adults. */
  minAge: z.number().int().nullable(),
  maxAge: z.number().int().nullable(),
  /** The lifeguard of a swimming class. */
  safety: z.string(),
  /** The court or pool it uses. */
  spaceName: z.string(),
  trainerName: z.string(),
  /** What to bring and what to know. */
  note: z.string(),
  startsAt: z.iso.datetime(),
  lengthMinutes: z.number().int(),
  pricePaise: z.number().int(),
  capacity: z.number().int(),
  /** Places nobody holds. */
  placesLeft: z.number().int(),
  waiting: z.number().int(),
  status: z.enum(['scheduled', 'cancelled']),
  /** From the place that was asked for. Null when none was. */
  distanceKm: z.number().nullable(),
})
export type SessionDto = z.infer<typeof sessionSchema>

export const venuePageSchema = z.object({ venue: venueSchema, plans: z.array(planSchema) })
export type VenuePage = z.infer<typeof venuePageSchema>

export const reviewSchema = z.object({
  rating: z.number().int(), comment: z.string(), customerName: z.string(), createdAt: z.iso.datetime(),
})
export type ReviewDto = z.infer<typeof reviewSchema>
export const reviewInputSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(500).default('') })

/* ---------- Asking ---------- */

const place = { latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional() }
export const browseVenuesSchema = z.object({ ...place, search: text(60).default(''), venueType: z.enum(venueTypes).optional() })
export const browseSessionsSchema = z.object({
  ...place,
  day: daySchema,
  venueId: z.uuid().optional(),
  category: z.enum(categories).optional(),
})

/* ---------- Booking ---------- */

export const ADULT = 18
/** Someone else who takes the customer's place, such as a child. A child needs a guardian we can call. */
export const learnerSchema = z
  .object({
    name: text(80).min(2, 'Enter the name of the learner.'),
    age: z.number('Enter the age.').int().min(3, 'Learners are at least 3 years old.').max(100),
    guardianName: text(80).default(''),
    guardianPhone: z.union([z.literal(''), phoneSchema]).default(''),
  })
  .refine(({ age, guardianName }) => age >= ADULT || guardianName.length >= 2, { path: ['guardianName'], message: 'Enter the name of the guardian.' })
  .refine(({ age, guardianPhone }) => age >= ADULT || guardianPhone !== '', { path: ['guardianPhone'], message: 'Enter the phone of the guardian.' })
export type Learner = z.infer<typeof learnerSchema>

/** Shown before every first payment. We keep no health answers. */
export const CAUTION =
  'If you are pregnant, injured, had surgery recently or have a health condition, ask a doctor before you train. Stop if you feel pain or dizziness.'
const caution = z.literal(true, 'Please read the health note first.')

export const bookClassSchema = z.object({
  sessionId: z.uuid(),
  /** Everyone who comes along, by name. Each takes a place. */
  guests: z.array(text(80).min(2, 'Enter the name of each guest.')).max(MAX_GUESTS, `You can bring ${MAX_GUESTS} guests.`).default([]),
  /** Without it the customer comes. Someone who learns brings no guests. */
  learner: learnerSchema.optional(),
  /** Pay with one session of a pack. */
  packageId: z.uuid().optional(),
  /** Pay for the customer's own place with a membership that includes classes. */
  useMembership: z.boolean().default(false),
  /** When the class is full, wait for a place instead of being refused. */
  joinWaitlist: z.boolean().default(false),
  /** What the app showed. A changed price is refused, not charged. */
  expectedTotalPaise: paiseSchema,
  cautionRead: caution,
})
/** The same class in the weeks after too. Only for places that cost nothing: a membership, or a free class. */
export const MAX_REPEAT = 8
export const repeatSchema = z.object({ weeks: z.number().int().min(1).max(MAX_REPEAT) })
export const repeatedSchema = z.object({ booked: z.number().int(), /** Days that did not work, with the reason. */ missed: z.array(z.string()) })
export type Repeated = z.infer<typeof repeatedSchema>
export type BookClass = z.infer<typeof bookClassSchema>

export const buyDayPassSchema = z.object({ venueId: z.uuid(), day: daySchema, expectedTotalPaise: paiseSchema, cautionRead: caution })
export type BuyDayPass = z.infer<typeof buyDayPassSchema>

export const bookingSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['class', 'day_pass']),
  status: z.enum(bookingStates),
  venue: z.object({
    id: z.uuid(), name: z.string(), phone: z.string(), addressLine: z.string(), area: z.string(), city: z.string(), location: locationSchema,
  }),
  /** Only for a class. */
  session: z
    .object({
      id: z.uuid(), name: z.string(), category: z.enum(sessionKinds), trainerName: z.string(), lengthMinutes: z.number().int(), note: z.string(),
      /** Set when the trainer changed after this was booked. Cancelling is then free until the class starts. */
      trainerBefore: z.string().default(''),
      isOnline: z.boolean(),
    })
    .nullable(),
  /** The start of the class, or of the day of a day pass. */
  startsAt: z.iso.datetime(),
  guests: z.array(z.string()),
  learner: z.object({ name: z.string(), age: z.number().int(), guardianName: z.string(), guardianPhone: z.string() }).nullable(),
  places: z.number().int(),
  totalPaise: z.number().int(),
  usesMembership: z.boolean(),
  paymentStatus: z.enum(paymentStatuses),
  /** The end of the time to pay, or to take the offered place. */
  deadlineAt: z.iso.datetime().nullable(),
  /** 1 is next. Null when not waiting. */
  waitlistNumber: z.number().int().nullable(),
  /** A place opened: accept it before `deadlineAt`. */
  isOffered: z.boolean(),
  canCancel: z.boolean(),
  /** It can move to another time that costs the same. */
  canReschedule: z.boolean().default(false),
  /** Only for appointments and what a pack paid for. */
  extra: z
    .object({
      packageId: z.uuid().nullable(), goal: z.string(), address: z.string(), location: locationSchema.nullable(), travelFeePaise: z.number().int(), journeyAt: z.iso.datetime().nullable(),
      arrivedAt: z.iso.datetime().nullable(), trainerNote: z.string(), answer: z.enum(['', 'confirmed', 'problem']), problem: z.string(),
    })
    .nullable()
    .default(null),
  /** The court or trainer of an hour. */
  resourceId: z.uuid().nullable().default(null),
  /** What cancelling now gives back. */
  cancelRefundPaise: z.number().int(),
  refundPaise: z.number().int(),
  cancelReason: z.string(),
  review: z.object({ rating: z.number().int(), comment: z.string() }).nullable(),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: z.iso.datetime(),
})
export type BookingDto = z.infer<typeof bookingSchema>

/** Where an online class takes place. Given only to those who booked it, shortly before it starts. */
export const joinSchema = z.object({ url: z.url() })

export const cancelSchema = z.object({ reason: text(300).default('') })

/* ---------- Memberships ---------- */

export const buyMembershipSchema = z.object({
  planId: z.uuid(),
  startDay: daySchema,
  /** The running membership this one takes the place of. What is unused of it lowers the price. */
  upgradeFrom: z.uuid().optional(),
  coupon: z.string().trim().toUpperCase().max(20).default(''),
  expectedTotalPaise: paiseSchema,
  cautionRead: caution,
})
export type BuyMembership = z.infer<typeof buyMembershipSchema>

/** What the customer will pay, before buying. */
export const membershipQuoteSchema = z.object({
  pricePaise: z.number().int(),
  /** 0 for someone who was a member here before. */
  joiningFeePaise: z.number().int(),
  /** The unused value of the membership that is upgraded. */
  creditPaise: z.number().int(),
  totalPaise: z.number().int(),
  startDay: daySchema,
  endDay: daySchema,
})
export type MembershipQuote = z.infer<typeof membershipQuoteSchema>

/** Both days are counted in. */
export const freezeSchema = z
  .object({ from: daySchema, to: daySchema })
  .refine(({ from, to }) => to >= from, { path: ['to'], message: 'The last day is before the first day.' })
export type Freeze = z.infer<typeof freezeSchema>

export const membershipSchema = z.object({
  id: z.uuid(),
  rules: planRulesSchema.default(noRules),
  /** Entries left in all. Null: no limit. */
  visitsLeft: z.number().int().nullable().default(null),
  status: z.enum(membershipStates),
  venue: z.object({ id: z.uuid(), name: z.string(), area: z.string(), city: z.string(), image: z.string() }),
  plan: z.object({
    id: z.uuid(), name: z.string(), months: z.number().int(), includesClasses: z.boolean(), refundUnused: z.boolean(), freezeDays: z.number().int(),
  }),
  startDay: daySchema,
  /** The last day it is valid. */
  endDay: daySchema,
  /** Counted from today. 0 when it is over. */
  daysLeft: z.number().int(),
  freezeDaysLeft: z.number().int(),
  /** The freeze that is running or planned. */
  freeze: z.object({ from: daySchema, to: daySchema }).nullable(),
  /** Days the venue is closed during it. `endDay` has already moved by them. */
  closedDays: z.number().int().default(0),
  /** The closure that runs now or comes next. */
  closure: closedSchema.nullable().default(null),
  totalPaise: z.number().int(),
  joiningFeePaise: z.number().int(),
  paymentStatus: z.enum(paymentStatuses),
  deadlineAt: z.iso.datetime().nullable(),
  canCancel: z.boolean(),
  cancelRefundPaise: z.number().int(),
  refundPaise: z.number().int(),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: z.iso.datetime(),
})
export type MembershipDto = z.infer<typeof membershipSchema>

/* ---------- The door ---------- */

/** A code for the entrance. It works once and only for a short time, so a screenshot is worth nothing. */
export const askEntryCodeSchema = z.object({ kind: z.enum(['booking', 'membership']), id: z.uuid() })
export const entryCodeSchema = z.object({ code: z.string(), expiresInSeconds: z.number().int() })
export type EntryCode = z.infer<typeof entryCodeSchema>

/* ---------- Activities on the first page of the app ---------- */

/** What can really be found. The first page shows the first eight. */
export const activityIds = [
  'gym', 'trainer', 'yoga', 'court', 'swimming', 'zumba', 'crossfit', 'pilates', 'aerobics', 'cricket', 'football', 'badminton', 'meditation', 'dance', 'martial_arts',
] as const
export type ActivityId = (typeof activityIds)[number]
export const activitySchema = z.object({
  id: z.enum(activityIds),
  name: text(24).min(2, 'Enter a name.'),
  /** The picture of its tile, about 480 x 416. */
  image: imageSchema.default(''),
  /** Behind the words of the next booking, about 1080 x 402. The left half stays dark and empty. */
  banner: imageSchema.default(''),
  /** A photo of people doing it, about 520 x 480. Beside each class of this kind. */
  photo: imageSchema.default(''),
  isActive: z.boolean().default(true),
})
export type Activity = z.infer<typeof activitySchema>
/** All of them, in the order they are shown. */
export const activitiesSchema = z
  .array(activitySchema)
  .refine((list) => list.length === activityIds.length && new Set(list.map(({ id }) => id)).size === list.length, 'Send every activity once.')
