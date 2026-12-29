import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { alertSchema, goingSchema, partnerItemSchema } from '@contracts/pet-care/features'
import { adminFarmVisitSchema, farmOfferSchema, farmServiceSchema, farmVisitSchema, farmWordsSchema, treatmentSchema } from '@contracts/pet-care/livestock'
import { earningsSchema } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, dateOf, momentOf, plusMinutes, today } from '../days'
import { farmPrice, suggestedStart, travelMinutes, waitingUntil } from '../livestock.rules'
import { onVisitPaid, visitDue } from '../livestock.service'
import { petCareRoutes } from '../pet-care.routes'
import { keepTimeLimits } from '../time-limits'
import { lastBody, told } from './told'

/** Farm visits through the real routes, from the search to the payout, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: async () => undefined }))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put'
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: Object.keys(answer.body.fieldErrors ?? {}) }
}

const day = addDays(today(), 5)
const clock = (on: string, time: string) => vi.setSystemTime(momentOf(on, time))
/** About 11.1 km north of the vet: 12 started km, of which 2 are free. */
const farm = { latitude: 22.82, longitude: 75.86 }
const address = { label: 'Home', line: 'House 4, near the well', landmark: '', city: 'Sanwer', pincode: '453551', location: farm }
const total = 30_000 + 10 * 2_000 + 10 * 1_000
let vet: string, far: string, service: string

const account = async (token: string, role: string) => {
  const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
  await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt: plusMinutes(new Date(), 999_999) } })
  return id
}
const addVet = async (ownerId: string, name: string, latitude: number) =>
  (await db.petProvider.create({
    data: {
      ownerId, works: ['livestock'], name, species: ['other'], about: '', state: 'MP', pincode: '452001', area: 'Palasia', image: '', photos: [], concerns: [], languages: ['Hindi'],
      addressLine: '12 MG Road', city: 'Indore', latitude, longitude: 75.86, homeRadiusKm: 60, homeFeePaise: 0, visitFeePaise: 0, emergencyPhone: '', capacity: 1, commissionBps: 1_000,
      vetName: 'Dr. Rao', registrationNumber: 'MP-1234', registrationUntil: dateOf(addDays(today(), 60)), phone: '9000000001', ownerName: 'Meera', approvalStatus: 'approved', isActive: true,
    },
  })).id
const offered = { kind: 'health_visit', animals: ['cattle', 'goat'], visitFeePaise: 30_000, perAnimalPaise: 2_000, travelPerKmPaise: 1_000, freeKm: 2, minutes: 60 }

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  await account('asha', 'customer')
  await account('ravi', 'customer')
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt: plusMinutes(new Date(), 999_999) } })
  clock(today(), '10:00')
  vet = await addVet(await account('vet', 'partner'), 'Farm Vet', 22.72)
  far = await addVet(await account('rival', 'partner'), 'Far Vet', 22.5)
  service = farmServiceSchema.parse((await call('vet', 'post', `/partner/providers/${vet}/farm-services`, offered)).data).id
  await call('rival', 'post', `/partner/providers/${far}/farm-services`, offered)
})
afterEach(() => void vi.useRealTimers())

const herd = { animal: 'cattle', count: 10, farmName: 'Verma Dairy', tags: ['A-1', 'A-2'] }
const problem = '  गाय दूध कम दे रही है\nand does not eat '
const ask = (change: object = {}, who = 'asha', key?: string) =>
  call(who, 'post', '/farm-visits', { serviceId: service, herd, address, problem, isOutbreak: false, wish: { day, part: 'morning' }, expectedTotalPaise: total, ...change }, key)
const partner = (id: string, step: string, body?: object) => call('vet', 'post', `/partner/providers/${vet}/farm-visits/${id}/${step}`, body)
const seen = async (id: string) => farmVisitSchema.parse((await call('vet', 'get', `/partner/providers/${vet}/farm-visits/${id}`)).data)
const visit = async (id: string) => farmVisitSchema.parse((await call('asha', 'get', `/farm-visits/${id}`)).data)
const offers = async (query: object = {}) => {
  const answer = await call('asha', 'get', `/farm-offers?${new URLSearchParams({ latitude: '22.82', longitude: '75.86', animal: 'cattle', count: '10', kind: 'health_visit', ...query })}`)
  return z.array(farmOfferSchema).parse(answer.data)
}
const pay = (id: string, paise: number) => db.$transaction((tx) => onVisitPaid(tx, id, paise))
const refunds = () => table('walletEntry').filter(({ kind }) => kind === 'refund').map(({ amountPaise }) => amountPaise)
const at = (time: string, on = day) => momentOf(on, time).toISOString()

const asked = async (change?: object) => farmVisitSchema.parse((await ask(change)).data).id
const confirmed = async (time = '09:00', change?: object) => {
  const id = await asked(change)
  expect((await partner(id, 'confirm', { startsAt: at(time) })).status).toBe(200)
  return id
}
const paid = async () => {
  const id = await confirmed()
  expect(await pay(id, total)).toBe(true)
  return id
}
const arrived = async () => {
  const id = await paid()
  clock(day, '09:05')
  expect((await partner(id, 'arrive', { at: at('09:05'), location: farm })).status).toBe(200)
  return id
}
const medicine = { name: 'Oxytetracycline', dose: '10 ml', courseDays: 3, waiting: { milkDays: 7, meatDays: 21 } }
const note = (change: object = {}) => ({ clientId: crypto.randomUUID(), madeAt: new Date().toISOString(), animal: 'A-1', finding: 'बुखार 40°', treatment: 'Injection', medicine, ...change })

describe('rules', () => {
  it('counts each started km after the free ones', () => {
    const prices = { visitFeePaise: 30_000, perAnimalPaise: 0, travelPerKmPaise: 1_000, freeKm: 2 }
    expect([0, 2_000, 2_001, 11_120].map((meters) => farmPrice(prices, { count: 5 }, meters).travelPaise)).toEqual([0, 0, 1_000, 10_000])
    expect(travelMinutes(0)).toBe(5)
    expect(travelMinutes(11_120)).toBe(30)
  })
  it('counts the waiting period from the last dose', () => {
    const made = momentOf('2026-12-20', '23:30')
    expect(waitingUntil({ ...medicine, courseDays: 1 }, made)).toEqual({ milkUntil: '2026-12-27', meatUntil: '2027-01-10' })
    expect(waitingUntil(medicine, made).milkUntil).toBe('2026-12-29')
    expect(waitingUntil({ ...medicine, waiting: null }, made)).toEqual({ milkUntil: null, meatUntil: null })
  })
  it('suggests the wished part of the day, or as soon as the drive allows', () => {
    const now = momentOf('2026-12-20', '08:01')
    expect(suggestedStart({ day: '2026-12-20', part: 'afternoon' }, 30, now)).toEqual(momentOf('2026-12-20', '12:00'))
    expect(suggestedStart({ day: '2026-12-20', part: 'morning' }, 30, now)).toEqual(momentOf('2026-12-20', '09:00'))
    expect(suggestedStart(null, 30, now)).toEqual(momentOf('2026-12-20', '09:00'))
  })
})

describe('finding a vet', () => {
  it('shows the fee, the travel fee and the time before asking, the nearest first', async () => {
    const [near, second] = await offers()
    expect(near).toMatchObject({ provider: { id: vet, registrationNumber: 'MP-1234' }, distanceKm: 11.1, travelMinutes: 30, visitFeePaise: 30_000, animalsPaise: 20_000, travelPaise: 10_000, totalPaise: total })
    expect(second!.provider.id).toBe(far)
    expect(second!.travelPaise).toBeGreaterThan(near!.travelPaise)
    expect(await offers({ providerId: far })).toHaveLength(1)
  })
  it('hides who does not treat these animals, does not go there or has no valid registration', async () => {
    expect(await offers({ animal: 'camel' })).toEqual([])
    expect(await offers({ kind: 'breeding' })).toEqual([])
    expect(await offers({ latitude: '25' })).toEqual([])
    await db.petProvider.update({ where: { id: vet }, data: { registrationUntil: dateOf(addDays(today(), -1)) } })
    expect((await offers()).map(({ provider }) => provider.id)).toEqual([far])
    expect((await ask()).code).toBe('NOT_OFFERED')
  })
  it('lets only a livestock vet add services', async () => {
    await db.petProvider.update({ where: { id: vet }, data: { works: ['walking'] } })
    expect((await call('vet', 'post', `/partner/providers/${vet}/farm-services`, offered)).code).toBe('NOT_YOUR_WORK')
    expect((await call('rival', 'put', `/partner/providers/${far}/farm-services/${service}`, offered)).status).toBe(404)
  })
})

describe('asking', () => {
  it('keeps the words exactly, sealed in the database', async () => {
    const id = await asked()
    expect((await visit(id)).problem).toBe(problem)
    expect(String(table('petFarmVisit')[0]!.problem)).not.toContain('गाय')
  })
  it('checks the form', async () => {
    expect((await ask({ problem: ' ' })).fields).toContain('problem')
    expect((await ask({ problem: '', photos: ['/files/public/pet-care/pets/a.jpg'] })).status).toBe(201)
    expect((await ask({ isOutbreak: undefined })).fields).toContain('isOutbreak')
    expect((await ask({ wish: null })).fields).toContain('wish')
    expect((await ask({ wish: { day: addDays(today(), -1), part: 'morning' } })).fields).toContain('wish')
    expect((await ask({ wish: { day: addDays(today(), 400), part: 'morning' } })).fields).toContain('wish')
    expect((await ask({ herd: { ...herd, count: 0 } })).status).toBe(422)
  })
  it('refuses a changed price and asks once for the same key', async () => {
    expect((await ask({ expectedTotalPaise: total - 1 })).code).toBe('PRICE_CHANGED')
    const key = crypto.randomUUID()
    const [first, second] = [await ask({}, 'asha', key), await ask({}, 'asha', key)]
    expect(second.data.id).toBe(first.data.id)
    expect(table('petFarmVisit')).toHaveLength(1)
  })
  it('gives an urgent visit the short time to answer', async () => {
    const minutes = async (id: string) => Math.round((Date.parse((await visit(id)).replyBy!) - Date.now()) / 60_000)
    expect(await minutes(await asked())).toBe(120)
    expect(await minutes(await asked({ isUrgent: true, wish: null }))).toBe(20)
  })
  it('shows the vet the phone number and the address only after the acceptance', async () => {
    const id = await asked()
    const before = await seen(id)
    expect(before).toMatchObject({ address: null, customer: { phone: '' }, city: 'Sanwer', distanceKm: 11.1, herd: { count: 10, farmName: '' } })
    expect(JSON.stringify(before)).not.toContain('near the well')
    await partner(id, 'confirm', { startsAt: before.suggestedAt! })
    expect(await seen(id)).toMatchObject({ status: 'confirmed', address: { line: address.line }, customer: { phone: 'asha' }, startsAt: at('07:00'), endsAt: at('08:00') })
  })
  it('never shows an address after a declined request', async () => {
    const id = await asked()
    expect((await partner(id, 'decline', { reason: 'Too far today' })).data).toMatchObject({ status: 'declined', address: null, customer: { phone: '' } })
    expect(await visit(id)).toMatchObject({ cancelReason: 'Too far today', isUnanswered: false, duePaise: 0, paymentStatus: 'not_needed' })
  })
  it('shows the vet only what is still needed after the end', async () => {
    const seenBy = async (id: string) => seen(id).then(({ address: where, customer, herd: { farmName }, problem: words }) => ({ where, phone: customer.phone, farmName, words }))
    const nothing = { where: null, phone: '', farmName: '' }
    const declined = await asked()
    await partner(declined, 'decline', { reason: 'Too far today' })
    expect(await seenBy(declined)).toEqual({ ...nothing, words: '' })
    const early = await asked({ photos: ['/files/public/pet-care/pets/a.jpg'] })
    await call('asha', 'post', `/farm-visits/${early}/cancel`, { reason: 'Not needed' })
    expect(await seenBy(early)).toEqual({ ...nothing, words: '' })
    expect((await seen(early)).photos).toEqual([])
    const late = await confirmed()
    expect(await seenBy(late)).toMatchObject({ phone: 'asha', farmName: herd.farmName, words: problem })
    await call('asha', 'post', `/farm-visits/${late}/cancel`, { reason: 'Not needed' })
    expect(await seenBy(late)).toEqual({ ...nothing, words: problem })
    expect((await visit(early)).problem).toBe(problem)
  })
  it('is not found by someone else', async () => {
    const id = await asked()
    expect((await call('ravi', 'get', `/farm-visits/${id}`)).status).toBe(404)
    expect((await call('ravi', 'post', `/farm-visits/${id}/cancel`, { reason: 'Not mine' })).status).toBe(404)
    expect((await call('rival', 'get', `/partner/providers/${far}/farm-visits/${id}`)).status).toBe(404)
    expect((await call('rival', 'post', `/partner/providers/${far}/farm-visits/${id}/notes`, note())).status).toBe(404)
    expect((await call('rival', 'get', `/partner/providers/${vet}/farm-visits/${id}`)).status).toBe(404)
    expect((await call('asha', 'get', '/admin/farm-visits')).status).toBe(401)
  })
})

describe('the answer', () => {
  it('is a time on the wished day, and only one visit at a time', async () => {
    const [first, second] = [await asked(), await asked()]
    expect((await partner(first, 'confirm', { startsAt: at('09:00', addDays(day, 1)) })).fields).toContain('startsAt')
    const answers = await Promise.all([partner(first, 'confirm', { startsAt: at('09:00') }), partner(second, 'confirm', { startsAt: at('09:30') })])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    expect(answers.find(({ status }) => status === 409)!.code).toBe('NOT_FREE')
    expect((await partner((await visit(first)).status === 'confirmed' ? second : first, 'confirm', { startsAt: at('10:00') })).status).toBe(200)
  })
  it('comes within 24 hours when it is as soon as possible', async () => {
    const id = await asked({ isUrgent: true, wish: null })
    expect((await partner(id, 'confirm', { startsAt: at('09:00') })).fields).toContain('startsAt')
    expect((await partner(id, 'confirm', { startsAt: plusMinutes(new Date(), 45).toISOString() })).status).toBe(200)
  })
  it('is given by the job when nobody answers, and the owner is sent to another vet', async () => {
    const id = await asked({ isUrgent: true, wish: null })
    vi.setSystemTime(plusMinutes(new Date(), 21))
    expect((await partner(id, 'confirm', { startsAt: plusMinutes(new Date(), 45).toISOString() })).code).toBe('TOO_LATE')
    await keepTimeLimits()
    expect(await visit(id)).toMatchObject({ status: 'declined', isUnanswered: true, problem, herd })
    const going = z.array(goingSchema).parse((await call('asha', 'get', '/going')).data)
    expect(going.find((item) => item.id === id)).toMatchObject({ feature: 'livestock', isCurrent: true, ask: 'Ask another vet' })
  })
  it('is refused for a vet whose registration ended', async () => {
    const id = await asked()
    await db.petProvider.update({ where: { id: vet }, data: { registrationUntil: dateOf(addDays(today(), -1)) } })
    expect((await partner(id, 'confirm', { startsAt: at('09:00') })).code).toBe('NOT_APPROVED')
  })
})

describe('the whole visit', () => {
  it('goes from the request to the payout', async () => {
    const id = await arrived()
    expect((await call('vet', 'post', `/partner/providers/${vet}/farm-visits/${id}/notes`, note())).status).toBe(201)
    expect(await visit(id)).toMatchObject({ status: 'in_service', paymentStatus: 'paid' })
    expect((await partner(id, 'finish', { at: at('09:50'), advice: 'ज़्यादा पानी दें', followUpOn: addDays(day, 7) })).status).toBe(200)
    const done = await visit(id)
    expect(done).toMatchObject({ status: 'completed', advice: 'ज़्यादा पानी दें', followUpOn: addDays(day, 7), duePaise: 0, notes: [{ animal: 'A-1', finding: 'बुखार 40°', vetName: 'Dr. Rao' }] })
    expect(done.completedAt).toBe(at('09:05'))
    const earnings = earningsSchema.parse((await call('vet', 'get', `/partner/providers/${vet}/earnings`)).data)
    expect(earnings).toMatchObject({ soldPaise: total, commissionPaise: total / 10, cashPaise: 0, duePaise: (total * 9) / 10 })
    expect((await call('asha', 'post', `/farm-visits/${id}/review`, { rating: 5, comment: 'Very calm' })).status).toBe(201)
    expect((await visit(id)).review).toEqual({ rating: 5, comment: 'Very calm' })
  })
  it('shows the owner the end of the waiting period', async () => {
    const id = await arrived()
    await partner(id, 'notes', note())
    await partner(id, 'notes', note({ medicine: { ...medicine, courseDays: 1, waiting: { milkDays: 30, meatDays: 0 } } }))
    const { milkUntil, meatUntil, notes } = await visit(id)
    expect({ milkUntil, meatUntil }).toEqual({ milkUntil: addDays(day, 30), meatUntil: addDays(day, 23) })
    expect(notes[0]!.medicine).toMatchObject({ milkUntil: addDays(day, 9), meatUntil: addDays(day, 23) })
  })
  it('wants the waiting period of each medicine, or the word that there is none', async () => {
    const id = await arrived()
    const silent = { name: medicine.name, dose: medicine.dose, courseDays: 1 }
    expect((await partner(id, 'notes', note({ medicine: silent }))).status).toBe(422)
    expect((await partner(id, 'notes', note({ medicine: { ...medicine, waiting: { milkDays: 0, meatDays: 0 } } }))).status).toBe(422)
    expect((await partner(id, 'notes', note({ medicine: { ...medicine, waiting: null } }))).status).toBe(201)
    expect(await visit(id)).toMatchObject({ milkUntil: null, meatUntil: null })
  })
  it('takes cash once, exactly, and only at the farm', async () => {
    const id = await confirmed()
    expect((await partner(id, 'cash', { amountPaise: total })).code).toBe('NOTHING_TO_PAY')
    clock(day, '09:00')
    await partner(id, 'arrive', { at: at('09:00') })
    expect((await partner(id, 'cash', { amountPaise: total - 100 })).fields).toEqual(['amountPaise'])
    expect((await partner(id, 'cash', { amountPaise: total })).data).toMatchObject({ paidCashPaise: total, duePaise: 0 })
    expect((await partner(id, 'cash', { amountPaise: total })).code).toBe('NOTHING_TO_PAY')
    expect(await pay(id, total)).toBe(false)
    await partner(id, 'finish', { at: at('09:30') })
    expect(earningsSchema.parse((await call('vet', 'get', `/partner/providers/${vet}/earnings`)).data).duePaise).toBe(-total / 10)
  })
  it('is paid online only after the confirmation, and only the exact amount', async () => {
    const id = await asked()
    await expect(db.$transaction((tx) => visitDue(tx, id))).rejects.toMatchObject({ code: 'NOTHING_TO_PAY' })
    expect(await pay(id, total)).toBe(false)
    await partner(id, 'confirm', { startsAt: at('09:00') })
    expect(await pay(id, total - 1)).toBe(false)
    expect(await pay(id, total)).toBe(true)
    expect(await pay(id, total)).toBe(false)
  })
})

describe('treatment by a qualified vet only', () => {
  it('is not saved after the registration ended, even when the visit was accepted before', async () => {
    const id = await arrived()
    await db.petProvider.update({ where: { id: vet }, data: { registrationUntil: dateOf(addDays(today(), -1)) } })
    expect(await partner(id, 'notes', note())).toMatchObject({ status: 403, code: 'NOT_REGISTERED' })
    expect((await partner(id, 'finish', { at: at('09:30'), advice: 'Give more water' })).code).toBe('NOT_REGISTERED')
    expect(table('petFarmNote')).toHaveLength(0)
    await db.petProvider.update({ where: { id: vet }, data: { registrationUntil: dateOf(today()) } })
    expect((await partner(id, 'notes', note())).status).toBe(201)
  })
  it('is saved without network after the registration ended, when it was made before that', async () => {
    const id = await arrived()
    await db.petProvider.update({ where: { id: vet }, data: { registrationUntil: dateOf(day) } })
    clock(addDays(day, 2), '10:00')
    expect((await partner(id, 'notes', note({ madeAt: at('09:20') }))).data.madeAt).toBe(at('09:20'))
    expect((await partner(id, 'notes', note({ madeAt: at('09:20', addDays(day, 1)) }))).code).toBe('NOT_REGISTERED')
    expect((await partner(id, 'finish', { at: at('09:40'), advice: 'Give more water' })).data).toMatchObject({ status: 'completed', completedAt: at('09:40') })
  })
  it('goes on while our team looks at a new paper', async () => {
    const id = await arrived()
    await db.petProvider.update({ where: { id: vet }, data: { approvalStatus: 'pending', isActive: false } })
    expect((await partner(id, 'notes', note())).status).toBe(201)
  })
  it.each([{ approvalStatus: 'rejected', isActive: false }, { approvalStatus: 'pending', pausedAt: new Date() }, { works: ['walking'] }, { registrationUntil: null }])('is not saved with %o', async (change) => {
    const id = await arrived()
    await db.petProvider.update({ where: { id: vet }, data: change })
    expect((await partner(id, 'notes', note())).code).toBe('NOT_REGISTERED')
    expect(table('petFarmNote')).toHaveLength(0)
  })
  it('is not saved before the vet is there, or after a cancellation', async () => {
    const id = await paid()
    expect((await partner(id, 'notes', note())).code).toBe('NOT_CHECKED_IN')
    await call('asha', 'post', `/farm-visits/${id}/cancel`, { reason: 'Not needed' })
    expect((await partner(id, 'notes', note())).code).toBe('VISIT_ENDED')
  })
})

describe('without network', () => {
  it('saves a note once, however often it is sent', async () => {
    const id = await arrived()
    const one = note()
    const first = treatmentSchema.parse((await partner(id, 'notes', one)).data)
    const again = treatmentSchema.parse((await partner(id, 'notes', { ...one, finding: 'Changed' })).data)
    expect(again).toEqual(first)
    const both = note()
    const answers = await Promise.all([partner(id, 'notes', both), partner(id, 'notes', both)])
    expect(new Set(answers.map(({ data }) => data.id)).size).toBe(1)
    expect((await visit(id)).notes).toHaveLength(2)
  })
  it('takes notes from before the end for 7 days, and answers a repeated one even later', async () => {
    const id = await arrived()
    const [early, late, tooLate] = [note(), note(), note()]
    await partner(id, 'notes', early)
    clock(day, '10:00')
    await partner(id, 'finish', { at: at('09:55') })
    clock(day, '10:30')
    expect((await partner(id, 'notes', note({ madeAt: at('10:20') }))).code).toBe('TOO_LATE')
    clock(addDays(day, 6), '10:00')
    expect((await partner(id, 'notes', late)).data.madeAt).toBe(at('09:05'))
    clock(addDays(day, 8), '10:00')
    expect((await partner(id, 'notes', tooLate)).code).toBe('TOO_LATE')
    expect((await partner(id, 'notes', early)).status).toBe(201)
    expect((await visit(id)).notes).toHaveLength(2)
  })
  it('counts the waiting period from the treatment, not from the day it was sent', async () => {
    const id = await arrived()
    const one = note({ medicine: { ...medicine, courseDays: 1 } })
    clock(addDays(day, 2), '10:00')
    await partner(id, 'notes', one)
    expect((await visit(id)).milkUntil).toBe(addDays(day, 7))
  })
  it('checks in and ends later, with the time of the phone, and twice without harm', async () => {
    const id = await paid()
    clock(day, '18:00')
    const here = { at: at('09:10') }
    expect((await partner(id, 'arrive', here)).data).toMatchObject({ status: 'checked_in', checkedInAt: at('09:10') })
    expect((await partner(id, 'arrive', here)).status).toBe(200)
    expect((await partner(id, 'finish', { at: at('10:00') })).data).toMatchObject({ status: 'completed', completedAt: at('10:00') })
    expect((await partner(id, 'finish', { at: at('11:00') })).data.completedAt).toBe(at('10:00'))
  })
  it('checks in at most an hour before the visit', async () => {
    const id = await paid()
    expect((await partner(id, 'arrive', { at: new Date().toISOString() })).code).toBe('TOO_EARLY')
    const { startsAt } = table('petFarmVisit')[0]!
    vi.setSystemTime(plusMinutes(startsAt as Date, -61))
    expect((await partner(id, 'arrive', { at: new Date().toISOString() })).code).toBe('TOO_EARLY')
    vi.setSystemTime(plusMinutes(startsAt as Date, -59))
    expect((await partner(id, 'arrive', { at: new Date().toISOString() })).data.status).toBe('checked_in')
  })
})

describe('cancelling', () => {
  const cancel = (id: string) => call('asha', 'post', `/farm-visits/${id}/cancel`, { reason: 'Not needed' })
  it('is free early, and later costs only the travel fee', async () => {
    const early = await paid()
    expect((await visit(early)).cancelRefundPaise).toBe(total)
    await cancel(early)
    const late = await paid()
    clock(day, '05:00')
    expect((await visit(late)).cancelRefundPaise).toBe(total - 10_000)
    expect((await cancel(late)).data).toMatchObject({ status: 'cancelled', refundPaise: total - 10_000, duePaise: 0 })
    expect((await cancel(late)).status).toBe(409)
    expect(refunds()).toEqual([total, total - 10_000])
    expect(earningsSchema.parse((await call('vet', 'get', `/partner/providers/${vet}/earnings`)).data)).toMatchObject({ soldPaise: 10_000, commissionPaise: 1_000 })
  })
  it('gives everything back when the vet cancels, even at the last moment', async () => {
    const id = await paid()
    clock(day, '08:50')
    expect((await partner(id, 'cancel', { reason: 'My car broke down' })).data).toMatchObject({ status: 'cancelled', refundPaise: total })
    expect(refunds()).toEqual([total])
  })
  it('gives everything back when the vet never came', async () => {
    const id = await paid()
    clock(day, '20:00')
    expect((await visit(id)).cancelRefundPaise).toBe(total - 10_000)
    clock(day, '21:30')
    expect((await cancel(id)).data.refundPaise).toBe(total)
  })
  it('keeps the visit and travel fees when it was not safe or nobody was there', async () => {
    const id = await arrived()
    expect((await partner(id, 'refuse', { reason: 'not_safe', note: 'A bull was loose' })).data).toMatchObject({ status: 'refused', refundPaise: 20_000, refusalReason: 'not_safe' })
    clock(today(), '10:00')
    const other = farmVisitSchema.parse((await ask({ wish: { day: addDays(day, 1), part: 'morning' } })).data).id
    await partner(other, 'confirm', { startsAt: at('09:00', addDays(day, 1)) })
    await pay(other, total)
    expect((await partner(other, 'no-show')).code).toBe('TOO_EARLY')
    clock(addDays(day, 1), '09:30')
    expect((await partner(other, 'no-show')).data).toMatchObject({ status: 'no_show', refundPaise: 20_000 })
  })
  it('gives everything back when the vet cannot help', async () => {
    const id = await arrived()
    expect((await partner(id, 'refuse', { reason: 'cannot_help', note: 'Needs a hospital' })).data.refundPaise).toBe(total)
  })
  it('gives money back once when two cancel at the same moment', async () => {
    const id = await paid()
    await Promise.all([cancel(id), partner(id, 'cancel', { reason: 'Not possible' })])
    expect(refunds()).toEqual([total])
  })
})

describe('admin and first pages', () => {
  it('shows urgent requests first and keeps the medical words behind a written reason', async () => {
    const urgent = await asked({ isUrgent: true, wish: null, isOutbreak: true })
    vi.setSystemTime(plusMinutes(new Date(), 1))
    await asked()
    const list = z.array(adminFarmVisitSchema).parse((await call('admin', 'get', '/admin/farm-visits')).data)
    expect(list.map(({ id }) => id)[0]).toBe(urgent)
    expect(JSON.stringify((await call('admin', 'get', '/admin/farm-visits')).data)).not.toContain('गाय')
    expect((await call('admin', 'post', `/admin/farm-visits/${urgent}/words`, { reason: '' })).fields).toEqual(['reason'])
    expect(farmWordsSchema.parse((await call('admin', 'post', `/admin/farm-visits/${urgent}/words`, { reason: 'Complaint 12' })).data).problem).toBe(problem)
    expect(table('auditLog').filter(({ action }) => action === 'pet-care.farm-visit.read')).toHaveLength(1)
  })
  it('counts outbreak reports until somebody handled them', async () => {
    const id = await asked({ isOutbreak: true })
    const value = async (title: string) => z.object({ alerts: z.array(alertSchema) }).parse((await call('admin', 'get', '/admin/summary')).data).alerts.find((alert) => alert.title === title)?.value ?? 0
    expect(await value('Outbreak reports')).toBe(1)
    expect((await call('admin', 'post', `/admin/farm-visits/${id}/outbreak`, { note: 'Called the owner and the district office' })).status).toBe(200)
    expect((await call('admin', 'post', `/admin/farm-visits/${id}/outbreak`, { note: 'Again' })).code).toBe('ALREADY_HANDLED')
    expect(await value('Outbreak reports')).toBe(0)
  })
  it('cancels for the customer with the money back', async () => {
    const id = await paid()
    expect((await call('admin', 'post', `/admin/farm-visits/${id}/cancel`, { reason: 'The owner called', keepFee: true })).data).toMatchObject({ status: 'cancelled', refundPaise: total - 10_000 })
    expect(table('auditLog').some(({ action }) => action === 'pet-care.farm-visit.cancel')).toBe(true)
  })
  it('ends a visit that the vet never ended, only when its time is over', async () => {
    const summary = async () => z.object({ alerts: z.array(alertSchema) }).parse((await call('admin', 'get', '/admin/summary')).data).alerts.find(({ title }) => title === 'Farm visits that never ended')!.value
    const end = (id: string, note = 'The vet says that all is done') => call('admin', 'post', `/admin/farm-visits/${id}/end`, { note })
    const id = await arrived()
    expect((await end(id)).code).toBe('TOO_EARLY')
    clock(addDays(day, 1), '09:59')
    expect(await summary()).toBe(0)
    clock(addDays(day, 1), '10:01')
    expect(await summary()).toBe(1)
    // Nothing was done yet: it is cancelled, not ended.
    expect((await end(id)).code).toBe('INVALID_TRANSITION')
    await partner(id, 'notes', note({ madeAt: at('09:20') }))
    expect((await end(id, '')).fields).toEqual(['note'])
    expect((await end(id)).data).toMatchObject({ status: 'completed', refundPaise: 0 })
    expect((await end(id)).code).toBe('INVALID_TRANSITION')
    expect([await summary(), refunds()]).toEqual([0, []])
    expect(table('auditLog').filter(({ action }) => action === 'pet-care.farm-visit.end')).toHaveLength(1)
    // What the phone of the vet still has comes in.
    expect((await partner(id, 'notes', note({ madeAt: at('09:30') }))).status).toBe(201)
    expect(earningsSchema.parse((await call('vet', 'get', `/partner/providers/${vet}/earnings`)).data).soldPaise).toBe(total)
  })
  it('rings for a request and shows the visits of today', async () => {
    const work = async () => z.array(partnerItemSchema).parse((await call('vet', 'get', `/partner/providers/${vet}/work`)).data)
    const id = await asked()
    expect(await work()).toMatchObject([{ id, needsAnswer: true, isToday: false }])
    await partner(id, 'confirm', { startsAt: at('09:00') })
    expect(await work()).toMatchObject([{ id, needsAnswer: false, isToday: false }])
    clock(day, '07:00')
    expect(await work()).toMatchObject([{ id, isToday: true }])
  })
})

describe('messages to the phone of the farmer', () => {
  it('tell the exact time, the arrival and the end', async () => {
    const id = await confirmed('09:30')
    expect(lastBody()).toMatch(/9:30 am\.$/)
    clock(day, '09:35')
    await partner(id, 'arrive', { at: at('09:35'), location: farm })
    await partner(id, 'finish', { at: at('09:50'), advice: '', followUpOn: null })
    expect(told(id)).toEqual(['Your farm visit is confirmed', 'The vet has arrived', 'Your farm visit is finished'])
  })
})
