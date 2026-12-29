import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { dayExceptionsSchema, weekHoursSchema } from '../booking'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'

/**
 * Contracts for Healthcare & Medical (M06), first release: find a doctor, clinic or hospital and book an appointment.
 * No symptoms, prescriptions or records are asked or kept. Money is whole paise; percentages are bps: 1550 is 15.5%.
 */
const bps = z.number().int().min(0).max(10_000)
const text = (max: number) => z.string().trim().max(max)
const unique = (list: string[]) => new Set(list).size === list.length

export const approvalStatuses = ['pending', 'approved', 'rejected'] as const
export type ApprovalStatus = (typeof approvalStatuses)[number]

export const specialties = [
  'general', 'child', 'women', 'dental', 'eye', 'skin', 'heart', 'bones', 'ent', 'mental', 'brain', 'stomach', 'physiotherapy', 'elderly',
] as const
export type Specialty = (typeof specialties)[number]
export const specialtyNames: Record<Specialty, string> = {
  general: 'General physician', child: 'Child specialist', women: "Women's health", dental: 'Dentist', eye: 'Eye specialist', skin: 'Skin specialist',
  heart: 'Heart specialist', bones: 'Bones and joints', ent: 'Ear, nose and throat', mental: 'Mental wellness', brain: 'Brain and nerves',
  stomach: 'Stomach specialist', physiotherapy: 'Physiotherapist', elderly: 'Elderly care',
}

/** In the app itself, so they also show without internet. 112 is for every emergency in India, 108 for an ambulance. */
export const emergencyNumbers = [
  { number: '112', name: 'Emergency' },
  { number: '108', name: 'Ambulance' },
] as const

/* ---------- Settings of the admin ---------- */

export const healthcareSettingsSchema = z.object({
  /** Our part of the fee of a completed appointment. 0 until an admin sets it. */
  commissionBps: bps.default(0),
  freeCancelHours: z.number().int().min(0).max(72).default(2),
  /** The part of an online payment that is kept when the customer cancels late or does not come. */
  lateFeeBps: bps.default(0),
  payWithinMinutes: z.number().int().min(3).max(60).default(10),
  /** Only opening hours count. */
  answerWithinMinutes: z.number().int().min(5).max(1440).default(60),
  maxDaysAhead: z.number().int().min(1).max(180).default(30),
})
export type HealthcareSettings = z.infer<typeof healthcareSettingsSchema>

/* ---------- Clinics and hospitals ---------- */

export const placeKinds = ['clinic', 'hospital'] as const
export type PlaceKind = (typeof placeKinds)[number]

const placeOperations = {
  about: text(500),
  photos: z.array(imageSchema.refine((image) => image !== '', 'Add a photo.')).max(10),
  hours: weekHoursSchema.refine((week) => Object.values(week).some((day) => day?.length), 'Enter the opening hours.'),
  exceptions: dayExceptionsSchema,
  /** Off: the clinic answers every booking itself. */
  autoConfirm: z.boolean(),
}
export const placeInputSchema = z.object({
  kind: z.enum(placeKinds),
  name: text(120).min(2, 'Enter the name.'),
  phone: phoneSchema,
  addressLine: text(200).min(3, 'Enter the address.'),
  area: text(100).default(''),
  city: text(80).min(2, 'Enter the city.'),
  state: text(80).min(2, 'Enter the state.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  location: locationSchema,
  /** Of the clinic or hospital itself. An admin checks it. */
  registrationNumber: text(60).min(2, 'Enter the registration number.'),
  about: placeOperations.about.default(''),
  photos: placeOperations.photos.default([]),
  hours: placeOperations.hours,
})
export type PlaceInput = z.infer<typeof placeInputSchema>
export const placeUpdateSchema = z.object({ ...placeOperations, isTakingBookings: z.boolean() }).partial().strict()
export type PlaceUpdate = z.infer<typeof placeUpdateSchema>

export const placeSchema = z.object({
  id: z.uuid(),
  kind: z.enum(placeKinds),
  name: z.string(),
  about: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  area: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  location: locationSchema,
  photos: z.array(z.string()),
  hours: weekHoursSchema,
  isTakingBookings: z.boolean(),
  /** Of its approved doctors. */
  specialties: z.array(z.enum(specialties)),
  distanceKm: z.number().nullable(),
})
export type PlaceDto = z.infer<typeof placeSchema>
export const ownedPlaceSchema = placeSchema.extend({
  registrationNumber: z.string(),
  exceptions: dayExceptionsSchema,
  autoConfirm: z.boolean(),
  isActive: z.boolean(),
  status: z.enum(approvalStatuses),
  rejectionReason: z.string(),
  createdAt: z.iso.datetime(),
})
export type OwnedPlaceDto = z.infer<typeof ownedPlaceSchema>

/* ---------- Doctors ---------- */

export const doctorInputSchema = z.object({
  name: text(80).min(2, 'Enter the name.'),
  photo: imageSchema.default(''),
  specialties: z.array(z.enum(specialties)).min(1, 'Choose a specialty.').max(4).refine(unique, 'A specialty is in the list twice.'),
  qualification: text(120).min(2, 'Enter the qualification, such as MBBS, MD.'),
  /** Who registered this person, such as "Madhya Pradesh Medical Council". */
  council: text(120).min(3, 'Enter the council.'),
  registrationNumber: text(60).min(2, 'Enter the registration number.'),
  experienceYears: z.number().int().min(0).max(70),
  languages: z.array(text(30).min(2)).max(10).refine(unique, 'A language is in the list twice.').default([]),
  about: text(500).default(''),
  feePaise: paiseSchema.max(10_000_000, 'This fee is too high.'),
  /** How long one appointment takes. */
  minutes: z.number().int().min(5, 'At least 5 minutes.').max(180),
  /** Null: the opening hours of the clinic. */
  hours: weekHoursSchema.nullable().default(null),
  exceptions: dayExceptionsSchema.default([]),
  isActive: z.boolean().default(true),
})
export type DoctorInput = z.infer<typeof doctorInputSchema>

const doctorFields = {
  id: z.uuid(),
  name: z.string(),
  photo: z.string(),
  specialties: z.array(z.enum(specialties)),
  qualification: z.string(),
  council: z.string(),
  registrationNumber: z.string(),
  experienceYears: z.number().int(),
  languages: z.array(z.string()),
  about: z.string(),
  feePaise: z.number().int(),
  minutes: z.number().int(),
  /** One decimal. 0: not rated yet. */
  rating: z.number(),
  ratingCount: z.number().int(),
}
export const doctorSchema = z.object({ ...doctorFields, place: placeSchema })
export type DoctorDto = z.infer<typeof doctorSchema>
export const ownedDoctorSchema = z.object({
  ...doctorFields,
  placeId: z.uuid(),
  placeName: z.string(),
  hours: weekHoursSchema.nullable(),
  exceptions: dayExceptionsSchema,
  isActive: z.boolean(),
  status: z.enum(approvalStatuses),
  rejectionReason: z.string(),
})
export type OwnedDoctorDto = z.infer<typeof ownedDoctorSchema>

export const browseSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().min(1).max(50).default(15),
    search: text(60).optional(),
    specialty: z.enum(specialties).optional(),
    kind: z.enum(placeKinds).optional(),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), { path: ['latitude'], message: 'Send both latitude and longitude.' })
export type Browse = z.infer<typeof browseSchema>
export const placePageSchema = z.object({ place: placeSchema, doctors: z.array(doctorSchema) })

/* ---------- Appointments ---------- */

export const slotsQuerySchema = z.object({ date: z.iso.date() })
export const slotListSchema = z.object({
  slots: z.array(z.object({ startAt: z.iso.datetime(), endAt: z.iso.datetime() })),
  /** Why there are none, in words for the customer. */
  emptyReason: z.string(),
})
export type SlotListDto = z.infer<typeof slotListSchema>

/** Who comes. Only what the desk needs: never ask for symptoms here. */
export const patientSchema = z.object({
  name: text(80).min(2, 'Enter the name of the patient.'),
  age: z.number().int().min(0).max(120, 'Enter a valid age.'),
  phone: phoneSchema,
})
export const bookSchema = z.object({
  doctorId: z.uuid(),
  startAt: z.iso.datetime(),
  payBy: z.enum(['online', 'clinic']),
  /** What the customer saw. A different fee now is refused. */
  expectedFeePaise: paiseSchema,
  patient: patientSchema,
})
export type Book = z.infer<typeof bookSchema>

export const healthcareStates = [
  'awaiting_payment', 'requested', 'confirmed', 'arrived', 'completed', 'declined', 'expired', 'cancelled', 'no_show',
] as const
export type HealthcareState = (typeof healthcareStates)[number]

export const appointmentSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(healthcareStates),
  doctor: z.object({ id: z.uuid(), name: z.string(), photo: z.string(), qualification: z.string(), specialties: z.array(z.enum(specialties)) }),
  place: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), addressLine: z.string(), location: locationSchema }),
  patient: z.object({ name: z.string(), age: z.number().int(), phone: z.string() }),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  payBy: z.enum(['online', 'clinic']),
  feePaise: z.number().int(),
  paidPaise: z.number().int(),
  duePaise: z.number().int(),
  refundPaise: z.number().int(),
  /** Kept if the customer cancels now. Null: it can no longer be cancelled. */
  cancelFeePaise: z.number().int().nullable(),
  freeCancelHours: z.number().int(),
  /** Until when somebody must pay or answer. */
  answerBy: z.iso.datetime().nullable(),
  reason: z.string(),
  isReviewed: z.boolean(),
  createdAt: z.iso.datetime(),
})
export type AppointmentDto = z.infer<typeof appointmentSchema>

export const listAppointmentsSchema = z.object({
  status: z.enum(healthcareStates).optional(),
  date: z.iso.date().optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type ListAppointments = z.infer<typeof listAppointmentsSchema>

export const cancelSchema = z.object({ reason: text(300).default('') })
export const partnerStepSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('confirmed') }),
  z.object({ to: z.literal('arrived') }),
  /** `paidBy`: how the rest was paid at the clinic, when there is a rest. */
  z.object({ to: z.literal('completed'), paidBy: z.enum(['cash', 'upi', 'card']).nullable().default(null) }),
  z.object({ to: z.literal('no_show') }),
  z.object({ to: z.literal('declined'), reason: text(300).min(3, 'Enter a reason.') }),
  z.object({ to: z.literal('cancelled'), reason: text(300).min(3, 'Enter a reason.') }),
])
export type PartnerStep = z.infer<typeof partnerStepSchema>

export const reviewInputSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(1000).default('') })
export type ReviewInput = z.infer<typeof reviewInputSchema>
export const reviewSchema = z.object({ id: z.uuid(), customerName: z.string(), rating: z.number().int(), comment: z.string(), createdAt: z.iso.datetime() })
export type ReviewDto = z.infer<typeof reviewSchema>

export const balanceSchema = z.object({ balancePaise: z.number().int() })
