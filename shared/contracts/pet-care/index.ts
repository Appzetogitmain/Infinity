import { z } from 'zod'
import { locationSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'

/**
 * Contracts for Pet Care (M08), release 1: pet profiles, vets, clinics, grooming and dog walking.
 * What the customer sees is here. Money is whole paise and weight is whole grams.
 */

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()
const photos = z.array(imageSchema.refine((image) => image !== '', 'Choose a photo.')).max(6, 'At most 6 photos.')
/** A day in India, such as 2026-12-24. */
export const daySchema = z.iso.date('Choose a date.')

/* ---------- Statuses ---------- */

/** A visit to a clinic or groomer, or their visit at home. */
export const bookingStates = [
  'requested', 'confirmed', 'checked_in', 'in_service', 'completed', 'declined', 'refused', 'no_show', 'cancelled',
] as const
export type BookingState = (typeof bookingStates)[number]

export const walkStates = [
  'requested', 'assigned', 'pet_received', 'in_progress', 'incident', 'returned', 'unfilled', 'cancelled',
] as const
export type WalkState = (typeof walkStates)[number]

/** "due" waits for money, online or in cash. "not_needed": it ended before anything had to be paid. */
export const paymentStatuses = ['due', 'paid', 'not_needed'] as const
export type PaymentStatus = (typeof paymentStatuses)[number]

/* ---------- Pets ---------- */

export const species = ['dog', 'cat', 'rabbit', 'guinea_pig', 'hamster', 'bird', 'fish', 'turtle', 'other'] as const
export type Species = (typeof species)[number]
export const speciesNames: Record<Species, string> = {
  dog: 'Dog', cat: 'Cat', rabbit: 'Rabbit', guinea_pig: 'Guinea pig', hamster: 'Hamster', bird: 'Bird', fish: 'Fish', turtle: 'Turtle', other: 'Other',
}

export const sizes = ['small', 'medium', 'large', 'giant'] as const
export type Size = (typeof sizes)[number]
export const sizeNames: Record<Size, string> = { small: 'Small', medium: 'Medium', large: 'Large', giant: 'Giant' }

export const coats = ['none', 'short', 'medium', 'long'] as const
export const coatNames: Record<(typeof coats)[number], string> = { none: 'No hair', short: 'Short', medium: 'Medium', long: 'Long' }
/** Animals without hair are not asked for their coat. */
export const isHairless = (kind: Species) => kind === 'bird' || kind === 'fish' || kind === 'turtle'
export const temperaments = ['friendly', 'calm', 'playful', 'nervous', 'aggressive'] as const

export const petInputSchema = z.object({
  name: text(60).min(1, 'Enter the name of your pet.'),
  species: z.enum(species),
  breed: text(60).default(''),
  sex: z.enum(['male', 'female', 'unknown']).default('unknown'),
  /** Null: not known. */
  birthDate: daySchema.nullable().default(null),
  weightGrams: z.number().int().min(1, 'Enter the weight.').max(2_000_000, 'This weight is too high.').nullable().default(null),
  size: z.enum(sizes),
  coat: z.enum(coats).default('short'),
  temperament: z.enum(temperaments),
  /** Fears, habits and anything a stranger must know. */
  behaviourNote: text(500).default(''),
  /** Around the neck, and from the nose to the start of the tail. A collar and a bed are chosen by them. */
  neckMm: z.number().int().min(20).max(2_000, 'This neck is too wide.').nullable().default(null),
  lengthCm: z.number().int().min(1).max(400, 'This is too long.').nullable().default(null),
  microchip: z.string().trim().regex(/^(\d{15})?$/, 'A microchip number has 15 digits.').default(''),
  photo: imageSchema.default(''),
})
export type PetInput = z.infer<typeof petInputSchema>

export const petSchema = z.object({
  ...petInputSchema.shape,
  id: z.uuid(),
  /** The vaccination that ends first. Null: none is written down. */
  nextVaccination: z.object({ name: z.string(), validUntil: daySchema, isOverdue: z.boolean() }).nullable(),
  /** Vaccination, weight and temperament are all there. */
  isComplete: z.boolean(),
})
export type PetDto = z.infer<typeof petSchema>

/* ---------- Health records: private, shared only by consent ---------- */

/** Vaccines a partner can ask for. Any other one is written down with a name only, "". */
export const vaccines = ['rabies', 'dhpp', 'leptospirosis', 'kennel_cough', 'fvrcp', 'felv'] as const
export type Vaccine = (typeof vaccines)[number]
export const vaccineNames: Record<Vaccine, string> = {
  rabies: 'Rabies', dhpp: 'Distemper and parvo (DHPP)', leptospirosis: 'Leptospirosis', kennel_cough: 'Kennel cough', fvrcp: 'Cat flu (FVRCP)', felv: 'Cat leukaemia (FeLV)',
}
export const vaccineSchema = z.enum(['', ...vaccines]).default('')

export const healthKinds = ['vaccination', 'allergy', 'medicine', 'document'] as const
export type HealthKind = (typeof healthKinds)[number]

/** What the owner writes down. A paper is sent as a file with these words as form fields, so an empty box is "". */
export const healthRecordInputSchema = z
  .object({
    kind: z.enum(healthKinds),
    /** The vaccine, the allergy, the medicine or the name of the paper. */
    title: text(120).min(2, 'Enter a name.'),
    /** Which vaccine it is, so that it can be checked for a stay. */
    vaccine: vaccineSchema,
    note: text(1000).default(''),
    /** The number on the vaccine. An owner may not know it; a clinic must give it. */
    batch: text(60).default(''),
    /** The day it was given, started or written. */
    happenedOn: z.union([z.literal(''), daySchema]).default(''),
    /** The last day a vaccination is valid. */
    validUntil: z.union([z.literal(''), daySchema]).default(''),
  })
  .refine((v) => v.kind !== 'vaccination' || (v.happenedOn !== '' && v.validUntil !== ''), {
    path: ['validUntil'], message: 'Enter when the vaccine was given and when it ends.',
  })
  .refine((v) => !v.happenedOn || !v.validUntil || v.validUntil >= v.happenedOn, {
    path: ['validUntil'], message: 'This is before the day it was given.',
  })
export type HealthRecordInput = z.infer<typeof healthRecordInputSchema>

export const healthRecordSchema = z.object({
  id: z.uuid(),
  kind: z.enum(healthKinds),
  title: z.string(),
  vaccine: vaccineSchema,
  note: z.string(),
  batch: z.string(),
  happenedOn: daySchema.nullable(),
  validUntil: daySchema.nullable(),
  /** The file is read with a login at /pets/<pet>/health/<id>/file. It has no public address. */
  hasFile: z.boolean(),
  /** The clinic that wrote it. Null: the owner. Only the owner's own records can be changed or removed by them. */
  writtenBy: z.string().nullable(),
  createdAt: at,
})
export type HealthRecordDto = z.infer<typeof healthRecordSchema>

/** Lets one provider read the health records of one pet for some days. The owner can end it at any time. */
export const consentInputSchema = z.object({ providerId: z.uuid(), days: z.number().int().min(1).max(365).default(30) })
export const consentSchema = z.object({
  provider: z.object({ id: z.uuid(), name: z.string() }), grantedAt: at, endsAt: at,
})
export type ConsentDto = z.infer<typeof consentSchema>

/* ---------- Vets, clinics, groomers and walkers ---------- */

export const works = [
  'veterinary', 'grooming', 'walking', 'boarding', 'daycare', 'sitting', 'training', 'transport', 'photography', 'shop', 'livestock', 'adoption', 'insurance',
] as const
export type Work = (typeof works)[number]
export const workNames: Record<Work, string> = {
  veterinary: 'Vet & clinic', grooming: 'Grooming', walking: 'Dog walking', boarding: 'Boarding', daycare: 'Daycare', sitting: 'Pet sitting', training: 'Training',
  transport: 'Pet transport', photography: 'Pet photography', shop: 'Pet food & accessories', livestock: 'Livestock vet', adoption: 'Animal shelter', insurance: 'Insurance company',
}
/** Only someone with a registration or licence that has not ended may do this. It is checked at each search and booking. */
export const registeredWorks = ['veterinary', 'livestock', 'insurance'] as const satisfies readonly Work[]
export const needsRegistration = (list: readonly string[]) => registeredWorks.some((work) => list.includes(work))
/** A registered vet does this. */
export const needsVet = (list: readonly string[]) => list.includes('veterinary') || list.includes('livestock')
/** Work that is booked as a service with a time. */
export const serviceWorks = ['veterinary', 'grooming', 'training'] as const
export type ServiceWork = (typeof serviceWorks)[number]

/** What a vet can be searched by. It finds a vet; it never names an illness. */
export const concerns = [
  'checkup', 'vaccination', 'skin', 'stomach', 'injury', 'dental', 'eyes_ears', 'breathing', 'behaviour', 'surgery',
] as const
export type Concern = (typeof concerns)[number]
export const concernNames: Record<Concern, string> = {
  checkup: 'Check-up', vaccination: 'Vaccination', skin: 'Skin and coat', stomach: 'Stomach', injury: 'Injury', dental: 'Teeth',
  eyes_ears: 'Eyes and ears', breathing: 'Breathing', behaviour: 'Behaviour', surgery: 'Surgery',
}

export const serviceTypes = [
  'checkup', 'vaccination', 'treatment', 'follow_up', 'bathing', 'haircut', 'nail_care', 'tick_care', 'assessment', 'lesson',
] as const
export type ServiceType = (typeof serviceTypes)[number]
export const serviceTypeNames: Record<ServiceType, string> = {
  checkup: 'Check-up', vaccination: 'Vaccination', treatment: 'Treatment', follow_up: 'Follow-up',
  bathing: 'Bath', haircut: 'Haircut', nail_care: 'Nail care', tick_care: 'Tick care',
  assessment: 'First assessment', lesson: 'Lesson',
}
export const workOf: Record<ServiceType, ServiceWork> = {
  checkup: 'veterinary', vaccination: 'veterinary', treatment: 'veterinary', follow_up: 'veterinary',
  bathing: 'grooming', haircut: 'grooming', nail_care: 'grooming', tick_care: 'grooming',
  assessment: 'training', lesson: 'training',
}

/** "center": the clinic or salon. "van": the groomer's van comes to the address. */
export const places = ['center', 'home', 'van'] as const
export type Place = (typeof places)[number]

export const servicePriceSchema = z.object({
  species: z.enum(species),
  /** "any": this price is for every size without its own price. */
  size: z.enum([...sizes, 'any']),
  pricePaise: paiseSchema.max(10_000_000, 'This price is too high.'),
  minutes: z.number().int().min(10, 'At least 10 minutes.').max(480, 'At most 8 hours.'),
})
export type ServicePrice = z.infer<typeof servicePriceSchema>

export const serviceSchema = z.object({
  id: z.uuid(),
  type: z.enum(serviceTypes),
  name: z.string(),
  about: z.string(),
  places: z.array(z.enum(places)),
  /** Booked together with another service, such as nail care with a bath. */
  isAddOn: z.boolean(),
  needsVaccination: z.boolean(),
  prices: z.array(servicePriceSchema),
})
export type ServiceDto = z.infer<typeof serviceSchema>

export const providerSchema = z.object({
  id: z.uuid(),
  works: z.array(z.enum(works)),
  name: z.string(),
  about: z.string(),
  image: z.string(),
  photos: z.array(z.string()),
  addressLine: z.string(),
  area: z.string(),
  city: z.string(),
  location: locationSchema,
  species: z.array(z.enum(species)),
  concerns: z.array(z.enum(concerns)),
  languages: z.array(z.string()),
  /** Only for a vet or clinic. A provider whose registration ended is never sent. */
  registration: z.object({ vetName: z.string(), number: z.string() }).nullable(),
  /** 0: no visits at home. */
  homeRadiusKm: z.number(),
  /** A trainer with experience of aggressive animals. */
  takesAggressive: z.boolean(),
  /** Empty: no emergencies. */
  emergencyPhone: z.string(),
  isOpenNow: z.boolean(),
  takesEmergenciesNow: z.boolean(),
  /** Kept when the owner cancels late, or when the pet is refused for safety. */
  visitFeePaise: paise,
  /** The cheapest service for the species asked for. Null: nothing can be booked. */
  fromPaise: paise.nullable(),
  /** 0: not rated yet. */
  rating: z.number(),
  ratingCount: z.number().int(),
  distanceKm: z.number().nullable(),
})
export type ProviderDto = z.infer<typeof providerSchema>

const near = { latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) }
const flag = z.enum(['true', 'false']).default('false').transform((value) => value === 'true')

/** Walkers are not in this list: a walk is offered to those nearby. */
export const browseProvidersSchema = z.object({
  latitude: near.latitude.optional(),
  longitude: near.longitude.optional(),
  work: z.enum(serviceWorks),
  species: z.enum(species).optional(),
  concern: z.enum(concerns).optional(),
  serviceType: z.enum(serviceTypes).optional(),
  atHome: flag,
  maxKm: z.coerce.number().min(1).max(200).optional(),
  search: text(60).default(''),
})
/** Clinics that take emergencies now, the nearest first, each with a phone number to call. */
export const emergencySchema = z.object({ ...near, species: z.enum(species) })

export const reviewSchema = z.object({ rating: z.number().int(), comment: z.string(), customerName: z.string(), createdAt: at })
export type ReviewDto = z.infer<typeof reviewSchema>
export const reviewInputSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(500).default('') })
export type ReviewInput = z.infer<typeof reviewInputSchema>

export const providerPageSchema = z.object({
  provider: providerSchema, services: z.array(serviceSchema), reviews: z.array(reviewSchema),
})
export type ProviderPage = z.infer<typeof providerPageSchema>

/* ---------- Booking a service ---------- */

const chosen = {
  petId: z.uuid(),
  serviceId: z.uuid('Choose a service.'),
  addOnIds: z.array(z.uuid()).max(5).default([]),
  place: z.enum(places),
}
export const quoteBookingSchema = z.object(chosen)
export type QuoteBooking = z.infer<typeof quoteBookingSchema>

/**
 * One line of a bill. The total is the sum of the approved lines.
 * An "extra" is added by the partner while the pet is there, and counts only after the owner approves it.
 * A "discount" is below zero, such as for a service that was stopped halfway. It needs no approval.
 */
export const billLineKinds = ['service', 'add_on', 'home_fee', 'extra', 'discount'] as const
export type BillLineKind = (typeof billLineKinds)[number]
export const billLineStatuses = ['proposed', 'approved', 'rejected'] as const
export const billLineSchema = z.object({
  id: z.uuid(), kind: z.enum(billLineKinds), name: z.string(), amountPaise: paise, status: z.enum(billLineStatuses),
})
export type BillLineDto = z.infer<typeof billLineSchema>

/** What it will cost and how long it takes, for this pet, before booking. */
export const bookingQuoteSchema = z.object({
  lines: z.array(billLineSchema.pick({ kind: true, name: true, amountPaise: true })),
  totalPaise: paise,
  minutes: z.number().int(),
  visitFeePaise: paise,
  /** Cancelling is free until this many hours before the start. */
  freeCancelHours: z.number().int(),
})
export type BookingQuote = z.infer<typeof bookingQuoteSchema>

export const slotsQuerySchema = z.object({
  day: daySchema, place: z.enum(places), minutes: z.coerce.number().int().min(10).max(960),
})
/** The start of every free time on that day. */
export const slotsSchema = z.array(at)

export const bookServiceSchema = z
  .object({
    ...chosen,
    startsAt: at,
    /** Where the partner comes to. Only for "home" and "van". */
    address: addressSchema.nullable().default(null),
    reason: text(500).default(''),
    /** The problem, or how the haircut should look. */
    photos: photos.default([]),
    /** Lets this partner read the health records of the pet. Off unless the owner switches it on. */
    shareHealth: z.boolean().default(false),
    /** Pays a lesson with this pack. The total is then 0. */
    packId: z.uuid().nullable().default(null),
    /** What the app showed. A changed price is refused, not charged. */
    expectedTotalPaise: paiseSchema,
  })
  .refine((v) => (v.place === 'center') === (v.address === null), {
    path: ['address'], message: 'Choose the address for a visit at home, and none for a visit to the center.',
  })
export type BookService = z.infer<typeof bookServiceSchema>

/** Why a pet that arrived was not treated. The visit fee is kept. */
export const refusalReasons = ['illness', 'aggression', 'vaccination', 'other'] as const
export type RefusalReason = (typeof refusalReasons)[number]

const customer = z.object({ name: z.string(), phone: z.string() })
const review = z.object({ rating: z.number().int(), comment: z.string() }).nullable()
const petCard = petSchema.pick({ id: true, name: true, species: true, breed: true, size: true, photo: true })

/** The money of a booking or a walk. It can be paid online once a partner took it, and in cash at the visit. */
const money = {
  /** What it costs now, with every approved extra. */
  totalPaise: paise,
  paidOnlinePaise: paise,
  paidCashPaise: paise,
  /** Still to pay. */
  duePaise: paise,
  paymentStatus: z.enum(paymentStatuses),
  canPayOnline: z.boolean(),
  visitFeePaise: paise,
  canCancel: z.boolean(),
  /** What cancelling now gives back, to the customer's balance. */
  cancelRefundPaise: paise,
  refundPaise: paise,
  cancelReason: z.string(),
}

export const bookingSchema = z.object({
  id: z.uuid(),
  status: z.enum(bookingStates),
  pet: petCard,
  provider: z.object({
    id: z.uuid(), name: z.string(), phone: z.string(), image: z.string(), addressLine: z.string(), area: z.string(), city: z.string(), location: locationSchema,
  }),
  service: z.object({ id: z.uuid(), type: z.enum(serviceTypes), name: z.string() }),
  place: z.enum(places),
  address: addressSchema.nullable(),
  startsAt: at,
  endsAt: at,
  reason: z.string(),
  photos: z.array(z.string()),
  /** The partner answers before this, or it is declined by itself. Null: it was answered. */
  replyBy: at.nullable(),
  lines: z.array(billLineSchema),
  ...money,
  refusalReason: z.enum(refusalReasons).nullable(),
  /** Written at the end of the visit. */
  visitNote: z.string(),
  prescription: z.string(),
  beforePhotos: z.array(z.string()),
  afterPhotos: z.array(z.string()),
  nextVisitOn: daySchema.nullable(),
  sharesHealth: z.boolean(),
  /** A lesson that was paid with this pack. */
  pack: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  review,
  customer,
  createdAt: at,
})
export type BookingDto = z.infer<typeof bookingSchema>

export const cancelSchema = z.object({ reason: text(300).default('') })
export const answerExtraSchema = z.object({ approve: z.boolean() })

/* ---------- Dog walking ---------- */

export const walkMinutes = [20, 30, 60] as const
export type WalkMinutes = (typeof walkMinutes)[number]
export const MAX_WALK_PETS = 3
const walkLength = z.union(walkMinutes.map((minutes) => z.literal(minutes)), 'Choose 20, 30 or 60 minutes.')

/** The admin sets the price of a walk, because it is asked for before a walker is known. */
export const walkPriceSchema = z.object({
  minutes: walkLength, pricePaise: paise, extraPetPaise: paise, visitFeePaise: paise, freeCancelHours: z.number().int(),
})
export type WalkPrice = z.infer<typeof walkPriceSchema>

export const requestWalkSchema = z.object({
  /** Dogs of the same owner. */
  petIds: z.array(z.uuid()).min(1, 'Choose a dog.').max(MAX_WALK_PETS, `At most ${MAX_WALK_PETS} dogs.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Choose each dog once.'),
  minutes: walkLength,
  startsAt: at,
  address: addressSchema,
  /** Habits, fears and where not to go. */
  handlingNote: text(500).default(''),
  /** Dogs of different homes walk together only when both owners said yes. */
  allowsGroup: z.boolean().default(false),
  expectedTotalPaise: paiseSchema,
})
export type RequestWalk = z.infer<typeof requestWalkSchema>

export const walkEventKinds = ['toilet', 'water', 'rest', 'problem'] as const
export const walkEventSchema = z.object({ kind: z.enum(walkEventKinds), note: z.string(), at })
export type WalkEvent = z.infer<typeof walkEventSchema>

export const walkSchema = z.object({
  id: z.uuid(),
  status: z.enum(walkStates),
  /** With the temper: the walker must know it before meeting the dog. */
  pets: z.array(petCard.extend({ temperament: petSchema.shape.temperament, behaviourNote: petSchema.shape.behaviourNote })),
  /** Null until a walker takes it. */
  walker: z
    .object({ id: z.uuid(), name: z.string(), phone: z.string(), image: z.string(), rating: z.number(), ratingCount: z.number().int() })
    .nullable(),
  minutes: walkLength,
  startsAt: at,
  address: addressSchema,
  handlingNote: z.string(),
  allowsGroup: z.boolean(),
  /** It ends as "unfilled" when nobody takes it before this. */
  searchUntil: at.nullable(),
  /** The owner reads these to the walker. Only sent to the owner, and only when they are needed. */
  startCode: z.string().nullable(),
  returnCode: z.string().nullable(),
  startedAt: at.nullable(),
  returnedAt: at.nullable(),
  startPhoto: z.string(),
  returnPhoto: z.string(),
  /** After the walk. */
  summary: z.object({ meters: z.number().int(), minutes: z.number().int(), note: z.string(), events: z.array(walkEventSchema) }).nullable(),
  ...money,
  review,
  customer,
  createdAt: at,
})
export type WalkDto = z.infer<typeof walkSchema>

/** Sent only between the start and the end of a walk. At any other time the answer is an error, never an old place. */
export const liveWalkSchema = z.object({
  location: locationSchema.nullable(),
  locatedAt: at.nullable(),
  /** The phone of the walker sent nothing for a while. */
  isLost: z.boolean(),
  route: z.array(locationSchema),
  events: z.array(walkEventSchema),
})
export type LiveWalk = z.infer<typeof liveWalkSchema>

/* ---------- Something went wrong ---------- */

export const incidentKinds = ['lost_pet', 'injury', 'bite', 'conflict', 'cruelty', 'other'] as const
export const incidentStatuses = ['open', 'working', 'closed'] as const
/** A customer or partner calls our team, about their own booking or walk. */
export const incidentInputSchema = z.object({
  orderId: z.uuid(),
  kind: z.enum(incidentKinds),
  note: text(1000).default(''),
  location: locationSchema.nullable().default(null),
})
export type IncidentInput = z.infer<typeof incidentInputSchema>
