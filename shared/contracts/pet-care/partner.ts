import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import {
  bookingSchema, concerns, daySchema, healthRecordSchema, petSchema, places, refusalReasons, servicePriceSchema, serviceSchema,
  needsRegistration, needsVet, serviceTypes, species, vaccineSchema, walkEventKinds, walkSchema, works, workOf, type Work,
} from './index'

/** Contracts for vets, clinics, groomers and walkers in the Vendor app (M08). Money is whole paise. */

const text = (max: number) => z.string().trim().max(max)
const photo = imageSchema.refine((image) => image !== '', 'Choose a photo.')

/* ---------- Registration ---------- */

export const approvalStatuses = ['pending', 'approved', 'rejected'] as const

export const providerInputSchema = z
  .object({
    works: z.array(z.enum(works)).min(1, 'Choose what you do.').refine((list) => new Set(list).size === list.length, 'Choose each one once.'),
    name: text(120).min(2, 'Enter the name.'),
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
    photos: z.array(photo).max(10, 'At most 10 photos.').default([]),
    species: z.array(z.enum(species)).min(1, 'Choose the animals you work with.'),
    concerns: z.array(z.enum(concerns)).default([]),
    languages: z.array(text(30).min(2)).max(10).default([]),
    vetName: text(80).default(''),
    registrationNumber: text(40).default(''),
    /** The last day the registration is valid. The provider is hidden after it. */
    registrationUntil: daySchema.nullable().default(null),
    /** How far they go for a visit at home, or for a walk. 0: they do not. */
    homeRadiusKm: z.number().min(0).max(100, 'At most 100 km.').default(0),
    homeFeePaise: paiseSchema.max(1_000_000).default(0),
    visitFeePaise: paiseSchema.max(1_000_000).default(0),
    emergencyPhone: z.union([z.literal(''), phoneSchema]).default(''),
    /** How many pets can be served at the same time. */
    capacity: z.number().int().min(1).max(50).default(1),
    /** A trainer who has experience with aggressive animals. */
    takesAggressive: z.boolean().default(false),
  })
  .superRefine((v, context) => {
    const missing = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    if (needsVet(v.works) && !v.vetName) missing('vetName', 'Enter the name of the registered vet.')
    if (needsRegistration(v.works)) {
      if (!v.registrationNumber) missing('registrationNumber', 'Enter the registration number.')
      if (!v.registrationUntil) missing('registrationUntil', 'Enter how long the registration is valid.')
    }
    if (v.works.includes('walking')) {
      if (!v.species.includes('dog')) missing('species', 'A walker works with dogs.')
      if (!v.homeRadiusKm) missing('homeRadiusKm', 'Enter how far you go for a walk.')
    }
    if (v.works.some((work) => ['sitting', 'transport', 'livestock'].includes(work)) && !v.homeRadiusKm) missing('homeRadiusKm', 'Enter how far you go.')
  })
export type ProviderInput = z.infer<typeof providerInputSchema>

/** A provider as its owner and the admin see it. */
export const ownedProviderSchema = z.object({
  ...providerInputSchema.shape,
  id: z.uuid(),
  approvalStatus: z.enum(approvalStatuses),
  rejectionReason: z.string(),
  /** Customers see it. Only ever true for an approved provider. */
  isActive: z.boolean(),
  /** The owner's own switch: no new requests while it is off. */
  isAccepting: z.boolean(),
  /** Our team looks at a complaint. Customers do not see this partner until then. Empty: not paused. */
  pauseReason: z.string(),
  commissionBps: z.number().int(),
  rating: z.number(),
  ratingCount: z.number().int(),
  requestedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})
export type OwnedProviderDto = z.infer<typeof ownedProviderSchema>
export const acceptingSchema = z.object({ isAccepting: z.boolean() })

/* ---------- Papers for the approval: private files ---------- */

export const documentKinds = [
  'identity', 'vet_registration', 'police_check', 'vehicle', 'shelter_registration', 'insurance_licence', 'certificate', 'other',
] as const
export type DocumentKind = (typeof documentKinds)[number]
export const documentNames: Record<DocumentKind, string> = {
  identity: 'Identity paper', vet_registration: 'Vet registration', police_check: 'Police check', vehicle: 'Vehicle registration and insurance',
  shelter_registration: 'Shelter registration', insurance_licence: 'Insurance licence', certificate: 'Certificate', other: 'Other paper',
}
/** The paper that some work needs besides the identity paper. */
const documentFor: Partial<Record<Work, DocumentKind>> = {
  veterinary: 'vet_registration', livestock: 'vet_registration', sitting: 'police_check', transport: 'vehicle', adoption: 'shelter_registration', insurance: 'insurance_licence',
}
/** An admin can approve a provider only after these were sent. */
export const requiredDocuments = (list: readonly Work[]): DocumentKind[] =>
  [...new Set<DocumentKind>(['identity', ...list.flatMap((work) => documentFor[work] ?? [])])]
/** Papers this partner can send: the needed ones, and any other proof. */
export const possibleDocuments = (list: readonly Work[]): DocumentKind[] => [...requiredDocuments(list), 'certificate', 'other']

export const PAPER_MAX_MB = 5
/** The words beside the file, which is in the field "file". One paper of each kind: a new one replaces it. */
export const uploadDocumentSchema = z.object({ kind: z.enum(documentKinds) })
export const documentSchema = z.object({
  id: z.uuid(), kind: z.enum(documentKinds), fileName: z.string(), uploadedAt: z.iso.datetime(),
})
export type DocumentDto = z.infer<typeof documentSchema>

/* ---------- Services and hours ---------- */

export const serviceInputSchema = z
  .object({
    type: z.enum(serviceTypes),
    name: text(80).min(2, 'Enter the name of the service.'),
    about: text(400).default(''),
    places: z.array(z.enum(places)).min(1, 'Choose where you do it.'),
    isAddOn: z.boolean().default(false),
    needsVaccination: z.boolean().default(false),
    prices: z
      .array(servicePriceSchema)
      .min(1, 'Add a price.')
      .max(50)
      .refine((list) => new Set(list.map((row) => `${row.species}/${row.size}`)).size === list.length, 'Each animal and size has one price.'),
    isActive: z.boolean().default(true),
  })
  .refine((v) => workOf[v.type] === 'grooming' || !v.places.includes('van'), { path: ['places'], message: 'Only grooming is done in a van.' })
export type ServiceInput = z.infer<typeof serviceInputSchema>
export const ownedServiceSchema = z.object({ ...serviceSchema.shape, isActive: z.boolean() })
export type OwnedServiceDto = z.infer<typeof ownedServiceSchema>

const clock = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Use a 24-hour time such as 09:30.')
export const hourKinds = ['center', 'home', 'emergency'] as const
/** One open time on one day of the week. 0 is Sunday. "24:00" is the end of the day. A van has the hours of "home". */
export const openTimeSchema = z
  .object({ weekday: z.number().int().min(0).max(6), kind: z.enum(hourKinds), from: clock, to: clock })
  .refine((v) => v.from < v.to, { path: ['to'], message: 'The end is before the start.' })
export type OpenTime = z.infer<typeof openTimeSchema>

/** The whole week and all closed days, saved together. */
export const hoursSchema = z.object({
  week: z
    .array(openTimeSchema)
    .max(100)
    .refine(
      (list) =>
        list.every((a, i) =>
          list.every((b, j) => i === j || a.weekday !== b.weekday || a.kind !== b.kind || a.to <= b.from || b.to <= a.from)
        ),
      'Two open times of the same day overlap.'
    ),
  closedDays: z.array(daySchema).max(200).refine((list) => new Set(list).size === list.length, 'A closed day is there twice.'),
})
export type Hours = z.infer<typeof hoursSchema>

/* ---------- Bookings ---------- */

export const listBookingsSchema = z.object({ from: daySchema, to: daySchema }).refine(({ from, to }) => to >= from, {
  path: ['to'], message: 'The last day is before the first day.',
})
/** A booking as the partner sees it. The phone number of the customer is empty until it is confirmed. */
export const partnerBookingSchema = z.object({
  ...bookingSchema.shape,
  pet: petSchema.pick({
    id: true, name: true, species: true, breed: true, size: true, photo: true,
    sex: true, birthDate: true, weightGrams: true, coat: true, temperament: true, behaviourNote: true,
  }),
  /** City and pincode of a visit at home. The whole address comes with the confirmation. */
  area: z.string(),
  /** The owner allows reading the health records now. */
  canReadHealth: z.boolean(),
})
export type PartnerBookingDto = z.infer<typeof partnerBookingSchema>
/** Refused without the owner's consent. Every look is written to the audit log. */
export const petHealthSchema = z.array(healthRecordSchema)

export const declineSchema = z.object({ reason: text(300).min(3, 'Tell the owner why.') })

export const checkInSchema = z.object({
  isRightPet: z.literal(true, 'Check that this is the right pet.'),
  isVaccinationChecked: z.boolean(),
  weightGrams: z.number().int().min(1).max(2_000_000).nullable().default(null),
  /** Needed before grooming starts. */
  skinCheck: text(500).default(''),
  beforePhotos: z.array(photo).max(6).default([]),
})
export type CheckIn = z.infer<typeof checkInSchema>

export const refuseSchema = z.object({ reason: z.enum(refusalReasons), note: text(300).default('') })
/** The owner has to approve it before the work is done. */
export const addExtraSchema = z.object({
  name: text(80).min(2, 'Say what it is for.'), amountPaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000),
})

export const finishBookingSchema = z.object({
  visitNote: text(3000).default(''),
  /** Only a vet writes this. */
  prescription: text(3000).default(''),
  /** The three belong together, so none of them can be missing. */
  vaccine: z
    .object({ name: text(120).min(2, 'Enter the vaccine.'), vaccine: vaccineSchema, batch: text(60).min(1, 'Enter the batch.'), validUntil: daySchema })
    .nullable()
    .default(null),
  nextVisitOn: daySchema.nullable().default(null),
  afterPhotos: z.array(photo).max(6).default([]),
  /** For a service that was stopped halfway. */
  discountPaise: paiseSchema.default(0),
})
export type FinishBooking = z.infer<typeof finishBookingSchema>

/** The partner took the rest of the bill in cash. It must be exactly what is still to pay. */
export const cashSchema = z.object({ amountPaise: paiseSchema.min(1) })

/* ---------- Walks ---------- */

/** A walk nobody took yet. The full address and the phone number come after accepting. */
export const walkOfferSchema = z.object({
  id: z.uuid(),
  pets: walkSchema.shape.pets,
  minutes: walkSchema.shape.minutes,
  startsAt: z.iso.datetime(),
  area: z.string(),
  distanceKm: z.number(),
  handlingNote: z.string(),
  /** What the walker keeps after commission. */
  earnPaise: z.number().int(),
  searchUntil: z.iso.datetime(),
})
export type WalkOffer = z.infer<typeof walkOfferSchema>

export const walkCodeSchema = z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code.')
export const receivePetSchema = z.object({
  code: walkCodeSchema, photo, isLeashChecked: z.literal(true, 'Check the leash first.'),
})
/** Sent again after a bad network, each place is saved only once. */
export const walkPointsSchema = z.object({
  points: z.array(z.object({ location: locationSchema, at: z.iso.datetime() })).min(1).max(200),
})
export type WalkPoints = z.infer<typeof walkPointsSchema>
/** `id` is made by the phone, so an event that is sent twice is saved once. */
export const addWalkEventSchema = z.object({
  id: z.uuid(), kind: z.enum(walkEventKinds), note: text(300).default(''), at: z.iso.datetime(),
})
export const returnPetSchema = z.object({ code: walkCodeSchema, photo, note: text(500).default('') })

/* ---------- Home and money ---------- */

export const providerSummarySchema = z.object({
  waiting: z.number().int(),
  today: z.number().int(),
  petsHereNow: z.number().int(),
  walksToday: z.number().int(),
  /** Pets that stay for the night, and stays that wait for an answer. */
  staying: z.number().int(),
  staysWaiting: z.number().int(),
  /** Stays without today's update, which is due by now. */
  missingUpdates: z.number().int(),
})
export type ProviderSummary = z.infer<typeof providerSummarySchema>

export const payoutSchema = z.object({
  id: z.uuid(), amountPaise: z.number().int(), reference: z.string(), note: z.string(), createdAt: z.iso.datetime(),
})
export const earningsSchema = z.object({
  /** Bills of finished work, and visit fees that were kept. */
  soldPaise: z.number().int(),
  commissionPaise: z.number().int(),
  /** Money the partner already has from customers. */
  cashPaise: z.number().int(),
  paidPaise: z.number().int(),
  /** Sold less commission, cash and payouts. Below zero: the partner owes us commission on cash. */
  duePaise: z.number().int(),
  payouts: z.array(payoutSchema),
})
export type Earnings = z.infer<typeof earningsSchema>
