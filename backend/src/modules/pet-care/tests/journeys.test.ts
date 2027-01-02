import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bookingQuoteSchema, bookingSchema, consentSchema, liveWalkSchema, providerPageSchema, providerSchema, slotsSchema, walkPriceSchema, walkSchema,
} from '@contracts/pet-care'
import { adminReviewSchema, adminSummarySchema, incidentSchema, petCareSettingsSchema, providerMoneySchema } from '@contracts/pet-care/admin'
import {
  earningsSchema, hoursSchema, ownedServiceSchema, partnerBookingSchema, petHealthSchema, providerSummarySchema, walkOfferSchema,
} from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { onBookingPaid } from '../bookings.service'
import { addDays, dateOf, plusMinutes, today } from '../days'
import { petCareRoutes } from '../pet-care.routes'
import { keepTimeLimits } from '../time-limits'
import { onWalkPaid } from '../walks.service'
import { lastBody, told } from './told'

/** Whole visits and walks through the real routes, from the first search to the payout. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
// Nothing is sent to a phone.
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: async () => undefined }))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'
/** Calls a route as someone and gives the data, or the error when it is not a success. */
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: Object.keys(answer.body.fieldErrors ?? {}) }
}

const day = addDays(today(), 2)
const everyDay = (kind: string, from: string, to: string) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, kind, from, to }))
const home = { label: 'Home', line: '4 Palm Street', landmark: '', city: 'Indore', pincode: '452001', location: { latitude: 22.721, longitude: 75.861 } }
const base = {
  approvalStatus: 'approved', isActive: true, about: '', state: 'Madhya Pradesh', pincode: '452001', area: '', image: '', photos: [], concerns: ['skin'],
  languages: [], addressLine: '12 MG Road', city: 'Indore', latitude: 22.72, longitude: 75.86, homeRadiusKm: 5, homeFeePaise: 10_000, visitFeePaise: 20_000,
  emergencyPhone: '', capacity: 1, commissionBps: 1_000, vetName: '', registrationNumber: '', registrationUntil: null, phone: '9000000001', ownerName: 'Meera',
}
let clinic: string, walker: string, dog: string, service: string, extra: string

beforeEach(async () => {
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 999)
  const ids: Record<string, string> = {}
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['clinic', 'partner'], ['walker', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  const vet = { works: ['veterinary', 'grooming'], vetName: 'Dr. Rao', registrationNumber: 'MP-1', registrationUntil: dateOf(addDays(today(), 90)) }
  clinic = (await db.petProvider.create({ data: { ...base, ...vet, name: 'Happy Paws', species: ['dog'], ownerId: ids.clinic! } })).id
  walker = (await db.petProvider.create({ data: { ...base, works: ['walking'], name: 'Walker', species: ['dog'], ownerId: ids.walker! } })).id

  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful' })).data.id
  const at = `/partner/providers/${clinic}`
  const prices = [{ species: 'dog', size: 'any', pricePaise: 50_000, minutes: 30 }]
  service = ownedServiceSchema.parse((await call('clinic', 'post', `${at}/services`, { type: 'checkup', name: 'Check-up', places: ['center', 'home'], prices })).data).id
  extra = (await call('clinic', 'post', `${at}/services`, { type: 'nail_care', name: 'Nails', places: ['center'], isAddOn: true, prices: [{ ...prices[0], pricePaise: 10_000 }] })).data.id
  const hours = { week: [...everyDay('center', '09:00', '10:00'), ...everyDay('home', '15:00', '16:00')], closedDays: [] }
  expect(hoursSchema.parse((await call('clinic', 'put', `${at}/hours`, hours)).data).week).toHaveLength(14)
})

const slots = async (minutes = 30, place = 'center') =>
  slotsSchema.parse((await call('asha', 'get', `/providers/${clinic}/slots?day=${day}&place=${place}&minutes=${minutes}`)).data)
const book = async (change: object = {}, who = 'asha', key?: string) => {
  const [startsAt] = await slots()
  return call(who, 'post', `/providers/${clinic}/bookings`, { petId: dog, serviceId: service, place: 'center', startsAt, expectedTotalPaise: 50_000, ...change }, key)
}
const partner = (id: string, step: string, body?: object) => call('clinic', 'post', `/partner/providers/${clinic}/bookings/${id}/${step}`, body)
const confirmed = async (change?: object) => {
  const { id } = bookingSchema.parse((await book(change)).data)
  expect((await partner(id, 'confirm')).status).toBe(200)
  return id
}
const checkIn = { isRightPet: true, isVaccinationChecked: true }
/** The owner comes to the clinic half an hour before the agreed time. */
const arrive = (id: string, body: object) => {
  Object.assign(table('petBooking').find(({ orderId }) => orderId === id)!, { startsAt: plusMinutes(new Date(), 30) })
  return partner(id, 'check-in', body)
}
const booking = async (id: string) => bookingSchema.parse((await call('asha', 'get', `/bookings/${id}`)).data)
const payOnline = (id: string, paise: number) => db.$transaction((tx) => onBookingPaid(tx, id, paise))
/** Moves a booking or walk to another time, as if the days had passed. */
const setTime = (name: string, data: object) => table(name).forEach((row) => Object.assign(row, data))

describe('finding a clinic', () => {
  it('shows only what fits, with the price and the page', async () => {
    const near = 'latitude=22.72&longitude=75.86'
    const found = providerSchema.array().parse((await call('asha', 'get', `/providers?work=veterinary&${near}&species=dog&concern=skin&atHome=true`)).data)
    expect(found).toMatchObject([{ id: clinic, fromPaise: 50_000, distanceKm: 0, registration: { number: 'MP-1' } }])
    for (const other of ['work=veterinary&species=cat', 'work=grooming', 'work=veterinary&concern=dental', 'work=veterinary&latitude=28&longitude=77']) {
      const { data } = await call('asha', 'get', `/providers?${other}`)
      // Nails is only an extra, so the salon part has nothing to book by itself.
      expect(other === 'work=grooming' ? data[0].fromPaise : data.length || null).toBeNull()
    }
    expect(providerPageSchema.parse((await call('asha', 'get', `/providers/${clinic}`)).data).services).toHaveLength(2)
  })

  it('shows clinics for an emergency only in their emergency hours', async () => {
    const at = '/providers/emergency?latitude=22.72&longitude=75.86&species=dog'
    expect((await call('asha', 'get', at)).data).toEqual([])
    setTime('petProvider', { emergencyPhone: '9000000002' })
    await call('clinic', 'put', `/partner/providers/${clinic}/hours`, { week: everyDay('emergency', '00:00', '24:00'), closedDays: [] })
    expect((await call('asha', 'get', at)).data).toMatchObject([{ id: clinic, takesEmergenciesNow: true }])
  })

  it('hides a clinic from the day its registration ended', async () => {
    const [startsAt] = await slots()
    setTime('petProvider', { registrationUntil: dateOf(addDays(today(), -1)) })
    expect((await call('asha', 'get', '/providers?work=veterinary')).data).toEqual([])
    expect((await call('asha', 'get', `/providers/${clinic}`)).status).toBe(404)
    expect((await call('asha', 'post', `/providers/${clinic}/bookings`, { petId: dog, serviceId: service, place: 'center', startsAt, expectedTotalPaise: 50_000 })).status).toBe(404)
  })
})

describe('booking', () => {
  it('says the price with the extras', async () => {
    const { data } = await call('asha', 'post', `/providers/${clinic}/quote`, { petId: dog, serviceId: service, addOnIds: [extra], place: 'center' })
    expect(bookingQuoteSchema.parse(data)).toMatchObject({ totalPaise: 60_000, minutes: 60, visitFeePaise: 20_000 })
  })

  it('sells the last place once, also when two ask at the same moment', async () => {
    const answers = await Promise.all([book(), book()])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(table('petBooking')).toHaveLength(1)
    expect(table('order')).toHaveLength(1)
    expect(await slots()).toHaveLength(1)
  })

  it('is refused for a pet that is already booked at that time, until that one is cancelled', async () => {
    setTime('petProvider', { capacity: 2 })
    const first = (await book()).data
    expect((await book()).code).toBe('PET_BUSY')
    await call('asha', 'post', `/bookings/${first.id}/cancel`, { reason: 'Other plans' })
    expect((await book()).status).toBe(201)
  })

  it('is made once when the phone sends it twice', async () => {
    const [first, again] = [await book({}, 'asha', 'the-same-key'), await book({}, 'asha', 'the-same-key')]
    expect(again.data.id).toBe(first.data.id)
    expect(table('petBooking')).toHaveLength(1)
  })

  it('refuses a changed price, a wrong time, a strange pet and an address too far away', async () => {
    expect((await book({ expectedTotalPaise: 1 })).code).toBe('PRICE_CHANGED')
    expect((await book({ startsAt: new Date(`${day}T03:33:00Z`).toISOString() })).code).toBe('NOT_FREE')
    expect((await book({}, 'ravi')).status).toBe(404)
    const far = { ...home, location: { latitude: 23.5, longitude: 75.86 } }
    expect((await book({ place: 'home', address: far, expectedTotalPaise: 60_000 })).fields).toEqual(['address'])
    expect(table('order')).toEqual([])
  })

  it('needs a valid vaccination when the service asks for it', async () => {
    setTime('petService', { needsVaccination: true })
    expect((await book()).fields).toEqual(['petId'])
    await call('asha', 'post', `/pets/${dog}/health`, { kind: 'vaccination', title: 'Rabies', happenedOn: today(), validUntil: addDays(today(), 300) })
    expect((await book()).status).toBe(201)
  })

  it('is only seen by its owner and its partner, and hides the phone number until confirmed', async () => {
    const { id } = (await book()).data
    expect((await call('ravi', 'get', `/bookings/${id}`)).status).toBe(404)
    expect((await call('walker', 'get', `/partner/providers/${clinic}/bookings/${id}`)).status).toBe(404)
    expect((await call('walker', 'get', `/partner/providers/${walker}/bookings/${id}`)).status).toBe(404)
    const at = `/partner/providers/${clinic}/bookings?from=${day}&to=${day}`
    expect(partnerBookingSchema.array().parse((await call('clinic', 'get', at)).data)).toMatchObject([{ id, customer: { phone: '' } }])
    await partner(id, 'confirm')
    expect((await call('clinic', 'get', at)).data[0].customer.phone).toBe('asha')
  })

  it('is declined by itself when nobody answers, and the time is free again', async () => {
    const { id } = (await book()).data
    setTime('petBooking', { replyBy: new Date(Date.now() - 1) })
    expect((await partner(id, 'confirm')).code).toBe('TOO_LATE')
    await keepTimeLimits()
    expect(await booking(id)).toMatchObject({ status: 'declined', paymentStatus: 'not_needed', duePaise: 0 })
    expect(await slots()).toHaveLength(2)
  })
})

describe('a visit', () => {
  it('goes from the check-in to the bill, the vaccine and the review', async () => {
    const id = await confirmed()
    expect((await partner(id, 'start')).status).toBe(409)
    expect((await arrive(id, { ...checkIn, isRightPet: false })).status).toBe(422)
    expect((await arrive(id, { ...checkIn, weightGrams: 30_000 })).status).toBe(200)
    expect(table('petProfile')[0]).toMatchObject({ weightGrams: 30_000 })
    await partner(id, 'start')

    // An extra counts only after the owner said yes.
    const { data } = await partner(id, 'extras', { name: 'Bandage', amountPaise: 7_000 })
    await partner(id, 'extras', { name: 'Shampoo', amountPaise: 9_000 })
    expect((await booking(id)).totalPaise).toBe(50_000)
    const line = data.lines.find(({ name }: { name: string }) => name === 'Bandage').id
    expect((await call('ravi', 'post', `/bookings/${id}/extras/${line}`, { approve: true })).status).toBe(404)
    expect((await call('asha', 'post', `/bookings/${id}/extras/${line}`, { approve: true })).data.totalPaise).toBe(57_000)
    expect((await call('asha', 'post', `/bookings/${id}/extras/${line}`, { approve: false })).code).toBe('ALREADY_ANSWERED')

    const vaccine = { name: 'Rabies', batch: 'B-77', validUntil: addDays(today(), 365) }
    expect((await partner(id, 'finish', { visitNote: 'Healthy dog', vaccine, nextVisitOn: addDays(today(), 30) })).status).toBe(200)
    const done = await booking(id)
    expect(done).toMatchObject({ status: 'completed', visitNote: 'Healthy dog', totalPaise: 57_000, duePaise: 57_000, paymentStatus: 'due' })
    expect(done.lines.find(({ name }) => name === 'Shampoo')?.status).toBe('rejected')
    expect(JSON.stringify(table('petBooking'))).not.toContain('Healthy dog')
    expect((await call('asha', 'get', `/pets/${dog}`)).data.nextVaccination).toMatchObject({ name: 'Rabies', validUntil: vaccine.validUntil })

    expect((await partner(id, 'cash', { amountPaise: 50_000 })).fields).toEqual(['amountPaise'])
    expect((await partner(id, 'cash', { amountPaise: 57_000 })).data).toMatchObject({ paymentStatus: 'paid', duePaise: 0 })

    expect((await call('asha', 'post', `/bookings/${id}/review`, { rating: 4, comment: 'Kind' })).status).toBe(201)
    expect((await call('asha', 'post', `/bookings/${id}/review`, { rating: 1 })).code).toBe('ALREADY_RATED')
    expect((await call('asha', 'get', `/providers/${clinic}`)).data).toMatchObject({ provider: { rating: 4, ratingCount: 1 }, reviews: [{ comment: 'Kind' }] })
    expect(adminReviewSchema.array().parse((await call('admin', 'put', `/admin/reviews/${id}/hidden`, { isHidden: true })).data)[0]!.isHidden).toBe(true)
    expect((await call('asha', 'get', `/providers/${clinic}`)).data).toMatchObject({ provider: { ratingCount: 0 }, reviews: [] })

    // The cash is with the clinic, so it owes us the commission.
    expect(earningsSchema.parse((await call('clinic', 'get', `/partner/providers/${clinic}/earnings`)).data)).toMatchObject({
      soldPaise: 57_000, commissionPaise: 5_700, cashPaise: 57_000, duePaise: -5_700,
    })
  })

  it('gives money back for a service that was stopped halfway, and never charges twice', async () => {
    const id = await confirmed()
    expect(await payOnline(id, 50_000)).toBe(true)
    expect(await payOnline(id, 50_000)).toBe(false)
    await arrive(id, checkIn)
    await partner(id, 'start')
    expect((await partner(id, 'finish', { discountPaise: 90_000 })).fields).toEqual(['discountPaise'])
    expect((await partner(id, 'finish', { discountPaise: 20_000 })).status).toBe(200)
    expect(await booking(id)).toMatchObject({ totalPaise: 30_000, refundPaise: 20_000, duePaise: 0, paymentStatus: 'paid' })
    expect(table('walletEntry')).toMatchObject([{ amountPaise: 20_000, kind: 'refund' }])

    const money = providerMoneySchema.array().parse((await call('admin', 'get', '/admin/money')).data)
    expect(money.find(({ provider }) => provider.id === clinic)).toMatchObject({ soldPaise: 30_000, commissionPaise: 3_000, duePaise: 27_000 })
    const payout = (amountPaise: number) => call('admin', 'post', `/admin/providers/${clinic}/payouts`, { amountPaise, reference: 'UTR-1' })
    expect((await payout(27_001)).fields).toEqual(['amountPaise'])
    expect((await payout(27_000)).data).toMatchObject({ duePaise: 0, paidPaise: 27_000 })
    expect((await payout(100)).fields).toEqual(['amountPaise'])
  })

  it('keeps the visit fee when the pet is refused or the owner cancels late, and gives all back when the partner cancels', async () => {
    const refused = await confirmed()
    await payOnline(refused, 50_000)
    await arrive(refused, checkIn)
    expect((await partner(refused, 'refuse', { reason: 'aggression', note: 'Bites' })).status).toBe(200)
    expect(await booking(refused)).toMatchObject({ status: 'refused', refusalReason: 'aggression', refundPaise: 30_000 })

    const early = await confirmed()
    await payOnline(early, 50_000)
    expect((await booking(early)).cancelRefundPaise).toBe(50_000)
    Object.assign(table('petBooking')[1]!, { startsAt: plusMinutes(new Date(), 60) })
    expect((await booking(early)).cancelRefundPaise).toBe(30_000)
    expect((await call('asha', 'post', `/bookings/${early}/cancel`)).data).toMatchObject({ status: 'cancelled', refundPaise: 30_000 })

    const theirs = await confirmed()
    await payOnline(theirs, 50_000)
    expect((await partner(theirs, 'cancel', { reason: 'The vet is ill' })).data).toMatchObject({ status: 'cancelled', refundPaise: 50_000 })
  })

  it('begins at most an hour before its time', async () => {
    const id = await confirmed()
    expect((await partner(id, 'check-in', checkIn)).code).toBe('TOO_EARLY')
    setTime('petBooking', { startsAt: plusMinutes(new Date(), 61) })
    expect((await partner(id, 'check-in', checkIn)).code).toBe('TOO_EARLY')
    setTime('petBooking', { startsAt: plusMinutes(new Date(), 59) })
    expect((await partner(id, 'check-in', checkIn)).data.status).toBe('checked_in')
  })

  it('is a no-show only after its time', async () => {
    const id = await confirmed()
    expect((await partner(id, 'no-show')).code).toBe('TOO_EARLY')
    setTime('petBooking', { startsAt: new Date(Date.now() - 1) })
    expect((await partner(id, 'no-show')).data.status).toBe('no_show')
  })

  it('that the partner never finished is ended by our team, only when its time is over', async () => {
    const id = await confirmed()
    await payOnline(id, 50_000)
    await arrive(id, checkIn)
    const end = () => call('admin', 'post', `/admin/bookings/${id}/end`, { note: 'The clinic says that it is done' })
    await partner(id, 'start')
    await partner(id, 'extras', { name: 'Bandage', amountPaise: 7_000 })
    expect((await end()).code).toBe('TOO_EARLY')
    setTime('petBooking', { endsAt: new Date(Date.now() - 1) })
    // The extra that the owner never agreed to is not charged.
    expect((await end()).data).toMatchObject({ status: 'completed', totalPaise: 50_000, duePaise: 0, refundPaise: 0 })
    expect((await end()).code).toBe('INVALID_TRANSITION')
    expect(table('auditLog').filter(({ action }) => action === 'pet-care.booking.end')).toHaveLength(1)
  })

  it('of a groomer needs the skin check, and a groomer writes no prescription', async () => {
    setTime('petService', { serviceType: 'bathing' })
    const id = await confirmed()
    expect((await arrive(id, checkIn)).fields).toEqual(['skinCheck'])
    await arrive(id, { ...checkIn, skinCheck: 'Clean' })
    await partner(id, 'start')
    expect((await partner(id, 'finish', { prescription: 'Pills' })).fields).toEqual(['prescription'])
  })
})

it('shows health records only with consent, and writes each look down', async () => {
  await call('asha', 'post', `/pets/${dog}/health`, { kind: 'allergy', title: 'Chicken' })
  const id = await confirmed()
  const at = `/partner/providers/${clinic}/bookings/${id}/health`
  expect((await call('clinic', 'get', at)).code).toBe('NO_CONSENT')
  const given = await call('asha', 'post', `/pets/${dog}/consents`, { providerId: clinic, days: 7 })
  expect(consentSchema.array().parse(given.data)).toHaveLength(1)
  expect(petHealthSchema.parse((await call('clinic', 'get', at)).data)).toMatchObject([{ title: 'Chicken' }])
  expect(table('auditLog').filter(({ action }) => action === 'pet-care.health.read')).toHaveLength(1)
  expect((await call('asha', 'delete', `/pets/${dog}/consents/${clinic}`)).data).toEqual([])
  expect((await call('clinic', 'get', at)).status).toBe(403)
})

describe('a walk', () => {
  const photo = '/files/public/pet-care/pets/a.jpg'
  const startsAt = () => plusMinutes(new Date(), 120).toISOString()
  const ask = async (change: object = {}, who = 'asha') =>
    call(who, 'post', '/walks', { petIds: [dog], minutes: 30, startsAt: startsAt(), address: home, expectedTotalPaise: 20_000, ...change })
  const mine = async (id: string) => walkSchema.parse((await call('asha', 'get', `/walks/${id}`)).data)
  const act = (id: string, step: string, body?: object) => call('walker', 'post', `/partner/providers/${walker}/walks/${id}/${step}`, body)
  const soon = () => setTime('petWalk', { startsAt: plusMinutes(new Date(), 30) })
  const offers = async () => walkOfferSchema.array().parse((await call('walker', 'get', `/partner/providers/${walker}/walk-offers`)).data)
  beforeEach(async () => {
    const walkPrices = { 30: { pricePaise: 20_000, extraPetPaise: 5_000 } }
    expect(petCareSettingsSchema.parse((await call('admin', 'put', '/admin/settings', { walkPrices, walkVisitFeePaise: 5_000 })).data).walkVisitFeePaise).toBe(5_000)
  })
  const going = async () => {
    const { id } = (await ask()).data
    await act(id, 'accept')
    soon()
    await act(id, 'receive', { code: (await mine(id)).startCode, photo, isLeashChecked: true })
    expect((await act(id, 'start')).data.status).toBe('in_progress')
    return id as string
  }

  it('is offered only for the lengths with a price', async () => {
    expect(walkPriceSchema.array().parse((await call('asha', 'get', '/walks/prices')).data)).toMatchObject([{ minutes: 30, pricePaise: 20_000 }])
    expect((await ask({ minutes: 20 })).fields).toEqual(['minutes'])
    expect((await ask({ expectedTotalPaise: 1 })).code).toBe('PRICE_CHANGED')
  })

  it('goes from the offer to the summary, with the codes and the map', async () => {
    const { id } = (await ask()).data
    expect(await offers()).toMatchObject([{ id, earnPaise: 18_000, area: 'Indore 452001' }])
    expect((await act(id, 'accept')).data).toMatchObject({ status: 'assigned', startCode: null })
    expect(await offers()).toEqual([])
    const code = (await mine(id)).startCode!
    const wrong = code === '0000' ? '1111' : '0000'
    // Two hours before the walk not even the right code opens it.
    expect((await act(id, 'receive', { code, photo, isLeashChecked: true })).code).toBe('TOO_EARLY')
    soon()
    expect((await act(id, 'receive', { code: wrong, photo, isLeashChecked: true })).fields).toEqual(['code'])
    expect((await call('asha', 'get', `/walks/${id}/live`)).code).toBe('NOT_LIVE')
    expect((await act(id, 'receive', { code, photo, isLeashChecked: true })).status).toBe(200)
    expect((await act(id, 'start')).status).toBe(200)

    const now = Date.now()
    const points = [0, 1, 2].map((i) => ({ location: { latitude: 22.72 + i * 0.0001, longitude: 75.86 }, at: new Date(now + i * 10_000).toISOString() }))
    for (let i = 0; i < 2; i++) expect((await act(id, 'points', { points })).status).toBe(200)
    expect(table('petWalkPoint')).toHaveLength(3)
    await act(id, 'events', { id: crypto.randomUUID(), kind: 'water', at: new Date().toISOString() })
    expect(liveWalkSchema.parse((await call('asha', 'get', `/walks/${id}/live`)).data)).toMatchObject({ isLost: false, events: [{ kind: 'water' }] })
    expect((await call('ravi', 'get', `/walks/${id}/live`)).status).toBe(404)

    expect((await act(id, 'return', { code: (await mine(id)).returnCode, photo, note: 'Good boy' })).status).toBe(200)
    expect(await mine(id)).toMatchObject({ status: 'returned', returnCode: null, summary: { meters: 22, note: 'Good boy' }, duePaise: 20_000 })
    expect((await call('asha', 'get', `/walks/${id}/live`)).code).toBe('NOT_LIVE')
    expect((await act(id, 'points', { points })).code).toBe('NOT_LIVE')
    expect((await act(id, 'cash', { amountPaise: 20_000 })).data.paymentStatus).toBe('paid')
    expect((await call('asha', 'post', `/walks/${id}/review`, { rating: 5 })).status).toBe(201)

    // The route is deleted later, the length stays.
    setTime('petWalkPoint', { at: new Date(0) })
    await keepTimeLimits()
    expect(table('petWalkPoint')).toEqual([])
    expect((await mine(id)).summary?.meters).toBe(22)
  })

  it('is refused for a dog that is already walked at that time', async () => {
    const at = startsAt()
    const first = (await ask({ startsAt: at })).data
    expect((await ask({ startsAt: at })).code).toBe('PET_BUSY')
    expect((await ask({ startsAt: new Date(Date.parse(at) + 30 * 60_000).toISOString() })).status).toBe(201)
    await call('asha', 'post', `/walks/${first.id}/cancel`, { reason: 'Rain' })
    expect((await ask({ startsAt: at })).status).toBe(201)
  })

  it('keeps the visit fee when nobody was there, and hides the phone of the owner afterwards', async () => {
    const { id } = (await ask()).data
    await act(id, 'accept')
    await db.$transaction((tx) => onWalkPaid(tx, id, 20_000))
    expect((await act(id, 'no-show')).code).toBe('TOO_EARLY')
    setTime('petWalk', { startsAt: new Date(Date.now() - 1) })
    expect((await act(id, 'no-show')).data).toMatchObject({ status: 'cancelled', refundPaise: 15_000, customer: { phone: '' } })
    expect((await mine(id)).customer.phone).not.toBe('')
  })

  it('can be ended by our team when the walker took the dog and never started', async () => {
    const { id } = (await ask()).data
    await act(id, 'accept')
    soon()
    await act(id, 'receive', { code: (await mine(id)).startCode, photo, isLeashChecked: true })
    expect((await call('admin', 'post', `/admin/walks/${id}/end`, { note: 'Owner has the dog' })).data.status).toBe('returned')
  })

  it('gets a new code after too many wrong ones', async () => {
    const { id } = (await ask()).data
    await act(id, 'accept')
    setTime('petWalk', { startCode: 'none' })
    soon()
    for (let i = 0; i < 5; i++) await act(id, 'receive', { code: '0000', photo, isLeashChecked: true })
    expect((await mine(id)).startCode).toMatch(/^\d{4}$/)
  })

  it('goes to one walker only, and to others when that one gives it back', async () => {
    const { id } = (await ask()).data
    const answers = await Promise.all([act(id, 'accept'), act(id, 'accept')])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    await db.$transaction((tx) => onWalkPaid(tx, id, 20_000))
    await act(id, 'give-back')
    expect(await offers()).toEqual([])
    expect(await mine(id)).toMatchObject({ status: 'requested', walker: null, cancelRefundPaise: 20_000 })
    setTime('petWalk', { searchUntil: new Date(0) })
    await keepTimeLimits()
    expect(await mine(id)).toMatchObject({ status: 'unfilled', refundPaise: 20_000 })
  })

  it('takes dogs of two homes together only when both said yes', async () => {
    const other = (await call('ravi', 'post', '/pets', { name: 'Max', species: 'dog', size: 'small', temperament: 'calm' })).data.id
    const time = startsAt()
    const first = (await ask({ startsAt: time, allowsGroup: true })).data.id
    const second = (await ask({ startsAt: time, petIds: [other] }, 'ravi')).data.id
    await act(first, 'accept')
    expect((await act(second, 'accept')).code).toBe('NOT_TOGETHER')
    setTime('petWalk', { allowsGroup: true })
    expect((await act(second, 'accept')).status).toBe(200)
  })

  it('opens an incident for our team at once, and goes on or ends after it', async () => {
    const id = await going()
    expect((await call('walker', 'post', `/partner/providers/${walker}/incidents`, { orderId: id, kind: 'lost_pet', location: home.location })).status).toBe(201)
    expect((await mine(id)).status).toBe('incident')
    const [incident] = incidentSchema.array().parse((await call('admin', 'get', '/admin/incidents?status=open')).data)
    expect(incident).toMatchObject({ orderId: id, subject: 'walk', kind: 'lost_pet', reportedBy: { role: 'partner' }, location: home.location })
    expect((await call('ravi', 'post', '/incidents', { orderId: id, kind: 'other' })).status).toBe(404)
    expect((await call('admin', 'patch', `/admin/incidents/${incident!.id}`, { status: 'closed' })).status).toBe(422)
    expect((await call('admin', 'patch', `/admin/incidents/${incident!.id}`, { status: 'closed', resolution: 'Found him' })).data.status).toBe('closed')
    expect((await call('admin', 'post', `/admin/walks/${id}/end`, { note: 'Owner has the dog' })).data.status).toBe('returned')
  })

  it('and a visit are counted on the first pages', async () => {
    await going()
    await book()
    expect(providerSummarySchema.parse((await call('clinic', 'get', `/partner/providers/${clinic}/summary`)).data)).toMatchObject({ waiting: 1, petsHereNow: 0 })
    expect(adminSummarySchema.parse((await call('admin', 'get', '/admin/summary')).data)).toMatchObject({ openIncidents: 0, pets: 1 })
    expect((await call('admin', 'get', '/admin/bookings?status=requested')).data).toHaveLength(1)
    expect((await call('admin', 'get', '/admin/walks')).data).toHaveLength(1)
  })
})

describe('messages to the phone of the customer', () => {
  it('tell each step of a visit, but not what the customer did', async () => {
    const id = await confirmed()
    expect(lastBody()).toMatch(/am\.$/)
    await arrive(id, checkIn)
    await partner(id, 'start')
    await partner(id, 'extras', { name: 'Bandage', amountPaise: 7_000 })
    await partner(id, 'finish', { visitNote: 'Healthy dog' })
    expect(told(id)).toEqual(['Your booking is confirmed', 'Your booking has started', 'Please answer about an extra', 'Your booking is finished'])
    expect(lastBody()).toBe('Please pay the rest in the app.')
  })
  it('say that nobody answered, and nothing about an own cancellation', async () => {
    const own = (await book()).data.id
    expect((await call('asha', 'post', `/bookings/${own}/cancel`, { reason: 'Not needed any more' })).status).toBe(200)
    expect(told()).toEqual([])
    const late = (await book()).data.id
    setTime('petBooking', { replyBy: new Date(Date.now() - 1) })
    await keepTimeLimits()
    await keepTimeLimits()
    expect(told()).toEqual(['Your booking is not possible'])
    expect(told(late)).toHaveLength(1)
  })
  it('say that the money is back only when some is', async () => {
    const id = await confirmed()
    await payOnline(id, 50_000)
    await partner(id, 'cancel', { reason: 'The vet is ill' })
    expect(lastBody()).toBe('Open the app to see why. Your refund is in your balance.')
    const unpaid = await confirmed()
    await partner(unpaid, 'cancel', { reason: 'The vet is ill' })
    expect(lastBody()).toBe('Open the app to see why.')
  })
})
