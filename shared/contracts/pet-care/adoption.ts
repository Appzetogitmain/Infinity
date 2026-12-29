import { z } from 'zod'
import { addressSchema } from '../addresses'
import { FILE_PREFIX, imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { coats, daySchema, sizes, species, temperaments, vaccineSchema } from './index'

/** Contracts for adoption (M08-F10). An application is not an order: no money is involved. A listing has no price. */

export const adoptionSettings = z.object({
  /** The shelter gives the first answer within this time. After it our team is told. */
  answerDays: z.number().int().min(1).max(30).default(3),
  /** The agreement is signed within this time after the approval. */
  signDays: z.number().int().min(1).max(60).default(7),
  minAge: z.number().int().min(18).max(30).default(18),
})
export const adoptionSettingFields: SettingField<keyof z.infer<typeof adoptionSettings>>[] = [
  { key: 'answerDays', label: 'First answer of the shelter (days)', kind: 'count', min: 1, max: 30 },
  { key: 'signDays', label: 'Time to sign the agreement (days)', kind: 'count', min: 1, max: 60 },
  { key: 'minAge', label: 'Youngest age to adopt', kind: 'count', min: 18, max: 30 },
]

const text = (max: number) => z.string().trim().max(max)
const at = z.iso.datetime()
/** Only a photo that was sent to us: the check for the same photo reads the file. */
const photo = imageSchema.refine((image) => image.startsWith(`${FILE_PREFIX}pet-care/`), 'Add the photo again.')
const once = (list: readonly string[]) => new Set(list).size === list.length

/* ---------- The animal ---------- */

/** Turtles and tortoises of India are protected, so they are not among them. */
export const adoptionSpecies = species.filter((one) => one !== 'turtle')
export const yesNo = ['yes', 'no', 'unknown'] as const
export type YesNo = (typeof yesNo)[number]
const honest = z.enum(yesNo)

export const adoptionVaccinationSchema = z
  .object({ title: text(120).min(2, 'Enter the vaccine.'), vaccine: vaccineSchema, happenedOn: daySchema, validUntil: daySchema })
  .refine((v) => v.validUntil >= v.happenedOn, { path: ['validUntil'], message: 'This is before the day it was given.' })
export type AdoptionVaccination = z.infer<typeof adoptionVaccinationSchema>

/** What a shelter writes about one animal. Everything in it is looked at by our team before customers see it. */
export const adoptionAnimalInputSchema = z
  .object({
    name: text(60).min(1, 'Enter the name.'),
    species: z.enum(species, 'Choose the animal.').refine((one) => one !== 'turtle', 'Turtles and tortoises are protected wild animals. They cannot be listed.'),
    breed: text(60).default(''),
    sex: z.enum(['male', 'female', 'unknown']).default('unknown'),
    /** About when it was born, such as "2024-03". */
    birthMonth: z.string().regex(/^(19[89]\d|20\d\d)-(0[1-9]|1[0-2])$/, 'Enter the month and year, about right is fine.'),
    size: z.enum(sizes, 'Choose the size.'),
    /** Grooming is priced by it. Missing in what was written before it was asked. */
    coat: z.enum(coats).optional(),
    photos: z.array(photo).min(1, 'Add at least one photo.').max(8, 'At most 8 photos.').refine(once, 'A photo is there twice.'),

    vaccinated: honest,
    vaccinations: z.array(adoptionVaccinationSchema).max(10, 'At most 10 vaccinations.').default([]),
    neutered: honest,
    illnesses: text(500).default(''),
    specialNeeds: text(500).default(''),

    temperament: z.enum(temperaments, 'Choose the temper.'),
    behaviourNote: text(500).default(''),
    goodWithChildren: honest,
    goodWithDogs: honest,
    goodWithCats: honest,

    /** What the new home must have. */
    flatIsFine: z.boolean(),
    needsGarden: z.boolean().default(false),
    noSmallChildren: z.boolean().default(false),
    needsExperience: z.boolean().default(false),
    homeNote: text(500).default(''),

    story: text(2000).min(20, 'Tell the story of the animal in a few sentences.'),
    /** How an adoption goes at this shelter. */
    process: text(1000).min(10, 'Tell how an adoption goes at your shelter.'),
    /** Where the animal is, when not at the shelter. */
    area: text(100).default(''),

    /** Not a price. It is only possible with an explanation, and an admin approves it with the listing. */
    feePaise: paiseSchema.max(1_000_000, 'At most ₹10,000.').default(0),
    feeWhy: text(300).default(''),
  })
  .superRefine((v, context) => {
    const wrong = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    if (['bird', 'other'].includes(v.species) && !v.breed) wrong('breed', 'Write which animal it is.')
    if (v.vaccinations.length && v.vaccinated !== 'yes') wrong('vaccinated', 'You wrote down a vaccination, so choose yes.')
    if (v.needsGarden && v.flatIsFine) wrong('flatIsFine', 'An animal that needs a garden cannot live in a flat.')
    if (v.feePaise > 0 && v.feeWhy.length < 10) wrong('feeWhy', 'Explain what the fee is for.')
    if (!v.feePaise && v.feeWhy) wrong('feePaise', 'Enter the fee, or remove the explanation.')
  })
export type AdoptionAnimalInput = z.infer<typeof adoptionAnimalInputSchema>
export const adoptionAnimalSchema = z.object(adoptionAnimalInputSchema.shape)
export type AdoptionAnimal = z.infer<typeof adoptionAnimalSchema>

/** "removed": our team took it away. "draft": customers never saw it, or it came back to the shelter. */
export const listingStates = ['draft', 'open', 'closed', 'adopted', 'removed'] as const
export type ListingState = (typeof listingStates)[number]
export const versionStates = ['draft', 'review', 'refused', 'approved', 'replaced'] as const
export type VersionState = (typeof versionStates)[number]

/* ---------- The application ---------- */

export const applicationStates = ['submitted', 'screening', 'meeting', 'approved', 'adopted', 'rejected', 'withdrawn'] as const
export type ApplicationState = (typeof applicationStates)[number]
export const openApplicationStates = ['submitted', 'screening', 'meeting', 'approved'] as const satisfies readonly ApplicationState[]

const count = (max: number) => z.number('Enter a number.').int('Enter a whole number.').min(0).max(max)
export const adoptionHomeSchema = z
  .object({
    type: z.enum(['flat', 'house'], 'Choose your home.'),
    owned: z.enum(['own', 'rented'], 'Choose one.'),
    /** Null for a home of their own. */
    landlordAllows: z.boolean().nullable().default(null),
    hasGarden: z.boolean(),
    people: count(30).min(1, 'Enter how many people live there.'),
    childrenAges: z.array(count(17)).max(10).default([]),
    otherPets: text(300).default(''),
    hoursAlone: count(24),
    experience: text(1000).default(''),
  })
  .refine((v) => v.owned === 'own' || v.landlordAllows !== null, { path: ['landlordAllows'], message: 'Tell if your landlord allows an animal.' })
export type AdoptionHome = z.infer<typeof adoptionHomeSchema>

export const applyToAdoptSchema = z.object({
  fullName: text(80).min(3, 'Enter your full name.'),
  /** The server checks the age. The shelter sees the age, not the day. */
  birthDate: daySchema,
  isAdult: z.literal(true, 'Only an adult can adopt.'),
  /** The shelter reads the answers, later the phone number and the address. */
  maySend: z.literal(true, 'The shelter needs your answers to decide.'),
  home: adoptionHomeSchema,
  why: text(1000).min(10, 'Tell the shelter why.'),
  photos: z.array(photo).max(6, 'At most 6 photos.').refine(once, 'A photo is there twice.').default([]),
  address: addressSchema,
})
export type ApplyToAdopt = z.infer<typeof applyToAdoptSchema>

export const ageGroups = ['baby', 'young', 'adult', 'senior'] as const
export type AgeGroup = (typeof ageGroups)[number]
const flag = z.enum(['true', 'false']).default('false').transform((value) => value === 'true')
export const ADOPTION_PAGE = 20
export const browseAdoptionSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  maxKm: z.coerce.number().min(1).max(500).optional(),
  species: z.enum(species).optional(),
  age: z.enum(ageGroups).optional(),
  home: z.enum(['flat', 'house']).optional(),
  children: flag,
  dogs: flag,
  cats: flag,
  search: text(60).default(''),
  page: z.coerce.number().int().min(1).max(100).default(1),
})
export type BrowseAdoption = z.infer<typeof browseAdoptionSchema>

const shelter = z.object({ id: z.uuid(), name: z.string(), area: z.string(), city: z.string(), image: z.string() })
/** An animal as customers see it: always the version our team approved. */
export const adoptionListingSchema = z.object({
  id: z.uuid(),
  animal: adoptionAnimalSchema,
  shelter,
  distanceKm: z.number().nullable(),
  /** The shelter has someone in mind, so nobody can apply now. */
  isReserved: z.boolean(),
  canApply: z.boolean(),
  /** The open application of who asks. */
  myApplicationId: z.uuid().nullable(),
  minAge: z.number().int(),
  answerDays: z.number().int(),
})
export type AdoptionListingDto = z.infer<typeof adoptionListingSchema>
export const adoptionPageSchema = z.object({ listings: z.array(adoptionListingSchema), total: z.number().int(), page: z.number().int() })
export type AdoptionPage = z.infer<typeof adoptionPageSchema>

export const reportReasons = ['money', 'wrong_animal', 'bad_treatment', 'other'] as const
export type ReportReason = (typeof reportReasons)[number]
export const reportListingSchema = z
  .object({ reason: z.enum(reportReasons, 'Choose what is wrong.'), note: text(500).default('') })
  .refine((v) => v.reason !== 'other' || v.note.length >= 3, { path: ['note'], message: 'Tell us what is wrong.' })
export type ReportListing = z.infer<typeof reportListingSchema>

export const MAX_QUESTIONS = 20
const eventSchema = z.object({
  actor: z.enum(['customer', 'partner', 'admin', 'system']), from: z.string(), to: z.string(), note: z.string(), at,
})
export type AdoptionEvent = z.infer<typeof eventSchema>
export const followUpSchema = z.object({
  id: z.uuid(), months: z.number().int(), dueOn: daySchema, photos: z.array(z.string()), note: z.string(), sentAt: at.nullable(), answer: z.string(), answeredAt: at.nullable(),
  /** It can be sent now. */
  isDue: z.boolean(),
  /** 14 days late and still not there. */
  isLate: z.boolean(),
})
export type FollowUpDto = z.infer<typeof followUpSchema>

/** One application, for the applicant and the shelter. What the reader may not see yet is null or empty. */
export const applicationSchema = z.object({
  id: z.uuid(),
  status: z.enum(applicationStates),
  listingId: z.uuid(),
  animal: adoptionAnimalSchema.pick({ name: true, species: true, breed: true, sex: true, birthMonth: true, size: true, photos: true, noSmallChildren: true, needsGarden: true, needsExperience: true }),
  /** The phone is there once the shelter has answered. */
  shelter: z.object({ ...shelter.shape, phone: z.string(), addressLine: z.string() }),
  applicant: z.object({
    fullName: z.string(), age: z.number().int(),
    /** For the shelter only from "screening" on. */
    phone: z.string(),
    city: z.string(),
    /** For the shelter only from "meeting" on. */
    address: addressSchema.nullable(),
  }),
  /** For the shelter these two, the photos and the answers are gone after a rejection or a withdrawal. */
  home: adoptionHomeSchema.nullable(),
  why: z.string(),
  photos: z.array(z.string()),
  answerBy: at,
  /** The shelter did not answer in time. Our team knows it. */
  isAnswerLate: z.boolean(),
  questions: z.array(z.object({ id: z.uuid(), question: z.string(), answer: z.string(), askedAt: at, answeredAt: at.nullable() })),
  meeting: z.object({
    kind: z.enum(['visit', 'home_check']), at, place: z.string(), note: z.string(), answer: z.enum(['waiting', 'confirmed', 'other_time']), wish: z.string(),
  }).nullable(),
  agreement: z.object({ text: z.string(), signBy: at, signedName: z.string(), signedAt: at.nullable() }).nullable(),
  /** Only the applicant gets it, after signing. The shelter enters it when the animal goes home. */
  code: z.string().nullable(),
  adoptedAt: at.nullable(),
  /** The new pet, only for its owner. */
  petId: z.uuid().nullable(),
  followUps: z.array(followUpSchema),
  /** The adoption did not work out. */
  comeback: z.object({ reason: z.string(), askedAt: at, day: at.nullable(), note: z.string(), returnedAt: at.nullable() }).nullable(),
  /** Why it was rejected or withdrawn. */
  endReason: z.string(),
  canWithdraw: z.boolean(),
  events: z.array(eventSchema),
  createdAt: at,
})
export type ApplicationDto = z.infer<typeof applicationSchema>

export const withdrawSchema = z.object({ reason: text(300).default('') })
export const answerQuestionSchema = z.object({ answer: text(1000).min(1, 'Write your answer.') })
export const answerMeetingSchema = z
  .object({ answer: z.enum(['confirmed', 'other_time']), wish: text(300).default('') })
  .refine((v) => v.answer === 'confirmed' || v.wish.length >= 3, { path: ['wish'], message: 'Tell which days and times are possible.' })
export type AnswerMeeting = z.infer<typeof answerMeetingSchema>
export const signAgreementSchema = z.object({ name: text(80).min(3, 'Type your full name.'), isAgreed: z.literal(true, 'Tick that you agree.') })
export type SignAgreement = z.infer<typeof signAgreementSchema>
export const sendFollowUpSchema = z.object({
  photos: z.array(photo).min(1, 'Add a photo.').max(6, 'At most 6 photos.').refine(once, 'A photo is there twice.'), note: text(1000).min(3, 'Write how it is going.'),
})
export type SendFollowUp = z.infer<typeof sendFollowUpSchema>
export const askReturnSchema = z.object({ reason: text(500).min(3, 'Tell the shelter what happened.') })

/* ---------- The shelter ---------- */

const listingEvents = z.array(eventSchema)
export const ownedListingSchema = z.object({
  id: z.uuid(),
  status: z.enum(listingStates),
  /** The shelter's own switch. */
  isReserved: z.boolean(),
  /** Someone is approved, so nobody else can be. */
  hasApproved: z.boolean(),
  /** Hidden from customers until our team has looked at reports. */
  isHidden: z.boolean(),
  removeReason: z.string(),
  /** What customers see, or saw last. */
  live: adoptionAnimalSchema.nullable(),
  /** A version that waits, was refused, or is not sent yet. */
  next: z.object({ state: z.enum(versionStates), animal: adoptionAnimalSchema, reason: z.string(), sentAt: at }).nullable(),
  /** Applications that go on, and those without a first answer. */
  open: z.number().int(),
  waiting: z.number().int(),
  events: listingEvents,
  createdAt: at,
})
export type OwnedListingDto = z.infer<typeof ownedListingSchema>

export const listingSwitchSchema = z.object({ to: z.enum(['open', 'reserved', 'closed']) })
export const listApplicationsSchema = z.object({ listingId: z.uuid().optional() })
export const rejectApplicationSchema = z.object({ reason: text(500).min(10, 'Give a kind reason in a full sentence.') })
export const askQuestionSchema = z.object({ question: text(500).min(3, 'Write your question.') })
export const planMeetingSchema = z.object({
  kind: z.enum(['visit', 'home_check'], 'Choose one.'), at, place: text(200).min(3, 'Enter the place.'), note: text(500).default(''),
})
export type PlanMeeting = z.infer<typeof planMeetingSchema>
/** The shelter's own words. Our fixed points are added to them. */
export const approveApplicationSchema = z.object({ agreement: text(4000).min(20, 'Write what you agree on.') })
export const handOverSchema = z.object({ code: z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code.') })
export const answerFollowUpSchema = z.object({ answer: text(1000).min(2, 'Write an answer.') })
export const planReturnSchema = z.object({ day: at, note: text(300).default('') })
export type PlanReturn = z.infer<typeof planReturnSchema>
export const recordReturnSchema = z.object({ note: text(500).default('') })

/* ---------- Our team ---------- */

/** What the check of a listing finds by itself. An admin decides what it means. */
export const markKinds = ['price', 'sale', 'wild', 'photo', 'fee'] as const
export type MarkKind = (typeof markKinds)[number]
export const listingMarkSchema = z.object({
  kind: z.enum(markKinds),
  /** The words, or the animal and shelter that have the same photo. */
  found: z.string(),
})
export type ListingMark = z.infer<typeof listingMarkSchema>

export const adminListingSchema = z.object({
  ...ownedListingSchema.shape,
  shelter: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), city: z.string() }),
  /** The version that waits. It goes back with the answer, so an answer to an older one is refused. */
  nextId: z.uuid().nullable(),
  marks: z.array(listingMarkSchema),
  openReports: z.number().int(),
})
export type AdminListingDto = z.infer<typeof adminListingSchema>
export const adminListingsQuerySchema = z.object({ status: z.enum(listingStates).optional() })

const reason = text(300).min(3, 'Write the reason.')
export const decideListingSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve'), versionId: z.uuid(), sentAt: at }),
  z.object({ decision: z.literal('refuse'), versionId: z.uuid(), sentAt: at, reason }),
])
export type DecideListing = z.infer<typeof decideListingSchema>

/** Without the answers of the applicant: they are between them and the shelter. */
export const adminApplicationSchema = z.object({
  id: z.uuid(), status: z.enum(applicationStates), animal: z.string(), listingId: z.uuid(), applicantName: z.string(),
  shelter: z.object({ name: z.string(), phone: z.string() }),
  isAnswerLate: z.boolean(), signedAt: at.nullable(), adoptedAt: at.nullable(), returnAskedAt: at.nullable(), returnedAt: at.nullable(),
  /** It waits too long for the shelter. */
  isStuck: z.boolean(),
  events: listingEvents, createdAt: at,
})
export type AdminApplicationDto = z.infer<typeof adminApplicationSchema>
export const adminApplicationsQuerySchema = z.object({ status: z.enum(applicationStates).optional() })
export const endApplicationSchema = z.object({ reason })

export const listingReportSchema = z.object({
  listingId: z.uuid(), animal: z.string(), photo: z.string(), status: z.enum(listingStates), isHidden: z.boolean(), shelter: z.object({ name: z.string(), phone: z.string() }),
  reports: z.array(z.object({ id: z.uuid(), reason: z.enum(reportReasons), note: z.string(), at })),
})
export type ListingReportDto = z.infer<typeof listingReportSchema>
export const decideReportsSchema = z.object({ decision: z.enum(['keep', 'remove']), reason })
export type DecideReports = z.infer<typeof decideReportsSchema>
