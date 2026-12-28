import { z } from 'zod'
import { ADULT, bookingSchema, categories, closedSchema, daySchema, entries, isLesson, levels, sessionSchema, venueInputSchema } from './index'
import { paiseSchema } from '../orders'
import { roles } from './services'

/** Contracts for the owner of a gym or studio in the Vendor app (M07). Money is whole paise. */

const text = (max: number) => z.string().trim().max(max)

export const approvalStatuses = ['pending', 'approved', 'rejected'] as const

/** A venue as its owner and the admin see it. */
export const ownedVenueSchema = z.object({
  ...venueInputSchema.shape,
  id: z.uuid(),
  approvalStatus: z.enum(approvalStatuses),
  rejectionReason: z.string(),
  /** Customers see it. Only ever true for an approved venue. */
  isActive: z.boolean(),
  commissionBps: z.number().int(),
  /** What the person who asks may do here. */
  role: z.enum(roles).default('owner'),
  rating: z.number(),
  ratingCount: z.number().int(),
  requestedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})
export type OwnedVenueDto = z.infer<typeof ownedVenueSchema>

/* ---------- Timetable ---------- */

export const MAX_WEEKS = 12
const age = z.number().int().min(3).max(100).nullable().default(null)
const sessionFields = z.object({
  name: text(80).min(2, 'Enter the name of the class.'),
  category: z.enum(categories),
  level: z.enum(levels).default('all'),
  entry: z.enum(entries).default('open'),
  trainerName: text(80).min(2, 'Enter the name of the trainer.'),
  note: text(300).default(''),
  startsAt: z.iso.datetime(),
  lengthMinutes: z.number().int().min(15, 'At least 15 minutes.').max(240, 'At most 240 minutes.'),
  pricePaise: paiseSchema.max(10_000_000, 'This price is too high.'),
  /** The smaller of what the room and the equipment allow. */
  capacity: z.number().int().min(1, 'At least 1 place.').max(500, 'At most 500 places.'),
  /** The same class again in the weeks after, at the same time. 1 is only this one. */
  weeks: z.number().int().min(1).max(MAX_WEEKS, `At most ${MAX_WEEKS} weeks.`).default(1),
  /** Weekdays it is repeated on. 0 is Sunday. Empty: only that of the first day. */
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  /** A trainer and a court or pool of this venue. Both are then taken at that time. */
  trainerId: z.uuid().nullable().default(null),
  spaceId: z.uuid().nullable().default(null),
  /** Without a lower limit the class is for adults. */
  minAge: age,
  maxAge: age,
  /** How many coaches there are, and how many learners each may have. 0: no such limit. */
  coaches: z.number().int().min(0).max(50).default(0),
  learnersPerCoach: z.number().int().min(0).max(50).default(0),
  safety: text(200).default(''),
  /** The link of the video call. Empty: at the venue. */
  onlineUrl: z.union([z.literal(''), z.url({ protocol: /^https$/, error: 'The link must start with https://' }).max(500)]).default(''),
})
export const sessionInputSchema = sessionFields
  .refine((s) => s.minAge === null || s.maxAge === null || s.maxAge >= s.minAge, { path: ['maxAge'], message: 'The highest age is below the lowest.' })
  .refine((s) => (s.minAge ?? ADULT) >= ADULT || s.trainerId !== null, { path: ['trainerId'], message: 'Choose a trainer who is approved for children.' })
  .refine((s) => s.category !== 'swimming' || s.safety.length >= 3, { path: ['safety'], message: 'Say who the lifeguard is.' })
  .refine((s) => s.category !== 'swimming' || (s.coaches > 0 && s.learnersPerCoach > 0), { path: ['learnersPerCoach'], message: 'Enter the coaches and the learners for each.' })
  .refine((s) => !s.coaches || !s.learnersPerCoach || s.capacity <= s.coaches * s.learnersPerCoach, { path: ['capacity'], message: 'More places than your coaches can teach.' })
  .refine((s) => !s.onlineUrl || (!s.spaceId && !isLesson(s.category)), { path: ['onlineUrl'], message: 'This class cannot be online.' })
export type SessionInput = z.infer<typeof sessionInputSchema>

/** A class that has bookings keeps its time and price. Everything else can change. */
export const changeSessionSchema = sessionFields.pick({ trainerName: true, note: true, capacity: true })
export type ChangeSession = z.infer<typeof changeSessionSchema>

/** Customers read the reason and get all their money back. */
export const cancelSessionSchema = z.object({ reason: text(300).min(3, 'Tell the customers why.') })
/** From one day to another, both counted in. For the timetable and for day passes. */
export const timetableSchema = z.object({ from: daySchema, to: daySchema })

/* ---------- Closed days ---------- */

/** The longest closure, and how far ahead it can start. */
export const MAX_CLOSED_DAYS = 180
/** Classes and day passes on these days are cancelled with all money back. Memberships last that many days longer. */
export const closureInputSchema = z
  .object({ from: daySchema, to: daySchema, reason: text(300).min(3, 'Tell the customers why.') })
  .refine(({ from, to }) => to >= from, { path: ['to'], message: 'The last day is before the first day.' })
export type ClosureInput = z.infer<typeof closureInputSchema>
export const closureSchema = z.object({ ...closedSchema.shape, id: z.uuid() })
export type ClosureDto = z.infer<typeof closureSchema>

/** The partner ends a membership: the member reads the reason and gets the unused days back. */
export const endMembershipSchema = z.object({ reason: text(300).min(3, 'Tell the member why.') })

export const rosterSchema = z.object({ session: sessionSchema, bookings: z.array(bookingSchema) })
export type Roster = z.infer<typeof rosterSchema>

/* ---------- The door ---------- */

export const checkInSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') })
export const visitSchema = z.object({
  id: z.uuid(),
  customerName: z.string(),
  /** "Gold plan", "Day pass" or the name of the class. */
  what: z.string(),
  people: z.number().int(),
  at: z.iso.datetime(),
})
export type VisitDto = z.infer<typeof visitSchema>

/* ---------- Home and money ---------- */

export const venueSummarySchema = z.object({
  classesToday: z.number().int(),
  bookingsToday: z.number().int(),
  visitsToday: z.number().int(),
  activeMembers: z.number().int(),
  frozenMembers: z.number().int(),
  /** Memberships that end in the next 7 days. */
  endingSoon: z.number().int(),
})
export type VenueSummary = z.infer<typeof venueSummarySchema>

/** What one plan brought in, before commission. Members who bought it under the same name are counted together. */
export const planEarningsSchema = z.object({
  name: z.string(), sold: z.number().int(), earnedPaise: z.number().int(), laterPaise: z.number().int(),
})
export type PlanEarnings = z.infer<typeof planEarningsSchema>

export const payoutSchema = z.object({
  id: z.uuid(), amountPaise: z.number().int(), reference: z.string(), note: z.string(), createdAt: z.iso.datetime(),
})
/** What the venue earned after commission. A membership is earned month by month, so there is money if it closes. */
export const earningsSchema = z.object({
  classesPaise: z.number().int(),
  dayPassesPaise: z.number().int(),
  membershipsPaise: z.number().int(),
  /** Packages, packs and batches. */
  packagesPaise: z.number().int().default(0),
  commissionPaise: z.number().int(),
  /** The three above less the commission. */
  earnedPaise: z.number().int(),
  /** Paid by members, and earned in the months to come. Before commission. */
  laterPaise: z.number().int(),
  paidPaise: z.number().int(),
  duePaise: z.number().int(),
  payouts: z.array(payoutSchema),
  /** The memberships above, plan by plan. The one that earned most comes first. */
  plans: z.array(planEarningsSchema).default([]),
})
export type Earnings = z.infer<typeof earningsSchema>
