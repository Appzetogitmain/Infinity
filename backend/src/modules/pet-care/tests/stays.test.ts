import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { incidentSchema } from '@contracts/pet-care/admin'
import { earningsSchema, providerSummarySchema } from '@contracts/pet-care/partner'
import { packChoiceSchema, packOfferSchema, packSchema } from '@contracts/pet-care/packs'
import { calendarSchema, spaceSchema, stayOfferSchema, staySchema, type StayDto } from '@contracts/pet-care/stays'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, dateOf, momentOf, plusMinutes, today } from '../days'
import { packDue, onPackPaid, settlePack } from '../packs.service'
import { petCareRoutes } from '../pet-care.routes'
import { freeSpaces, lateCharge, nightsToPay, stayRefund } from '../stays.rules'
import { onStayPaid, settlePaid } from '../stays.service'
import { keepTimeLimits } from '../time-limits'
import { lastBody, told } from './told'

/** Whole stays through the real routes, from the search to the payout, with the acceptance tests of the PRD. */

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

const photo = '/files/public/pet-care/pets/a.jpg'
const start = addDays(today(), 10)
const clock = (day: string, time: string) => vi.setSystemTime(momentOf(day, time))
let host: string, dog: string, space: string

beforeEach(async () => {
  // Only the clock is made up. Everything else runs as it is.
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 999_999)
  const ids: Record<string, string> = {}
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['host', 'partner'], ['rival', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  host = (await db.petProvider.create({
    data: {
      ownerId: ids.host!, works: ['boarding', 'daycare'], name: 'Home Stay', species: ['dog', 'cat'], about: '', state: 'MP', pincode: '452001', area: '', image: '', photos: [],
      concerns: [], languages: [], addressLine: '12 MG Road', city: 'Indore', latitude: 22.72, longitude: 75.86, homeRadiusKm: 0, homeFeePaise: 0, visitFeePaise: 0,
      emergencyPhone: '', capacity: 1, commissionBps: 1_000, vetName: '', registrationNumber: '', registrationUntil: null, phone: '9000000001', ownerName: 'Meera',
      approvalStatus: 'approved', isActive: true,
    },
  })).id
  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful' })).data.id
  await vaccinate(addDays(start, 100))
  space = spaceSchema.parse((await call('host', 'post', `/partner/providers/${host}/spaces`, {
    name: 'Garden room', species: ['dog'], sizes: ['large'], count: 1, pricePaise: 50_000, lateFeePaise: 20_000,
  })).data).id
})
afterEach(() => void vi.useRealTimers())

const vaccinate = (validUntil: string) =>
  call('asha', 'post', `/pets/${dog}/health`, { kind: 'vaccination', title: 'Rabies', vaccine: 'rabies', happenedOn: '2026-01-10', validUntil })
const setCount = (count: number) => table('petSpace').forEach((row) => Object.assign(row, { count }))
/** Another customer with a dog of the same kind. */
const rival = async () => {
  const { id } = (await call('ravi', 'post', '/pets', { name: 'Max', species: 'dog', size: 'large', temperament: 'calm' })).data
  await call('ravi', 'post', `/pets/${id}/health`, { kind: 'vaccination', title: 'Rabies', vaccine: 'rabies', happenedOn: '2026-01-10', validUntil: addDays(start, 100) })
  return id as string
}
const friend = { name: 'Neha', phone: '9000000009', isBackup: true, mayCollect: true }
const ask = (nights = 3, change: object = {}, who = 'asha', key?: string) =>
  call(who, 'post', `/providers/${host}/stays`, {
    petId: dog, spaceId: space, firstDay: start, lastDay: addDays(start, nights), foodPlan: 'Twice a day', contacts: [friend, { ...friend, name: 'Uncle', isBackup: false, mayCollect: false }],
    medicine: 'One tablet', emergency: { vetName: 'Dr. Rao', vetPhone: '9000000008', limitPaise: 300_000, isAgreed: true }, expectedTotalPaise: nights * 50_000, ...change,
  }, key)
const partner = (id: string, step: string, body?: object) => call('host', 'post', `/partner/providers/${host}/stays/${id}/${step}`, body)
const stay = async (id: string) => staySchema.parse((await call('asha', 'get', `/stays/${id}`)).data)
const pay = async (id: string, paise: number) => {
  const isUsed = await db.$transaction((tx) => onStayPaid(tx, id, paise))
  await settlePaid(id)
  return isUsed
}
const accepted = async (nights = 3) => {
  const { id } = staySchema.parse((await ask(nights)).data)
  expect((await partner(id, 'accept')).status).toBe(200)
  return id
}
const confirmed = async (nights = 3) => {
  const id = await accepted(nights)
  expect(await pay(id, (await stay(id)).duePaise)).toBe(true)
  return id
}
const arrival = (code: string | null) => ({ code, isRightPet: true, isVaccinationChecked: true, handoverNote: 'Food and a leash', photos: [photo] })
const arrived = async (nights = 3) => {
  const id = await confirmed(nights)
  clock(start, '10:00')
  expect((await partner(id, 'check-in', arrival((await stay(id)).startCode))).status).toBe(200)
  return id
}
const update = { note: 'Ate well and played.', photos: [photo], ate: 'all' }
const leave = async (id: string) => {
  expect((await partner(id, 'ready', { report: 'All well.' })).status).toBe(200)
  return partner(id, 'return', { code: (await stay(id)).returnCode, contactId: null })
}

describe('the rules of a stay', () => {
  it('counts the fullest night, and a pet that is still there', () => {
    const one = { firstDay: '2026-05-01', lastDay: '2026-05-03', isHere: false }
    const days = { firstDay: '2026-05-02', lastDay: '2026-05-05' }
    expect(freeSpaces(2, [one, { ...one, firstDay: '2026-05-04', lastDay: '2026-05-06' }], days, '2026-04-01')).toBe(1)
    // The day of a pickup is free for the next pet.
    expect(freeSpaces(1, [one], { firstDay: '2026-05-03', lastDay: '2026-05-04' }, '2026-04-01')).toBe(1)
    expect(freeSpaces(1, [{ ...one, isHere: true }], { firstDay: '2026-05-04', lastDay: '2026-05-05' }, '2026-05-04')).toBe(0)
  })
  it('asks a long stay week by week', () => {
    const asked = (day: string) => nightsToPay(16, '2026-05-01', day)
    expect(['2026-04-20', '2026-05-07', '2026-05-08', '2026-05-15', '2026-06-01'].map(asked)).toEqual([7, 7, 14, 16, 16])
  })
  it('charges a late pickup after the hour of grace', () => {
    const at = (day: string, time: string) =>
      lateCharge({ lastDay: '2026-05-04', closesAt: '19:00', graceMinutes: 60, lateFeePaise: 20_000, nightPaise: 50_000, now: momentOf(day, time) })?.amountPaise
    expect([at('2026-05-04', '20:00'), at('2026-05-04', '20:01'), at('2026-05-05', '09:00'), at('2026-05-06', '09:00')]).toEqual([undefined, 20_000, 50_000, 100_000])
  })
  it('keeps one night only when the owner cancels late', () => {
    const back = (by: 'customer' | 'partner' | 'admin', day: string, keepFee = false) =>
      stayRefund({ by, paidPaise: 150_000, nightPaise: 50_000, firstDay: '2026-05-10', day, freeDays: 3, keepFee })
    expect([back('customer', '2026-05-07'), back('customer', '2026-05-08'), back('partner', '2026-05-09'), back('admin', '2026-05-09', true)]).toEqual([
      150_000, 100_000, 150_000, 100_000,
    ])
  })
})

describe('asking for a stay', () => {
  const search = async (more = '') =>
    stayOfferSchema.array().parse((await call('asha', 'get', `/stays/search?petId=${dog}&firstDay=${start}&lastDay=${addDays(start, 3)}&latitude=22.72&longitude=75.86${more}`)).data)

  it('shows the free spaces to someone who has no pet yet', async () => {
    const found = stayOfferSchema.array().parse((await call('ravi', 'get', `/stays/search?firstDay=${start}&lastDay=${addDays(start, 3)}`)).data)
    expect(found).toMatchObject([{ space: { id: space }, quote: { totalPaise: 150_000, missingVaccines: [] } }])
  })

  it('finds a free space with its price', async () => {
    expect(await search()).toMatchObject([{ provider: { id: host, distanceKm: 0 }, space: { id: space }, quote: { nights: 3, totalPaise: 150_000, free: 1, missingVaccines: [] } }])
    await ask()
    expect(await search()).toEqual([])
    const { spaces, days } = calendarSchema.parse((await call('host', 'get', `/partner/providers/${host}/calendar?from=${start}`)).data)
    expect(spaces[0]!.free.slice(0, 5)).toEqual([0, 0, 0, 1, 1])
    expect(days[0]).toBe(start)
  })

  it('refuses a pet whose vaccination ends before the last night', async () => {
    rows.petHealthRecord = []
    expect((await ask()).fields).toEqual(['petId'])
    await vaccinate(addDays(start, 1))
    expect((await search())[0]!.quote.missingVaccines).toEqual(['rabies'])
    expect((await ask()).fields).toEqual(['petId'])
    await vaccinate(addDays(start, 2))
    expect((await ask()).status).toBe(201)
  })

  it('never sells a night twice, also when two ask at the same moment', async () => {
    const max = await rival()
    const answers = await Promise.all([ask(), ask(3, { petId: max }, 'ravi')])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(table('petStay')).toHaveLength(1)
    expect((await ask(4, { petId: max, firstDay: addDays(start, 2), expectedTotalPaise: 100_000 }, 'ravi')).code).toBe('NOT_FREE')
    expect((await ask(4, { petId: max, firstDay: addDays(start, 3), expectedTotalPaise: 50_000 }, 'ravi')).status).toBe(201)
  })

  it('keeps a pet in one place at a time', async () => {
    setCount(5)
    const { id } = (await ask()).data
    expect((await ask()).code).toBe('PET_BUSY')
    expect((await ask(4, { firstDay: addDays(start, 2), expectedTotalPaise: 100_000 })).code).toBe('PET_BUSY')
    // The next stay may begin on the day of the pickup.
    expect((await ask(4, { firstDay: addDays(start, 3), expectedTotalPaise: 50_000 })).status).toBe(201)
    await call('asha', 'post', `/stays/${id}/cancel`, { reason: 'Other plans' })
    expect((await ask()).status).toBe(201)
  })

  it('is made once when the phone sends it twice', async () => {
    const [first, again] = [await ask(3, {}, 'asha', 'the-same-key'), await ask(3, {}, 'asha', 'the-same-key')]
    expect(again.data.id).toBe(first.data.id)
    expect(table('petStay')).toHaveLength(1)
  })

  it('refuses a changed price, a strange pet, wrong days and nobody to call', async () => {
    expect((await ask(3, { expectedTotalPaise: 1 })).code).toBe('PRICE_CHANGED')
    expect((await ask(3, {}, 'ravi')).status).toBe(404)
    expect((await ask(0)).fields).toEqual(['lastDay'])
    expect((await ask(3, { firstDay: today() })).fields).toEqual(['firstDay'])
    expect((await ask(3, { contacts: [{ ...friend, isBackup: false }] })).fields[0]).toMatch(/^contacts/)
    table('petSpace')[0]!.sizes = ['small']
    expect((await ask()).fields).toEqual(['petId'])
  })

  it('shows a stay only to its owner and its partner', async () => {
    const { id } = (await ask()).data
    expect((await call('ravi', 'get', `/stays/${id}`)).status).toBe(404)
    expect((await call('rival', 'get', `/partner/providers/${host}/stays/${id}`)).status).toBe(404)
    // The phone numbers come after accepting, and the codes never.
    const before = staySchema.parse((await call('host', 'get', `/partner/providers/${host}/stays/${id}`)).data)
    expect([before.customer.phone, before.contacts[0]!.phone, before.medicine]).toEqual(['', '', 'One tablet'])
    const after = (await partner(id, 'accept')).data as StayDto
    expect([after.customer.phone, after.contacts[0]!.phone, after.startCode, after.canPayOnline]).toEqual(['asha', friend.phone, null, false])
    // The medicine is stored encrypted.
    expect(table('petStay')[0]!.medicine).not.toContain('tablet')
  })
})

describe('answering and paying', () => {
  it('confirms when it is paid, and not before', async () => {
    const { id } = (await ask()).data
    expect(await stay(id)).toMatchObject({ status: 'requested', canPayOnline: false })
    expect(await pay(id, 150_000)).toBe(false)
    await partner(id, 'accept')
    expect(await stay(id)).toMatchObject({ status: 'accepted', duePaise: 150_000, canPayOnline: true, startCode: null })
    expect(await pay(id, 150_000)).toBe(true)
    expect(await stay(id)).toMatchObject({ status: 'confirmed', duePaise: 0, paymentStatus: 'paid', startCode: expect.stringMatching(/^\d{4}$/) })
  })

  it('declines and frees the space when nobody answers, and cancels when nobody pays', async () => {
    const { id } = (await ask()).data
    vi.setSystemTime(plusMinutes(new Date(), 13 * 60))
    await keepTimeLimits()
    expect((await stay(id)).status).toBe('declined')
    expect((await partner(id, 'accept')).status).toBe(409)
    const second = await accepted()
    vi.setSystemTime(plusMinutes(new Date(), 13 * 60))
    await keepTimeLimits()
    expect(await stay(second)).toMatchObject({ status: 'cancelled', paymentStatus: 'not_needed' })
    // Money that comes too late goes to the balance, see core/payments.
    expect(await pay(second, 150_000)).toBe(false)
    expect((await ask()).status).toBe(201)
  })

  it('keeps a stay that was paid when the server stopped', async () => {
    const id = await accepted()
    Object.assign(table('petStay')[0]!, { paidOnlinePaise: 150_000 })
    vi.setSystemTime(plusMinutes(new Date(), 13 * 60))
    await keepTimeLimits()
    expect((await stay(id)).status).toBe('confirmed')
  })

  it('gives back everything early and one night less when it is late', async () => {
    const early = await confirmed()
    await call('asha', 'post', `/stays/${early}/cancel`, { reason: 'Plans changed' })
    expect(await stay(early)).toMatchObject({ status: 'cancelled', refundPaise: 150_000 })
    const late = await confirmed()
    clock(addDays(start, -1), '10:00')
    expect((await stay(late)).cancelRefundPaise).toBe(100_000)
    await call('asha', 'post', `/stays/${late}/cancel`, { reason: 'Plans changed' })
    expect(await stay(late)).toMatchObject({ refundPaise: 100_000 })
    expect(table('walletEntry').map(({ amountPaise }) => Number(amountPaise))).toEqual([150_000, 100_000])
    // The kept night belongs to the partner, less our 10%.
    expect(earningsSchema.parse((await call('host', 'get', `/partner/providers/${host}/earnings`)).data)).toMatchObject({ soldPaise: 50_000, duePaise: 45_000 })
  })

  it('counts a partner who cancels, and gives everything back', async () => {
    const id = await confirmed()
    clock(start, '08:00')
    expect((await partner(id, 'cancel', { reason: 'The room is flooded' })).status).toBe(200)
    expect(await stay(id)).toMatchObject({ status: 'cancelled', refundPaise: 150_000 })
    expect(table('petProvider')[0]!.stayCancels).toBe(1)
  })

  it('keeps one night when the owner does not come', async () => {
    const id = await confirmed()
    clock(start, '12:00')
    expect((await partner(id, 'not-taken', { why: 'no_show', note: 'Nobody came' })).code).toBe('TOO_EARLY')
    clock(start, '19:30')
    expect((await partner(id, 'not-taken', { why: 'no_show', note: 'Nobody came' })).data).toMatchObject({ status: 'cancelled', refundPaise: 100_000 })
    expect(table('petProvider')[0]!.stayCancels).toBe(0)
  })
})

describe('in care', () => {
  it('checks the pet in with the code of the owner, on the day', async () => {
    const id = await confirmed()
    const { startCode } = await stay(id)
    expect((await partner(id, 'check-in', arrival(startCode))).code).toBe('TOO_EARLY')
    clock(start, '10:00')
    expect((await partner(id, 'check-in', arrival(startCode === '0000' ? '0001' : '0000'))).fields).toEqual(['code'])
    setVaccine(addDays(start, 1))
    expect((await partner(id, 'check-in', arrival(startCode))).code).toBe('NOT_VACCINATED')
    setVaccine(addDays(start, 100))
    expect((await partner(id, 'check-in', arrival(startCode))).data).toMatchObject({ status: 'checked_in', handoverNote: 'Food and a leash' })
  })
  const setVaccine = (day: string) => table('petHealthRecord').forEach((row) => Object.assign(row, { validUntil: dateOf(day) }))

  it('tells the partner about a missing update, and later our team', async () => {
    const id = await arrived()
    const missing = async () => {
      const { missingUpdates } = providerSummarySchema.parse((await call('host', 'get', `/partner/providers/${host}/summary`)).data)
      const { data } = await call('admin', 'get', '/admin/missing-updates')
      return [missingUpdates, staySchema.array().parse(data).length]
    }
    clock(addDays(start, 1), '17:59')
    expect(await missing()).toEqual([0, 0])
    clock(addDays(start, 1), '18:00')
    expect(await missing()).toEqual([1, 0])
    clock(addDays(start, 1), '21:00')
    expect(await missing()).toEqual([1, 1])
    expect((await partner(id, 'updates', { ...update, photos: [] })).fields).toEqual(['photos'])
    expect((await partner(id, 'updates', update)).data).toMatchObject({ status: 'in_care', updates: [{ day: addDays(start, 1) }] })
    expect(await missing()).toEqual([0, 0])
  })

  it('pays the vet up to the limit, and asks the owner above it', async () => {
    const id = await arrived()
    expect((await partner(id, 'emergency', { note: 'He swallowed a toy.' })).data).toMatchObject({ status: 'emergency', emergency: { vetName: 'Dr. Rao', limitPaise: 300_000 } })
    expect(incidentSchema.array().parse((await call('admin', 'get', '/admin/incidents')).data)).toMatchObject([{ orderId: id, subject: 'stay', status: 'open' }])
    expect((await partner(id, 'extras', { kind: 'vet', name: 'X-ray', amountPaise: 200_000 })).fields).toEqual(['receipt'])
    await partner(id, 'extras', { kind: 'vet', name: 'X-ray', amountPaise: 200_000, receipt: photo })
    await partner(id, 'extras', { kind: 'vet', name: 'Operation', amountPaise: 200_000, receipt: photo })
    const { lines, duePaise } = await stay(id)
    expect(lines.map(({ name, status }) => [name, status])).toEqual([['3 nights', 'approved'], ['X-ray', 'approved'], ['Operation', 'proposed']])
    expect(duePaise).toBe(200_000)
    expect((await call('ravi', 'post', `/stays/${id}/extras/${lines[2]!.id}`, { approve: true })).status).toBe(404)
    await call('asha', 'post', `/stays/${id}/extras/${lines[2]!.id}`, { approve: true })
    expect((await stay(id)).duePaise).toBe(400_000)
    expect((await partner(id, 'emergency-over')).data.status).toBe('in_care')
    expect(await pay(id, 400_000)).toBe(true)
    await leave(id)
    await call('asha', 'post', `/stays/${id}/confirm-return`)
    // The partner gets the vet's money back whole. Our 10% is only on the nights.
    expect(earningsSchema.parse((await call('host', 'get', `/partner/providers/${host}/earnings`)).data)).toMatchObject({ soldPaise: 550_000, commissionPaise: 15_000 })
  })

  it('asks a long stay each week, and still pays the partner when a week is open', async () => {
    const id = await confirmed(10)
    expect(await stay(id)).toMatchObject({ paidPaise: 350_000, duePaise: 0, totalPaise: 500_000 })
    clock(start, '10:00')
    await partner(id, 'check-in', arrival((await stay(id)).startCode))
    clock(addDays(start, 7), '10:00')
    expect(await stay(id)).toMatchObject({ duePaise: 150_000, isPaymentLate: false })
    clock(addDays(start, 9), '10:00')
    expect(await stay(id)).toMatchObject({ duePaise: 150_000, isPaymentLate: true })
    clock(addDays(start, 10), '10:00')
    await leave(id)
    await call('asha', 'post', `/stays/${id}/confirm-return`)
    expect(await stay(id)).toMatchObject({ status: 'completed', duePaise: 150_000, canPayOnline: true })
    expect((await call('host', 'get', `/partner/providers/${host}/earnings`)).data).toMatchObject({ soldPaise: 500_000, duePaise: 450_000 })
  })
})

describe('going home', () => {
  it('gives the pet only to someone on the list, with the code', async () => {
    const id = await arrived()
    clock(addDays(start, 3), '10:00')
    await partner(id, 'ready', { report: 'All well.' })
    const { returnCode: code, contacts } = await stay(id)
    const [neha, uncle] = ['Neha', 'Uncle'].map((name) => contacts.find((one) => one.name === name)!.id)
    expect((await partner(id, 'return', { code, contactId: uncle })).fields).toEqual(['contactId'])
    expect((await partner(id, 'return', { code, contactId: crypto.randomUUID() })).fields).toEqual(['contactId'])
    expect((await partner(id, 'return', { code: code === '0000' ? '0001' : '0000', contactId: neha })).fields).toEqual(['code'])
    expect((await call('asha', 'post', `/stays/${id}/confirm-return`)).code).toBe('NOT_RETURNED')
    expect((await partner(id, 'return', { code, contactId: neha })).data).toMatchObject({ returnedTo: 'Neha', duePaise: 0 })
    expect((await call('asha', 'post', `/stays/${id}/confirm-return`)).data).toMatchObject({ status: 'completed' })
    expect((await call('asha', 'post', `/stays/${id}/review`, { rating: 5 })).status).toBe(201)
    expect((await stay(id)).review).toMatchObject({ rating: 5 })
  })

  it('charges a late pickup, and completes by itself after a day', async () => {
    const id = await arrived()
    clock(addDays(start, 3), '20:30')
    await leave(id)
    expect(await stay(id)).toMatchObject({ status: 'ready_for_pickup', duePaise: 20_000 })
    await keepTimeLimits()
    expect((await stay(id)).status).toBe('ready_for_pickup')
    vi.setSystemTime(plusMinutes(new Date(), 24 * 60 + 1))
    await keepTimeLimits()
    expect(await stay(id)).toMatchObject({ status: 'completed', canPayOnline: true })
  })

  it('lets our team end a stay when the code cannot be used', async () => {
    const id = await arrived()
    await partner(id, 'updates', update)
    expect((await call('host', 'post', `/admin/stays/${id}/end`, { note: 'Phone lost' })).status).not.toBe(200)
    expect((await call('admin', 'post', `/admin/stays/${id}/end`, { note: 'Phone lost' })).data).toMatchObject({ status: 'completed', returnedTo: 'Ended by our team' })
  })
})

describe('daycare', () => {
  let room: string
  beforeEach(async () => {
    room = spaceSchema.parse((await call('host', 'post', `/partner/providers/${host}/spaces`, {
      kind: 'daycare', name: 'Play room', species: ['dog'], sizes: ['large'], count: 1, pricePaise: 40_000,
    })).data).id
  })
  const day = (on: string, change: object = {}, who = 'asha') => ask(0, { spaceId: room, firstDay: on, lastDay: on, expectedTotalPaise: 40_000, ...change }, who)
  const here = async (on: string) => {
    const { id } = staySchema.parse((await day(on)).data)
    await partner(id, 'accept')
    expect(await pay(id, 40_000)).toBe(true)
    clock(on, '10:00')
    return id
  }
  const search = async (on: string) => stayOfferSchema.array().parse((await call('asha', 'get', `/stays/search?kind=daycare&petId=${dog}&firstDay=${on}&lastDay=${on}`)).data)
  const passed = { result: 'passed', energy: 'calm', note: 'Good with the others.' }

  it('makes the first day a trial, and sells no group day before it is passed', async () => {
    expect((await search(start))[0]!.quote).toMatchObject({ nights: 1, totalPaise: 40_000, isTrial: true })
    const id = await here(start)
    expect(await stay(id)).toMatchObject({ kind: 'daycare', isTrial: true, trial: null, nights: 1, status: 'confirmed' })
    const next = addDays(start, 1)
    expect((await day(next)).code).toBe('TRIAL_FIRST')
    expect((await partner(id, 'trial', passed)).status).toBe(409)
    expect((await partner(id, 'check-in', arrival((await stay(id)).startCode))).status).toBe(200)
    expect((await partner(id, 'ready', { report: 'All well.' })).code).toBe('TRIAL_OPEN')
    expect((await partner(id, 'trial', passed)).status).toBe(200)
    expect((await leave(id)).status).toBe(200)
    expect((await stay(id)).trial).toEqual(passed)
    expect((await search(next))[0]!.quote.isTrial).toBe(false)
    expect(staySchema.parse((await day(next)).data).isTrial).toBe(false)
  })

  it('takes a pet that failed no more, and stops a booked day when the result changes', async () => {
    const id = await here(start)
    await partner(id, 'check-in', arrival((await stay(id)).startCode))
    await partner(id, 'trial', passed)
    const next = addDays(start, 1)
    const later = staySchema.parse((await day(next)).data).id
    await partner(id, 'trial', { ...passed, result: 'failed', note: 'Bites the others.' })
    await leave(id)
    expect((await day(addDays(start, 2))).code).toBe('TRIAL_FAILED')
    expect(await search(addDays(start, 2))).toEqual([])
    await partner(later, 'accept')
    await pay(later, 40_000)
    clock(next, '10:00')
    expect((await partner(later, 'check-in', arrival((await stay(later)).startCode))).code).toBe('NO_TRIAL')
  })

  it('gives the pet only to a listed person', async () => {
    const id = await here(start)
    await partner(id, 'check-in', arrival((await stay(id)).startCode))
    await partner(id, 'trial', passed)
    await partner(id, 'ready', { report: 'All well.' })
    const { returnCode: code, contacts } = await stay(id)
    const unlisted = contacts.find(({ mayCollect }) => !mayCollect)!
    expect((await partner(id, 'return', { code, contactId: unlisted.id })).status).toBe(422)
    expect((await partner(id, 'return', { code, contactId: contacts.find(({ mayCollect }) => mayCollect)!.id })).status).toBe(200)
  })

  it('counts places by the day and keeps the two kinds apart', async () => {
    await day(start)
    expect((await day(start)).code).toBe('PET_BUSY')
    expect((await ask()).code).toBe('PET_BUSY')
    expect((await day(start, { petId: await rival() }, 'ravi')).code).toBe('NOT_FREE')
    expect(await search(start)).toEqual([])
    expect(await search(addDays(start, 1))).toHaveLength(1)
    const calendar = calendarSchema.parse((await call('host', 'get', `/partner/providers/${host}/calendar?from=${start}`)).data)
    expect(calendar.spaces.find(({ id }) => id === room)!.free.slice(0, 2)).toEqual([0, 1])
    // Two days in daycare, or a night of no length, is not a booking.
    expect((await day(start, { lastDay: addDays(start, 1), expectedTotalPaise: 40_000 })).status).toBe(422)
    expect((await ask(0, { expectedTotalPaise: 50_000 })).status).toBe(422)
  })

  it('needs a vaccination that is valid on the day', async () => {
    rows.petHealthRecord = []
    await vaccinate(addDays(start, -1))
    expect((await day(start)).fields).toEqual(['petId'])
    await vaccinate(start)
    expect((await day(start)).status).toBe(201)
  })

  describe('with a pack', () => {
    const sell = async () => packOfferSchema.parse((await call('host', 'post', `/partner/providers/${host}/pack-offers`, { spaceId: room, name: 'Three days', units: 3, validDays: 30, pricePaise: 100_000 })).data)
    const buy = (offerId: string, who = 'asha') => call(who, 'post', '/packs', { offerId, petId: dog, expectedTotalPaise: 100_000 })
    const pack = async (id: string) => packSchema.parse((await call('asha', 'get', `/packs/${id}`)).data)
    const passTrial = async () => {
      const id = await here(start)
      await partner(id, 'check-in', arrival((await stay(id)).startCode))
      await partner(id, 'trial', passed)
      await leave(id)
      await call('asha', 'post', `/stays/${id}/confirm-return`)
    }
    const bought = async () => {
      await passTrial()
      const { id } = packSchema.parse((await buy((await sell()).id)).data)
      expect(await db.$transaction(async (tx) => onPackPaid(tx, id, await packDue(tx, id)))).toBe(true)
      await settlePack(id)
      return id
    }
    const useDay = (packId: string, on: string) => day(on, { packId, expectedTotalPaise: 0 })
    const arrive = async (id: string, on: string) => {
      clock(on, '10:00')
      return partner(id, 'check-in', arrival((await stay(id)).startCode))
    }
    const money = async () => earningsSchema.parse((await call('host', 'get', `/partner/providers/${host}/earnings`)).data)

    it('is sold only after the trial, and starts with the payment', async () => {
      const offer = await sell()
      expect((await call('asha', 'get', `/pack-offers?petId=${dog}`)).data).toEqual([])
      expect((await buy(offer.id)).code).toBe('NOT_OFFERED')
      await passTrial()
      expect(packChoiceSchema.array().parse((await call('asha', 'get', `/pack-offers?petId=${dog}`)).data)).toMatchObject([{ id: offer.id, dayPaise: 33_333 }])
      const { id } = packSchema.parse((await buy(offer.id)).data)
      expect(await pack(id)).toMatchObject({ status: 'awaiting_payment', left: 0, endsOn: null, duePaise: 100_000 })
      expect((await useDay(id, addDays(start, 1))).code).toBe('PACK_ENDED')
      expect((await call('ravi', 'get', `/packs/${id}`)).status).toBe(404)
      // Paid once: a second payment goes to the balance.
      expect(await db.$transaction((tx) => onPackPaid(tx, id, 100_000))).toBe(true)
      expect(await db.$transaction((tx) => onPackPaid(tx, id, 100_000))).toBe(false)
      await keepTimeLimits()
      expect(await pack(id)).toMatchObject({ status: 'active', left: 3, endsOn: addDays(start, 30), duePaise: 0 })
    })

    it('uses a day only at the check-in', async () => {
      const id = await bought()
      const [one, two, three] = [1, 2, 3].map((n) => addDays(start, n)) as [string, string, string]
      const first = staySchema.parse((await useDay(id, one)).data)
      expect(first).toMatchObject({ totalPaise: 0, pack: { id } })
      expect((await partner(first.id, 'accept')).data.status).toBe('confirmed')
      expect(await pack(id)).toMatchObject({ left: 3, booked: 1 })
      // A cancelled day was never used, not even a late one.
      const second = staySchema.parse((await useDay(id, two)).data)
      expect((await call('asha', 'post', `/stays/${second.id}/cancel`, {})).data).toMatchObject({ status: 'cancelled', refundPaise: 0 })
      expect(await pack(id)).toMatchObject({ left: 3, booked: 1 })
      expect((await arrive(first.id, one)).status).toBe(200)
      expect(await pack(id)).toMatchObject({ left: 2, booked: 0 })
      expect((await partner(first.id, 'check-in', arrival('0000'))).status).toBe(409)
      expect((await pack(id)).left).toBe(2)
      await leave(first.id)
      for (const on of [two, three]) {
        const next = staySchema.parse((await useDay(id, on)).data)
        await partner(next.id, 'accept')
        expect((await arrive(next.id, on)).status).toBe(200)
        await leave(next.id)
      }
      expect(await pack(id)).toMatchObject({ status: 'finished', left: 0 })
      expect((await useDay(id, addDays(start, 4))).code).toBe('PACK_ENDED')
    })

    it('books no more days than are left, and none after the end', async () => {
      const id = await bought()
      await call('host', 'put', `/partner/providers/${host}/spaces/${room}`, { kind: 'daycare', name: 'Play room', species: ['dog'], sizes: ['large'], count: 9, pricePaise: 40_000 })
      expect((await useDay(id, addDays(start, 31))).fields).toEqual(['firstDay'])
      for (const n of [1, 2, 3]) expect((await useDay(id, addDays(start, n))).status).toBe(201)
      expect((await useDay(id, addDays(start, 4))).code).toBe('PACK_EMPTY')
      expect((await ask(1, { packId: id, firstDay: addDays(start, 5), lastDay: addDays(start, 6), expectedTotalPaise: 0 })).fields).toEqual(['packId'])
    })

    it('gives unused days back before the end, and nothing after it', async () => {
      const id = await bought()
      const before = await money()
      const one = staySchema.parse((await useDay(id, addDays(start, 1))).data)
      expect((await call('asha', 'post', `/packs/${id}/cancel`, {})).code).toBe('DAYS_BOOKED')
      await partner(one.id, 'accept')
      await arrive(one.id, addDays(start, 1))
      // One day of three is earned.
      expect((await money()).soldPaise - before.soldPaise).toBe(33_333)
      expect((await pack(id)).cancelRefundPaise).toBe(66_666)
      expect((await call('asha', 'post', `/packs/${id}/cancel`, {})).data).toMatchObject({ status: 'cancelled', left: 0, refundPaise: 66_666 })
      expect(table('walletEntry').at(-1)).toMatchObject({ amountPaise: 66_666, reference: `pet-refund:${id}` })
      expect((await money()).soldPaise - before.soldPaise).toBe(33_334)
    })

    it('ends by itself after the last day, and when nobody pays', async () => {
      const id = await bought()
      const open = packSchema.parse((await buy((await sell()).id)).data)
      clock(addDays(start, 30), '23:00')
      await keepTimeLimits()
      expect((await pack(id)).status).toBe('active')
      expect((await pack(open.id)).status).toBe('cancelled')
      clock(addDays(start, 31), '00:05')
      await keepTimeLimits()
      expect(await pack(id)).toMatchObject({ status: 'expired', left: 0, refundPaise: 0 })
      expect((await money()).soldPaise).toBe(140_000)
    })
  })
})

describe('messages to the phone of the owner', () => {
  it('tell each step, and news once a day', async () => {
    const id = await arrived()
    for (let i = 0; i < 2; i++) expect((await partner(id, 'updates', update)).status).toBe(201)
    clock(addDays(start, 1), '10:00')
    await partner(id, 'updates', update)
    await partner(id, 'emergency', { note: 'He does not eat.' })
    await partner(id, 'emergency-over')
    await partner(id, 'extras', { kind: 'vet', name: 'Vet', amountPaise: 100_000, receipt: photo })
    await partner(id, 'extras', { kind: 'extra', name: 'Bath', amountPaise: 10_000 })
    await leave(id)
    await call('asha', 'post', `/stays/${id}/confirm-return`)
    expect(told(id)).toEqual([
      'Your stay is accepted', 'Your stay is confirmed', 'Your stay has started', 'There is news about your pet', 'There is news about your pet', 'Please open the app now', 'The emergency is over',
      'There is a new bill for your stay', 'Please answer about an extra', 'Your pet can be picked up', 'Your pet was picked up',
    ])
  })
  it('say until when to pay, and that it ended when nobody did', async () => {
    const id = await accepted()
    expect(lastBody()).toMatch(/^Please pay by .+ to keep it\.$/)
    clock(addDays(today(), 5), '10:00')
    await keepTimeLimits()
    expect(told(id)).toEqual(['Your stay is accepted', 'Your stay was cancelled'])
  })
})
