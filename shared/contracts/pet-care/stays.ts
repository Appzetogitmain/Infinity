import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import { billLineSchema, daySchema, paymentStatuses, petSchema, sizes, species, vaccines, type Species, type Vaccine } from './index'

/**
 * Contracts for stays (M08, release 2). A stay is care for days, away from the owner. It is boarding (nights) or daycare (one day).
 * The first and last day are days in India. A pet that comes on the 1st and goes on the 3rd stays two nights.
 * In daycare both are the same day. `nights` and `night` then mean that one day.
 */

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()
const photo = imageSchema.refine((image) => image !== '', 'Choose a photo.')
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')
const code = z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code.')

export const stayStates = [
  'requested', 'accepted', 'confirmed', 'checked_in', 'in_care', 'emergency', 'ready_for_pickup', 'completed', 'declined', 'cancelled',
] as const
export type StayState = (typeof stayStates)[number]

export const stayKinds = ['boarding', 'daycare'] as const
export type StayKind = (typeof stayKinds)[number]

export const MAX_NIGHTS = 90
/** A stay of more nights than this is paid week by week. */
export const WEEK = 7

/** What the law or good care asks for in every shared space. A partner can ask for more. */
export const neededVaccines = (animal: Species, more: readonly Vaccine[] = []): Vaccine[] =>
  [...new Set<Vaccine>([...(animal === 'dog' || animal === 'cat' ? (['rabies'] as const) : []), ...more])]

/* ---------- Spaces of a partner ---------- */

export const spaceInputSchema = z
  .object({
    kind: z.enum(stayKinds).default('boarding'),
    name: text(80).min(2, 'Enter a name.'),
    about: text(500).default(''),
    photos: z.array(photo).max(6).default([]),
    species: z.array(z.enum(species)).min(1, 'Choose the animals.'),
    sizes: z.array(z.enum(sizes)).min(1, 'Choose the sizes.'),
    /** How many pets are here in the same night, or on the same day. */
    count: z.number().int().min(1, 'At least 1.').max(200),
    /** For one night, or one day of daycare. */
    pricePaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000),
    /** Asked for besides rabies. */
    vaccines: z.array(z.enum(vaccines)).default([]),
    /** The owner brings the pet from, and collects it until. */
    opensAt: clock.default('09:00'),
    closesAt: clock.default('19:00'),
    /** For a pickup after the closing time and the hour of grace. */
    lateFeePaise: paiseSchema.max(1_000_000).default(0),
    isActive: z.boolean().default(true),
  })
  .refine((v) => v.opensAt < v.closesAt, { path: ['closesAt'], message: 'The end is before the start.' })
export type SpaceInput = z.infer<typeof spaceInputSchema>
export const spaceSchema = z.object({ ...spaceInputSchema.shape, id: z.uuid() })
export type SpaceDto = z.infer<typeof spaceSchema>

/* ---------- Finding and asking ---------- */

const days = { firstDay: daySchema, lastDay: daySchema }
const isLonger = (v: { firstDay: string; lastDay: string }) => v.lastDay > v.firstDay
const order = { path: ['lastDay'], message: 'The pickup is after the first day.' }

export const searchStaysSchema = z
  .object({
    ...days,
    kind: z.enum(stayKinds).default('boarding'),
    /** Left out by someone who only looks around: then nothing is said about vaccinations. */
    petId: z.uuid().optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    maxKm: z.coerce.number().min(1).max(200).default(50),
  })
  .refine((v) => (v.kind === 'daycare' ? v.lastDay === v.firstDay : isLonger(v)), order)
export type SearchStays = z.infer<typeof searchStaysSchema>

export const stayQuoteSchema = z.object({
  nights: z.number().int(),
  totalPaise: paise,
  /** To pay after the partner accepts: everything, or the first week of a long stay. */
  firstPaise: paise,
  /** Places left in the fullest night. */
  free: z.number().int(),
  /** Vaccinations that are missing or end before the last night. Not empty: it cannot be asked for. */
  missingVaccines: z.array(z.enum(vaccines)),
  freeCancelDays: z.number().int(),
  /** The first day in this daycare. It shows whether the pet can be in a group. */
  isTrial: z.boolean(),
})
export type StayQuote = z.infer<typeof stayQuoteSchema>

export const stayOfferSchema = z.object({
  provider: z.object({
    id: z.uuid(), name: z.string(), about: z.string(), image: z.string(), photos: z.array(z.string()), area: z.string(), city: z.string(),
    rating: z.number(), ratingCount: z.number().int(), distanceKm: z.number().nullable(),
  }),
  space: spaceSchema,
  quote: stayQuoteSchema,
})
export type StayOffer = z.infer<typeof stayOfferSchema>

export const contactInputSchema = z.object({
  name: text(80).min(2, 'Enter the name.'),
  phone: phoneSchema,
  /** Called when the owner does not answer. */
  isBackup: z.boolean().default(false),
  /** May collect the pet. */
  mayCollect: z.boolean().default(false),
})
export const contactsSchema = z
  .array(contactInputSchema)
  .max(5, 'At most 5 people.')
  .refine((list) => list.some(({ isBackup }) => isBackup), 'Add one person we can call when you do not answer.')

export const requestStaySchema = z
  .object({
    ...days,
    petId: z.uuid(),
    spaceId: z.uuid(),
    foodPlan: text(1000).min(3, 'Write what and when your pet eats.'),
    medicine: text(1000).default(''),
    note: text(1000).default(''),
    contacts: contactsSchema,
    /** What may happen when the pet falls ill and the owner cannot be reached. */
    emergency: z.object({
      vetName: text(120).min(2, 'Enter the vet or clinic.'),
      vetPhone: phoneSchema,
      /** The partner may pay the vet up to this without asking. */
      limitPaise: paiseSchema.max(10_000_000),
      isAgreed: z.literal(true, 'Agree to the care in an emergency.'),
    }),
    shareHealth: z.boolean().default(false),
    /** Pays a daycare day with a pack. The total is then 0. */
    packId: z.uuid().nullable().default(null),
    expectedTotalPaise: paiseSchema,
  })
  // Daycare is one day. Which kind it is depends on the space, so the server checks the rest.
  .refine((v) => v.lastDay >= v.firstDay, order)
export type RequestStay = z.infer<typeof requestStaySchema>

/* ---------- The trial of a daycare ---------- */

export const energies = ['calm', 'active'] as const
export type Energy = (typeof energies)[number]
/** What the partner found on the first day. The group is this energy and the size of the pet. */
export const trialInputSchema = z.object({
  result: z.enum(['passed', 'failed']),
  energy: z.enum(energies),
  /** The owner reads it. */
  note: text(500).min(3, 'Write how the pet was with the others.'),
})
export type TrialInput = z.infer<typeof trialInputSchema>

/* ---------- The stay ---------- */

export const appetites = ['all', 'some', 'none'] as const
export type Appetite = (typeof appetites)[number]
export const stayUpdateInputSchema = z.object({
  note: text(1000).min(3, 'Write how the day was.'),
  photos: z.array(photo).min(1, 'Add a photo.').max(6),
  ate: z.enum(appetites),
})
export type StayUpdateInput = z.infer<typeof stayUpdateInputSchema>
export const stayUpdateSchema = z.object({ id: z.uuid(), day: daySchema, note: z.string(), photos: z.array(z.string()), ate: z.enum(appetites), createdAt: at })
export type StayUpdate = z.infer<typeof stayUpdateSchema>

/** "night" is the stay itself, "late" a late pickup, "vet" what the partner paid in an emergency. */
export const stayLineKinds = ['night', 'extra', 'late', 'vet'] as const
export const stayLineSchema = z.object({ ...billLineSchema.omit({ kind: true }).shape, kind: z.enum(stayLineKinds), receipt: z.string() })
export type StayLine = z.infer<typeof stayLineSchema>

export const staySchema = z.object({
  id: z.uuid(),
  kind: z.enum(stayKinds),
  status: z.enum(stayStates),
  pet: petSchema.pick({
    id: true, name: true, species: true, breed: true, size: true, photo: true, temperament: true, behaviourNote: true,
  }),
  provider: z.object({
    id: z.uuid(), name: z.string(), phone: z.string(), image: z.string(), addressLine: z.string(), area: z.string(), city: z.string(), location: locationSchema,
  }),
  /** The first day in this daycare. The partner writes the result before the pet goes home. */
  isTrial: z.boolean(),
  /** What the trial at this partner showed, once it is known. */
  trial: trialInputSchema.nullable(),
  /** Paid with a day of this pack. */
  pack: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  space: z.object({ id: z.uuid(), name: z.string(), opensAt: z.string(), closesAt: z.string(), lateFeePaise: paise }),
  firstDay: daySchema,
  lastDay: daySchema,
  nights: z.number().int(),
  foodPlan: z.string(),
  medicine: z.string(),
  note: z.string(),
  /** The partner sees the phone numbers from accepting until the pet is home. */
  contacts: z.array(z.object({ ...contactInputSchema.shape, id: z.uuid(), phone: z.string() })),
  emergency: z.object({ vetName: z.string(), vetPhone: z.string(), limitPaise: paise }),
  /** The partner answers before this. Null: it was answered. */
  replyBy: at.nullable(),
  /** The first payment comes before this, or the space is given back. */
  payBy: at.nullable(),
  /** The owner reads these to the partner. Only sent to the owner, and only when they are needed. */
  startCode: z.string().nullable(),
  returnCode: z.string().nullable(),
  handoverNote: z.string(),
  handoverPhotos: z.array(z.string()),
  updates: z.array(stayUpdateSchema),
  /** A weekly payment is open for more than 2 days. Our team calls, and the pet stays in care. */
  isPaymentLate: z.boolean(),
  /** Today's update is late. */
  isUpdateMissing: z.boolean(),
  returnedAt: at.nullable(),
  returnedTo: z.string(),
  report: z.string(),
  returnPhotos: z.array(z.string()),
  lines: z.array(stayLineSchema),
  totalPaise: paise,
  paidPaise: paise,
  /** To pay now. A long stay asks for one week at a time. */
  duePaise: paise,
  paymentStatus: z.enum(paymentStatuses),
  canPayOnline: z.boolean(),
  canCancel: z.boolean(),
  cancelRefundPaise: paise,
  refundPaise: paise,
  cancelReason: z.string(),
  review: z.object({ rating: z.number().int(), comment: z.string() }).nullable(),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: at,
})
export type StayDto = z.infer<typeof staySchema>
export const listStaysSchema = z.object({ status: z.enum(stayStates).optional() })

/* ---------- What the partner does ---------- */

export const checkInStaySchema = z.object({
  code,
  isRightPet: z.literal(true, 'Check that this is the right pet.'),
  isVaccinationChecked: z.literal(true, 'Look at the vaccination paper first.'),
  /** The food, medicine and things that came with the pet. */
  handoverNote: text(1000).min(3, 'Write what came with the pet.'),
  photos: z.array(photo).min(1, 'Add a photo of the pet.').max(6),
})
export type CheckInStay = z.infer<typeof checkInStaySchema>
export const stayEmergencySchema = z.object({ note: text(1000).min(3, 'Write what happened.') })
export const stayExtraSchema = z.object({
  /** "vet" is paid by the partner in an emergency and needs the receipt. */
  kind: z.enum(['extra', 'vet']),
  name: text(80).min(2, 'Say what it is for.'),
  amountPaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000),
  receipt: imageSchema.default(''),
}).refine((v) => v.kind !== 'vet' || v.receipt !== '', { path: ['receipt'], message: 'Add a photo of the receipt.' })
export type StayExtra = z.infer<typeof stayExtraSchema>
export const readyStaySchema = z.object({ report: text(2000).min(3, 'Write how the stay was.'), photos: z.array(photo).max(6).default([]) })
/** Null: the owner. Anyone else must be on the list of people who may collect. */
export const returnStaySchema = z.object({ code, contactId: z.uuid().nullable() })
export type ReturnStay = z.infer<typeof returnStaySchema>
/** The pet does not stay: the owner did not come, or the pet cannot be taken safely. The owner loses one night. */
export const notTakenSchema = z.object({ why: z.enum(['no_show', 'not_safe']), note: text(300).min(3, 'Write what happened.') })
export type NotTaken = z.infer<typeof notTakenSchema>

/** Free places in each space for the days from `from` on. */
export const calendarQuerySchema = z.object({ from: daySchema })
export const CALENDAR_DAYS = 14
export const calendarSchema = z.object({
  days: z.array(daySchema),
  spaces: z.array(z.object({ id: z.uuid(), kind: z.enum(stayKinds), name: z.string(), count: z.number().int(), free: z.array(z.number().int()) })),
})
export type StayCalendar = z.infer<typeof calendarSchema>
