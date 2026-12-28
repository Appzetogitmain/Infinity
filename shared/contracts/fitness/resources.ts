import { z } from 'zod'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import { bookingSchema, daySchema, learnerSchema } from './index'
import { homeSchema } from './services'
import { approvalStatuses } from './partner'

/**
 * Contracts for what is booked by the hour (M07, release 2): courts, grounds and pools ("space"), and personal
 * trainers and coaches ("trainer"). Money is whole paise.
 */

const text = (max: number) => z.string().trim().max(max)
const price = paiseSchema.max(10_000_000, 'This price is too high.')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')
const optionalTime = z.union([z.literal(''), time])

export const resourceKinds = ['space', 'trainer'] as const
export type ResourceKind = (typeof resourceKinds)[number]
export const sports = ['Badminton', 'Cricket', 'Football', 'Tennis', 'Basketball', 'Table tennis', 'Swimming', 'Squash', 'Pickleball'] as const
export const skills = ['Strength', 'Weight loss', 'Muscle gain', 'Yoga', 'Cardio', 'Mobility', 'Swimming', 'Cricket', 'Football', 'Badminton', 'Fitness coaching', 'Weight management', 'Assessment', 'Home training', 'Meditation', 'Dance', 'Martial arts'] as const
/** 0 is Sunday. */
export const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export const resourceInputSchema = z
  .object({
    kind: z.enum(resourceKinds),
    name: text(80).min(2, 'Enter the name.'),
    about: text(400).default(''),
    image: imageSchema.default(''),
    /** The sports of a space, or the skills of a trainer. */
    skills: z.array(z.string().max(40)).min(1, 'Choose at least one.').max(10),
    /** Only for a space that is half of a bigger one: booking the whole takes both halves. */
    parentId: z.uuid().nullable().default(null),
    /** How many people may come with one booking. */
    capacity: z.number().int().min(1).max(100).default(1),
    pricePaise: price.min(100, 'Enter the price.'),
    /** Another price between two times of the day. Both times empty: always the same price. */
    peakPricePaise: price.default(0),
    peakFrom: optionalTime.default(''),
    peakTo: optionalTime.default(''),
    slotMinutes: z.number().int().min(30, 'At least 30 minutes.').max(240, 'At most 240 minutes.').default(60),
    /** Kept free after each booking: to change over, or for the trainer to travel. */
    gapMinutes: z.number().int().min(0).max(120).default(0),
    openTime: time,
    closeTime: time,
    days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day.').max(7),
    /** The name and number of the certificate. An admin checks it. */
    certificate: text(200).default(''),
    isActive: z.boolean().default(true),
  })
  .refine((r) => r.closeTime > r.openTime, { path: ['closeTime'], message: 'Closing time is before opening time.' })
  .refine((r) => (r.peakFrom === '') === (r.peakTo === '') && (r.peakFrom === '' || (r.peakTo > r.peakFrom && r.peakPricePaise > 0)), {
    path: ['peakTo'], message: 'Enter both peak times and the peak price, or none of them.',
  })
  .refine((r) => r.kind === 'space' || r.certificate.length >= 5, { path: ['certificate'], message: 'Enter the certificate and its number.' })
  .refine((r) => r.kind === 'space' || r.parentId === null, { path: ['parentId'], message: 'Only a court can be a part of another.' })
  .refine((r) => r.skills.every((one) => ((r.kind === 'space' ? sports : skills) as readonly string[]).includes(one)), { path: ['skills'], message: 'Choose from the list.' })
export type ResourceInput = z.infer<typeof resourceInputSchema>

const approval = { approvalStatus: z.enum(approvalStatuses), rejectionReason: z.string(), /** An admin allowed this trainer to teach children. */ childSafe: z.boolean() }
export const ownedResourceSchema = z.object({ ...resourceInputSchema.shape, ...approval, id: z.uuid() })
export type OwnedResourceDto = z.infer<typeof ownedResourceSchema>

/** For customers. The certificate itself stays between the partner and the admin. */
export const resourceSchema = z.object({
  id: z.uuid(),
  kind: z.enum(resourceKinds),
  name: z.string(),
  about: z.string(),
  image: z.string(),
  skills: z.array(z.string()),
  capacity: z.number().int(),
  pricePaise: z.number().int(),
  peakPricePaise: z.number().int(),
  slotMinutes: z.number().int(),
  childSafe: z.boolean(),
  venue: z.object({ id: z.uuid(), name: z.string(), area: z.string(), city: z.string(), image: z.string(), rating: z.number(), ratingCount: z.number().int() }),
  distanceKm: z.number().nullable(),
})
export type ResourceDto = z.infer<typeof resourceSchema>

export const browseResourcesSchema = z.object({
  kind: z.enum(resourceKinds),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  venueId: z.uuid().optional(),
  skill: text(40).optional(),
})

export const slotSchema = z.object({ startsAt: z.iso.datetime(), pricePaise: z.number().int(), isPeak: z.boolean(), isFree: z.boolean() })
export type SlotDto = z.infer<typeof slotSchema>
export const slotsQuerySchema = z.object({ day: daySchema })
/** Hours can be booked this many days ahead, today counted in. */
export const SLOT_DAYS = 14

export const bookSlotSchema = z.object({
  resourceId: z.uuid(),
  startsAt: z.iso.datetime(),
  /** Everyone else who comes, by name. The price is for the hour, not for each person. */
  guests: z.array(text(80).min(2, 'Enter the name of each guest.')).max(30).default([]),
  learner: learnerSchema.optional(),
  /** What the hour is for, when it is not plain training: one session of an offer, or of a package that was bought. */
  offerId: z.uuid().optional(),
  packageId: z.uuid().optional(),
  goal: text(300).default(''),
  /** Only for training at home. */
  home: homeSchema.optional(),
  expectedTotalPaise: paiseSchema,
  cautionRead: z.literal(true, 'Please read the health note first.'),
})
/** What it costs before it is booked, with the way to a home. */
export const slotQuoteSchema = z.object({ totalPaise: z.number().int(), travelFeePaise: z.number().int(), needsAcceptance: z.boolean() })
export type BookSlot = z.infer<typeof bookSlotSchema>

/* ---------- The owner ---------- */

/** Closes a court, pool or trainer for whole days. Everything booked there is cancelled and paid back. */
export const closeSchema = z
  .object({ from: daySchema, to: daySchema, reason: text(200).min(3, 'Tell the customers why.') })
  .refine(({ from, to }) => to >= from, { path: ['to'], message: 'The last day is before the first day.' })
export type Close = z.infer<typeof closeSchema>
export const closureSchema = z.object({ id: z.uuid(), from: daySchema, to: daySchema, reason: z.string() })
export type ClosureDto = z.infer<typeof closureSchema>
export const resourceDaySchema = z.object({ slots: z.array(slotSchema), closures: z.array(closureSchema), bookings: z.array(bookingSchema) })
export type ResourceDay = z.infer<typeof resourceDaySchema>

/* ---------- Admin ---------- */

export const adminResourceSchema = z.object({
  ...ownedResourceSchema.shape,
  venue: z.object({ id: z.uuid(), name: z.string(), ownerName: z.string(), phone: z.string(), city: z.string() }),
})
export type AdminResourceDto = z.infer<typeof adminResourceSchema>
export const approveTrainerSchema = z.object({ childSafe: z.boolean() })
