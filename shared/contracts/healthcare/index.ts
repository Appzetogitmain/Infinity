import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { dayExceptionsSchema, weekHoursSchema } from '../booking'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import { couponCodeSchema } from './coupons'

/**
 * Contracts for Healthcare & Medical (M06): find a doctor, clinic or hospital, and book an appointment, an online
 * consultation, care at home or a health check-up. Medical records, and what `medical.ts` holds, exist only while the
 * server has them switched on. Money is whole paise; percentages are bps: 1550 is 15.5%.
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

/** What this server offers now. The apps hide the rest, but show video and audio as coming soon. */
export const featuresSchema = z.object({
  /** The keys of the calling service are saved. */
  onlineConsultation: z.boolean(),
  /** Off until the compliance is signed off. */
  records: z.boolean(),
  /** Chat consultation. Its messages are medical data, so it has the same switch as the records. */
  chat: z.boolean(),
})
export type Features = z.infer<typeof featuresSchema>

/* ---------- Kinds of appointments ---------- */

/** The online modes that are a call of Agora. The rest is a chat in our own app. */
export const callModes = ['video', 'audio'] as const
export type CallMode = (typeof callModes)[number]
export const onlineModes = [...callModes, 'chat'] as const
export type OnlineMode = (typeof onlineModes)[number]
/** "clinic": the patient goes to the doctor. "home": somebody comes. "checkup": tests at the clinic. */
export const appointmentModes = ['clinic', ...onlineModes, 'home', 'checkup'] as const
export type AppointmentMode = (typeof appointmentModes)[number]
export const modeNames: Record<AppointmentMode, string> = {
  clinic: 'Visit at the clinic', video: 'Video consultation', audio: 'Audio consultation', chat: 'Chat consultation', home: 'Care at home', checkup: 'Health check-up',
}
export const isOnline = (mode: AppointmentMode): mode is OnlineMode => (onlineModes as readonly string[]).includes(mode)
export const isCall = (mode: AppointmentMode): mode is CallMode => mode === 'video' || mode === 'audio'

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
  /** The least a clinic owner can ask to be paid. */
  minWithdrawalPaise: paiseSchema.min(100, 'At least ₹1.').max(10_000_000, 'At most ₹1,00,000.').default(10_000),
})
export type HealthcareSettings = z.infer<typeof healthcareSettingsSchema>

/* ---------- The first page in the Customer app: an admin writes it ---------- */

export const services = ['doctors', 'online', 'home', 'checkup', 'clinic', 'hospital', 'ambulances', 'records'] as const
export type ServiceId = (typeof services)[number]
/** The parts of the page. The emergency numbers are not one of them: they always show, and nobody can switch them off. */
export const homeSections = ['services', 'banners', 'specialties', 'doctors', 'checkups', 'places', 'promises'] as const
export type HomeSection = (typeof homeSections)[number]

const firstServices: Record<ServiceId, [name: string, note: string]> = {
  doctors: ['Doctors', 'Book a visit'], online: ['Online', 'Talk to a doctor'], home: ['Home care', 'Nurse at home'], checkup: ['Check-ups', 'Full body tests'],
  clinic: ['Clinics', 'Near you'], hospital: ['Hospitals', 'Near you'], ambulances: ['Ambulances', 'Call one'], records: ['My records', 'Your reports'],
}
const firstSections: Record<HomeSection, string> = {
  services: 'Our services', banners: 'Banners', specialties: 'Find by specialty', doctors: 'Doctors near you', checkups: 'Health check-ups', places: 'Clinics and hospitals', promises: 'Why book here',
}
/** Off until an admin switches them on: the Doctors and Care tabs have them, and the first page stays short. */
const firstOff: readonly HomeSection[] = ['checkups', 'places', 'promises']
/** The order is the order in the app. What the saved list does not name, such as a specialty added later, comes at the end. */
const complete = <T extends z.ZodType<{ id: string }>>(item: T, all: () => z.infer<T>[]) =>
  z
    .array(item)
    .refine((list) => unique(list.map(({ id }) => id)), 'Something is in the list twice.')
    .transform((list) => [...list, ...all().filter(({ id }) => !list.some((one) => one.id === id))])
    .prefault([])

const pictured = { name: text(40).min(2, 'Enter the name.'), image: imageSchema.default(''), isShown: z.boolean().default(true) }
const serviceItem = z.object({ id: z.enum(services), ...pictured, /** Small, under the name. */ note: text(24).default('') })
const specialtyItem = z.object({ id: z.enum(specialties), ...pictured })
const sectionItem = z.object({ id: z.enum(homeSections), title: text(40).min(2, 'Enter the title.'), isShown: z.boolean().default(true) })
export const healthcareHomeSchema = z.object({
  title: text(30).min(2, 'Enter the title.').default('Healthcare'),
  /** The headline. */
  subtitle: text(80).default('Take care of your health.'),
  /** Next to the headline. Without one the app shows its own. */
  picture: imageSchema.default(''),
  /** Over the headline. Empty: the app greets by the time of the day. */
  greeting: text(30).default(''),
  /** A wide picture at the top of the page, in place of the round one. */
  banner: imageSchema.default(''),
  /** Off for a banner that has its own words in the picture. */
  bannerHasWords: z.boolean().default(true),
  searchHint: text(50).min(2, 'Enter the words in the search box.').default('Search doctors, clinics or services'),
  sections: complete(sectionItem, () => homeSections.map((id) => ({ id, title: firstSections[id], isShown: !firstOff.includes(id) }))),
  services: complete(serviceItem, () => services.map((id) => ({ id, name: firstServices[id][0], note: firstServices[id][1], image: '', isShown: true }))),
  specialties: complete(specialtyItem, () => specialties.map((id) => ({ id, name: specialtyNames[id], image: '', isShown: true }))),
  promises: z
    .array(z.object({ title: text(40).min(2, 'Enter the title.'), text: text(120).default('') }))
    .max(6, 'At most 6.')
    .default([
      { title: 'Registration checked', text: 'Every doctor here has a registration number that we checked.' },
      { title: 'Fee shown first', text: 'You see the fee before you book.' },
      { title: 'Private', text: 'We never ask about your illness when you book.' },
    ]),
})
export type HealthcareHome = z.infer<typeof healthcareHomeSchema>

export const healthcareBannerLinks = ['none', 'service', 'specialty', 'doctor', 'offer', 'place'] as const
export type HealthcareBannerLink = (typeof healthcareBannerLinks)[number]
/** A picture that an admin uploads, with words on it. Without a title it is shown as it is. */
export const healthcareBannerSchema = z
  .object({
    id: z.uuid(),
    image: imageSchema.refine((image) => image !== '', 'Upload the picture.'),
    badge: text(30).default(''),
    title: text(40).default(''),
    subtitle: text(60).default(''),
    buttonText: text(20).default(''),
    linkType: z.enum(healthcareBannerLinks).default('none'),
    /** A service, a specialty, or the id of what opens. */
    linkValue: z.string().max(40).default(''),
    isActive: z.boolean().default(true),
  })
  .refine(
    ({ linkType, linkValue }) => {
      if (linkType === 'none') return true
      if (linkType === 'service') return (services as readonly string[]).includes(linkValue)
      if (linkType === 'specialty') return (specialties as readonly string[]).includes(linkValue)
      return z.uuid().safeParse(linkValue).success
    },
    { path: ['linkValue'], message: 'Choose what the banner opens.' }
  )
export type HealthcareBanner = z.infer<typeof healthcareBannerSchema>
/** All banners in the order they are shown. */
export const healthcareBannersSchema = z.array(healthcareBannerSchema).max(10, 'At most 10 banners.').refine((list) => unique(list.map(({ id }) => id)), 'Each banner needs its own id.')
/** What the Customer app reads: the page, and the banners that are switched on. */
export const healthcareHomePageSchema = z.object({ home: healthcareHomeSchema, banners: healthcareBannersSchema })
export type HealthcareHomePage = z.infer<typeof healthcareHomePageSchema>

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
  /** The wide picture over the page of the doctor. An older app leaves it out, and then it stays as it is. */
  banner: imageSchema.optional(),
  specialties: z.array(z.enum(specialties)).min(1, 'Choose a specialty.').max(4).refine(unique, 'A specialty is in the list twice.'),
  qualification: text(120).min(2, 'Enter the qualification, such as MBBS, MD.'),
  /** Who registered this person, such as "Madhya Pradesh Medical Council". */
  council: text(120).min(3, 'Enter the council.'),
  registrationNumber: text(60).min(2, 'Enter the registration number.'),
  experienceYears: z.number().int().min(0).max(70),
  languages: z.array(text(30).min(2)).max(10).refine(unique, 'A language is in the list twice.').default([]),
  about: text(500).default(''),
  feePaise: paiseSchema.max(10_000_000, 'This fee is too high.'),
  /** Empty: the doctor gives no online consultations. */
  onlineModes: z.array(z.enum(onlineModes)).max(onlineModes.length).refine(unique, 'It is in the list twice.').default([]),
  onlineFeePaise: paiseSchema.max(10_000_000, 'This fee is too high.').default(0),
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
  /** Missing from an older server. */
  banner: z.string().default(''),
  specialties: z.array(z.enum(specialties)),
  qualification: z.string(),
  council: z.string(),
  registrationNumber: z.string(),
  experienceYears: z.number().int(),
  languages: z.array(z.string()),
  about: z.string(),
  feePaise: z.number().int(),
  onlineModes: z.array(z.enum(onlineModes)),
  onlineFeePaise: z.number().int(),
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
    /** Only doctors who also consult online. */
    online: z.stringbool().optional(),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), { path: ['latitude'], message: 'Send both latitude and longitude.' })
export type Browse = z.infer<typeof browseSchema>
export const placePageSchema = z.object({ place: placeSchema, doctors: z.array(doctorSchema) })

/* ---------- Care at home and check-up packages ---------- */

export const offerKinds = ['nurse', 'attendant', 'patient_care', 'physiotherapy', 'checkup'] as const
export type OfferKind = (typeof offerKinds)[number]
export const offerKindNames: Record<OfferKind, string> = {
  nurse: 'Nurse', attendant: 'Attendant', patient_care: 'Patient care', physiotherapy: 'Physiotherapy at home', checkup: 'Health check-up',
}
/** Clinical work, so a registered professional or laboratory answers for it. */
export const needsRegistration = (kind: OfferKind) => kind === 'nurse' || kind === 'physiotherapy' || kind === 'checkup'
export const offerModeOf = (kind: OfferKind) => (kind === 'checkup' ? ('checkup' as const) : ('home' as const))

export const offerInputSchema = z
  .object({
    kind: z.enum(offerKinds),
    name: text(100).min(3, 'Enter the name.'),
    about: text(1000).default(''),
    pricePaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000, 'This price is too high.'),
    /** One visit. A whole day of care is 720. */
    minutes: z.number().int().min(10, 'At least 10 minutes.').max(720, 'At most 12 hours.'),
    /** Kept free after a visit at home, for the way to the next one. */
    travelMinutes: z.number().int().min(0).max(180).default(0),
    /** How far somebody comes. Not used for a check-up. */
    radiusKm: z.number().int().min(1).max(50).default(10),
    /** How many can be served at the same time. */
    capacity: z.number().int().min(1, 'At least 1.').max(50),
    /** What a check-up contains. */
    tests: z.array(text(80).min(2)).max(100).refine(unique, 'A test is in the list twice.').default([]),
    /** Such as "Do not eat for 10 hours before". */
    preparation: text(500).default(''),
    council: text(120).default(''),
    registrationNumber: text(60).default(''),
    isActive: z.boolean().default(true),
  })
  .superRefine((offer, ctx) => {
    if (needsRegistration(offer.kind) && offer.council.length < 3) ctx.addIssue({ code: 'custom', path: ['council'], message: 'Enter who registered the professional or laboratory.' })
    if (needsRegistration(offer.kind) && offer.registrationNumber.length < 2) ctx.addIssue({ code: 'custom', path: ['registrationNumber'], message: 'Enter the registration number.' })
    if (offer.kind === 'checkup' && !offer.tests.length) ctx.addIssue({ code: 'custom', path: ['tests'], message: 'Enter the tests in this package.' })
  })
export type OfferInput = z.infer<typeof offerInputSchema>

const offerFields = {
  id: z.uuid(),
  kind: z.enum(offerKinds),
  name: z.string(),
  about: z.string(),
  pricePaise: z.number().int(),
  minutes: z.number().int(),
  radiusKm: z.number().int(),
  tests: z.array(z.string()),
  preparation: z.string(),
  council: z.string(),
  registrationNumber: z.string(),
  rating: z.number(),
  ratingCount: z.number().int(),
}
export const offerSchema = z.object({ ...offerFields, place: placeSchema })
export type OfferDto = z.infer<typeof offerSchema>
export const ownedOfferSchema = z.object({
  ...offerFields,
  placeId: z.uuid(),
  placeName: z.string(),
  travelMinutes: z.number().int(),
  capacity: z.number().int(),
  isActive: z.boolean(),
  status: z.enum(approvalStatuses),
  rejectionReason: z.string(),
})
export type OwnedOfferDto = z.infer<typeof ownedOfferSchema>

export const browseOffersSchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    mode: z.enum(['home', 'checkup']),
    kind: z.enum(offerKinds).optional(),
    search: text(60).optional(),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), { path: ['latitude'], message: 'Send both latitude and longitude.' })
export type BrowseOffers = z.infer<typeof browseOffersSchema>

/* ---------- Appointments ---------- */

export const slotsQuerySchema = z.object({ date: z.iso.date() })
export const slotListSchema = z.object({
  slots: z.array(z.object({ startAt: z.iso.datetime(), endAt: z.iso.datetime() })),
  /** Why there are none, in words for the customer. */
  emptyReason: z.string(),
})
export type SlotListDto = z.infer<typeof slotListSchema>

export const genders = ['female', 'male', 'other'] as const
export type Gender = (typeof genders)[number]
export const genderNames: Record<Gender, string> = { female: 'Female', male: 'Male', other: 'Other' }
/** Who the patient is to the person who books. */
export const bookedForKinds = ['self', 'child', 'parent', 'spouse', 'other'] as const
export type BookedFor = (typeof bookedForKinds)[number]
export const bookedForNames: Record<BookedFor, string> = { self: 'Myself', child: 'My child', parent: 'My parent', spouse: 'My husband or wife', other: 'Someone else' }

/** Who comes. Only what the desk needs: never ask for symptoms here, they belong in `medical.ts`. */
export const patientSchema = z.object({
  name: text(80).min(2, 'Enter the name of the patient.'),
  age: z.number().int().min(0).max(120, 'Enter a valid age.'),
  phone: phoneSchema,
  /** Null from an app that does not ask yet. */
  gender: z.enum(genders).nullable().default(null),
  bookedFor: z.enum(bookedForKinds).nullable().default(null),
})
export type Patient = z.infer<typeof patientSchema>
const bookFields = {
  startAt: z.iso.datetime(),
  payBy: z.enum(['online', 'clinic']),
  couponCode: couponCodeSchema,
  /** What the customer saw, after the coupon. A different fee now is refused. */
  expectedFeePaise: paiseSchema,
  patient: patientSchema,
  /** The patient was with this doctor before. */
  isFollowUp: z.boolean().default(false),
}
export const bookSchema = z.discriminatedUnion('mode', [
  z.object({ ...bookFields, mode: z.enum(['clinic', ...callModes]), doctorId: z.uuid() }),
  z.object({
    ...bookFields, mode: z.literal('chat'), doctorId: z.uuid(),
    /** The customer agrees that we keep the messages. */
    consent: z.literal('yes', 'Please agree first that we keep the messages of this chat.'),
  }),
  z.object({ ...bookFields, mode: z.literal('home'), offerId: z.uuid(), address: addressSchema }),
  z.object({ ...bookFields, mode: z.literal('checkup'), offerId: z.uuid() }),
])
export type Book = z.infer<typeof bookSchema>

export const healthcareStates = [
  'awaiting_payment', 'requested', 'confirmed', 'arrived', 'completed', 'declined', 'expired', 'cancelled', 'no_show',
] as const
export type HealthcareState = (typeof healthcareStates)[number]

export const appointmentSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(healthcareStates),
  mode: z.enum(appointmentModes),
  /** The doctor, or the care or package that was booked. */
  title: z.string(),
  /** Null for care at home and check-ups. */
  doctor: z.object({ id: z.uuid(), name: z.string(), photo: z.string(), qualification: z.string(), specialties: z.array(z.enum(specialties)) }).nullable(),
  offer: z.object({ id: z.uuid(), kind: z.enum(offerKinds), name: z.string(), tests: z.array(z.string()), preparation: z.string() }).nullable(),
  /** Where somebody comes, for care at home. */
  address: addressSchema.nullable(),
  /** When an online consultation, a call or a chat, can be joined. Null: there is none, or not now. */
  call: z.object({ from: z.iso.datetime(), until: z.iso.datetime(), isClinicIn: z.boolean() }).nullable(),
  place: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), addressLine: z.string(), location: locationSchema }),
  patient: z.object({
    name: z.string(), age: z.number().int(), phone: z.string(), gender: z.enum(genders).nullable().default(null), bookedFor: z.enum(bookedForKinds).nullable().default(null),
  }),
  isFollowUp: z.boolean().default(false),
  /** The patient says it at the desk. Only the customer gets it; empty for everybody else, and when there is none. */
  arrivalCode: z.string().default(''),
  hasArrivalCode: z.boolean().default(false),
  /** The clinic entered the right code. */
  isArrivalChecked: z.boolean().default(false),
  hasIntake: z.boolean().default(false),
  hasPrescription: z.boolean().default(false),
  /** Only for the clinic: other visits of this customer here, and how often they did not come to any clinic in a year. */
  customer: z.object({ visits: z.number().int(), missed: z.number().int() }).nullable().default(null),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  payBy: z.enum(['online', 'clinic']),
  /** What the customer pays, after the coupon. */
  feePaise: z.number().int(),
  couponCode: z.string().default(''),
  couponPaise: z.number().int().default(0),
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
  /** `code`: what the patient said. Left out when they have none. */
  z.object({ to: z.literal('arrived'), code: z.string().regex(/^\d{4}$/, 'Enter the 4 digits.').optional() }),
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

/* ---------- Online consultation ---------- */

/** What an app needs to join the call. The token opens only this call, and only for a short time. */
export const callSchema = z.object({
  appId: z.string(),
  channel: z.string(),
  uid: z.number().int(),
  token: z.string(),
  mode: z.enum(callModes),
  /** The call ends by itself at this time. */
  until: z.iso.datetime(),
})
export type CallDto = z.infer<typeof callSchema>

export const chatInputSchema = z.object({
  /** Made by the app. The same message sent again after a lost connection is kept once. */
  id: z.uuid(),
  text: text(2000).min(1, 'Write a message.'),
})
export type ChatInput = z.infer<typeof chatInputSchema>
export const chatSchema = z.object({
  messages: z.array(z.object({ id: z.uuid(), isMine: z.boolean(), text: z.string(), at: z.iso.datetime() })),
  /** False before the time of the consultation and after it. */
  canWrite: z.boolean(),
})
export type ChatDto = z.infer<typeof chatSchema>

/* ---------- Ambulances: only a phone number, so help never waits for the app ---------- */

export const ambulanceKinds = ['basic', 'advanced', 'newborn', 'transport'] as const
export type AmbulanceKind = (typeof ambulanceKinds)[number]
export const ambulanceKindNames: Record<AmbulanceKind, string> = {
  basic: 'Basic ambulance with oxygen', advanced: 'ICU ambulance', newborn: 'Ambulance for newborns', transport: 'Patient transport, not for emergencies',
}
export const ambulanceInputSchema = z.object({
  kind: z.enum(ambulanceKinds),
  /** Answered by a person who sends the ambulance. */
  phone: phoneSchema,
  /** Of the vehicle. An admin checks it. */
  registrationNumber: text(30).min(4, 'Enter the registration number of the vehicle.'),
  /** Off: only during the opening hours of the clinic or hospital. */
  isDayAndNight: z.boolean(),
  radiusKm: z.number().int().min(1).max(100),
  /** Such as "₹1,500 inside the city". */
  fareNote: text(200).default(''),
  isActive: z.boolean().default(true),
})
export type AmbulanceInput = z.infer<typeof ambulanceInputSchema>
export const ambulanceSchema = z.object({
  id: z.uuid(),
  kind: z.enum(ambulanceKinds),
  phone: z.string(),
  isDayAndNight: z.boolean(),
  isOpenNow: z.boolean(),
  fareNote: z.string(),
  placeName: z.string(),
  area: z.string(),
  distanceKm: z.number().nullable(),
})
export type AmbulanceDto = z.infer<typeof ambulanceSchema>
export const ownedAmbulanceSchema = ambulanceInputSchema.extend({
  id: z.uuid(),
  placeName: z.string(),
  status: z.enum(approvalStatuses),
  rejectionReason: z.string(),
})
export type OwnedAmbulanceDto = z.infer<typeof ownedAmbulanceSchema>
export const nearSchema = z
  .object({ latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional() })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), { path: ['latitude'], message: 'Send both latitude and longitude.' })
export type Near = z.infer<typeof nearSchema>

/* ---------- Medical records: only while the server has them switched on ---------- */

export const recordKinds = ['prescription', 'report', 'scan', 'vaccination', 'other'] as const
export type RecordKind = (typeof recordKinds)[number]
export const recordKindNames: Record<RecordKind, string> = {
  prescription: 'Prescription', report: 'Test report', scan: 'Scan or X-ray', vaccination: 'Vaccination', other: 'Other',
}
/** Sent as form fields beside the file. */
export const recordInputSchema = z.object({
  title: text(100).min(2, 'Enter a name for this record.'),
  kind: z.enum(recordKinds),
  patientName: text(80).min(2, 'Enter the name of the patient.'),
  /** The customer agrees that we keep it. Without this nothing is saved. */
  consent: z.literal('yes', 'Please agree first that we keep this record.'),
})
export type RecordInput = z.infer<typeof recordInputSchema>
export const recordSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  kind: z.enum(recordKinds),
  patientName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  createdAt: z.iso.datetime(),
})
export type RecordDto = z.infer<typeof recordSchema>
export const ownRecordSchema = recordSchema.extend({
  /** Clinics that can read it now. */
  shares: z.array(z.object({ appointmentId: z.uuid(), number: z.string(), placeName: z.string(), until: z.iso.datetime() })),
})
export type OwnRecordDto = z.infer<typeof ownRecordSchema>
export const shareRecordSchema = z.object({ appointmentId: z.uuid() })
/** Works for two minutes without a login, so the phone can open the file in its own viewer. */
export const recordLinkSchema = z.object({ path: z.string() })
export const recordLogSchema = z.array(z.object({ action: z.enum(['add', 'share', 'unshare', 'open']), by: z.string(), /** The clinic it was shared with. */ place: z.string(), at: z.iso.datetime() }))
