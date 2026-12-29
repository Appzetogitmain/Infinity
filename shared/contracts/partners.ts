import { z } from 'zod'

/**
 * Contracts for the sign-up of partners (vendors).
 *
 * A partner logs in with their phone, gives their details and the papers asked of every partner, chooses a service,
 * gives the papers of that service and sends it. An admin approves or rejects each paper and then the application.
 * A paper is private: its file is only ever given to an admin or to the partner it belongs to.
 */

/** Every service a partner can sign up for, in the order of the app. All but the first two are the id of their module. */
export const partnerServices = [
  'restaurant', 'seller', 'home-services', 'repairs', 'healthcare', 'fitness', 'pet-care', 'warehousing', 'b2b', 'beauty', 'laundry',
] as const
export type PartnerService = (typeof partnerServices)[number]

export const serviceNames: Record<PartnerService, string> = {
  restaurant: 'Food & Dining',
  seller: 'Grocery & Daily Needs',
  'home-services': 'Home Service',
  repairs: 'Repairs',
  healthcare: 'Healthcare',
  fitness: 'Fitness & Sports',
  'pet-care': 'Pet Care',
  warehousing: 'Warehousing',
  b2b: 'B2B Supply',
  beauty: 'Beauty, Salon & Spa',
  laundry: 'Laundry',
}

/**
 * What a partner ticks under "What do you offer?", from the features in `docs/modules`.
 * Restaurants and grocery stores have none: they fill in their menu or products after approval.
 */
export const serviceOffers: Partial<Record<PartnerService, readonly string[]>> = {
  'home-services': ['Cleaning', 'Pest control', 'Plumbing', 'Electrical', 'Carpentry', 'Painting', 'AC services', 'Appliances', 'Gardening', 'Water tank', 'Home shifting'],
  repairs: ['Mobile', 'Laptop and computer', 'Television', 'Refrigerator', 'Washing machine', 'AC', 'Electrical', 'Plumbing', 'Vehicle', 'Furniture', 'Industrial', 'Annual maintenance'],
  healthcare: ['Doctor', 'Hospital', 'Clinic', 'Home healthcare', 'Physiotherapy', 'Dental care', 'Eye care', 'Elderly care', 'Counselling', 'Health check-ups', 'Ambulance'],
  fitness: ['Gym', 'Personal training', 'Yoga', 'Zumba', 'Swimming', 'Sports coaching', 'Fitness classes', 'Nutrition', 'Sports ground', 'Equipment'],
  'pet-care': ['Veterinary', 'Grooming', 'Boarding', 'Daycare', 'Walking', 'Training', 'Food and accessories', 'Adoption', 'Pet transport', 'Livestock', 'Pet sitting', 'Pet photography', 'Insurance'],
  warehousing: ['Storage', 'Fulfilment', 'Dark store', 'Cold storage', 'Packaging', 'Returns', 'Distribution', 'Warehouse rental', 'Transport'],
  b2b: ['Grocery wholesale', 'FMCG', 'Restaurant supply', 'Office supplies', 'Industrial supplies', 'Construction materials', 'Medical supplies', 'Packaging', 'Electronics', 'Agriculture'],
  beauty: ['Hair', 'Skin care', 'Makeup', 'Salon', 'Spa', 'Nail care', 'Grooming', 'Bridal', 'At home', 'Beauty products', 'Beauty academy'],
  laundry: ['Washing', 'Dry cleaning', 'Ironing', 'Shoe cleaning', 'Bag cleaning', 'Carpets and curtains', 'Sofa cleaning', 'Pickup and delivery', 'Alterations'],
}

/** "draft" is saved and not sent yet. "rejected" comes back with the reason, to be corrected and sent again. */
export const applicationStatuses = ['draft', 'pending', 'approved', 'rejected'] as const
export type ApplicationStatus = (typeof applicationStatuses)[number]

export const paperStatuses = ['pending', 'approved', 'rejected'] as const
export type PaperStatus = (typeof paperStatuses)[number]

export const PARTNER_DOCUMENT_MAX_MB = 5

/* ---------- The papers that are asked for ---------- */

export const documentRuleSchema = z.object({
  /** Made from the first name it had, and then never changed. The same key in two lists is one paper, sent once. */
  key: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, 'The name must start with a letter.'),
  label: z.string().trim().min(2, 'Enter a name of 2 letters or more.').max(60),
  /** Shown under the name in the app, such as "Both sides, clearly readable". */
  hint: z.string().trim().max(160),
  isRequired: z.boolean(),
  asksNumber: z.boolean(),
  numberLabel: z.string().trim().max(60),
  asksExpiry: z.boolean(),
  /** A photo only, no PDF. */
  photoOnly: z.boolean(),
})
export type DocumentRule = z.infer<typeof documentRuleSchema>

/** "all" is asked of every partner; the others only of that service. */
export const documentScopes = ['all', ...partnerServices] as const
export type DocumentScope = (typeof documentScopes)[number]

const listSchema = z
  .array(documentRuleSchema)
  .max(15, 'At most 15 documents in one list.')
  .refine((list) => new Set(list.map(({ key }) => key)).size === list.length, 'Two documents have the same name. Give each its own name.')

export const documentListsSchema = z.record(z.enum(documentScopes), listSchema)
export type DocumentLists = z.infer<typeof documentListsSchema>

const rule = (key: string, label: string, more: Partial<DocumentRule> = {}): DocumentRule => ({
  key, label, hint: '', isRequired: true, asksNumber: false, numberLabel: '', asksExpiry: false, photoOnly: false, ...more,
})
const number = (numberLabel: string) => ({ asksNumber: true, numberLabel })

const fssai = rule('fssai', 'FSSAI licence', { ...number('FSSAI number, 14 digits'), asksExpiry: true })
const gst = rule('gst', 'GST certificate', number('GSTIN'))
const gstIfAny = { ...gst, isRequired: false, hint: 'Only if your business is registered for GST.' }
const shopLicence = rule('shop_licence', 'Shop licence', { hint: 'Shop and Establishment certificate, or trade licence.' })
const police = rule('police_verification', 'Police verification', { hint: 'Police verification or character certificate.' })
const skill = rule('skill_certificate', 'Skill certificate', { isRequired: false })

/** The lists until an admin changes them. */
export const defaultDocumentLists: DocumentLists = {
  all: [
    rule('pan', 'PAN card', number('PAN number')),
    // Only the last 4 digits are kept. The card in the photo must hide the first 8.
    rule('aadhaar', 'Aadhaar card (masked)', { ...number('Last 4 digits of Aadhaar'), hint: 'Hide the first 8 digits, or upload the masked Aadhaar from UIDAI.' }),
    rule('owner_photo', 'Your photo', { photoOnly: true, hint: 'A clear photo of your face.' }),
    rule('bank_proof', 'Cancelled cheque or passbook', { hint: 'The account your payouts go to. Name and IFSC must be readable.' }),
    rule('address_proof', 'Business address proof', { hint: 'Electricity bill, rent agreement or property paper.' }),
  ],
  restaurant: [fssai, gstIfAny],
  seller: [fssai, shopLicence, gstIfAny],
  'home-services': [police, skill],
  repairs: [police, skill],
  healthcare: [rule('medical_registration', 'Medical registration', number('Registration number')), rule('clinic_registration', 'Clinic registration')],
  fitness: [shopLicence],
  'pet-care': [rule('vet_registration', 'Vet registration', { isRequired: false, hint: 'Needed if you treat animals.', ...number('Registration number') }), shopLicence],
  warehousing: [rule('property_paper', 'Rent or ownership paper'), rule('fire_noc', 'Fire NOC', { asksExpiry: true })],
  b2b: [gst, rule('business_registration', 'Business registration', { hint: 'Incorporation, partnership deed or Udyam certificate.' })],
  beauty: [shopLicence],
  laundry: [shopLicence],
}

/** What a partner of this service must be asked, the common papers first. */
export const rulesFor = (lists: DocumentLists, service: PartnerService): DocumentRule[] => [
  ...(lists.all ?? []),
  ...(lists[service] ?? []).filter((one) => !(lists.all ?? []).some(({ key }) => key === one.key)),
]

/** Numbers with a fixed shape, by the key of the paper. */
const numberShapes: Record<string, readonly [RegExp, string]> = {
  pan: [/^[A-Z]{5}\d{4}[A-Z]$/, 'This is not a PAN number.'],
  aadhaar: [/^\d{4}$/, 'Enter only the last 4 digits.'],
  fssai: [/^\d{14}$/, 'The FSSAI number has 14 digits.'],
  gst: [/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'This is not a GST number.'],
}

export const cleanNumber = (text: string) => text.replace(/\s/g, '').toUpperCase()

/** Why this number cannot be right, or "" when it can. `value` is already cleaned. */
export function numberProblem(key: string, value: string) {
  const shape = numberShapes[key]
  return shape && value && !shape[0].test(value) ? shape[1] : ''
}

/* ---------- What the partner sends ---------- */

const words = (least: number, most: number, wrong: string) => z.string().trim().min(least, wrong).max(most, `Use at most ${most} letters.`)

/** About the partner: the same for every service. */
export const partnerProfileSchema = z.object({
  ownerName: words(2, 80, 'Enter your full name, as on your PAN.'),
  email: z.union([z.literal(''), z.email('This is not an email address.')]),
  addressLine: words(5, 200, 'Enter the address of your business.'),
  city: words(2, 60, 'Enter the city.'),
  state: words(2, 60, 'Enter the state.'),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
})
export type PartnerProfile = z.infer<typeof partnerProfileSchema>

export const applicationInputSchema = z.object({
  businessName: words(2, 80, 'Enter the name of your business.'),
  offers: z.array(z.string().max(60)).max(30),
  about: z.string().trim().max(500, 'Use at most 500 letters.'),
})
export type ApplicationInput = z.infer<typeof applicationInputSchema>

const day = z.iso.date('Enter a date.')

/** The words sent with a file, as form fields. The file itself is in the field "file". */
export const uploadPartnerDocumentSchema = z.object({
  key: documentRuleSchema.shape.key,
  number: z.string().max(40).default('').transform(cleanNumber),
  /** The last day the paper is valid, as "2027-03-31". Empty: it has no end. */
  expiresOn: z.union([z.literal(''), day]).default(''),
})
export type UploadPartnerDocument = z.infer<typeof uploadPartnerDocumentSchema>

/* ---------- What the server answers ---------- */

export const partnerDocumentSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  /** The name the file had on the sender's phone. Only a label: never part of where it is stored. */
  fileName: z.string(),
  fileKind: z.enum(['image', 'pdf']),
  number: z.string(),
  expiresOn: day.nullable(),
  status: z.enum(paperStatuses),
  rejectionReason: z.string(),
  uploadedAt: z.iso.datetime(),
})
export type PartnerDocumentDto = z.infer<typeof partnerDocumentSchema>

export const partnerApplicationSchema = applicationInputSchema.extend({
  id: z.uuid(),
  service: z.enum(partnerServices),
  status: z.enum(applicationStatuses),
  rejectionReason: z.string(),
  submittedAt: z.iso.datetime().nullable(),
})
export type PartnerApplicationDto = z.infer<typeof partnerApplicationSchema>

/** Everything the app needs to show where the partner stands. */
export const partnerSignupSchema = z.object({
  profile: partnerProfileSchema.nullable(),
  applications: z.array(partnerApplicationSchema),
  documents: z.array(partnerDocumentSchema),
  lists: documentListsSchema,
})
export type PartnerSignupDto = z.infer<typeof partnerSignupSchema>

/* ---------- Admin ---------- */

export const listApplicationsSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  service: z.enum(partnerServices).optional(),
  /** Looks in the business name, owner name and phone. */
  search: z.string().trim().max(80).optional(),
})
export type ListApplications = z.infer<typeof listApplicationsSchema>

export const adminApplicationRowSchema = z.object({
  id: z.uuid(),
  service: z.enum(partnerServices),
  businessName: z.string(),
  ownerName: z.string(),
  phone: z.string(),
  city: z.string(),
  status: z.enum(applicationStatuses),
  submittedAt: z.iso.datetime().nullable(),
})
export type AdminApplicationRow = z.infer<typeof adminApplicationRowSchema>

/** One application with everything to judge it: a line for each paper asked for, sent or not. */
export const adminApplicationSchema = adminApplicationRowSchema.extend({
  profile: partnerProfileSchema,
  offers: z.array(z.string()),
  about: z.string(),
  rejectionReason: z.string(),
  documents: z.array(z.object({ rule: documentRuleSchema, document: partnerDocumentSchema.nullable() })),
})
export type AdminApplicationDto = z.infer<typeof adminApplicationSchema>

/**
 * Sent beside the admin's answer on a paper: the upload they looked at. If the partner has sent the paper again
 * since, the answer is refused instead of landing on a file nobody checked.
 */
export const seenPaperSchema = z.object({ uploadedAt: z.iso.datetime().optional() })
