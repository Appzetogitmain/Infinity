import { z } from 'zod'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { bookingStates, daySchema, petSchema, serviceSchema } from './index'
import { packSchema } from './packs'
import { trialInputSchema } from './stays'

/** Contracts for pet training (M08-F07): the plan after an assessment, its skills and homework. Money is whole paise. */

export const trainingSettings = z.object({
  /** Lessons an owner may miss without losing one. */
  freeMisses: z.number().int().min(0).max(5).default(1),
  /** A plan nobody answered is closed after this. */
  answerDays: z.number().int().min(1).max(60).default(14),
})
export const trainingSettingFields: SettingField<keyof z.infer<typeof trainingSettings>>[] = [
  { key: 'freeMisses', label: 'Missed lessons that cost nothing', kind: 'count', max: 5, note: 'In each plan. After that a missed lesson is used up.' },
  { key: 'answerDays', label: 'Days to answer a plan', kind: 'count', min: 1, max: 60, note: 'After that the plan of the trainer is closed.' },
]

const text = (max: number) => z.string().trim().max(max)
const at = z.iso.datetime()
const count = z.number().int()

/** A new plan can stand on an assessment for this long. */
export const ASSESSMENT_MONTHS = 12
/** What a trainer promises in each plan, and what the owner reads there. */
export const kindPromise = 'No shock, prong or choke collars, no hitting, and no withholding of water or food.'
export const noGuarantee = 'Results are not guaranteed. They depend on your pet and on how much you practise between the lessons.'

/* ---------- The plan ---------- */

export const skillStates = ['new', 'practising', 'done'] as const
export type SkillState = (typeof skillStates)[number]
export const skillStateNames: Record<SkillState, string> = { new: 'New', practising: 'Practising', done: 'Done' }
const skillInput = z.object({ name: text(80).min(2, 'Enter the skill.'), state: z.enum(skillStates).default('new') })
export const skillsSchema = z.object({
  skills: z.array(skillInput).min(1, 'Add at least one skill.').max(30, 'At most 30 skills.')
    .refine((list) => new Set(list.map(({ name }) => name.toLowerCase())).size === list.length, 'Write each skill once.'),
})
export type SkillsInput = z.infer<typeof skillsSchema>

const planFields = z.object({
  name: text(80).min(3, 'Enter a name, such as Walking on a leash.'),
  goals: text(1500).min(10, 'Write what you want to reach.'),
  /** How many lessons. */
  units: count.min(1, 'At least 1 lesson.').max(60, 'At most 60 lessons.'),
  /** What is booked for each lesson. */
  lessonServiceId: z.uuid('Choose the lesson.'),
  /** For all lessons together, also those at the home of the owner. */
  pricePaise: paiseSchema.min(100, 'Enter the price of all lessons.').max(10_000_000, 'This price is too high.'),
  /** The lessons end this many days after the payment. */
  validDays: count.min(7, 'At least 7 days.').max(365, 'At most 365 days.'),
  method: text(1500).min(20, 'Write how you work, in one or two sentences.'),
  isKind: z.literal(true, 'You can only offer a plan without cruel tools and methods.'),
  /** The owner comes to at least this many. */
  ownerLessons: count.min(0).max(60),
  skills: skillsSchema.shape.skills,
})
const fits = (v: { ownerLessons: number; units: number }) => v.ownerLessons <= v.units
const tooMany = { path: ['ownerLessons'], message: 'This is more than the lessons of the plan.' }
export const changePlanSchema = planFields.refine(fits, tooMany)
export type ChangePlan = z.infer<typeof changePlanSchema>
/** `assessmentId` is the number of the finished booking. */
export const writePlanSchema = planFields.extend({ assessmentId: z.uuid() }).refine(fits, tooMany)
export type WritePlan = z.infer<typeof writePlanSchema>

export const homeworkInputSchema = z.object({
  text: text(1500).min(3, 'Write what to practise.'),
  photos: z.array(imageSchema.refine((image) => image !== '', 'Choose a photo.')).max(6, 'At most 6 photos.').default([]),
  videoUrl: z.union([z.literal(''), z.url({ protocol: /^https$/, error: 'Enter a link that starts with https://' }).max(500)]).default(''),
})
export type HomeworkInput = z.infer<typeof homeworkInputSchema>
export const homeworkDoneSchema = z.object({ isDone: z.boolean() })
export const ownerCameSchema = z.object({ ownerCame: z.boolean() })
export const finalSummarySchema = z.object({ summary: text(3000).min(10, 'Write how it went and what to go on with.') })

/** `offeredAt` is what the owner has read. A plan that was changed since is not bought. */
export const acceptPlanSchema = z.object({
  offeredAt: at, expectedTotalPaise: paiseSchema, isUnderstood: z.literal(true, 'Read this and tick it first.'),
})
export type AcceptPlan = z.infer<typeof acceptPlanSchema>
export const planReasonSchema = z.object({ reason: text(300).min(3, 'Write a short reason.') })

/**
 * "accepted" waits for the payment. "done": the lessons are used or their time is over, and the final summary is missing.
 * "cancelled": the paid lessons were given back. A plan that was not paid in time is "offered" again.
 */
export const planStates = ['offered', 'accepted', 'active', 'done', 'finished', 'declined', 'withdrawn', 'expired', 'cancelled'] as const
export type PlanState = (typeof planStates)[number]
export const openPlanStates: readonly PlanState[] = ['offered', 'accepted', 'active', 'done']

const petCard = petSchema.pick({ id: true, name: true, photo: true, species: true })
export const planSchema = z.object({
  id: z.uuid(),
  state: z.enum(planStates),
  ...planFields.omit({ lessonServiceId: true, isKind: true, skills: true }).shape,
  /** The service of each lesson, as it is booked. */
  lesson: serviceSchema,
  pet: petCard,
  /** `isAvailable` is false while nothing can be booked there, such as while our team looks at a report. */
  provider: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), isAvailable: z.boolean() }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  assessment: z.object({ id: z.uuid(), day: daySchema }),
  offeredAt: at,
  answerBy: at.nullable(),
  /** Why the owner said no, or the trainer took it back. */
  reason: z.string(),
  skills: z.array(z.object({ id: z.uuid(), name: z.string(), state: z.enum(skillStates) })),
  homework: z.array(z.object({ id: z.uuid(), ...homeworkInputSchema.shape, createdAt: at, doneAt: at.nullable() })),
  /** Every booked lesson, the newest first. */
  lessons: z.array(z.object({ id: z.uuid(), startsAt: at, status: z.enum(bookingStates), ownerCame: z.boolean() })),
  /** Finished lessons, and missed ones that were used up. */
  used: count,
  missed: count,
  freeMissesLeft: count,
  ownerCame: count,
  pack: packSchema.nullable(),
  canBook: z.boolean(),
  /** The owner can ask for a new plan without a new assessment. */
  canContinue: z.boolean(),
  /** The trainer can write another plan after this one, also when the owner said no. The assessment still counts. */
  canWriteNext: z.boolean(),
  hasAskedToContinue: z.boolean(),
  /** For the trainer: the owner shares the health records, and with them the trial days in a daycare. */
  canReadTrials: z.boolean(),
  summary: z.string(),
  finishedAt: at.nullable(),
  createdAt: at,
})
export type PlanDto = z.infer<typeof planSchema>

/* ---------- Around it ---------- */

/** An assessment that is booked, or finished and without a plan. */
export const assessmentSchema = z.object({
  id: z.uuid(), pet: petCard, provider: z.object({ id: z.uuid(), name: z.string() }), customerName: z.string(), status: z.enum(bookingStates), startsAt: at,
})
export type AssessmentDto = z.infer<typeof assessmentSchema>

/** What the page of one booking shows about training. */
export const trainingVisitSchema = z.object({ planId: z.uuid().nullable(), hasBite: z.boolean() })

/** How a trial day in a daycare went. Only with the consent of the owner. */
export const petTrialSchema = z.object({
  provider: z.string(), result: trialInputSchema.shape.result, energy: trialInputSchema.shape.energy, note: z.string(), day: daySchema,
})
export type PetTrialDto = z.infer<typeof petTrialSchema>

/** For our team: how it is taught and how far it is. What the trainer writes to the owner stays between them. */
export const adminPlanSchema = z.object({
  ...planSchema.pick({
    id: true, state: true, name: true, method: true, units: true, pricePaise: true, ownerLessons: true, ownerCame: true, used: true, missed: true, customer: true, createdAt: true,
  }).shape,
  pet: z.string(),
  trainer: z.object({ id: z.uuid(), name: z.string(), phone: z.string(), isPaused: z.boolean() }),
  booked: count,
  skillsDone: count,
  skills: count,
})
export type AdminPlanDto = z.infer<typeof adminPlanSchema>

export const pausedTrainerSchema = z.object({
  id: z.uuid(), name: z.string(), phone: z.string(), city: z.string(), reason: z.string(), pausedAt: at,
  /** The reports about cruel treatment, the newest first. */
  reports: z.array(z.object({ id: z.uuid(), note: z.string(), status: z.string(), createdAt: at })),
})
export type PausedTrainer = z.infer<typeof pausedTrainerSchema>
