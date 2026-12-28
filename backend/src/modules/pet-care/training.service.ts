import type { z } from 'zod'
import type { Going, PartnerItem } from '@contracts/pet-care/features'
import type { BookingDto, Size, Species } from '@contracts/pet-care'
import {
  openPlanStates, type AcceptPlan, type AdminPlanDto, type AssessmentDto, type ChangePlan, type HomeworkInput, type PausedTrainer, type PetTrialDto, type PlanDto, type PlanState,
  type SkillsInput, type trainingVisitSchema, type WritePlan,
} from '@contracts/pet-care/training'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { mayRead } from './consents.service'
import { dateOf, plusMinutes, today } from './days'
import { checkTemper } from './discover.service'
import { createPack } from './packs.service'
import { tellCustomer } from './notices'
import { nextBookingStates } from './pet-care.flow'
import * as pets from './pets.service'
import { priceFor } from './prices'
import { visible } from './providers.service'
import { withPrices, serviceDto } from './services.service'
import { getSettings } from './settings.service'
import { adminPlanDto, countsStill, oldestAssessment, planDtos, planParts, stateOf, type PlanRow } from './training.view'

/** The plan that a trainer writes after an assessment. Its lessons are a pack, and each lesson is a normal booking. */

type Tx = Prisma.TransactionClient
const DAY = 24 * 60
const MAX_HOMEWORK = 200
/** The first page of a trainer reminds of an assessment, and of an owner who wants to go on, for this long. */
const REMIND_DAYS = 30

/* ---------- Finding one ---------- */

type Whose = { customerId: string } | { providerId: string }
const readerOf = (whose: Whose) => ('customerId' in whose ? 'customer' : 'partner')

/** Someone else's plan is "not found". */
async function read(id: string, whose: Whose): Promise<PlanDto> {
  const row = await db.petTrainingPlan.findFirst({ where: { id, ...whose }, include: planParts })
  if (!row) throw ApiError.notFound('Plan')
  return (await planDtos([row], readerOf(whose)))[0]!
}
export const getPlan = (customerId: string, id: string) => read(id, { customerId })
export const getForPartner = (providerId: string, id: string) => read(id, { providerId })

const many = async (whose: Whose) =>
  planDtos(await db.petTrainingPlan.findMany({ where: whose, include: planParts, orderBy: { createdAt: 'desc' }, take: 200 }), readerOf(whose))
export const listPlans = (customerId: string) => many({ customerId })
export const listForPartner = (providerId: string) => many({ providerId })

const assessmentParts = { order: true, pet: true, provider: true } satisfies Prisma.PetBookingInclude
const assessmentDto = (row: Prisma.PetBookingGetPayload<{ include: typeof assessmentParts }>): AssessmentDto => ({
  id: row.orderId, pet: { id: row.pet.id, name: row.pet.name, photo: row.pet.photo, species: row.pet.species as Species }, provider: { id: row.provider.id, name: row.provider.name },
  customerName: row.customerName, status: row.order.status as BookingDto['status'], startsAt: row.startsAt.toISOString(),
})
const withoutPlan = async <T extends { orderId: string }>(rows: T[]) => {
  const plans = await db.petTrainingPlan.findMany({ where: { assessmentId: { in: rows.map(({ orderId }) => orderId) } }, select: { assessmentId: true } })
  return rows.filter(({ orderId }) => !plans.some(({ assessmentId }) => assessmentId === orderId))
}
/** Booked, or finished and waiting for the plan. */
export async function listAssessments(customerId: string) {
  const rows = await db.petBooking.findMany({
    where: {
      service: { serviceType: 'assessment' },
      AND: [{ order: { customerId } }, { OR: [countsStill(), { order: { status: { in: ['requested', 'confirmed', 'checked_in', 'in_service'] } } }] }],
    },
    include: assessmentParts, orderBy: { startsAt: 'desc' }, take: 50,
  })
  return (await withoutPlan(rows)).map(assessmentDto)
}
export const waitingAssessments = async (providerId: string) =>
  (await withoutPlan(await db.petBooking.findMany({ where: { providerId, ...countsStill() }, include: assessmentParts, orderBy: { completedAt: 'desc' }, take: 200 }))).map(assessmentDto)

/* ---------- Writing the plan ---------- */

/** What the trainer and the owner change waits here for each other. */
async function change(
  id: string, whose: Whose, states: readonly PlanState[], save: (tx: Tx, row: PlanRow) => Promise<Prisma.PetTrainingPlanUncheckedUpdateInput>, news?: readonly [title: string, body: string]
) {
  const customerId = await db.$transaction(async (tx) => {
    const row = await lock(tx, id, whose)
    if (!states.includes(stateOf(row))) throw ApiError.conflict('This cannot be done with the plan now.', 'WRONG_STATE')
    await tx.petTrainingPlan.update({ where: { id }, data: await save(tx, row) })
    return row.customerId
  })
  if (news) tellCustomer(customerId, id, ...news)
  return read(id, whose)
}
async function lock(tx: Tx, id: string, whose: Whose) {
  await tx.$queryRaw`SELECT id FROM pet_training_plans WHERE id = ${id}::uuid FOR UPDATE`
  const row = await tx.petTrainingPlan.findFirst({ where: { id, ...whose }, include: planParts })
  if (!row) throw ApiError.notFound('Plan')
  return row
}

type Animal = { name: string; species: string; size: string }
async function checkLesson(tx: Tx, providerId: string, pet: Animal, lessonServiceId: string) {
  const service = await tx.petService.findFirst({ where: { id: lessonServiceId, providerId, serviceType: 'lesson', isActive: true }, include: withPrices })
  if (!service) throw ApiError.validation({ lessonServiceId: 'Choose one of your lessons that customers can book.' })
  if (!priceFor(serviceDto(service).prices, { species: pet.species as Species, size: pet.size as Size })) {
    throw ApiError.validation({ lessonServiceId: `This lesson has no price and length for an animal like ${pet.name}.` })
  }
}

/** What the trainer wrote, and until when the owner can answer. */
async function offer({ goals, name, units, lessonServiceId, pricePaise, validDays, method, isKind, ownerLessons }: ChangePlan) {
  const { training: { answerDays } } = await getSettings()
  const now = new Date()
  return { name, units, lessonServiceId, pricePaise, validDays, method, isKind, ownerLessons, goals: pets.sealed(goals), offeredAt: now, answerBy: plusMinutes(now, answerDays * DAY) }
}
async function putSkills(tx: Tx, planId: string, skills: SkillsInput['skills']) {
  await tx.petTrainingSkill.deleteMany({ where: { planId } })
  await tx.petTrainingSkill.createMany({ data: skills.map((skill, position) => ({ ...skill, planId, position })) })
}

export async function writePlan(providerId: string, { assessmentId, ...input }: WritePlan) {
  const data = await offer(input)
  const { id, customerId } = await db.$transaction(async (tx) => {
    // One plan of a trainer at a time, so a pet never has two open ones there.
    await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
    const visit = await tx.petBooking.findFirst({ where: { orderId: assessmentId, providerId }, include: { order: true, service: true, pet: true } })
    if (!visit) throw ApiError.notFound('Assessment')
    if (visit.service.serviceType !== 'assessment' || visit.order.status !== 'completed') throw ApiError.conflict('Finish the assessment of this pet first. The plan comes after it.', 'NO_ASSESSMENT')
    const assessedOn = today(visit.completedAt!)
    if (assessedOn < oldestAssessment()) throw ApiError.conflict('This assessment is older than 12 months. The pet needs a new one.', 'NO_ASSESSMENT')
    const others = await tx.petTrainingPlan.findMany({ where: { providerId, petId: visit.petId }, include: { pack: { include: { order: true } } } })
    if (others.some((one) => openPlanStates.includes(stateOf(one)))) throw ApiError.conflict(`${visit.pet.name} already has an open plan with you.`, 'PLAN_OPEN')
    await checkLesson(tx, providerId, visit.pet, input.lessonServiceId)
    await tx.petTrainingPlan.updateMany({ where: { providerId, petId: visit.petId }, data: { continueAskedAt: null } })
    const plan = await tx.petTrainingPlan.create({
      data: {
        ...data, providerId, petId: visit.petId, customerId: visit.order.customerId, customerName: visit.customerName, customerPhone: visit.customerPhone, assessmentId, assessedOn: dateOf(assessedOn)!,
      },
    })
    await putSkills(tx, plan.id, input.skills)
    return plan
  })
  tellCustomer(customerId, id, 'Your training plan is ready', 'Please read it in the app and answer in time.')
  return getForPartner(providerId, id)
}

/** Only while the owner has not accepted it. They get the whole time to answer again. */
export async function changePlan(providerId: string, id: string, input: ChangePlan) {
  const data = await offer(input)
  return change(id, { providerId }, ['offered'], async (tx, { pet }) => {
    await checkLesson(tx, providerId, pet, input.lessonServiceId)
    await putSkills(tx, id, input.skills)
    return data
  }, ['Your training plan was changed', 'Please read it again in the app and answer in time.'])
}
export const withdraw = (providerId: string, id: string, reason: string) => change(id, { providerId }, ['offered'], async () => ({ status: 'withdrawn', reason }), ['Your training plan was withdrawn', 'Open the app to see why.'])

/* ---------- The owner answers ---------- */

export async function accept(customer: Account, id: string, input: AcceptPlan, idempotencyKey: string) {
  const customerId = customer.id
  const plan = await db.petTrainingPlan.findFirst({ where: { id, customerId }, include: { provider: true } })
  if (!plan) throw ApiError.notFound('Plan')
  if (await db.order.count({ where: { customerId, idempotencyKey } })) return getPlan(customerId, id)
  const pet = await pets.get(customerId, plan.petId)
  if (!(await db.petProvider.count({ where: { AND: [{ id: plan.providerId }, visible()] } }))) throw ApiError.conflict('This trainer takes no new bookings right now.', 'NOT_ACCEPTING')
  checkTemper(pet, plan.provider)
  const { providerId, petId, name, units, validDays, pricePaise } = plan
  await createPack(customer, { kind: 'training', petId, providerId, spaceId: null, name, units, validDays, pricePaise }, idempotencyKey, async (tx, packId) => {
    const now = await lock(tx, id, { customerId })
    if (stateOf(now) !== 'offered') throw ApiError.conflict('This plan was already answered.', 'WRONG_STATE')
    if (now.answerBy <= new Date()) throw ApiError.conflict('The time to answer this plan is over. Ask the trainer for a new one.', 'TOO_LATE')
    if (now.offeredAt.toISOString() !== input.offeredAt || now.offeredAt.getTime() !== plan.offeredAt.getTime()) {
      throw ApiError.conflict('The trainer has changed the plan. Please read it again.', 'PLAN_CHANGED')
    }
    if (pricePaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
    await tx.petTrainingPlan.update({ where: { id }, data: { status: 'accepted', packId, acceptedAt: new Date() } })
  })
  return getPlan(customerId, id)
}
export const decline = (customerId: string, id: string, reason: string) => change(id, { customerId }, ['offered'], async () => ({ status: 'declined', reason }))

/** After the last lesson the owner can go on with a new plan. The old assessment counts for a year. */
export async function askToContinue(customerId: string, id: string) {
  const { canContinue } = await getPlan(customerId, id)
  if (!canContinue) throw ApiError.conflict('A new plan cannot be asked for here now.', 'WRONG_STATE')
  return change(id, { customerId }, ['finished', 'cancelled'], async () => ({ continueAskedAt: new Date() }))
}

/* ---------- While the lessons go on ---------- */

const running: readonly PlanState[] = ['active', 'done']

export const saveSkills = (providerId: string, id: string, { skills }: SkillsInput) =>
  change(id, { providerId }, running, async (tx) => (await putSkills(tx, id, skills), {}))

export const addHomework = (providerId: string, id: string, input: HomeworkInput) =>
  change(id, { providerId }, running, async (tx, { homework }) => {
    if (homework.length >= MAX_HOMEWORK) throw ApiError.conflict('This plan has too much homework. Remove some first.', 'TOO_MUCH_HOMEWORK')
    await tx.petTrainingHomework.create({ data: { ...input, planId: id } })
    return {}
  }, ['There is new homework', 'Open the app to see what to practise.'])
/** The new words are not done yet. */
export const changeHomework = (providerId: string, id: string, homeworkId: string, input: HomeworkInput) =>
  change(id, { providerId }, running, async (tx) => {
    const { count } = await tx.petTrainingHomework.updateMany({ where: { id: homeworkId, planId: id }, data: { ...input, doneAt: null } })
    if (!count) throw ApiError.notFound('Homework')
    return {}
  })
export const removeHomework = (providerId: string, id: string, homeworkId: string) =>
  change(id, { providerId }, running, async (tx) => {
    const { count } = await tx.petTrainingHomework.deleteMany({ where: { id: homeworkId, planId: id } })
    if (!count) throw ApiError.notFound('Homework')
    return {}
  })
export const tickHomework = (customerId: string, id: string, homeworkId: string, isDone: boolean) =>
  change(id, { customerId }, [...running, 'finished'], async (tx) => {
    const { count } = await tx.petTrainingHomework.updateMany({ where: { id: homeworkId, planId: id }, data: { doneAt: isDone ? new Date() : null } })
    if (!count) throw ApiError.notFound('Homework')
    return {}
  })

/** The owner promised to come to some of the lessons. The trainer ticks each of them. */
export const markOwner = (providerId: string, id: string, bookingId: string, ownerCame: boolean) =>
  change(id, { providerId }, running, async (tx, { packId, ownerLessonIds }) => {
    if (!(await tx.petBooking.count({ where: { orderId: bookingId, packId, order: { status: { in: ['in_service', 'completed'] } } } }))) {
      throw ApiError.conflict('This can be ticked once the lesson has begun.', 'NOT_STARTED')
    }
    const others = ownerLessonIds.filter((one) => one !== bookingId)
    return { ownerLessonIds: ownerCame ? [...others, bookingId] : others }
  })

export const finishPlan = (providerId: string, id: string, summary: string) =>
  change(id, { providerId }, running, async (_tx, row) => {
    if (stateOf(row) !== 'done') throw ApiError.conflict('Write the summary after the last lesson.', 'LESSONS_LEFT')
    return { status: 'finished', summary: pets.sealed(summary), finishedAt: new Date() }
  }, ['Your training is finished', 'Your trainer wrote a summary. Read it in the app.'])

/* ---------- Around a booking ---------- */

/** For the page of one booking: its plan, and whether someone was bitten there. */
export async function visitOf(whose: Whose, bookingId: string): Promise<z.infer<typeof trainingVisitSchema>> {
  const mine = 'customerId' in whose ? { order: { customerId: whose.customerId } } : whose
  const row = await db.petBooking.findFirst({ where: { orderId: bookingId, ...mine } })
  if (!row) throw ApiError.notFound('Booking')
  const [plan, bites] = await Promise.all([
    db.petTrainingPlan.findFirst({ where: row.packId ? { packId: row.packId } : { assessmentId: bookingId }, orderBy: { createdAt: 'desc' } }),
    db.petIncident.count({ where: { orderId: bookingId, kind: 'bite' } }),
  ])
  return { planId: plan?.id ?? null, hasBite: bites > 0 }
}

/** How the pet did in a daycare. Only while there is work on it, and only while the owner shares the health records. Each look is written down. */
async function trialsOf(actorId: string, providerId: string, petId: string, isOpen: boolean, orderId: string): Promise<PetTrialDto[]> {
  if (!isOpen || !(await mayRead(petId, providerId))) throw new ApiError(403, 'The owner has not shared the health records with you.', 'NO_CONSENT')
  await recordAudit(actorId, 'pet-care.trial.read', 'pet_profile', petId, { orderId, providerId })
  const rows = await db.petTrial.findMany({ where: { petId }, include: { provider: true }, orderBy: { createdAt: 'desc' }, take: 50 })
  return rows.map(({ provider, result, energy, note, createdAt }) => ({ provider: provider.name, result: result as PetTrialDto['result'], energy: energy as PetTrialDto['energy'], note, day: today(createdAt) }))
}
export async function trialsForBooking(actorId: string, providerId: string, bookingId: string) {
  const row = await db.petBooking.findFirst({ where: { orderId: bookingId, providerId }, include: { order: true, service: true } })
  if (!row || !['assessment', 'lesson'].includes(row.service.serviceType)) throw ApiError.notFound('Booking')
  return trialsOf(actorId, providerId, row.petId, nextBookingStates('partner', row.order.status as BookingDto['status']).length > 0, bookingId)
}
export async function trialsForPlan(actorId: string, providerId: string, id: string) {
  const { canReadTrials, pet, assessment } = await getForPartner(providerId, id)
  return trialsOf(actorId, providerId, pet.id, canReadTrials, assessment.id)
}

/* ---------- Our team ---------- */

export const listForAdmin = async (): Promise<AdminPlanDto[]> =>
  (await db.petTrainingPlan.findMany({ include: planParts, orderBy: { createdAt: 'desc' }, take: 300 })).map(adminPlanDto)

const paused = { works: { has: 'training' }, pausedAt: { not: null } } satisfies Prisma.PetProviderWhereInput
export async function pausedTrainers(): Promise<PausedTrainer[]> {
  const rows = await db.petProvider.findMany({ where: paused, orderBy: { pausedAt: 'desc' }, take: 200 })
  const reports = await db.petIncident.findMany({ where: { providerId: { in: rows.map(({ id }) => id) }, kind: 'cruelty' }, orderBy: { createdAt: 'desc' }, take: 500 })
  return rows.map(({ id, name, phone, city, pauseReason, pausedAt }) => ({
    id, name, phone, city, reason: pauseReason, pausedAt: pausedAt!.toISOString(),
    reports: reports.filter(({ providerId }) => providerId === id).slice(0, 10).map((one) => ({ id: one.id, note: one.note, status: one.status, createdAt: one.createdAt.toISOString() })),
  }))
}
export const countPaused = () => db.petProvider.count({ where: paused })

/* ---------- First pages ---------- */

const shortParts = { pet: true, provider: true, pack: { include: { order: true } } } satisfies Prisma.PetTrainingPlanInclude
const labels: Record<PlanState, { label: string; tone: Going['tone'] }> = {
  offered: { label: 'Plan to read', tone: 'live' }, accepted: { label: 'Waiting for the payment', tone: 'live' }, active: { label: 'Lessons going on', tone: 'live' },
  done: { label: 'Waiting for the summary', tone: 'live' }, finished: { label: 'Finished', tone: 'done' }, declined: { label: 'Declined', tone: 'off' }, withdrawn: { label: 'Taken back', tone: 'off' },
  expired: { label: 'Not answered', tone: 'off' }, cancelled: { label: 'Cancelled', tone: 'off' },
}
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

export async function going(customerId: string): Promise<Going[]> {
  const rows = await db.petTrainingPlan.findMany({ where: { customerId }, include: shortParts, orderBy: { createdAt: 'desc' }, take: 100 })
  return rows.map((row) => {
    const state = stateOf(row)
    return {
      feature: 'training', id: row.id, title: `Training for ${row.pet.name}`, line: `${row.provider.name} · ${row.name}`, ...labels[state], at: row.createdAt.toISOString(),
      // The trainer still owes a summary, but the owner has nothing to do any more.
      isCurrent: openPlanStates.includes(state) && state !== 'done', ask: state === 'offered' ? 'Read the plan and answer it' : state === 'accepted' ? `${rupees(row.pricePaise)} to pay` : '',
    }
  })
}

/** Plans to write and to finish. */
export async function work(providerId: string): Promise<PartnerItem[]> {
  const since = plusMinutes(new Date(), -REMIND_DAYS * DAY)
  const [visits, plans] = await Promise.all([
    db.petBooking.findMany({
      where: { providerId, service: { serviceType: 'assessment' }, order: { status: 'completed' }, completedAt: { gte: since } }, include: { pet: true }, orderBy: { completedAt: 'desc' }, take: 50,
    }).then(withoutPlan),
    db.petTrainingPlan.findMany({ where: { providerId, OR: [{ status: 'accepted' }, { continueAskedAt: { gte: since } }] }, include: shortParts, orderBy: { createdAt: 'desc' }, take: 200 }),
  ])
  const item = { feature: 'training', needsAnswer: false, isToday: true } as const
  return [
    ...visits.map((row) => ({
      ...item, id: row.orderId, title: `Plan for ${row.pet.name}`, line: `${row.customerName || 'Customer'} · assessed ${showDay(today(row.completedAt!))}`, label: 'Write the plan', tone: 'warning' as const, at: row.completedAt!.toISOString(),
    })),
    ...plans.flatMap((row) => {
      const hasAsked = row.continueAskedAt !== null
      if (!hasAsked && stateOf(row) !== 'done') return []
      const line = `${row.customerName || 'Customer'} · ${row.name}`
      return [{ ...item, id: row.id, title: `Training of ${row.pet.name}`, line, label: hasAsked ? 'Wants a new plan' : 'Write the summary', tone: 'warning' as const, at: (row.continueAskedAt ?? row.createdAt).toISOString() }]
    }),
  ]
}
const showDay = (day: string) => dateOf(day)!.toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })

/* ---------- Time limits ---------- */

/** Runs in the worker. A plan nobody answered is closed. */
export async function closeUnanswered() {
  const late = await db.petTrainingPlan.findMany({
    where: { answerBy: { lte: new Date() }, OR: [{ status: 'offered' }, { status: 'accepted', pack: { paidOnlinePaise: 0 } }] }, include: { pack: { include: { order: true } } }, orderBy: { answerBy: 'asc' }, take: 500,
  })
  for (const { id, customerId } of late.filter((row) => stateOf(row) === 'offered')) {
    await change(id, { customerId }, ['offered'], async (_tx, row) => {
      if (row.answerBy > new Date()) throw ApiError.conflict('It was just changed.', 'JUST_CHANGED')
      return { status: 'expired', reason: 'The plan was not answered in time.' }
    }).catch((error: unknown) => {
      // Answered at this very moment.
      if (!(error instanceof ApiError)) throw error
    })
  }
}
