import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { petSchema, sizes, walkSchema, walkStates, type Size } from './index'

/** Contracts for pet transport (M08-F12). Money is whole paise. The statuses are those of a walk: `walkStates`. */

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()
const photo = imageSchema.refine((image) => image !== '', 'Take a photo.')
const tick = (message: string) => z.literal(true, message)

/* ---------- Settings ---------- */

export const transportSettings = z.object({
  /** 0 for the first two: transport is not offered. */
  basePaise: z.number().int().min(0).max(10_000_000).default(0),
  perKmPaise: z.number().int().min(0).max(1_000_000).default(0),
  /** When our partner brings a crate. */
  cratePaise: z.number().int().min(0).max(1_000_000).default(0),
  /** For each full 15 minutes after the free time at the pickup or the drop. */
  waitPaise: z.number().int().min(0).max(1_000_000).default(0),
  freeWaitMinutes: z.number().int().min(0).max(120).default(15),
  /** Kept when the owner cancels late. */
  cancelFeePaise: z.number().int().min(0).max(1_000_000).default(0),
  searchMinutes: z.number().int().min(1).max(1440).default(15),
  maxKm: z.number().int().min(1).max(3000).default(300),
  /** A water break is due after this long on the way. */
  breakMinutes: z.number().int().min(30).max(600).default(120),
})
export const transportSettingFields: SettingField<keyof z.infer<typeof transportSettings>>[] = [
  { key: 'basePaise', label: 'Start of a trip (₹)', kind: 'rupees', note: 'With 0 here and for each km, transport is not offered.' },
  { key: 'perKmPaise', label: 'Each km (₹)', kind: 'rupees' },
  { key: 'cratePaise', label: 'Crate from the driver (₹)', kind: 'rupees' },
  { key: 'waitPaise', label: 'Waiting, each 15 minutes (₹)', kind: 'rupees' },
  { key: 'freeWaitMinutes', label: 'Free waiting (minutes)', kind: 'count', max: 120 },
  { key: 'cancelFeePaise', label: 'Kept when cancelled late (₹)', kind: 'rupees' },
  { key: 'searchMinutes', label: 'Look for a driver (minutes)', kind: 'count', min: 1, max: 1440 },
  { key: 'maxKm', label: 'Longest trip (km)', kind: 'count', min: 1, max: 3000 },
  { key: 'breakMinutes', label: 'Water break after (minutes)', kind: 'count', min: 30, max: 600 },
]

/* ---------- The crate ---------- */

/** Up to this weight a pet fits, whatever its owner chose as the size. Heavier than large is giant. */
const upTo: readonly [Size, number][] = [['small', 8_000], ['medium', 20_000], ['large', 40_000]]
/** The smallest crate for this pet: the bigger one of what its size and its weight say. */
export function crateFor({ size, weightGrams }: { size: Size; weightGrams: number | null }): Size {
  const byWeight = weightGrams === null ? 'small' : (upTo.find(([, grams]) => weightGrams <= grams)?.[0] ?? 'giant')
  return sizes.indexOf(byWeight) > sizes.indexOf(size) ? byWeight : size
}
export const isCrateBigEnough = (crate: Size, needed: Size) => sizes.indexOf(crate) >= sizes.indexOf(needed)

/** What the driver looks at before the pet goes in. All of it, or the trip does not start. */
export const crateChecks = ['fits', 'clean', 'fixed', 'airFlow', 'cool', 'water'] as const
export type CrateCheck = (typeof crateChecks)[number]
export const crateCheckNames: Record<CrateCheck, string> = {
  fits: 'The pet can stand and turn around in the crate', clean: 'The crate is clean and dry', fixed: 'The crate is fixed and cannot slide',
  airFlow: 'Fresh air reaches the crate', cool: 'The AC works, or it is cool enough', water: 'Water and a bowl are on board',
}
const checkSchema = z.object({
  isChecked: tick('Check the crate and the air flow first.'),
  ...(Object.fromEntries(crateChecks.map((name) => [name, tick(`Check this first: ${crateCheckNames[name].toLowerCase()}.`)])) as Record<CrateCheck, z.ZodLiteral<true>>),
})

/* ---------- Vehicles ---------- */

export const vehicleStatuses = ['pending', 'approved', 'refused'] as const
export type VehicleStatus = (typeof vehicleStatuses)[number]
const crateCount = z.number().int().min(0).max(50, 'At most 50.')
const crates = z.object({ small: crateCount, medium: crateCount, large: crateCount, giant: crateCount } satisfies Record<Size, typeof crateCount>)

export const vehicleInputSchema = z.object({
  name: text(60).min(2, 'Enter the make and model.'),
  /** Kept without spaces and in capitals. */
  plate: z.string().max(20).transform((value) => value.replace(/[\s-]/g, '').toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{5,12}$/, 'Enter the number plate, such as MP09AB1234.')),
  isClosedCabin: z.boolean(),
  hasAc: z.boolean(),
  /** Fresh air reaches the back, where the crates are. */
  hasAirFlow: z.boolean(),
  /** How many crates of each size it carries. */
  crates: crates.refine((count) => sizes.some((size) => count[size] > 0), 'Enter at least one crate.'),
  /** The back, where the crates stand. */
  photo: imageSchema.default(''),
})
export type VehicleInput = z.infer<typeof vehicleInputSchema>
export const vehicleSchema = z.object({
  ...vehicleInputSchema.shape, id: z.uuid(), plate: z.string(), crates,
  approvalStatus: z.enum(vehicleStatuses),
  refusalReason: z.string(),
  /** The partner's own switch. */
  isActive: z.boolean(),
  requestedAt: at,
  createdAt: at,
})
export type VehicleDto = z.infer<typeof vehicleSchema>
export const vehicleActiveSchema = z.object({ isActive: z.boolean() })

export const adminVehicleSchema = z.object({ ...vehicleSchema.shape, provider: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), city: z.string() }) })
export type AdminVehicleDto = z.infer<typeof adminVehicleSchema>
export const listVehiclesSchema = z.object({ status: z.enum(vehicleStatuses).optional() })
/** `requestedAt` is what the admin looked at. The answer is refused when the partner has changed something since. */
export const decideVehicleSchema = z
  .object({ isApproved: z.boolean(), reason: text(300).default(''), requestedAt: at })
  .refine((v) => v.isApproved || v.reason.length >= 3, { path: ['reason'], message: 'Tell the partner why.' })
export type DecideVehicle = z.infer<typeof decideVehicleSchema>

/* ---------- Asking for a trip ---------- */

const samePlace = (city: string) => city.trim().toLowerCase().replace(/\s+/g, ' ')
/** Between two cities the owner has to have the health papers of the animal. */
export const isIntercity = (from: { city: string }, to: { city: string }) => samePlace(from.city) !== samePlace(to.city)

export const quoteTripSchema = z.object({ pickup: locationSchema, drop: locationSchema, isOwnCarrier: z.boolean().default(false) })
export type QuoteTrip = z.infer<typeof quoteTripSchema>
export const tripLineSchema = z.object({ name: z.string(), amountPaise: paise })
export const tripQuoteSchema = z.object({
  lines: z.array(tripLineSchema),
  totalPaise: paise,
  /** By road, about. */
  meters: z.number().int(),
  minutes: z.number().int(),
  /** Added only when the pet has to be brought back. */
  backPaise: paise,
  /** For each full 15 minutes after the free ones. */
  waitPaise: paise,
  freeWaitMinutes: z.number().int(),
  cancelFeePaise: paise,
  freeCancelHours: z.number().int(),
})
export type TripQuote = z.infer<typeof tripQuoteSchema>

/** A visit or stay of these days that a trip can go to. */
export const tripSuggestionSchema = z.object({
  /** The booking or the stay. */
  id: z.uuid(),
  petId: z.uuid(),
  work: z.enum(['veterinary', 'grooming', 'training', 'boarding', 'daycare']),
  name: z.string(),
  /** When the pet has to be there. */
  at,
  drop: addressSchema,
  receiver: z.object({ name: z.string(), phone: z.string() }),
  /** A good time to leave. Null: now. */
  startsAt: at.nullable(),
})
export type TripSuggestion = z.infer<typeof tripSuggestionSchema>
/** Refused with NO_PRICES while transport is not offered. */
export const tripOptionsSchema = z.object({ bookAheadDays: z.number().int(), cratePaise: paise, maxKm: z.number().int(), suggestions: z.array(tripSuggestionSchema) })
export type TripOptions = z.infer<typeof tripOptionsSchema>

const person = z.object({ name: text(80).min(2, 'Enter the name.'), phone: phoneSchema })
export const waitChoices = [15, 30, 60, 120] as const
/** What the driver does when nobody opens at the drop: wait, and then bring the pet back or call the second contact. */
export const absentPlans = ['back', 'contact'] as const
export type AbsentPlan = (typeof absentPlans)[number]

export const requestTripSchema = z
  .object({
    petId: z.uuid('Choose the pet.'),
    pickup: addressSchema,
    drop: addressSchema,
    /** Null: as soon as possible. */
    startsAt: at.nullable(),
    travelsAlong: z.boolean().default(false),
    /** The pet travels in a carrier of its owner. */
    isOwnCarrier: z.boolean().default(false),
    crateSize: z.enum(sizes),
    receiver: person,
    ifAbsent: z.object({
      plan: z.enum(absentPlans),
      waitMinutes: z.union(waitChoices.map((minutes) => z.literal(minutes)), 'Choose how long to wait.'),
      contact: person.nullable().default(null),
    }),
    handlingNote: text(500).default(''),
    hasPapers: z.boolean().default(false),
    /** What the app showed. A changed price is refused, not charged. */
    expectedTotalPaise: paiseSchema,
  })
  .refine((v) => v.ifAbsent.plan !== 'contact' || v.ifAbsent.contact !== null, { path: ['ifAbsent', 'contact'], message: 'Enter the second contact.' })
  .refine((v) => !isIntercity(v.pickup, v.drop) || v.hasPapers, { path: ['hasPapers'], message: 'You need the health papers of your pet for a trip to another city.' })
export type RequestTrip = z.infer<typeof requestTripSchema>

/* ---------- One trip ---------- */

/** Something on the way. "water" is the break that a long trip needs. */
export const tripEventKinds = ['water', 'stop'] as const
export type TripEventKind = (typeof tripEventKinds)[number]
export const tripEventSchema = z.object({ kind: z.enum(tripEventKinds), note: z.string(), at })
export type TripEvent = z.infer<typeof tripEventSchema>

/** Before a partner has taken the trip, `line` and `landmark` are empty and there is no exact place. */
const placeSchema = z.object({
  label: z.string(), line: z.string(), landmark: z.string(), city: z.string(), pincode: z.string(), location: locationSchema.nullable(),
})
const contactSchema = z.object({ name: z.string(), phone: z.string() })
const petCard = petSchema.pick({ id: true, name: true, species: true, breed: true, size: true, photo: true, weightGrams: true, temperament: true, behaviourNote: true })
const money = walkSchema.pick({
  totalPaise: true, paidOnlinePaise: true, paidCashPaise: true, duePaise: true, paymentStatus: true, canPayOnline: true, canCancel: true,
  cancelRefundPaise: true, refundPaise: true, cancelReason: true, review: true, customer: true, createdAt: true,
}).shape

export const tripSchema = z.object({
  id: z.uuid(),
  status: z.enum(walkStates),
  pet: petCard,
  /** Null until a driver takes it. */
  driver: walkSchema.shape.walker,
  vehicle: z.object({ name: z.string(), plate: z.string(), hasAc: z.boolean() }).nullable(),
  pickup: placeSchema,
  drop: placeSchema,
  startsAt: at,
  /** False: as soon as possible. */
  isPlanned: z.boolean(),
  meters: z.number().int(),
  minutes: z.number().int(),
  travelsAlong: z.boolean(),
  isOwnCarrier: z.boolean(),
  crateSize: z.enum(sizes),
  handlingNote: z.string(),
  isIntercity: z.boolean(),
  receiver: contactSchema,
  ifAbsent: z.object({ plan: z.enum(absentPlans), waitMinutes: z.number().int(), contact: contactSchema.nullable() }),
  /** It ends as "unfilled" when nobody takes it before this. */
  searchUntil: at.nullable(),
  /** The owner reads this one to the driver at the pickup. Only sent to the owner. */
  startCode: z.string().nullable(),
  /** Whoever gets the pet reads this one to the driver. Only sent to the owner, who passes it on. */
  returnCode: z.string().nullable(),
  /** The driver reads this one to the driver of the other vehicle. */
  swapCode: z.string().nullable(),
  receivedAt: at.nullable(),
  startedAt: at.nullable(),
  returnedAt: at.nullable(),
  startPhoto: z.string(),
  returnPhoto: z.string(),
  returnNote: z.string(),
  /** Other vehicles that took the pet over on the way. */
  handovers: z.array(z.object({ from: z.string(), to: z.string(), photo: z.string(), at })),
  /** Nobody was there, so the pet comes back to the pickup. */
  isBack: z.boolean(),
  /** The driver stands at the door. */
  waiting: z.object({
    place: z.enum(['pickup', 'drop']), since: at,
    /** From here on it costs. */
    freeUntil: at,
    /** What the waiting costs so far. */
    paise,
    /** From here on the driver may bring the pet back. Only at the drop. */
    backFrom: at.nullable(),
  }).nullable(),
  /** The next water break is due then. Null while the pet is not on the way. */
  breakDueAt: at.nullable(),
  /** The vehicle failed with the pet on board. */
  needsVehicle: z.boolean(),
  /** Who was asked to come with another vehicle. */
  next: z.object({ name: z.string(), phone: z.string(), vehicle: z.string(), plate: z.string() }).nullable(),
  /** The one who reads this was asked to take the pet over, and where the pet waits now. */
  isNext: z.boolean(),
  meetAt: locationSchema.nullable(),
  /** It should have started, or ended, a while ago. */
  isLate: z.boolean(),
  /** Driven, without the wrong places of the phone. */
  drivenMeters: z.number().int(),
  events: z.array(tripEventSchema),
  lines: z.array(tripLineSchema),
  /** Kept of a payment when the owner cancels late. */
  cancelFeePaise: paise,
  ...money,
})
export type TripDto = z.infer<typeof tripSchema>
export const listTripsSchema = z.object({ status: z.enum(walkStates).optional() })

/** Sent only while the pet is on the way. At any other time the answer is an error, never an old place. */
export const liveTripSchema = z.object({
  location: locationSchema.nullable(), locatedAt: at.nullable(),
  /** The phone of the driver sent nothing for a while. */
  isLost: z.boolean(),
  route: z.array(locationSchema),
})
export type LiveTrip = z.infer<typeof liveTripSchema>

/* ---------- The driver ---------- */

/** A trip nobody took yet. The addresses, the names and the phone numbers come after accepting. */
export const tripOfferSchema = z.object({
  id: z.uuid(),
  pet: petCard,
  startsAt: at,
  isPlanned: z.boolean(),
  from: z.string(),
  to: z.string(),
  /** From the partner to the pickup. */
  distanceKm: z.number(),
  meters: z.number().int(),
  minutes: z.number().int(),
  crateSize: z.enum(sizes),
  isOwnCarrier: z.boolean(),
  travelsAlong: z.boolean(),
  handlingNote: z.string(),
  /** What the driver keeps after commission. */
  earnPaise: paise,
  searchUntil: at,
  /** The vehicles of the partner that fit and are free then. */
  vehicles: z.array(z.object({ id: z.uuid(), name: z.string(), plate: z.string() })),
})
export type TripOffer = z.infer<typeof tripOfferSchema>

const code = z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code.')
/** Without a vehicle the first one that fits is taken. */
export const acceptTripSchema = z.object({ vehicleId: z.uuid().optional() })
export const arriveSchema = z.object({ location: locationSchema })
export const loadPetSchema = z.object({ ...checkSchema.shape, code, photo })
export type LoadPet = z.infer<typeof loadPetSchema>
export const startTripSchema = z.object({ isNeverAlone: tick('Confirm that the pet is never left alone in a parked vehicle.') })
/** `id` is made by the phone, so an event that is sent twice is saved once. */
export const addTripEventSchema = z
  .object({ id: z.uuid(), kind: z.enum(tripEventKinds), note: text(300).default(''), at })
  .refine((v) => v.kind !== 'stop' || v.note.length >= 3, { path: ['note'], message: 'Write why you stopped.' })
export const giveOverSchema = z.object({ code, photo, note: text(500).default('') })

export const tripProblemKinds = ['unwell', 'vehicle', 'lost_pet', 'bite', 'conflict', 'other'] as const
export type TripProblemKind = (typeof tripProblemKinds)[number]
export const tripProblemSchema = z.object({ kind: z.enum(tripProblemKinds), note: text(1000).default(''), location: locationSchema.nullable().default(null) })
export type TripProblem = z.infer<typeof tripProblemSchema>

/** Another tagged vehicle that could take the pet. The phone number is only for our team. */
export const otherVehicleSchema = z.object({
  vehicleId: z.uuid(), vehicle: z.string(), plate: z.string(), provider: z.object({ id: z.uuid(), name: z.string(), phone: z.string() }), distanceKm: z.number(),
  /** Of the partner who has the trip: it goes on in this vehicle at once, without a code. */
  isOwn: z.boolean(),
})
export type OtherVehicle = z.infer<typeof otherVehicleSchema>
export const giveToSchema = z.object({ vehicleId: z.uuid('Choose a vehicle.') })
