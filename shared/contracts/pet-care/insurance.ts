import { z } from 'zod'
import { decisionSchema } from '../accounts'
import type { SettingField } from './features'
import { daySchema, petSchema, species } from './index'

/** Contracts for pet insurance (M08-F13). A referral only: no premium, no advice and no payment. */

export const insuranceSettings = z.object({
  /** A lead is deleted this long after it was sent. */
  keepLeadDays: z.number().int().min(30).max(730).default(180),
})
export const insuranceSettingFields: SettingField<keyof z.infer<typeof insuranceSettings>>[] = [
  { key: 'keepLeadDays', label: 'Keep the details that were sent (days)', kind: 'count', min: 30, max: 730 },
]

const text = (max: number) => z.string().trim().max(max)
const at = z.iso.datetime()

/* ---------- What a partner writes. Customers see it after our team has read it ---------- */

/** Also a toll-free number such as 1800 000 000, so it is not `phoneSchema`. Only the digits are kept. */
const helpline = (pattern: RegExp) => z.string().max(24).transform((value) => value.replace(/[\s()+-]/g, '')).pipe(z.string().regex(pattern, 'Enter a phone number with 8 to 13 digits.'))
/** A field that may stay empty. A union with '' would say only "Invalid input". */
const optional = (schema: z.ZodType, max: number, message: string) => text(max).refine((value) => value === '' || schema.safeParse(value).success, message).default('')

export const coverSchema = z.object({
  covered: text(1500).min(10, 'Write what is covered.'),
  notCovered: text(1500).min(10, 'Write what is not covered.'),
  waitingPeriods: text(800).min(3, 'Write the waiting periods, or that there are none.'),
  species: z.array(z.enum(species)).min(1, 'Choose the animals you insure.').refine((list) => new Set(list).size === list.length, 'Choose each one once.'),
  supportPhone: helpline(/^\d{8,13}$/),
  claimsPhone: helpline(/^(\d{8,13})?$/).default(''),
  claimsEmail: optional(z.email(), 120, 'Enter an email address.'),
  website: optional(z.url({ protocol: /^https$/ }), 300, 'Enter an address that starts with https://'),
  /** What the regulator asks every advertisement to say. */
  regulatorText: text(600).min(10, 'Write the text the regulator asks for.'),
}).refine((v) => v.claimsPhone !== '' || v.claimsEmail !== '', { path: ['claimsPhone'], message: 'Enter a phone or an email for claims.' })
export type Cover = z.infer<typeof coverSchema>

export const coverStates = ['waiting', 'approved', 'refused'] as const
export type CoverState = (typeof coverStates)[number]
/** `latest` is what the partner sent last. `approved` is what customers see, also while a newer text waits. */
export const coverPageSchema = z.object({
  status: z.enum(coverStates), latest: coverSchema, sentAt: at, refusalReason: z.string(), approved: coverSchema.nullable(), approvedAt: at.nullable(),
})
export type CoverPage = z.infer<typeof coverPageSchema>

/* ---------- What customers see ---------- */

export const insurerSchema = z.object({
  id: z.uuid(),
  /** As our team has read it. A new name is not shown before it was looked at. */
  name: z.string(),
  licence: z.object({ number: z.string(), validUntil: daySchema }),
  cover: coverSchema,
  /** False: only the contact is shown, and nothing can be sent. */
  isAvailable: z.boolean(),
})
export type InsurerDto = z.infer<typeof insurerSchema>

/** Everything that is sent to the partner, and nothing else. Health records are never part of it. */
export const sharedDetailsSchema = z.object({
  petName: z.string(), species: z.enum(species), breed: z.string(), birthDate: daySchema.nullable(), sex: petSchema.shape.sex.unwrap(),
  ownerName: z.string(), ownerPhone: z.string(),
})
export type SharedDetails = z.infer<typeof sharedDetailsSchema>

/** Goes up with every change of the words below. Both are kept with each referral. */
export const CONSENT_VERSION = 1
/** Names the partner and the kinds of data, not the data itself: it is kept after the data was deleted. */
export const consentTextFor = (partner: string) =>
  `I agree that Infinity sends these details to ${partner}: the name, animal, breed, birth date and sex of my pet, and my own name and phone number. ` +
  `${partner} may use them to contact me about pet insurance. Health records are not sent. I can withdraw this in the app at any time.`

export const previewQuerySchema = z.object({ petId: z.uuid() })
export const referralPreviewSchema = z.object({
  shared: sharedDetailsSchema,
  consentText: z.string(),
  isAvailable: z.boolean(),
  /** The partner insures this kind of animal. */
  isCovered: z.boolean(),
  /** One that is still open for this pet and partner. No second one is sent. */
  openReferralId: z.uuid().nullable(),
})
export type ReferralPreview = z.infer<typeof referralPreviewSchema>

/** `shared` and `consentText` are what the customer saw. When something changed since, nothing is sent. */
export const sendReferralSchema = z.object({
  providerId: z.uuid(),
  petId: z.uuid('Choose a pet.'),
  isAgreed: z.literal(true, 'Agree before the details are sent.'),
  consentText: text(1500).min(1),
  shared: sharedDetailsSchema,
})
export type SendReferral = z.infer<typeof sendReferralSchema>

/* ---------- The referral ---------- */

export const leadStates = ['sent', 'received', 'contacted', 'closed', 'withdrawn'] as const
export type LeadState = (typeof leadStates)[number]
/** What the partner reports. It never says anything about a policy. */
export const nextLeadStates: Record<LeadState, readonly LeadState[]> = {
  sent: ['received'], received: ['contacted', 'closed'], contacted: ['closed'], closed: [], withdrawn: [],
}
/** A second one for the same pet and partner has to wait for the end of these. */
export const openLeadStates = ['sent', 'received', 'contacted'] as const satisfies readonly LeadState[]
export const isOpenLead = (status: LeadState) => (openLeadStates as readonly LeadState[]).includes(status)
/** What both sides call it once the names are deleted. The end of the id, because its start is the time. */
export const leadNumber = (id: string) => id.slice(-8).toUpperCase()

const lead = {
  id: z.uuid(),
  status: z.enum(leadStates),
  createdAt: at,
  /** Null: deleted here, after the consent was withdrawn or the time to keep it was over. */
  shared: sharedDetailsSchema.nullable(),
  withdrawnAt: at.nullable(),
  /** The partner says that it deleted a withdrawn lead too. */
  partnerDeletedAt: at.nullable(),
}
export const referralSchema = z.object({
  ...lead,
  pet: petSchema.pick({ id: true, name: true, photo: true }),
  /** For questions about a policy or a claim, whatever happened to the referral. */
  partner: z.object({ id: z.uuid(), name: z.string(), supportPhone: z.string(), claimsPhone: z.string(), claimsEmail: z.string(), website: z.string() }),
  consentText: z.string(),
  consentVersion: z.number().int(),
})
export type ReferralDto = z.infer<typeof referralSchema>

export const partnerLeadSchema = z.object({ ...lead, consentText: z.string() })
export type PartnerLead = z.infer<typeof partnerLeadSchema>
export const leadStatusSchema = z.object({ status: z.enum(['received', 'contacted', 'closed']) })

/* ---------- Admin ---------- */

export const adminCoverSchema = coverPageSchema.extend({
  provider: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), registrationNumber: z.string(), registrationUntil: daySchema.nullable() }),
  /** Customers see the approved text now. */
  isShown: z.boolean(),
  /** The name that was approved with the text. Another name of the company waits like a new text. */
  approvedName: z.string().nullable(),
})
export type AdminCover = z.infer<typeof adminCoverSchema>
/** `sentAt` and `name` are the text and the name the admin read. The answer is refused when the partner has changed one of them since. */
export const decideCoverSchema = z.intersection(decisionSchema, z.object({ sentAt: at, name: z.string() }))
export type DecideCover = z.infer<typeof decideCoverSchema>

/** Without the owner and without what was shared. */
export const adminReferralSchema = z.object({
  id: z.uuid(), status: z.enum(leadStates), petName: z.string(), partner: z.object({ id: z.uuid(), name: z.string(), phone: z.string() }),
  createdAt: at, withdrawnAt: at.nullable(), partnerDeletedAt: at.nullable(),
})
export type AdminReferral = z.infer<typeof adminReferralSchema>
