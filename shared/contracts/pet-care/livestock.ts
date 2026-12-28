import { z } from 'zod'
import { locationSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { bookingStates, daySchema, paymentStatuses } from './index'

/** Contracts for livestock services (M08-F15): visits to farm animals by registered vets. Money is whole paise. */

export const livestockSettings = z.object({
  replyMinutes: z.number().int().min(5).max(1440).default(120),
  urgentReplyMinutes: z.number().int().min(5).max(1440).default(20),
})
export const livestockSettingFields: SettingField<keyof z.infer<typeof livestockSettings>>[] = [
  { key: 'replyMinutes', label: 'Time to answer (minutes)', kind: 'count', min: 5, max: 1440 },
  { key: 'urgentReplyMinutes', label: 'Time to answer when urgent (minutes)', kind: 'count', min: 5, max: 1440 },
]
/** The animal helpline of the government of India. Shown when several animals die or fall sick quickly. */
export const ANIMAL_HELPLINE = '1962'

const text = (max: number) => z.string().trim().max(max)
/** In any language and script. Kept exactly as it was written. */
const asWritten = (max: number) => z.string().max(max, 'This text is too long.')
const paise = z.number().int()
const at = z.iso.datetime()

/* ---------- The herd ---------- */

export const farmAnimals = ['cattle', 'buffalo', 'goat', 'sheep', 'pig', 'poultry', 'equine', 'camel', 'other'] as const
export type FarmAnimal = (typeof farmAnimals)[number]
export const farmAnimalNames: Record<FarmAnimal, string> = {
  cattle: 'Cows and bulls', buffalo: 'Buffaloes', goat: 'Goats', sheep: 'Sheep', pig: 'Pigs', poultry: 'Poultry', equine: 'Horses and donkeys', camel: 'Camels', other: 'Other animals',
}
export const herdSchema = z.object({
  animal: z.enum(farmAnimals, 'Choose the animals.'),
  count: z.number('Enter how many animals.').int().min(1, 'Enter how many animals.').max(100_000, 'At most 100,000 animals.'),
  /** The farm, shed or village name the vet can ask for. */
  farmName: text(80).min(2, 'Enter the name of the farm or shed.'),
  /** Ear tags or names, when there are some. */
  tags: z.array(text(40).min(1)).max(50, 'At most 50 tag numbers.').default([]),
})
export type Herd = z.infer<typeof herdSchema>

/* ---------- What a vet offers ---------- */

export const farmServiceKinds = ['health_visit', 'vaccination', 'breeding', 'advice'] as const
export type FarmServiceKind = (typeof farmServiceKinds)[number]
export const farmServiceNames: Record<FarmServiceKind, string> = {
  health_visit: 'Health visit', vaccination: 'Vaccination', breeding: 'Breeding support', advice: 'Advice',
}

export const farmServiceInputSchema = z.object({
  kind: z.enum(farmServiceKinds, 'Choose what you do.'),
  about: text(400).default(''),
  animals: z.array(z.enum(farmAnimals)).min(1, 'Choose the animals you treat.').refine((list) => new Set(list).size === list.length, 'Choose each one once.'),
  visitFeePaise: paiseSchema.min(100, 'Enter the visit fee.').max(1_000_000, 'This fee is too high.'),
  /** 0: the visit fee is for the whole herd. */
  perAnimalPaise: paiseSchema.max(1_000_000, 'This price is too high.').default(0),
  /** For each started km after the free ones, in a straight line. */
  travelPerKmPaise: paiseSchema.max(10_000, 'At most ₹100 for a km.').default(0),
  freeKm: z.number().int().min(0).max(100, 'At most 100 km.').default(0),
  /** How long the vet is taken. */
  minutes: z.number().int().min(10, 'At least 10 minutes.').max(480, 'At most 8 hours.').default(60),
  isActive: z.boolean().default(true),
})
export type FarmServiceInput = z.infer<typeof farmServiceInputSchema>
export const farmServiceSchema = z.object({ ...farmServiceInputSchema.shape, id: z.uuid() })
export type FarmServiceDto = z.infer<typeof farmServiceSchema>

/* ---------- Finding a vet ---------- */

export const farmOffersQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  animal: z.enum(farmAnimals),
  count: z.coerce.number().int().min(1).max(100_000),
  kind: z.enum(farmServiceKinds),
  /** Only this vet, such as for a follow-up. */
  providerId: z.uuid().optional(),
})
const price = {
  visitFeePaise: paise,
  /** The price of one animal times their number. */
  animalsPaise: paise,
  travelPaise: paise,
  totalPaise: paise,
}
const travel = {
  /** In a straight line. */
  distanceKm: z.number(),
  /** About how long the vet drives. */
  travelMinutes: z.number().int(),
}
/** A registered vet who comes to this place for these animals, with all that it costs. */
export const farmOfferSchema = z.object({
  provider: z.object({
    id: z.uuid(), name: z.string(), about: z.string(), image: z.string(), area: z.string(), city: z.string(), languages: z.array(z.string()),
    vetName: z.string(), registrationNumber: z.string(), rating: z.number(), ratingCount: z.number().int(),
  }),
  service: farmServiceSchema.omit({ isActive: true }),
  ...travel,
  ...price,
  freeCancelHours: z.number().int(),
  replyMinutes: z.number().int(),
  urgentReplyMinutes: z.number().int(),
})
export type FarmOffer = z.infer<typeof farmOfferSchema>

/* ---------- Asking for a visit ---------- */

export const dayParts = ['morning', 'afternoon', 'evening'] as const
export type DayPart = (typeof dayParts)[number]
/** From and to, in India. */
export const dayPartHours: Record<DayPart, readonly [string, string]> = { morning: ['07:00', '12:00'], afternoon: ['12:00', '17:00'], evening: ['17:00', '21:00'] }

export const requestFarmVisitSchema = z
  .object({
    serviceId: z.uuid('Choose a vet.'),
    herd: herdSchema,
    address: addressSchema,
    problem: asWritten(2000).default(''),
    photos: z.array(imageSchema.refine((image) => image !== '', 'Choose a photo.')).max(6, 'At most 6 photos.').default([]),
    isUrgent: z.boolean().default(false),
    /** Several animals died or fell ill within a few days. The owner has to answer it. */
    isOutbreak: z.boolean('Answer this question.'),
    /** Null: as soon as possible, only when it is urgent. */
    wish: z.object({ day: daySchema, part: z.enum(dayParts, 'Choose a part of the day.') }).nullable(),
    /** What the app showed. A changed price is refused, not charged. */
    expectedTotalPaise: paiseSchema,
  })
  .refine((v) => v.problem.trim().length >= 2 || v.photos.length > 0, { path: ['problem'], message: 'Say what is wrong or what you need, or add a photo.' })
  .refine((v) => v.isUrgent || v.wish !== null, { path: ['wish'], message: 'Choose a day.' })
export type RequestFarmVisit = z.infer<typeof requestFarmVisitSchema>

/* ---------- Treatment ---------- */

const waitDays = z.number().int().min(0).max(365, 'At most 365 days.')
export const treatmentInputSchema = z
  .object({
    /** Made by the phone, so a note that is sent twice is saved once. */
    clientId: z.uuid(),
    /** When it was written. It can be sent later, when there is network again. */
    madeAt: at,
    /** The tag or name. Empty: the whole group. */
    animal: text(80).default(''),
    finding: asWritten(2000).default(''),
    treatment: asWritten(2000).default(''),
    medicine: z
      .object({
        name: text(120).min(2, 'Enter the medicine.'),
        dose: text(200).min(1, 'Enter the dose.'),
        /** Given on this many days, from today on. */
        courseDays: z.number('Enter for how many days it is given.').int().min(1, 'At least 1 day.').max(60, 'At most 60 days.').default(1),
        /** Days after the last dose. Null says that there is no waiting period. It must be said, so it has no default. */
        waiting: z
          .object({ /** Of poultry: eggs. */ milkDays: waitDays, meatDays: waitDays })
          .refine((v) => v.milkDays > 0 || v.meatDays > 0, 'Enter the days, or choose that there is no waiting period.')
          .nullable(),
      })
      .nullable()
      .default(null),
  })
  .refine((v) => (v.finding + v.treatment).trim().length >= 2 || v.medicine !== null, { path: ['finding'], message: 'Write what you found or did.' })
export type TreatmentInput = z.infer<typeof treatmentInputSchema>

export const treatmentSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  animal: z.string(),
  finding: z.string(),
  treatment: z.string(),
  medicine: z
    .object({
      name: z.string(), dose: z.string(), courseDays: z.number().int(),
      /** The last day on which it may not be sold or eaten. Null: no waiting period. */
      milkUntil: daySchema.nullable(), meatUntil: daySchema.nullable(),
    })
    .nullable(),
  vetName: z.string(),
  registrationNumber: z.string(),
  madeAt: at,
})
export type TreatmentDto = z.infer<typeof treatmentSchema>

/* ---------- One visit ---------- */

/** "not_safe": the visit and travel fees are kept. "cannot_help": the owner gets everything back. */
export const farmRefusals = ['not_safe', 'cannot_help'] as const
export type FarmRefusal = (typeof farmRefusals)[number]
/** Notes that were written offline can arrive this long after the end. */
export const LATE_NOTE_DAYS = 7

export const farmVisitSchema = z.object({
  id: z.uuid(),
  status: z.enum(bookingStates),
  kind: z.enum(farmServiceKinds),
  minutes: z.number().int(),
  herd: z.object({ animal: z.enum(farmAnimals), count: z.number().int(), farmName: z.string(), tags: z.array(z.string()) }),
  provider: z.object({
    id: z.uuid(), name: z.string(), phone: z.string(), image: z.string(), area: z.string(), city: z.string(), location: locationSchema, vetName: z.string(), registrationNumber: z.string(),
  }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  /** For the partner it is null until the visit is accepted, and again after a cancellation. The phone number and the name of the farm are empty then. */
  address: addressSchema.nullable(),
  city: z.string(),
  ...travel,
  /** Empty for a partner who declined, or when it was cancelled before the answer. */
  problem: z.string(),
  photos: z.array(z.string()),
  isUrgent: z.boolean(),
  isOutbreak: z.boolean(),
  wish: z.object({ day: daySchema, part: z.enum(dayParts) }).nullable(),
  /** The partner answers before this, or it is declined by itself. Null: it was answered. */
  replyBy: at.nullable(),
  /** Nobody answered in time. */
  isUnanswered: z.boolean(),
  /** A good time to offer, while the visit waits for an answer. */
  suggestedAt: at.nullable(),
  startsAt: at.nullable(),
  endsAt: at.nullable(),
  ...price,
  paidOnlinePaise: paise,
  paidCashPaise: paise,
  duePaise: paise,
  paymentStatus: z.enum(paymentStatuses),
  canPayOnline: z.boolean(),
  canCancel: z.boolean(),
  /** What cancelling now gives back, to the customer's balance. */
  cancelRefundPaise: paise,
  refundPaise: paise,
  cancelReason: z.string(),
  refusalReason: z.enum(farmRefusals).nullable(),
  checkedInAt: at.nullable(),
  completedAt: at.nullable(),
  notes: z.array(treatmentSchema),
  /** The latest day of all notes. Null: nothing to wait for. */
  milkUntil: daySchema.nullable(),
  meatUntil: daySchema.nullable(),
  advice: z.string(),
  followUpOn: daySchema.nullable(),
  review: z.object({ rating: z.number().int(), comment: z.string() }).nullable(),
  createdAt: at,
})
export type FarmVisitDto = z.infer<typeof farmVisitSchema>

/* ---------- The partner ---------- */

export const confirmFarmVisitSchema = z.object({ startsAt: at })
/** Also sent later, when there was no network at the farm. */
export const arriveFarmSchema = z.object({ at, location: locationSchema.nullable().default(null) })
export const refuseFarmSchema = z.object({ reason: z.enum(farmRefusals, 'Choose a reason.'), note: text(300).min(3, 'Tell the owner why.') })
export const finishFarmSchema = z.object({ at, advice: asWritten(2000).default(''), followUpOn: daySchema.nullable().default(null) })
export type FinishFarm = z.infer<typeof finishFarmSchema>

/* ---------- Admin ---------- */

export const listFarmVisitsSchema = z.object({ status: z.enum(bookingStates).optional() })
/** Without the medical words. They are opened one by one, and each look is written down. */
export const adminFarmVisitSchema = z.object({
  ...farmVisitSchema.omit({ problem: true, advice: true, notes: true, photos: true }).shape,
  noteCount: z.number().int(),
  outbreakHandledAt: at.nullable(),
  outbreakNote: z.string(),
})
export type AdminFarmVisitDto = z.infer<typeof adminFarmVisitSchema>
export const readFarmWordsSchema = z.object({ reason: text(300).min(3, 'Enter a reason.') })
export const farmWordsSchema = farmVisitSchema.pick({ problem: true, photos: true, advice: true, notes: true })
export type FarmWords = z.infer<typeof farmWordsSchema>
export const outbreakHandledSchema = z.object({ note: text(500).min(3, 'Write what was done.') })
