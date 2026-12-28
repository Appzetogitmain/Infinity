import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { daySchema, paymentStatuses, petSchema, species } from './index'
import { stayStates } from './stays'

/**
 * Contracts for pet sitting (M08-F11): care at the owner's home. Money is whole paise.
 * A "visit" is one time the sitter is there: a drop-in, a whole day or a night. All visits of a sitting cost the same.
 */

export const sittingSettings = z.object({
  /** A sitter answers, and the owner then pays, within this time. */
  replyHours: z.number().int().min(1).max(72).default(12),
  payHours: z.number().int().min(1).max(72).default(12),
  /** Cancelling earlier than this gives everything back. Later, one visit is kept. */
  freeCancelDays: z.number().int().min(0).max(60).default(3),
  /** The sitter sees the door code from this long before a visit until its end. */
  codeMinutesBefore: z.number().int().min(5).max(240).default(30),
  /** Our team is told when nobody checked in this long after the start of a visit. */
  lateMinutes: z.number().int().min(5).max(240).default(30),
})
export const sittingSettingFields: SettingField<keyof z.infer<typeof sittingSettings>>[] = [
  { key: 'replyHours', label: 'Time to answer (hours)', kind: 'count', min: 1, max: 72 },
  { key: 'payHours', label: 'Time to pay (hours)', kind: 'count', min: 1, max: 72 },
  { key: 'freeCancelDays', label: 'Free cancelling until (days before)', kind: 'count', max: 60, note: 'Later, one visit is kept.' },
  { key: 'codeMinutesBefore', label: 'Door code shown (minutes before)', kind: 'count', min: 5, max: 240, note: 'Until the end of the visit.' },
  { key: 'lateMinutes', label: 'Our team is told when late (minutes)', kind: 'count', min: 5, max: 240 },
]

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()
const photo = imageSchema.refine((image) => image !== '', 'Choose a photo.')
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')
const code = z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code.')
const once = <T,>(list: readonly T[]) => new Set(list).size === list.length

/** The same as for a stay. "checked_in" is the first visit, "ready_for_pickup" means that the owner checks the home and the key. */
export const sittingStates = stayStates
export type SittingState = (typeof sittingStates)[number]

export const sittingKinds = ['visit', 'day', 'overnight'] as const
export type SittingKind = (typeof sittingKinds)[number]

export const MAX_SITTING_DAYS = 60
export const MAX_SITTING_VISITS = 120
export const MAX_TIMES = 4
/** Shown to both sides. It cannot be changed. */
export const NO_VISITORS = 'The sitter comes alone. No visitors are allowed in the home.'

/* ---------- What a sitter offers ---------- */

export const sittingServiceInputSchema = z
  .object({
    kind: z.enum(sittingKinds),
    name: text(80).min(2, 'Enter a name.'),
    about: text(500).default(''),
    species: z.array(z.enum(species)).min(1, 'Choose the animals.').refine(once, 'Choose each one once.'),
    maxPets: z.number().int().min(1, 'At least 1.').max(20, 'At most 20.'),
    /** Only for a drop-in. */
    minutes: z.number().int().min(15, 'At least 15 minutes.').max(240, 'At most 4 hours.').nullable().default(null),
    /** When a day or night begins and ends. A night ends on the next day. Not used for a drop-in: the owner chooses the times. */
    from: clock.default('09:00'),
    to: clock.default('19:00'),
    /** For one visit, day or night with one pet. */
    pricePaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000),
    extraPetPaise: paiseSchema.max(10_000_000).default(0),
    isActive: z.boolean().default(true),
  })
  .refine((v) => v.kind !== 'visit' || v.minutes !== null, { path: ['minutes'], message: 'Enter how long a visit is.' })
  .refine((v) => v.kind !== 'day' || v.from < v.to, { path: ['to'], message: 'The end is before the start.' })
  .refine((v) => v.kind !== 'overnight' || v.from > v.to, { path: ['to'], message: 'A night ends on the next morning, such as 20:00 to 08:00.' })
export type SittingServiceInput = z.infer<typeof sittingServiceInputSchema>
export const sittingServiceSchema = z.object({ ...sittingServiceInputSchema.shape, id: z.uuid() })
export type SittingServiceDto = z.infer<typeof sittingServiceSchema>

/* ---------- Finding and asking ---------- */

const when = {
  days: z.array(daySchema).min(1, 'Choose a day.').max(MAX_SITTING_DAYS, `At most ${MAX_SITTING_DAYS} days.`).refine(once, 'Choose each day once.'),
  /** When the drop-ins of each day begin. Empty for a day or a night. */
  times: z.array(clock).max(MAX_TIMES, `At most ${MAX_TIMES} visits a day.`).refine(once, 'Choose each time once.').default([]),
  petIds: z.array(z.uuid()).min(1, 'Choose a pet.').max(20).refine(once, 'Choose each pet once.'),
}
export const searchSittersSchema = z
  .object({ ...when, kind: z.enum(sittingKinds), location: locationSchema })
  .refine((v) => (v.kind === 'visit') === v.times.length > 0, { path: ['times'], message: 'Choose when the sitter should come.' })
export type SearchSitters = z.infer<typeof searchSittersSchema>

const sitter = z.object({
  id: z.uuid(), name: z.string(), about: z.string(), image: z.string(), area: z.string(), city: z.string(), rating: z.number(), ratingCount: z.number().int(), distanceKm: z.number(),
})
export const sitterOfferSchema = z.object({
  sitter,
  service: sittingServiceSchema,
  quote: z.object({
    visits: z.number().int(),
    /** One visit with all these pets. */
    visitPaise: paise,
    totalPaise: paise,
    freeCancelDays: z.number().int(),
  }),
})
export type SitterOffer = z.infer<typeof sitterOfferSchema>

export const accessMethods = ['door_code', 'key', 'someone_home'] as const
export type AccessMethod = (typeof accessMethods)[number]
export const accessNames: Record<AccessMethod, string> = { door_code: 'Door code', key: 'Key', someone_home: 'Someone is at home' }
/** The secret goes in here and never comes back, except to the sitter near a visit. */
export const accessInputSchema = z
  .object({ method: z.enum(accessMethods), secret: text(300).default('') })
  .refine((v) => v.method !== 'door_code' || v.secret !== '', { path: ['secret'], message: 'Enter the door code.' })
export type AccessInput = z.infer<typeof accessInputSchema>

export const requestSittingSchema = z.object({
  ...when,
  serviceId: z.uuid(),
  address: addressSchema,
  routine: text(2000).min(3, 'Write how a normal day goes.'),
  food: text(1000).min(3, 'Write what and when your pet eats.'),
  medicine: text(1000).default(''),
  houseRules: text(1000).default(''),
  /** The sitter uses only these. */
  rooms: text(300).min(3, 'Write which rooms the sitter may use.'),
  /** Done at each visit. */
  tasks: z.array(text(120).min(2, 'Write what to do.')).min(1, 'Add at least one task.').max(20, 'At most 20 tasks.').refine(once, 'A task is there twice.'),
  backup: z.object({ name: text(80).min(2, 'Enter the name.'), phone: phoneSchema }),
  /** What may happen when a pet falls ill and the owner cannot be reached. */
  emergency: z.object({
    vetName: text(120).min(2, 'Enter the vet or clinic.'),
    vetPhone: phoneSchema,
    /** The sitter may pay the vet up to this without asking. */
    limitPaise: paiseSchema.max(10_000_000),
    isAgreed: z.literal(true, 'Agree to the care in an emergency.'),
  }),
  access: accessInputSchema,
  expectedTotalPaise: paiseSchema,
})
export type RequestSitting = z.infer<typeof requestSittingSchema>

/* ---------- The sitting ---------- */

/** "kept" is paid although it did not take place, because the owner cancelled late. "off" was cancelled, "missed" had no check-in. */
export const visitStates = ['planned', 'going_on', 'done', 'missed', 'kept', 'off'] as const
export type VisitState = (typeof visitStates)[number]
export const visitTaskSchema = z.object({ name: z.string(), isDone: z.boolean(), reason: z.string() })
export type VisitTask = z.infer<typeof visitTaskSchema>
export const sittingVisitSchema = z.object({
  id: z.uuid(),
  from: at,
  to: at,
  state: z.enum(visitStates),
  sitter: z.object({ id: z.uuid(), name: z.string() }),
  checkedInAt: at.nullable(),
  /** How far the phone of the sitter was from the address. Null: the owner confirmed the arrival. */
  checkInMeters: z.number().int().nullable(),
  /** The phone of the sitter found no location. The owner can say that they are there. */
  isArrivalAsked: z.boolean(),
  isArrivalConfirmed: z.boolean(),
  finishedAt: at.nullable(),
  tasks: z.array(visitTaskSchema),
  note: z.string(),
  photos: z.array(z.string()),
  /** The sitter stood at the door and could not get in. */
  noEntry: z.object({ at, note: z.string() }).nullable(),
  /** Nobody checked in long after the start. */
  isLate: z.boolean(),
})
export type SittingVisit = z.infer<typeof sittingVisitSchema>

export const sittingKeySchema = z.object({
  id: z.uuid(), sitter: z.object({ id: z.uuid(), name: z.string() }), receivedAt: at, receivedConfirmedAt: at.nullable(), returnedAt: at.nullable(), returnConfirmedAt: at.nullable(),
})
export type SittingKey = z.infer<typeof sittingKeySchema>

/** "vet": the sitter paid a vet, and the owner pays it back. "damage": something broke, and our team settles it. */
export const claimKinds = ['damage', 'vet'] as const
export type ClaimKind = (typeof claimKinds)[number]
/** "paid" is for a vet bill. "settled" gave money back, "closed" gave none. */
export const claimStates = ['open', 'agreed', 'refused', 'paid', 'settled', 'closed'] as const
export type ClaimState = (typeof claimStates)[number]
export const sittingClaimSchema = z.object({
  id: z.uuid(), kind: z.enum(claimKinds), by: z.enum(['customer', 'partner']), sitter: z.object({ id: z.uuid(), name: z.string() }), note: z.string(), photos: z.array(z.string()),
  amountPaise: paise, status: z.enum(claimStates), answer: z.string(), settledPaise: paise, settledNote: z.string(), createdAt: at,
})
export type SittingClaim = z.infer<typeof sittingClaimSchema>

export const replacementStates = ['asked', 'agreed', 'approved', 'declined', 'refused', 'closed'] as const
export type ReplacementState = (typeof replacementStates)[number]
export const replacementSchema = z.object({
  id: z.uuid(),
  /** "asked" waits for the other sitter, "agreed" for the owner. */
  status: z.enum(replacementStates),
  /** The phone only once this sitter agreed, and only for the owner. */
  sitter: sitter.extend({ phone: z.string() }),
  visits: z.number().int(),
  endsAt: at,
})
export type Replacement = z.infer<typeof replacementSchema>

export const sittingSchema = z.object({
  id: z.uuid(),
  status: z.enum(sittingStates),
  kind: z.enum(sittingKinds),
  service: z.object({ id: z.uuid(), name: z.string(), minutes: z.number().int().nullable() }),
  pets: z.array(petSchema.pick({ id: true, name: true, species: true, breed: true, size: true, photo: true, temperament: true, behaviourNote: true })),
  /** Who comes now. The phone is there from accepting on. */
  sitter: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), image: z.string(), area: z.string(), city: z.string(), rating: z.number(), ratingCount: z.number().int() }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  /** False for a sitter who was replaced: only their own visits, key and claims are left. */
  isMine: z.boolean(),
  area: z.string(),
  distanceKm: z.number(),
  /** For the sitter null until it is confirmed, and after the end. */
  address: addressSchema.nullable(),
  startsAt: at,
  endsAt: at,
  routine: z.string(),
  food: z.string(),
  medicine: z.string(),
  houseRules: z.string(),
  rooms: z.string(),
  tasks: z.array(z.string()),
  /** For the sitter null until it is confirmed, and after the end. */
  backup: z.object({ name: z.string(), phone: z.string() }).nullable(),
  emergency: z.object({ vetName: z.string(), vetPhone: z.string(), limitPaise: paise }).nullable(),
  /** Never the secret itself. */
  access: z.object({ method: z.enum(accessMethods), hasSecret: z.boolean(), minutesBefore: z.number().int() }),
  /** Who opened the secret, and when. For the owner and our team. */
  accessLog: z.array(z.object({ at, sitter: z.string(), visitFrom: at })),
  /** Only sent to the owner, and only until this sitter had the first visit. */
  startCode: z.string().nullable(),
  /** The sitter has to enter the code at the next check-in. */
  needsCode: z.boolean(),
  visits: z.array(sittingVisitSchema),
  keys: z.array(sittingKeySchema),
  isKeyOut: z.boolean(),
  claims: z.array(sittingClaimSchema),
  /** The newest one that is open, or was just answered with no. */
  replacement: replacementSchema.nullable(),
  /** The sitter cannot go on, such as when ill. */
  stopped: z.object({ at, reason: z.string() }).nullable(),
  report: z.string(),
  readyAt: at.nullable(),
  replyBy: at.nullable(),
  payBy: at.nullable(),
  visitPaise: paise,
  totalPaise: paise,
  paidOnlinePaise: paise,
  duePaise: paise,
  paymentStatus: z.enum(paymentStatuses),
  canPayOnline: z.boolean(),
  /** Before the first visit. */
  canCancel: z.boolean(),
  /** After the first visit the owner can end the rest. */
  canEnd: z.boolean(),
  /** Damage or a vet bill can be reported now. The owner has a week after the end. */
  canClaim: z.boolean(),
  /** What cancelling or ending now gives back, to the customer's balance. */
  cancelRefundPaise: paise,
  refundPaise: paise,
  /** What this sitter keeps after commission, for the visits that are planned or done. 0 for the owner. */
  earnPaise: paise,
  cancelReason: z.string(),
  review: z.object({ rating: z.number().int(), comment: z.string() }).nullable(),
  createdAt: at,
})
export type SittingDto = z.infer<typeof sittingSchema>
export const listSittingsSchema = z.object({ status: z.enum(sittingStates).optional() })

/* ---------- What the sitter does ---------- */

export const visitCheckInSchema = z.object({
  /** Null: the phone finds none. Then the owner has to confirm the arrival. */
  location: locationSchema.nullable(),
  /** The code of the owner, at the first visit of this sitter. */
  code: code.nullable().default(null),
})
export type VisitCheckIn = z.infer<typeof visitCheckInSchema>
/** In the order of the task list. A task that was not done needs a reason before the visit can end. */
export const visitTasksSchema = z.object({ tasks: z.array(z.object({ isDone: z.boolean(), reason: text(300).default('') })).min(1).max(20) })
export type VisitTasks = z.infer<typeof visitTasksSchema>
export const finishVisitSchema = z.object({ note: text(1000).min(3, 'Write how the visit was.'), photos: z.array(photo).min(1, 'Add a photo.').max(6, 'At most 6 photos.') })
export type FinishVisit = z.infer<typeof finishVisitSchema>
export const sittingNoteSchema = z.object({ note: text(1000).min(3, 'Write what happened.') })
/** What the access route answers. It is never kept in the app. */
export const accessSecretSchema = z.object({ method: z.enum(accessMethods), secret: z.string(), until: at })
export type AccessSecret = z.infer<typeof accessSecretSchema>

export const keySteps = ['received', 'returned'] as const
export const keyStepSchema = z.object({ step: z.enum(keySteps) })
export const confirmKeySchema = z.object({ keyId: z.uuid(), step: z.enum(keySteps) })
/** The owner found the home in order. With a key that is not marked as returned, the owner says that it is back. */
export const confirmSittingSchema = z.object({ isKeyBack: z.boolean().default(false) })
export const endSittingSchema = z.object({ note: text(500).min(3, 'Write what happened.'), isKeyBack: z.boolean().default(false) })
export type EndSitting = z.infer<typeof endSittingSchema>

export const claimInputSchema = z.object({
  kind: z.enum(claimKinds),
  note: text(1000).min(3, 'Write what happened.'),
  photos: z.array(photo).min(1, 'Add a photo.').max(6, 'At most 6 photos.'),
  amountPaise: paiseSchema.min(100, 'Enter the amount.').max(10_000_000),
  /** For the owner, when more than one sitter came. Null: the one who comes now. */
  sitterId: z.uuid().nullable().default(null),
})
export type ClaimInput = z.infer<typeof claimInputSchema>
export const answerClaimSchema = z.object({ agree: z.boolean(), answer: text(500).default('') }).refine((v) => v.agree || v.answer.length >= 3, {
  path: ['answer'], message: 'Write why you do not agree.',
})
export type AnswerClaim = z.infer<typeof answerClaimSchema>
/** 0 closes the claim without money. */
export const settleClaimSchema = z.object({ amountPaise: paiseSchema.max(10_000_000), note: text(500).min(3, 'Write why.') })
export type SettleClaim = z.infer<typeof settleClaimSchema>

/* ---------- Another sitter ---------- */

export const findSittersSchema = z.object({ phone: z.union([z.literal(''), phoneSchema]).default('') })
export const sitterChoiceSchema = sitter
export type SitterChoice = z.infer<typeof sitterChoiceSchema>
export const proposeSitterSchema = z.object({ sitterId: z.uuid('Choose a sitter.'), reason: text(300).min(3, 'Tell the owner why you cannot come.') })
export type ProposeSitter = z.infer<typeof proposeSitterSchema>
export const answerReplacementSchema = z.object({ approve: z.boolean() })
/** All that a proposed sitter sees before the owner says yes. */
export const sittingOfferSchema = z.object({
  id: z.uuid(),
  status: z.enum(['asked', 'agreed']),
  kind: z.enum(sittingKinds),
  visits: z.array(z.object({ from: at, to: at })),
  area: z.string(),
  distanceKm: z.number(),
  pets: z.array(petSchema.pick({ species: true, breed: true, size: true, temperament: true })),
  tasks: z.number().int(),
  earnPaise: paise,
  endsAt: at,
})
export type SittingOffer = z.infer<typeof sittingOfferSchema>
