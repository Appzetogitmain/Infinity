import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bookingSchema, providerPageSchema, providerSchema, slotsSchema } from '@contracts/pet-care'
import { adminSummarySchema } from '@contracts/pet-care/admin'
import { goingSchema, partnerItemSchema } from '@contracts/pet-care/features'
import { packSchema } from '@contracts/pet-care/packs'
import { earningsSchema, ownedServiceSchema, partnerBookingSchema } from '@contracts/pet-care/partner'
import { adminPlanSchema, assessmentSchema, pausedTrainerSchema, petTrialSchema, planSchema, trainingVisitSchema } from '@contracts/pet-care/training'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { onBookingPaid } from '../bookings.service'
import { addDays, dateOf, momentOf, plusMinutes, today } from '../days'
import { onPackPaid, packDue, settlePack } from '../packs.service'
import { petCareRoutes } from '../pet-care.routes'
import { keepTimeLimits } from '../time-limits'
import { oldestAssessment } from '../training.view'
import { told } from './told'

/** Training through the real routes: the assessment, the plan, its lessons and the final summary, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: async () => undefined }))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put' | 'delete'
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: Object.keys(answer.body.fieldErrors ?? {}) }
}

const start = addDays(today(), 2)
const clock = (day: string, time: string) => vi.setSystemTime(momentOf(day, time))
const base = {
  approvalStatus: 'approved', isActive: true, about: '', state: 'MP', pincode: '452001', area: '', image: '', photos: [], concerns: [], languages: [], addressLine: '12 MG Road', city: 'Indore',
  latitude: 22.72, longitude: 75.86, homeRadiusKm: 5, homeFeePaise: 10_000, visitFeePaise: 20_000, emergencyPhone: '', capacity: 1, commissionBps: 1_000, vetName: '', registrationNumber: '',
  registrationUntil: null, ownerName: 'Meera', species: ['dog'],
}
let trainer: string, rival: string, dog: string, assessment: string, lesson: string
const ids: Record<string, string> = {}

const addService = async (who: string, providerId: string, type: string, change: object = {}) =>
  call(who, 'post', `/partner/providers/${providerId}/services`, {
    type, name: type === 'lesson' ? 'One lesson' : 'First look', places: ['center', 'home'], prices: [{ species: 'dog', size: 'any', pricePaise: type === 'lesson' ? 60_000 : 50_000, minutes: 60 }], ...change,
  })
const open = (who: string, providerId: string) =>
  call(who, 'put', `/partner/providers/${providerId}/hours`, { week: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => ['center', 'home'].map((kind) => ({ weekday, kind, from: '09:00', to: '18:00' }))), closedDays: [] })

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 9_999_999)
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['trainer', 'partner'], ['rival', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  trainer = (await db.petProvider.create({ data: { ...base, works: ['training'], name: 'Good Dog', phone: '9000000001', ownerId: ids.trainer! } })).id
  rival = (await db.petProvider.create({ data: { ...base, works: ['training'], name: 'Calm Dog', phone: '9000000002', ownerId: ids.rival!, takesAggressive: true } })).id
  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful' })).data.id
  assessment = ownedServiceSchema.parse((await addService('trainer', trainer, 'assessment')).data).id
  lesson = ownedServiceSchema.parse((await addService('trainer', trainer, 'lesson')).data).id
  await open('trainer', trainer)
})
afterEach(() => void vi.useRealTimers())

const book = (day: string, change: object = {}, who = 'asha', time = '10:00', key?: string) =>
  call(who, 'post', `/providers/${trainer}/bookings`, { petId: dog, serviceId: assessment, place: 'center', startsAt: momentOf(day, time).toISOString(), expectedTotalPaise: 50_000, reason: 'Pulls on the leash', ...change }, key)
const act = (id: string, step: string, body?: object) => call('trainer', 'post', `/partner/providers/${trainer}/bookings/${id}/${step}`, body)
const booking = async (id: string) => bookingSchema.parse((await call('asha', 'get', `/bookings/${id}`)).data)
const hold = async (id: string) => {
  expect((await act(id, 'check-in', { isRightPet: true, isVaccinationChecked: true })).status).toBe(200)
  expect((await act(id, 'start')).status).toBe(200)
}
const complete = async (id: string) => {
  await hold(id)
  expect((await act(id, 'finish', { visitNote: 'Went well' })).status).toBe(200)
}
const assessed = async (day = start) => {
  const { id } = bookingSchema.parse((await book(day)).data)
  await act(id, 'confirm')
  clock(day, '10:00')
  await complete(id)
  return id
}
const words = {
  name: 'Walking on a leash', goals: 'Bruno walks next to you without pulling.', units: 3, pricePaise: 100_000, validDays: 30, method: 'Treats and praise, with short exercises.', isKind: true, ownerLessons: 2,
  skills: [{ name: 'Sit' }, { name: 'Heel' }],
}
const write = (assessmentId: string, change: object = {}) => call('trainer', 'post', `/partner/providers/${trainer}/training/plans`, { ...words, lessonServiceId: lesson, assessmentId, ...change })
const plan = async (id: string) => planSchema.parse((await call('asha', 'get', `/training/plans/${id}`)).data)
const onPlan = (id: string, method: Method, step: string, body?: object) => call('trainer', method, `/partner/providers/${trainer}/training/plans/${id}${step}`, body)
const offered = async (change?: object) => planSchema.parse((await write(await assessed(), change)).data)
const accept = async (id: string, change: object = {}, who = 'asha', key?: string) =>
  call(who, 'post', `/training/plans/${id}/accept`, { offeredAt: (await plan(id)).offeredAt, expectedTotalPaise: 100_000, isUnderstood: true, ...change }, key)
const pay = async (packId: string) => {
  const isUsed = await db.$transaction(async (tx) => onPackPaid(tx, packId, await packDue(tx, packId)))
  await settlePack(packId)
  return isUsed
}
/** A plan of 3 lessons for ₹1,000 that was paid. */
const paid = async (change?: object) => {
  const { id } = await offered(change)
  const { pack } = planSchema.parse((await accept(id)).data)
  expect(await pay(pack!.id)).toBe(true)
  return { id, packId: pack!.id }
}
const bookLesson = (packId: string, day: string, change: object = {}, who = 'asha', time = '10:00') => book(day, { serviceId: lesson, packId, expectedTotalPaise: 0, reason: '', ...change }, who, time)
const planned = async (packId: string, day: string) => {
  const { id } = bookingSchema.parse((await bookLesson(packId, day)).data)
  expect((await act(id, 'confirm')).status).toBe(200)
  return id
}
const taught = async (packId: string, day: string) => {
  const id = await planned(packId, day)
  clock(day, '10:00')
  await complete(id)
  return id
}
const pack = async (id: string) => packSchema.parse((await call('asha', 'get', `/packs/${id}`)).data)
const money = async () => earningsSchema.parse((await call('trainer', 'get', `/partner/providers/${trainer}/earnings`)).data)
const found = async (query = 'species=dog') => providerSchema.array().parse((await call('asha', 'get', `/providers?work=training&${query}`)).data).map(({ id }) => id)

describe('the assessment', () => {
  it('is found and booked like other services, and a lesson needs a plan', async () => {
    const list = providerSchema.array().parse((await call('asha', 'get', '/providers?work=training&species=dog')).data)
    // The rival has nothing to book yet. The price of a lesson is not the price to begin with.
    expect(list.find(({ id }) => id === trainer)).toMatchObject({ fromPaise: 50_000 })
    expect(providerPageSchema.parse((await call('asha', 'get', `/providers/${trainer}`)).data).services).toHaveLength(2)
    expect(slotsSchema.parse((await call('asha', 'get', `/providers/${trainer}/slots?day=${start}&place=center&minutes=60`)).data).length).toBeGreaterThan(3)
    expect((await book(start, { serviceId: lesson, expectedTotalPaise: 60_000 })).code).toBe('NO_PLAN')
    expect((await book(start)).status).toBe(201)
    expect(assessmentSchema.array().parse((await call('asha', 'get', '/training/assessments')).data)).toMatchObject([{ status: 'requested', pet: { name: 'Bruno' } }])
    expect((await call('ravi', 'get', '/training/assessments')).data).toEqual([])
  })

  it('and a lesson are never extras of something else', async () => {
    expect((await addService('trainer', trainer, 'lesson', { isAddOn: true })).fields).toEqual(['isAddOn'])
    expect((await addService('trainer', trainer, 'bathing')).fields).toEqual(['type'])
  })

  it('at home shows the trainer the address only from the yes to a cancellation', async () => {
    const address = { line: '7 Palm Street', landmark: '', city: 'Indore', pincode: '452001', location: { latitude: 22.72, longitude: 75.86 } }
    const { id } = (await book(start, { place: 'home', address, expectedTotalPaise: 60_000 })).data
    const seen = async () => partnerBookingSchema.parse((await call('trainer', 'get', `/partner/providers/${trainer}/bookings/${id}`)).data)
    expect(await seen()).toMatchObject({ address: null, area: 'Indore 452001', customer: { phone: '' } })
    await act(id, 'confirm')
    expect(await seen()).toMatchObject({ address: { line: '7 Palm Street' }, customer: { phone: 'asha' } })
    await call('asha', 'post', `/bookings/${id}/cancel`, {})
    expect(await seen()).toMatchObject({ address: null, customer: { phone: '' } })
  })
  it('of an aggressive pet is only for a trainer with experience', async () => {
    await call('asha', 'put', `/pets/${dog}`, { name: 'Bruno', species: 'dog', size: 'large', temperament: 'aggressive' })
    expect((await book(start)).code).toBe('NEEDS_SPECIALIST')
    expect((await call('asha', 'post', `/providers/${trainer}/quote`, { petId: dog, serviceId: assessment, place: 'center' })).code).toBe('NEEDS_SPECIALIST')
    const { id } = (await addService('rival', rival, 'assessment')).data
    await open('rival', rival)
    const answer = await call('asha', 'post', `/providers/${rival}/bookings`, { petId: dog, serviceId: id, place: 'center', startsAt: momentOf(start, '10:00').toISOString(), expectedTotalPaise: 50_000 })
    expect(answer.status).toBe(201)
  })
})

describe('the plan', () => {
  it('cannot be written before the assessment is finished', async () => {
    const { id } = bookingSchema.parse((await book(start)).data)
    expect((await write(id)).code).toBe('NO_ASSESSMENT')
    await act(id, 'confirm')
    expect((await write(id)).code).toBe('NO_ASSESSMENT')
    expect((await write(crypto.randomUUID())).status).toBe(404)
    clock(start, '10:00')
    await complete(id)
    expect((await call('rival', 'post', `/partner/providers/${rival}/training/plans`, { ...words, lessonServiceId: lesson, assessmentId: id })).status).toBe(404)
    const at = `/partner/providers/${trainer}`
    expect(assessmentSchema.array().parse((await call('trainer', 'get', `${at}/training/assessments`)).data)).toMatchObject([{ id }])
    expect(partnerItemSchema.array().parse((await call('trainer', 'get', `${at}/work`)).data)).toMatchObject([{ id, feature: 'training', label: 'Write the plan' }])
    expect((await write(id)).status).toBe(201)
    expect((await call('trainer', 'get', `${at}/training/assessments`)).data).toEqual([])
    expect((await call('trainer', 'get', `${at}/work`)).data).toEqual([])
    expect(trainingVisitSchema.parse((await call('asha', 'get', `/training/bookings/${id}`)).data)).toMatchObject({ planId: expect.any(String), hasBite: false })
  })

  it('needs a promise without cruel tools, a lesson that fits, and no more owner lessons than lessons', async () => {
    const id = await assessed()
    expect((await write(id, { isKind: false })).fields).toEqual(['isKind'])
    expect((await write(id, { ownerLessons: 4 })).fields).toEqual(['ownerLessons'])
    expect((await write(id, { lessonServiceId: assessment })).fields).toEqual(['lessonServiceId'])
    expect((await write(id, { skills: [] })).fields).toEqual(['skills'])
    expect(table('petTrainingPlan')).toEqual([])
  })

  it('is one open plan for a pet, also when it is sent twice at the same moment', async () => {
    const id = await assessed()
    const answers = await Promise.all([write(id), write(id)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(answers.find(({ status }) => status === 409)!.code).toBe('PLAN_OPEN')
    expect(JSON.stringify(table('petTrainingPlan'))).not.toContain('without pulling')
  })

  it('is read and declined only by its owner', async () => {
    const { id } = await offered()
    expect(await plan(id)).toMatchObject({ state: 'offered', method: words.method, ownerLessons: 2, goals: words.goals, skills: [{ name: 'Sit', state: 'new' }, { name: 'Heel' }], pack: null })
    expect(goingSchema.array().parse((await call('asha', 'get', '/going')).data)).toMatchObject([{ id, ask: 'Read the plan and answer it', isCurrent: true }])
    expect((await call('ravi', 'get', `/training/plans/${id}`)).status).toBe(404)
    expect((await call('ravi', 'post', `/training/plans/${id}/decline`, { reason: 'No reason' })).status).toBe(404)
    expect((await call('rival', 'get', `/partner/providers/${rival}/training/plans/${id}`)).status).toBe(404)
    expect((await call('asha', 'post', `/training/plans/${id}/decline`, { reason: 'Too expensive' })).data).toMatchObject({ state: 'declined', reason: 'Too expensive' })
    expect((await accept(id)).code).toBe('WRONG_STATE')
    // A better offer can follow without a new assessment.
    expect((await write((await plan(id)).assessment.id, { pricePaise: 80_000 })).status).toBe(201)
  })

  it('can be written again after a no, with the same assessment', async () => {
    const first = await offered()
    const seen = async (id: string) => planSchema.parse((await call('trainer', 'get', `/partner/providers/${trainer}/training/plans/${id}`)).data)
    expect((await seen(first.id)).canWriteNext).toBe(false)
    await call('asha', 'post', `/training/plans/${first.id}/decline`, { reason: 'Too many lessons' })
    expect((await seen(first.id)).canWriteNext).toBe(true)
    expect((await write(first.assessment.id, { units: 2 })).status).toBe(201)
    expect((await seen(first.id)).canWriteNext).toBe(false)
  })

  it('is accepted as it was read, once, and starts with the payment', async () => {
    const { id, offeredAt } = await offered()
    expect((await accept(id, { isUnderstood: false })).fields).toEqual(['isUnderstood'])
    expect((await accept(id, { expectedTotalPaise: 1 })).code).toBe('PRICE_CHANGED')
    vi.setSystemTime(Date.now() + 1_000)
    expect((await onPlan(id, 'put', '', { ...words, lessonServiceId: lesson, units: 4 })).data.units).toBe(4)
    expect((await accept(id, { offeredAt })).code).toBe('PLAN_CHANGED')
    const answers = await Promise.all([accept(id), accept(id)])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    expect(table('petPack')).toHaveLength(1)
    const waiting = await plan(id)
    expect(waiting).toMatchObject({ state: 'accepted', canBook: false, pack: { kind: 'training', units: 4, duePaise: 100_000, space: null } })
    const packId = waiting.pack!.id
    expect((await bookLesson(packId, addDays(start, 1))).code).toBe('PACK_ENDED')
    expect((await onPlan(id, 'post', '/withdraw', { reason: 'I am away' })).code).toBe('WRONG_STATE')
    expect(await pay(packId)).toBe(true)
    expect(await plan(id)).toMatchObject({ state: 'active', canBook: true, pack: { left: 4, endsOn: addDays(start, 30) } })
    expect((await onPlan(id, 'put', '', { ...words, lessonServiceId: lesson })).code).toBe('WRONG_STATE')
  })

  it('answers a repeated request with the same plan', async () => {
    const { id } = await offered()
    const [first, again] = [await accept(id, {}, 'asha', 'the-same-key'), await accept(id, {}, 'asha', 'the-same-key')]
    expect(again.data.pack.id).toBe(first.data.pack.id)
    expect(table('petPack')).toHaveLength(1)
  })

  it('can be answered again when it was not paid, and is closed when nobody answers', async () => {
    const { id } = await offered()
    await accept(id)
    vi.setSystemTime(Date.now() + 61 * 60_000)
    await keepTimeLimits()
    expect(await plan(id)).toMatchObject({ state: 'offered', pack: null })
    expect((await accept(id)).data.state).toBe('accepted')
    vi.setSystemTime(Date.now() + 61 * 60_000)
    await keepTimeLimits()
    clock(addDays(start, 15), '10:00')
    expect((await accept(id)).code).toBe('TOO_LATE')
    await keepTimeLimits()
    expect((await plan(id)).state).toBe('expired')
  })

  it('keeps its lesson bookable: the service cannot be switched off or lose its price', async () => {
    await offered()
    const change = (more: object) => call('trainer', 'put', `/partner/providers/${trainer}/services/${lesson}`, {
      type: 'lesson', name: 'One lesson', places: ['center'], prices: [{ species: 'dog', size: 'any', pricePaise: 70_000, minutes: 60 }], ...more,
    })
    expect((await change({ isActive: false })).code).toBe('PLAN_OPEN')
    expect((await change({ prices: [{ species: 'dog', size: 'small', pricePaise: 70_000, minutes: 60 }] })).fields).toEqual(['prices'])
    expect((await change({ type: 'assessment' })).code).toBe('PLAN_OPEN')
    expect((await change({})).status).toBe(200)
  })
})

describe('the lessons', () => {
  it('go from the plan to the summary, and used lessons match finished ones', async () => {
    const { id, packId } = await paid()
    const before = await money()
    // The assessment was not paid, so nothing is earned yet.
    expect(before.soldPaise).toBe(0)
    const first = await planned(packId, addDays(start, 1))
    expect(await booking(first)).toMatchObject({ totalPaise: 0, duePaise: 0, visitFeePaise: 0, paymentStatus: 'not_needed', pack: { id: packId } })
    expect(await plan(id)).toMatchObject({ used: 0, pack: { left: 3, booked: 1 } })
    clock(addDays(start, 1), '10:00')
    await hold(first)
    expect((await plan(id)).used).toBe(0)
    await act(first, 'finish', { visitNote: 'Well done' })
    expect((await act(first, 'finish', {})).status).toBe(409)
    expect(await plan(id)).toMatchObject({ used: 1, pack: { left: 2, booked: 0 } })
    expect((await money())).toMatchObject({ soldPaise: 33_333, commissionPaise: 3_333 })

    expect((await onPlan(id, 'put', `/lessons/${first}`, { ownerCame: true })).data).toMatchObject({ ownerCame: 1, lessons: [{ id: first, ownerCame: true }] })
    expect((await onPlan(id, 'put', '/skills', { skills: [{ name: 'Sit', state: 'done' }, { name: 'Heel', state: 'practising' }] })).data.skills).toMatchObject([{ state: 'done' }, { state: 'practising' }])
    expect((await onPlan(id, 'post', '/homework', { text: 'Ten minutes a day', videoUrl: 'http://example.com/a' })).fields).toEqual(['videoUrl'])
    const { homework } = planSchema.parse((await onPlan(id, 'post', '/homework', { text: 'Ten minutes a day', videoUrl: 'https://example.com/a' })).data)
    const done = await call('asha', 'post', `/training/plans/${id}/homework/${homework[0]!.id}/done`, { isDone: true })
    expect(done.data.homework[0].doneAt).not.toBeNull()
    expect((await call('ravi', 'post', `/training/plans/${id}/homework/${homework[0]!.id}/done`, { isDone: true })).status).toBe(404)
    expect((await onPlan(id, 'put', `/homework/${homework[0]!.id}`, { text: 'Five minutes a day' })).data.homework[0]).toMatchObject({ text: 'Five minutes a day', doneAt: null })
    expect((await onPlan(id, 'delete', `/homework/${homework[0]!.id}`)).data.homework).toEqual([])

    expect((await onPlan(id, 'post', '/finish', { summary: 'Bruno walks well now.' })).code).toBe('LESSONS_LEFT')
    await taught(packId, addDays(start, 2))
    await taught(packId, addDays(start, 3))
    const last = await plan(id)
    expect(last).toMatchObject({ state: 'done', used: 3, pack: { status: 'finished', left: 0 } })
    expect(last.lessons.filter(({ status }) => status === 'completed')).toHaveLength(last.used)
    expect((await bookLesson(packId, addDays(start, 4))).code).toBe('PACK_ENDED')
    // The parts add up to the whole price, and no booking adds to it.
    expect(await money()).toMatchObject({ soldPaise: 100_000, commissionPaise: 10_000, duePaise: 90_000 })
    expect((await call('trainer', 'get', `/partner/providers/${trainer}/work`)).data).toMatchObject([{ id, label: 'Write the summary' }])
    expect((await onPlan(id, 'post', '/finish', { summary: 'Bruno walks well now.' })).data).toMatchObject({ state: 'finished' })
    expect(await plan(id)).toMatchObject({ summary: 'Bruno walks well now.', canContinue: true })
    expect((await call('trainer', 'get', `/partner/providers/${trainer}/work`)).data).toEqual([])
  })

  it('are only for this pet, this trainer, this lesson and this time', async () => {
    const { packId } = await paid()
    const day = addDays(start, 1)
    const other = (await call('asha', 'post', '/pets', { name: 'Kali', species: 'dog', size: 'small', temperament: 'calm' })).data.id
    const second = (await addService('trainer', trainer, 'lesson')).data.id
    expect((await bookLesson(packId, day, { petId: other })).fields).toEqual(['packId'])
    expect((await bookLesson(packId, day, { serviceId: second })).fields).toEqual(['packId'])
    expect((await bookLesson(packId, day, { serviceId: assessment })).fields).toEqual(['packId'])
    expect((await bookLesson(packId, day, { expectedTotalPaise: 60_000 })).code).toBe('PRICE_CHANGED')
    const strange = (await call('ravi', 'post', '/pets', { name: 'Rex', species: 'dog', size: 'large', temperament: 'calm' })).data.id
    expect((await bookLesson(packId, day, { petId: strange }, 'ravi')).fields).toEqual(['packId'])
    clock(addDays(start, 5), '10:00')
    expect((await bookLesson(packId, addDays(start, 31))).fields).toEqual(['startsAt'])
    expect((await bookLesson(packId, addDays(start, 30))).status).toBe(201)
  })

  it('are never booked more often than they were bought, also at the same moment', async () => {
    const { packId } = await paid({ units: 2 })
    const answers = await Promise.all([1, 2, 3].map((n) => bookLesson(packId, addDays(start, n))))
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 201, 409])
    expect(answers.find(({ status }) => status === 409)!.code).toBe('PACK_EMPTY')
    // Declined or cancelled by the trainer: the lesson is free again.
    const [one, two] = answers.filter(({ status }) => status === 201).map(({ data }) => data.id as string) as [string, string]
    await act(one, 'decline', { reason: 'I am ill' })
    await act(two, 'confirm')
    await act(two, 'cancel', { reason: 'I am ill' })
    expect(await pack(packId)).toMatchObject({ left: 2, booked: 0 })
    expect(table('petPackEntry')).toHaveLength(1)
  })

  it('cost nothing when they are cancelled late, but not after the start', async () => {
    const { packId } = await paid()
    const day = addDays(start, 1)
    const late = await planned(packId, day)
    clock(day, '09:30')
    expect((await call('asha', 'post', `/bookings/${late}/cancel`, {})).data).toMatchObject({ status: 'cancelled', refundPaise: 0 })
    expect(await pack(packId)).toMatchObject({ left: 3, booked: 0 })
    const missed = await planned(packId, addDays(start, 2))
    clock(addDays(start, 2), '10:10')
    expect((await booking(missed)).canCancel).toBe(false)
    expect((await call('asha', 'post', `/bookings/${missed}/cancel`, {})).code).toBe('STARTED')
    // The trainer wrote nothing down for a day, so the owner is not stuck.
    clock(addDays(start, 3), '11:30')
    expect((await call('asha', 'post', `/bookings/${missed}/cancel`, {})).data.status).toBe('cancelled')
  })

  it('that the trainer never wrote down end by themselves, and do not cost the time of the plan', async () => {
    const { id, packId } = await paid()
    clock(addDays(start, 25), '10:00')
    const begun = await planned(packId, addDays(start, 29))
    const never = await planned(packId, addDays(start, 30))
    clock(addDays(start, 29), '10:00')
    await hold(begun)
    clock(addDays(start, 30), '10:30')
    await keepTimeLimits()
    expect((await booking(begun)).status).toBe('in_service')
    clock(addDays(start, 31), '11:30')
    await keepTimeLimits()
    // One that was started was held. The trainer did not come to the other, so its unit is still there, with time to use it or get it back.
    expect((await booking(begun)).status).toBe('completed')
    expect((await booking(never)).status).toBe('cancelled')
    expect(await plan(id)).toMatchObject({ state: 'active', used: 1, pack: { left: 2, booked: 0, endsOn: addDays(start, 45), canCancel: true, cancelRefundPaise: 66_666 } })
  })

  it('that the trainer cancels on the last day can still be made up', async () => {
    const { packId } = await paid()
    clock(addDays(start, 25), '10:00')
    const last = await planned(packId, addDays(start, 30))
    clock(addDays(start, 30), '08:00')
    await act(last, 'cancel', { reason: 'I am ill' })
    expect(await pack(packId)).toMatchObject({ left: 3, endsOn: addDays(start, 44) })
  })

  it('that are missed cost nothing once, and are used up after that', async () => {
    const { id, packId } = await paid({ units: 2 })
    const miss = async (n: number) => {
      const day = addDays(start, n)
      const lessonId = await planned(packId, day)
      clock(day, '10:20')
      expect((await act(lessonId, 'no-show')).data.status).toBe('no_show')
    }
    expect((await plan(id)).freeMissesLeft).toBe(1)
    await miss(1)
    expect(await plan(id)).toMatchObject({ missed: 0, freeMissesLeft: 0, pack: { left: 2, booked: 0 } })
    await miss(2)
    expect(await plan(id)).toMatchObject({ used: 0, missed: 1, state: 'active', pack: { left: 1 } })
    await miss(3)
    expect(await plan(id)).toMatchObject({ used: 0, missed: 2, state: 'done', pack: { status: 'finished', left: 0 } })
    expect((await money()).soldPaise).toBe(100_000)
  })

  it('that are left are given back at the price paid for each, after the booked ones are cancelled', async () => {
    const { id, packId } = await paid()
    await taught(packId, addDays(start, 1))
    const next = await planned(packId, addDays(start, 2))
    expect((await call('asha', 'post', `/packs/${packId}/cancel`, {})).code).toBe('DAYS_BOOKED')
    expect(await pack(packId)).toMatchObject({ canCancel: false, cancelRefundPaise: 0 })
    await call('asha', 'post', `/bookings/${next}/cancel`, {})
    expect((await pack(packId)).cancelRefundPaise).toBe(66_666)
    expect((await call('asha', 'post', `/packs/${packId}/cancel`, { reason: 'We move' })).data).toMatchObject({ status: 'cancelled', refundPaise: 66_666, left: 0 })
    expect(table('walletEntry')).toMatchObject([{ amountPaise: 66_666, reference: `pet-refund:${packId}` }])
    expect(await plan(id)).toMatchObject({ state: 'cancelled', reason: 'We move', canContinue: true })
    expect(await money()).toMatchObject({ soldPaise: 33_334 })
  })

  it('end with the last day, but a lesson that still goes on can be finished', async () => {
    const { id, packId } = await paid()
    clock(addDays(start, 25), '10:00')
    const last = await planned(packId, addDays(start, 30))
    clock(addDays(start, 30), '10:00')
    await hold(last)
    clock(addDays(start, 31), '00:10')
    await keepTimeLimits()
    expect((await plan(id)).state).toBe('active')
    expect((await call('asha', 'post', `/packs/${packId}/cancel`, {})).status).toBe(409)
    await act(last, 'finish', {})
    await keepTimeLimits()
    expect(await plan(id)).toMatchObject({ state: 'done', used: 1, pack: { status: 'expired', left: 0, refundPaise: 0 } })
    expect((await money()).soldPaise).toBe(100_000)
  })

  it('go on with a trainer who is full, who takes no new pets', async () => {
    const { packId } = await paid()
    await call('trainer', 'put', `/partner/providers/${trainer}/accepting`, { isAccepting: false })
    expect((await book(addDays(start, 1))).code).toBe('NOT_ACCEPTING')
    expect((await bookLesson(packId, addDays(start, 1))).status).toBe(201)
  })

  it('can have an extra that the owner agreed to, which is paid beside the plan', async () => {
    const { packId } = await paid()
    const id = await planned(packId, addDays(start, 1))
    clock(addDays(start, 1), '10:00')
    await hold(id)
    await act(id, 'extras', { name: 'A longer leash', amountPaise: 10_000 })
    const line = (await booking(id)).lines.find(({ status }) => status === 'proposed')!
    expect((await call('asha', 'post', `/bookings/${id}/extras/${line.id}`, { approve: true })).data).toMatchObject({ totalPaise: 10_000, duePaise: 10_000, paymentStatus: 'due' })
    await act(id, 'finish', {})
    expect((await act(id, 'cash', { amountPaise: 10_000 })).data).toMatchObject({ duePaise: 0, paymentStatus: 'paid' })
    expect((await money()).soldPaise).toBe(43_333)
    expect((await pack(packId)).left).toBe(2)
  })

  it('that are not in a plan are never free: an assessment is paid as a normal booking', async () => {
    const id = bookingSchema.parse((await book(start)).data).id
    await act(id, 'confirm')
    expect(await db.$transaction((tx) => onBookingPaid(tx, id, 50_000))).toBe(true)
    clock(start, '10:00')
    await complete(id)
    expect(await money()).toMatchObject({ soldPaise: 50_000, commissionPaise: 5_000 })
  })
})

describe('going on', () => {
  it('needs no new assessment for 12 months', async () => {
    const { id, packId } = await paid({ units: 1, ownerLessons: 1 })
    expect((await call('asha', 'post', `/training/plans/${id}/continue`)).code).toBe('WRONG_STATE')
    await taught(packId, addDays(start, 1))
    await onPlan(id, 'post', '/finish', { summary: 'Bruno walks well now.' })
    expect((await call('asha', 'post', `/training/plans/${id}/continue`)).data.hasAskedToContinue).toBe(true)
    expect((await call('trainer', 'get', `/partner/providers/${trainer}/work`)).data).toMatchObject([{ id, label: 'Wants a new plan' }])
    const { assessment: old } = await plan(id)
    expect((await write(old.id)).status).toBe(201)
    expect((await call('trainer', 'get', `/partner/providers/${trainer}/work`)).data).toEqual([])
    expect(await plan(id)).toMatchObject({ canContinue: false, hasAskedToContinue: false })
  })

  it('needs a new one after that', async () => {
    const id = await assessed()
    Object.assign(table('petBooking')[0]!, { completedAt: dateOf(addDays(oldestAssessment(), -1)) })
    expect((await write(id)).code).toBe('NO_ASSESSMENT')
    expect(oldestAssessment('2028-01-31')).toBe('2027-01-31')
  })
})

describe('when something goes wrong', () => {
  it('a report about cruelty hides the trainer until our team has looked', async () => {
    const { id, packId } = await paid()
    const lessonId = await planned(packId, addDays(start, 1))
    expect(await found()).toContain(trainer)
    // Not by the trainer, and not for another kind of problem.
    await call('trainer', 'post', `/partner/providers/${trainer}/incidents`, { orderId: lessonId, kind: 'cruelty' })
    await call('asha', 'post', '/incidents', { orderId: lessonId, kind: 'conflict' })
    expect(await found()).toContain(trainer)
    expect((await call('ravi', 'post', '/incidents', { orderId: lessonId, kind: 'cruelty' })).status).toBe(404)
    expect((await call('asha', 'post', '/incidents', { orderId: lessonId, kind: 'cruelty', note: 'He was hit' })).status).toBe(201)

    expect(await found()).not.toContain(trainer)
    expect((await call('asha', 'get', `/providers/${trainer}`)).status).toBe(404)
    expect((await book(addDays(start, 2))).status).toBe(404)
    expect((await bookLesson(packId, addDays(start, 2))).status).toBe(404)
    expect(await plan(id)).toMatchObject({ canBook: false, provider: { isAvailable: false } })
    expect((await call('trainer', 'get', '/partner/providers')).data[0].pauseReason).toBe('Our team is looking at a report.')
    // What was planned stays, and the owner can still cancel it.
    expect((await booking(lessonId)).canCancel).toBe(true)
    const paused = pausedTrainerSchema.array().parse((await call('admin', 'get', '/admin/training/paused')).data)
    expect(paused).toMatchObject([{ id: trainer, reports: [{ note: 'He was hit' }, { note: '' }] }])
    const summary = adminSummarySchema.parse((await call('admin', 'get', '/admin/summary')).data)
    expect(summary.alerts).toContainEqual(expect.objectContaining({ feature: 'training', value: 1, isUrgent: true }))
    expect((await call('admin', 'put', `/admin/providers/${trainer}/pause`, { reason: '' })).status).toBe(200)
    expect(await found()).toContain(trainer)
    expect((await bookLesson(packId, addDays(start, 2))).status).toBe(201)
  })

  it('nobody can hide a trainer they only asked', async () => {
    const { id } = (await book(start)).data
    expect((await call('asha', 'post', '/incidents', { orderId: id, kind: 'cruelty' })).status).toBe(201)
    expect(await found()).toContain(trainer)
  })

  it('a plan of a paused trainer is not accepted, and lessons nobody could book are given back', async () => {
    const { packId } = await paid()
    Object.assign(table('petProvider').find(({ id }) => id === trainer)!, { pausedAt: new Date(), pauseReason: 'Report' })
    clock(addDays(start, 31), '00:10')
    await keepTimeLimits()
    expect(await pack(packId)).toMatchObject({ status: 'cancelled', refundPaise: 100_000, left: 0 })
    expect((await money()).soldPaise).toBe(0)
  })

  it('a bite stops the lesson, and is shown with it', async () => {
    const { packId } = await paid()
    const id = await planned(packId, addDays(start, 1))
    clock(addDays(start, 1), '10:00')
    await act(id, 'check-in', { isRightPet: true, isVaccinationChecked: true })
    await call('trainer', 'post', `/partner/providers/${trainer}/incidents`, { orderId: id, kind: 'bite', note: 'Bit the hand' })
    expect((await act(id, 'refuse', { reason: 'aggression', note: 'Bruno bit me' })).data.status).toBe('refused')
    expect(trainingVisitSchema.parse((await call('asha', 'get', `/training/bookings/${id}`)).data).hasBite).toBe(true)
    // Not a finished lesson, so none is used.
    expect(await pack(packId)).toMatchObject({ left: 3, booked: 0 })
    expect((await call('ravi', 'get', `/training/bookings/${id}`)).status).toBe(404)
  })
})

it('shows the trial of a daycare only while the owner shares the health records', async () => {
  await db.petTrial.create({ data: { providerId: rival, petId: dog, orderId: crypto.randomUUID(), result: 'failed', energy: 'active', note: 'Growled at small dogs' } })
  const { id } = (await book(start)).data
  await act(id, 'confirm')
  const at = `/partner/providers/${trainer}/training`
  expect((await call('trainer', 'get', `${at}/bookings/${id}/trials`)).code).toBe('NO_CONSENT')
  await call('asha', 'post', `/pets/${dog}/consents`, { providerId: trainer, days: 30 })
  expect(petTrialSchema.array().parse((await call('trainer', 'get', `${at}/bookings/${id}/trials`)).data)).toMatchObject([{ provider: 'Calm Dog', result: 'failed' }])
  expect(table('auditLog').filter(({ action }) => action === 'pet-care.trial.read')).toHaveLength(1)
  expect((await call('rival', 'get', `/partner/providers/${rival}/training/bookings/${id}/trials`)).status).toBe(404)
  clock(start, '10:00')
  await complete(id)
  expect((await call('trainer', 'get', `${at}/bookings/${id}/trials`)).status).toBe(403)
  const { data } = await write(id)
  expect(data.canReadTrials).toBe(true)
  expect((await call('trainer', 'get', `${at}/plans/${data.id}/trials`)).data).toHaveLength(1)
  await call('asha', 'delete', `/pets/${dog}/consents/${trainer}`)
  expect((await call('trainer', 'get', `${at}/plans/${data.id}/trials`)).status).toBe(403)
})

it('hides the phone number of the owner until the assessment is confirmed, and private words from our team', async () => {
  const { id } = (await book(start)).data
  const seen = async () => partnerBookingSchema.parse((await call('trainer', 'get', `/partner/providers/${trainer}/bookings/${id}`)).data)
  expect((await seen()).customer.phone).toBe('')
  await act(id, 'confirm')
  expect((await seen()).customer.phone).toBe('asha')
  clock(start, '10:00')
  await complete(id)
  await write(id)
  const { data } = await call('admin', 'get', '/admin/training/plans')
  expect(adminPlanSchema.array().parse(data)).toMatchObject([{ state: 'offered', method: words.method, skills: 2, skillsDone: 0, trainer: { isPaused: false } }])
  expect(JSON.stringify(data)).not.toContain(words.goals)
})

describe('messages to the phone of the owner', () => {
  it('tell about the plan, the homework and the end', async () => {
    const { id, packId } = await paid()
    await onPlan(id, 'post', '/homework', { text: 'Five minutes a day' })
    expect(told(id).slice(0, 1)).toEqual(['Your training plan is ready'])
    expect(told(id)).toContain('There is new homework')
    expect(told(packId)).toEqual(['Your pack is ready'])
  })
})
