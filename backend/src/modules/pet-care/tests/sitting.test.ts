import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alertSchema, goingSchema, partnerItemSchema } from '@contracts/pet-care/features'
import { earningsSchema } from '@contracts/pet-care/partner'
import {
  accessSecretSchema, sitterChoiceSchema, sitterOfferSchema, sittingOfferSchema, sittingSchema, sittingServiceSchema, type SittingServiceInput,
} from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, momentOf, plusMinutes, today } from '../days'
import { petCareRoutes } from '../pet-care.routes'
import { sitting } from '../sitting.feature'
import { lostVisits, meetsItself, sittingEarned, visitTimes } from '../sitting.rules'
import { due, onPaid, settlePaid } from '../sitting.service'
import { keepTimeLimits } from '../time-limits'
import { lastBody, told } from './told'

/** Whole sittings through the real routes, from the search to the payout, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: async () => undefined }))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put'
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: Object.keys(answer.body.fieldErrors ?? {}), text: JSON.stringify(answer.body) }
}

const photo = '/files/public/pet-care/pets/a.jpg'
const first = addDays(today(), 10)
const days = [first, addDays(first, 1), addDays(first, 2)]
const clock = (day: string, time: string) => vi.setSystemTime(momentOf(day, time))
const place = { latitude: 22.72, longitude: 75.86 }
const address = { label: 'Home', line: 'Flat 7, Palm Tower', landmark: '', city: 'Indore', pincode: '452001', location: place }
// The "#" is in no id and no encrypted text, so a random one never looks like the code.
const SECRET = 'Gate #4711 then flat 88'
const sitters: Record<string, string> = {}
let dog: string, service: string
const accounts: Record<string, string> = {}

const visit: SittingServiceInput = {
  kind: 'visit', name: 'Drop-in', about: '', species: ['dog'], maxPets: 2, minutes: 60, from: '09:00', to: '19:00', pricePaise: 30_000, extraPetPaise: 10_000, isActive: true,
}

beforeEach(async () => {
  // Only the clock is made up. Everything else runs as it is.
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 999_999)
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['mira', 'partner'], ['noor', 'partner'], ['tara', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: `phone-of-${token}`, role, isActive: true, name: token } })
    accounts[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  for (const [token, phone, latitude] of [['mira', '9000000001', 22.73], ['noor', '9000000002', 22.74], ['tara', '9000000003', 23.9]] as const) {
    sitters[token] = (await db.petProvider.create({
      data: {
        ownerId: accounts[token]!, works: ['sitting'], name: token, species: ['dog', 'cat'], about: '', state: 'MP', pincode: '452001', area: 'Vijay Nagar', image: '', photos: [],
        concerns: [], languages: [], addressLine: '12 MG Road', city: 'Indore', latitude, longitude: 75.86, homeRadiusKm: 10, homeFeePaise: 0, visitFeePaise: 0,
        emergencyPhone: '', capacity: 1, commissionBps: 1_000, vetName: '', registrationNumber: '', registrationUntil: null, phone, ownerName: token, approvalStatus: 'approved', isActive: true,
      },
    })).id
  }
  dog = await pet('Bruno')
  service = sittingServiceSchema.parse((await call('mira', 'post', `/partner/providers/${sitters.mira}/sitting-services`, visit)).data).id
})
afterEach(() => void vi.useRealTimers())

const pet = async (name: string, who = 'asha') => (await call(who, 'post', '/pets', { name, species: 'dog', size: 'large', temperament: 'playful' })).data.id as string
const wish = (change: object = {}) => ({
  days, times: ['09:00'], petIds: [dog], serviceId: service, address, routine: 'Walk, then a nap', food: 'One bowl', medicine: 'Half a tablet', houseRules: 'Shoes off', rooms: 'Kitchen and hall',
  tasks: ['Feed', 'Fresh water'], backup: { name: 'Neha', phone: '9000000009' }, emergency: { vetName: 'Dr. Rao', vetPhone: '9000000008', limitPaise: 200_000, isAgreed: true },
  access: { method: 'door_code', secret: SECRET }, expectedTotalPaise: 90_000, ...change,
})
const ask = (change: object = {}, who = 'asha', key?: string) => call(who, 'post', '/sittings', wish(change), key)
const partner = (who: string, id: string, step: string, body?: object, method: Method = 'post') => call(who, method, `/partner/providers/${sitters[who]}/sittings/${id}/${step}`, body)
const owner = (id: string, step: string, body?: object) => call('asha', 'post', `/sittings/${id}/${step}`, body)
const desk = (id: string, step: string, body?: object) => call('admin', 'post', `/admin/sittings/${id}/${step}`, body)
const read = async (id: string) => sittingSchema.parse((await call('asha', 'get', `/sittings/${id}`)).data)
const seenBy = async (who: string, id: string) => sittingSchema.parse((await call(who, 'get', `/partner/providers/${sitters[who]}/sittings/${id}`)).data)
const pay = async (id: string, paise: number) => {
  const isUsed = await db.$transaction((tx) => onPaid(tx, id, paise))
  await settlePaid(id)
  return isUsed
}
const balance = () => table('walletEntry').reduce((sum, { amountPaise }) => sum + Number(amountPaise), 0)
const earned = async (who: string) => earningsSchema.parse((await call(who, 'get', `/partner/providers/${sitters[who]}/earnings`)).data)

const accepted = async (change: object = {}) => {
  const { data, status } = await ask(change)
  expect(status).toBe(201)
  expect((await partner('mira', data.id, 'accept')).status).toBe(200)
  return data.id as string
}
const confirmed = async (change: object = {}) => {
  const id = await accepted(change)
  expect(await pay(id, (await read(id)).duePaise)).toBe(true)
  expect((await read(id)).status).toBe('confirmed')
  return id
}
const visitId = async (id: string, n: number) => (await read(id)).visits[n]!.id
const checkIn = async (id: string, n: number, who = 'mira', change: object = {}) =>
  partner(who, id, `visits/${await visitId(id, n)}/check-in`, { location: place, code: (await read(id)).startCode, ...change })
const tick = async (id: string, n: number, who = 'mira', tasks: object[] = [{ isDone: true }, { isDone: true }]) => partner(who, id, `visits/${await visitId(id, n)}/tasks`, { tasks }, 'put')
const finish = async (id: string, n: number, who = 'mira', body: object = { note: 'All well.', photos: [photo] }) => partner(who, id, `visits/${await visitId(id, n)}/finish`, body)
const doVisit = async (id: string, n: number, who = 'mira') => {
  clock(days[n]!, '09:05')
  expect((await checkIn(id, n, who)).status).toBe(200)
  expect((await tick(id, n, who)).status).toBe(200)
  expect((await finish(id, n, who)).status).toBe(200)
}
const look = async (id: string, n: number, who = 'mira') => partner(who, id, `visits/${await visitId(id, n)}/access`)
const claim = { kind: 'damage', note: 'A lamp broke.', photos: [photo], amountPaise: 50_000 }

describe('the rules of a sitting', () => {
  it('plans the visits, days and nights', () => {
    const drop = { kind: 'visit', minutes: 60, from: '09:00', to: '19:00' }
    expect(visitTimes(drop, days, ['18:00', '09:00'])).toHaveLength(6)
    expect(visitTimes(drop, days, ['18:00', '09:00'])[0]!.startsAt).toEqual(momentOf(first, '09:00'))
    expect(meetsItself(visitTimes(drop, [first], ['09:00', '09:30']))).toBe(true)
    expect(meetsItself(visitTimes(drop, [first], ['09:00', '10:00']))).toBe(false)
    expect(visitTimes({ kind: 'overnight', minutes: null, from: '20:00', to: '08:00' }, [first], [])).toEqual([{ startsAt: momentOf(first, '20:00'), endsAt: momentOf(days[1]!, '08:00') }])
  })
  it('takes one visit only from an owner who cancels late and was not let down', () => {
    const one = { startsAt: momentOf(first, '09:00'), endsAt: momentOf(first, '10:00'), state: 'planned', providerId: 'a', noEntryAt: null, commissionBps: 0 }
    const lost = (day: string, change: object = {}, time = '08:00') => lostVisits({ visits: [one], isStopped: false, freeDays: 3, lateMinutes: 30, now: momentOf(day, time), ...change })
    expect([lost(addDays(first, -3)), lost(addDays(first, -2)), lost(first), lost(first, { isStopped: true }), lost(first, {}, '09:31'), lost(first, {}, '10:00')]).toEqual([0, 1, 1, 0, 0, 0])
  })
  it('splits the money between the sitters, and never pays more than was paid', () => {
    const done = { startsAt: new Date(), endsAt: new Date(), state: 'done', noEntryAt: null, commissionBps: 1_000 }
    const rows = sittingEarned({
      visitPaise: 100, visitCount: 4, paidOnlinePaise: 450, refundPaise: 100, sitterIds: ['a', 'b', 'c'],
      visits: [{ ...done, providerId: 'a' }, { ...done, providerId: 'b' }, { ...done, providerId: 'b' }, { ...done, providerId: 'b', state: 'missed' }],
      claims: [{ providerId: 'b', kind: 'vet', status: 'paid', amountPaise: 50, settledPaise: 0 }, { providerId: 'a', kind: 'damage', status: 'settled', amountPaise: 90, settledPaise: 40 }],
    })
    expect(rows.map(({ providerId, paidOnlinePaise, refundPaise, laidOutPaise }) => [providerId, paidOnlinePaise, refundPaise, laidOutPaise])).toEqual([['a', 100, 40, 0], ['b', 250, 0, 50]])
    expect(rows.reduce((sum, row) => sum + row.paidOnlinePaise, 0)).toBe(450 - 100)
  })
})

describe('finding and asking', () => {
  const search = async (change: object = {}) => call('asha', 'post', '/sittings/search', { kind: 'visit', days, times: ['09:00'], petIds: [dog], location: place, ...change })

  it('finds sitters who come here and are free, with the price of all visits', async () => {
    const found = sitterOfferSchema.array().parse((await search({ times: ['09:00', '18:00'] })).data)
    expect(found).toMatchObject([{ sitter: { id: sitters.mira, distanceKm: 1.1 }, quote: { visits: 6, visitPaise: 30_000, totalPaise: 180_000 } }])
    await ask()
    expect((await search()).data).toEqual([])
    expect((await search({ times: ['10:00'] })).data).toHaveLength(1)
    expect((await search({ location: { latitude: 23.5, longitude: 75.86 } })).data).toEqual([])
    expect((await search({ times: [] })).fields).toEqual(['times'])
  })
  it('counts every pet in the price, and refuses an old price', async () => {
    const two = [dog, await pet('Kali')]
    expect((await ask({ petIds: two })).code).toBe('PRICE_CHANGED')
    expect((await ask({ petIds: two, expectedTotalPaise: 120_000 })).data.totalPaise).toBe(120_000)
  })
  it('refuses what the sitter does not do', async () => {
    const cat = (await call('asha', 'post', '/pets', { name: 'Milo', species: 'cat', size: 'small', temperament: 'calm' })).data.id
    expect((await ask({ petIds: [cat] })).fields).toEqual(['petIds'])
    expect((await ask({ petIds: [dog, await pet('B'), await pet('C')] })).fields).toEqual(['petIds'])
    expect((await ask({ petIds: [await pet('Other', 'ravi')] })).status).toBe(404)
    expect((await ask({ address: { ...address, location: { latitude: 23.5, longitude: 75.86 } } })).fields).toEqual(['address'])
    expect((await ask({ times: ['09:00', '09:30'] })).fields).toEqual(['times'])
    expect((await ask({ days: [today()], times: ['00:00'] })).fields).toEqual(['days'])
    await db.petProvider.update({ where: { id: sitters.mira! }, data: { pausedAt: new Date() } })
    expect((await ask()).status).toBe(404)
  })
  it('gives the same hour to one owner only, and one sitting for a repeated request', async () => {
    const hers = await pet('Rex', 'ravi')
    const both = await Promise.all([ask(), ask({ petIds: [hers] }, 'ravi')])
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409])
    rows.petSittingVisit = []
    const [a, b] = [await ask({}, 'asha', 'same-key-same-key'), await ask({}, 'asha', 'same-key-same-key')]
    expect(a.data.id).toBe(b.data.id)
  })
  it('keeps these times free of other bookings', async () => {
    const id = await confirmed()
    const taken = () => sitting.busy!(db, sitters.mira!, momentOf(first, '00:00'), momentOf(first, '24:00'))
    expect(await taken()).toHaveLength(1)
    await owner(id, 'cancel', {})
    expect(await taken()).toEqual([])
  })
})

describe('who sees what', () => {
  it('hides the home from the sitter until it is paid, and the code always', async () => {
    const { data } = await ask()
    const before = await seenBy('mira', data.id)
    expect(before).toMatchObject({ address: null, backup: null, emergency: null, area: 'Indore 452001', distanceKm: 1.1, startCode: null, customer: { phone: '' } })
    expect((await read(data.id)).sitter.phone).toBe('')
    await partner('mira', data.id, 'accept')
    // Both can call or meet before paying.
    expect(await seenBy('mira', data.id)).toMatchObject({ address: null, customer: { phone: 'phone-of-asha' } })
    expect((await read(data.id)).sitter.phone).toBe('9000000001')
    await pay(data.id, 90_000)
    expect(await seenBy('mira', data.id)).toMatchObject({ address: { line: address.line }, backup: { phone: '9000000009' }, medicine: 'Half a tablet', startCode: null })

    const answers = await Promise.all([
      call('asha', 'get', `/sittings/${data.id}`), call('asha', 'get', '/sittings'), call('mira', 'get', `/partner/providers/${sitters.mira}/sittings`), call('admin', 'get', '/admin/sittings'),
    ])
    for (const answer of answers) {
      expect(answer.status).toBe(200)
      expect(answer.text).not.toContain('#4711')
    }
    expect(answers[3]!.text).not.toContain('Half a tablet')
    expect(table('petSitting')[0]!.accessSecret).not.toContain('#4711')
    expect(table('petSitting')[0]!.medicine).not.toContain('tablet')
  })
  it('is not found for anyone else', async () => {
    const id = await confirmed()
    expect((await call('ravi', 'get', `/sittings/${id}`)).status).toBe(404)
    expect((await call('ravi', 'post', `/sittings/${id}/cancel`)).status).toBe(404)
    expect((await call('noor', 'get', `/partner/providers/${sitters.noor}/sittings/${id}`)).status).toBe(404)
    expect((await call('noor', 'get', `/partner/providers/${sitters.mira}/sittings/${id}`)).status).toBe(404)
    clock(first, '09:00')
    expect((await look(id, 0, 'noor')).status).toBe(404)
    expect((await call('asha', 'get', '/admin/sittings')).status).toBe(401)
  })
})

describe('PRD: the door code is hidden before and after the allowed time', () => {
  it('opens only near a visit, and writes down each look', async () => {
    const id = await confirmed()
    clock(first, '08:29')
    expect((await look(id, 0)).code).toBe('NOT_YET')
    clock(first, '08:30')
    expect(accessSecretSchema.parse((await look(id, 0)).data)).toEqual({ method: 'door_code', secret: SECRET, until: momentOf(first, '10:00').toISOString() })
    expect((await look(id, 1)).code).toBe('NOT_YET')
    clock(first, '10:00')
    expect((await look(id, 0)).code).toBe('OVER')
    const { accessLog } = await read(id)
    expect(accessLog).toMatchObject([{ sitter: 'mira', visitFrom: momentOf(first, '09:00').toISOString() }])
    expect(table('auditLog').filter(({ action }) => action === 'pet-care.sitting.access')).toHaveLength(1)
    expect(JSON.stringify(table('auditLog'))).not.toContain('#4711')
  })
  it('hides it once the visit is finished, before payment and after a cancellation', async () => {
    const unpaid = await accepted()
    expect((await look(unpaid, 0)).status).toBe(409)
    await pay(unpaid, 90_000)
    await doVisit(unpaid, 0)
    expect((await look(unpaid, 0)).code).toBe('OVER')
    const other = await confirmed({ times: ['14:00'], days: [days[1]], expectedTotalPaise: 30_000 })
    await owner(other, 'cancel', {})
    clock(days[1]!, '14:00')
    expect((await look(other, 0)).status).toBe(409)
  })
  it('gives a changed code at once', async () => {
    const id = await confirmed()
    expect((await call('asha', 'put', `/sittings/${id}/access`, { method: 'door_code', secret: '' })).fields).toEqual(['secret'])
    expect((await call('asha', 'put', `/sittings/${id}/access`, { method: 'door_code', secret: '9999' })).text).not.toContain('9999')
    clock(first, '08:45')
    expect((await look(id, 0)).data.secret).toBe('9999')
  })
})

describe('PRD: every visit has check-in, tasks and photo', () => {
  it('checks in only near the time and the door, with the code of the owner', async () => {
    const id = await confirmed()
    clock(first, '07:59')
    expect((await checkIn(id, 0)).code).toBe('TOO_EARLY')
    clock(first, '08:00')
    expect((await checkIn(id, 0, 'mira', { location: { latitude: 22.723, longitude: 75.86 } })).code).toBe('TOO_FAR')
    expect((await checkIn(id, 0, 'mira', { code: null })).fields).toEqual(['code'])
    expect((await checkIn(id, 0)).data).toMatchObject({ status: 'checked_in', visits: [{ state: 'going_on', checkInMeters: 0 }, {}, {}] })
    expect((await checkIn(id, 0)).status).toBe(409)
    expect(await read(id)).toMatchObject({ startCode: null, needsCode: false })
  })
  it('gives the owner a new code after five wrong ones', async () => {
    const id = await confirmed()
    clock(first, '09:00')
    const { startCode } = await read(id)
    const wrong = startCode === '0000' ? '1111' : '0000'
    for (let i = 0; i < 5; i++) expect((await checkIn(id, 0, 'mira', { code: wrong })).fields).toEqual(['code'])
    expect(table('petSitting')[0]).toMatchObject({ startCodeAttempts: 0 })
    expect((await checkIn(id, 0)).status).toBe(200)
  })
  it('lets the owner confirm the arrival when the phone finds no location', async () => {
    const id = await confirmed()
    clock(first, '09:00')
    expect((await checkIn(id, 0, 'mira', { location: null })).code).toBe('NO_LOCATION')
    expect((await read(id)).visits[0]).toMatchObject({ isArrivalAsked: true, isArrivalConfirmed: false })
    expect((await owner(id, `visits/${await visitId(id, 0)}/arrived`)).status).toBe(200)
    expect((await checkIn(id, 0, 'mira', { location: null })).data.visits[0]).toMatchObject({ state: 'going_on', checkInMeters: null, isArrivalConfirmed: true })
  })
  it('lets the owner confirm the arrival when the pin of the address is wrong', async () => {
    const id = await confirmed()
    clock(first, '09:00')
    const far = { location: { latitude: place.latitude + 0.01, longitude: place.longitude } }
    expect((await checkIn(id, 0, 'mira', far)).code).toBe('TOO_FAR')
    expect((await read(id)).visits[0]).toMatchObject({ isArrivalAsked: true })
    await owner(id, `visits/${await visitId(id, 0)}/arrived`)
    expect((await checkIn(id, 0, 'mira', far)).status).toBe(200)
  })
  it('ends a visit only with every task answered, a note and a photo', async () => {
    const id = await confirmed()
    clock(first, '09:00')
    expect((await finish(id, 0)).code).toBe('NOT_GOING_ON')
    await checkIn(id, 0)
    expect((await finish(id, 0)).fields).toEqual(['tasks'])
    await tick(id, 0, 'mira', [{ isDone: true }, { isDone: false }])
    expect((await finish(id, 0)).fields).toEqual(['tasks'])
    await tick(id, 0, 'mira', [{ isDone: true }, { isDone: false, reason: 'The bowl was full.' }])
    expect((await finish(id, 0, 'mira', { note: 'All well.', photos: [] })).fields).toEqual(['photos'])
    expect((await finish(id, 0)).status).toBe(200)
    expect(await read(id)).toMatchObject({
      status: 'in_care',
      visits: [{ state: 'done', note: 'All well.', photos: [photo], tasks: [{ name: 'Feed', isDone: true }, { name: 'Fresh water', isDone: false, reason: 'The bowl was full.' }] }, {}, {}],
    })
  })
  it('tells our team when nobody came, or the door stays closed', async () => {
    const id = await confirmed()
    const value = async (title: string) => alertSchema.array().parse(await sitting.alerts!()).find((one) => one.title === title)!.value
    clock(first, '09:29')
    expect(await value('Late sitting visits')).toBe(0)
    clock(first, '09:30')
    expect(await value('Late sitting visits')).toBe(1)
    expect((await read(id)).visits[0]!.isLate).toBe(true)
    const seen = (await partner('mira', id, `visits/${await visitId(id, 0)}/no-entry`, { note: 'The code does not work.' })).data
    expect(seen).toMatchObject({ customer: { phone: 'phone-of-asha' }, backup: { phone: '9000000009' }, visits: [{ noEntry: { note: 'The code does not work.' } }, {}, {}] })
    expect([await value('Late sitting visits'), await value('Sitters at a closed door')]).toEqual([0, 1])
    expect(table('petIncident')).toHaveLength(1)
  })
})

describe('from the request to the payout', () => {
  it('goes through, is rated, and pays the sitter', async () => {
    const id = await confirmed()
    for (const n of [0, 1]) await doVisit(id, n)
    expect((await partner('mira', id, 'ready', { note: 'All well.' })).code).toBe('VISITS_LEFT')
    await doVisit(id, 2)
    expect((await earned('mira')).soldPaise).toBe(0)
    expect((await partner('mira', id, 'ready', { note: 'All well.' })).data.status).toBe('ready_for_pickup')
    expect((await call('asha', 'post', `/sittings/${id}/review`, { rating: 5, comment: '' })).status).toBe(409)
    expect((await owner(id, 'confirm')).data).toMatchObject({ status: 'completed', refundPaise: 0, paymentStatus: 'paid' })
    expect(await earned('mira')).toMatchObject({ soldPaise: 90_000, commissionPaise: 9_000, duePaise: 81_000 })
    expect((await call('asha', 'post', `/sittings/${id}/review`, { rating: 5, comment: 'Kind' })).status).toBe(201)
    expect((await read(id)).review).toEqual({ rating: 5, comment: 'Kind' })
    // The sitter does not keep the address.
    expect(await seenBy('mira', id)).toMatchObject({ customer: { phone: '' }, routine: '', earnPaise: 81_000 })
  })
  it('gives back a visit that did not happen, and closes by itself', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    await doVisit(id, 2)
    clock(addDays(days[2]!, 1), '10:01')
    await keepTimeLimits()
    expect(await read(id)).toMatchObject({ status: 'ready_for_pickup', refundPaise: 30_000 })
    clock(addDays(days[2]!, 3), '10:00')
    await keepTimeLimits()
    expect((await read(id)).status).toBe('ready_for_pickup')
    clock(addDays(days[2]!, 3), '10:02')
    await keepTimeLimits()
    await keepTimeLimits()
    expect((await read(id)).status).toBe('completed')
    expect(balance()).toBe(30_000)
    expect((await earned('mira')).soldPaise).toBe(60_000)
  })
  it('gives everything back when nobody ever came', async () => {
    const id = await confirmed()
    clock(days[2]!, '10:00')
    await keepTimeLimits()
    expect(await read(id)).toMatchObject({ status: 'cancelled', refundPaise: 90_000 })
    expect(balance()).toBe(90_000)
  })
  it('shows up on the first pages', async () => {
    const id = await accepted()
    const [mine] = goingSchema.array().parse(await sitting.going!(accounts.asha!))
    expect(mine).toMatchObject({ id, ask: '₹900 to pay', isCurrent: true })
    await pay(id, 90_000)
    clock(first, '08:00')
    expect(partnerItemSchema.array().parse(await sitting.work!(sitters.mira!))).toMatchObject([{ id, isToday: true, needsAnswer: false }])
  })
})

describe('answering, paying and cancelling', () => {
  it('has twelve hours to answer and twelve to pay', async () => {
    const { data } = await ask()
    vi.setSystemTime(plusMinutes(new Date(), 12 * 60 + 1))
    expect((await partner('mira', data.id, 'accept')).code).toBe('TOO_LATE')
    await keepTimeLimits()
    expect((await read(data.id)).status).toBe('declined')
    const id = await accepted()
    vi.setSystemTime(plusMinutes(new Date(), 12 * 60 + 1))
    await keepTimeLimits()
    expect(await read(id)).toMatchObject({ status: 'cancelled', refundPaise: 0 })
    expect((await ask()).status).toBe(201)
  })
  it('is paid once, after the yes, with the exact amount', async () => {
    const { data } = await ask()
    await expect(db.$transaction((tx) => due(tx, data.id))).rejects.toMatchObject({ code: 'NOTHING_TO_PAY' })
    await partner('mira', data.id, 'accept')
    expect(await pay(data.id, 80_000)).toBe(false)
    expect(await pay(data.id, 90_000)).toBe(true)
    expect(await pay(data.id, 90_000)).toBe(false)
    expect((await read(data.id)).paidOnlinePaise).toBe(90_000)
  })
  it('gives all back three days before, less one visit later', async () => {
    const early = await confirmed()
    clock(addDays(first, -3), '23:00')
    expect((await read(early)).cancelRefundPaise).toBe(90_000)
    expect((await owner(early, 'cancel', { reason: 'Trip is off' })).data).toMatchObject({ status: 'cancelled', refundPaise: 90_000 })
    const late = await confirmed()
    clock(addDays(first, -2), '01:00')
    expect((await read(late)).cancelRefundPaise).toBe(60_000)
    expect((await owner(late, 'cancel', {})).data).toMatchObject({ refundPaise: 60_000 })
    expect((await owner(late, 'cancel', {})).status).toBe(409)
    expect(balance()).toBe(150_000)
    expect((await earned('mira')).soldPaise).toBe(30_000)
  })
  it('gives all back when the sitter or our team cancels', async () => {
    const id = await confirmed()
    clock(first, '07:00')
    expect((await partner('mira', id, 'cancel', { reason: 'I am ill' })).status).toBe(200)
    expect((await read(id)).refundPaise).toBe(90_000)
    expect(table('petProvider').find((one) => one.id === sitters.mira)!.stayCancels).toBe(1)
    clock(today(), '07:01')
    const other = await confirmed({ days: [days[1]], expectedTotalPaise: 30_000 })
    expect((await desk(other, 'cancel', { reason: 'The sitter was blocked', keepFee: false })).data).toMatchObject({ status: 'cancelled', refundPaise: 30_000 })
  })
  it('cannot be cancelled after the first visit, but ended', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    expect((await owner(id, 'cancel', {})).status).toBe(409)
    expect((await partner('mira', id, 'cancel', { reason: 'No time' })).status).toBe(409)
    // One is done, and one is lost because it is late.
    expect((await read(id)).cancelRefundPaise).toBe(30_000)
    expect((await owner(id, 'end', { reason: 'Back early' })).data).toMatchObject({ status: 'ready_for_pickup', refundPaise: 30_000 })
    await owner(id, 'confirm')
    expect((await earned('mira')).soldPaise).toBe(60_000)
  })
})

describe('the key', () => {
  const withKey = { access: { method: 'key', secret: 'Blue key, second lock' } }
  it('is recorded by both, and nothing is completed while it is out', async () => {
    const id = await confirmed(withKey)
    expect((await partner('mira', id, 'key', { step: 'returned' })).code).toBe('NO_KEY')
    expect((await partner('mira', id, 'key', { step: 'received' })).data).toMatchObject({ isKeyOut: true })
    expect((await partner('mira', id, 'key', { step: 'received' })).code).toBe('KEY_OUT')
    const keyId = (await read(id)).keys[0]!.id
    expect((await owner(id, 'key', { keyId, step: 'received' })).data.keys[0].receivedConfirmedAt).not.toBeNull()
    for (const n of [0, 1, 2]) await doVisit(id, n)
    await partner('mira', id, 'ready', { note: 'All well.' })
    expect((await owner(id, 'confirm')).code).toBe('KEY_OUT')
    clock(addDays(days[2]!, 3), '10:00')
    await keepTimeLimits()
    expect((await read(id)).status).toBe('ready_for_pickup')
    expect((await sitting.alerts!()).find(({ title }) => title === 'Keys not back')!.value).toBe(1)
    expect((await owner(id, 'key', { keyId, step: 'returned' })).code).toBe('KEY_OUT')
    await partner('mira', id, 'key', { step: 'returned' })
    expect((await owner(id, 'confirm')).code).toBe('KEY_OUT')
    expect((await owner(id, 'key', { keyId, step: 'returned' })).data.isKeyOut).toBe(false)
    expect((await owner(id, 'confirm')).data.status).toBe('completed')
  })
  it('is back when the owner says so at the end', async () => {
    const id = await confirmed(withKey)
    await partner('mira', id, 'key', { step: 'received' })
    for (const n of [0, 1, 2]) await doVisit(id, n)
    await partner('mira', id, 'ready', { note: 'All well.' })
    expect((await owner(id, 'confirm', { isKeyBack: true })).data).toMatchObject({ status: 'completed', isKeyOut: false })
  })
})

describe('PRD: a replacement sitter cannot see access before approval', () => {
  const offers = async (who: string) => sittingOfferSchema.array().parse((await call(who, 'get', `/partner/providers/${sitters[who]}/sitting-offers`)).data)
  const answer = async (who: string, id: string, step: string) => call(who, 'post', `/partner/providers/${sitters[who]}/sitting-offers/${id}/${step}`)
  const propose = (id: string, who = 'noor') => partner('mira', id, 'replacements', { sitterId: sitters[who], reason: 'I am ill' })

  it('finds checked sitters nearby, or one by phone', async () => {
    const id = await confirmed()
    const found = async (phone = '') => sitterChoiceSchema.array().parse((await partner('mira', id, 'find-sitters', { phone })).data).map(({ name }) => name)
    expect(await found()).toEqual(['noor'])
    expect(await found('9000000003')).toEqual(['tara'])
    await db.petProvider.update({ where: { id: sitters.noor! }, data: { pausedAt: new Date() } })
    expect(await found()).toEqual([])
    expect((await propose(id)).code).toBe('NOT_FREE')
  })
  it('gives the home to the new sitter only with the yes of the owner', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    clock(first, '12:00')
    expect((await propose(id)).status).toBe(201)
    const [offer] = await offers('noor')
    expect(offer).toMatchObject({ status: 'asked', area: 'Indore 452001', tasks: 2, earnPaise: 54_000 })
    expect(offer!.visits).toHaveLength(2)
    const raw = (await call('noor', 'get', `/partner/providers/${sitters.noor}/sitting-offers`)).text
    for (const hidden of ['Palm Tower', '#4711', 'nap', 'Kitchen', 'Neha', 'asha', 'Bruno', 'Feed']) expect(raw).not.toContain(hidden)

    const replacementId = (await read(id)).replacement!.id
    expect((await owner(id, `replacements/${replacementId}`, { approve: true })).code).toBe('NOT_FREE')
    expect((await answer('noor', offer!.id, 'accept')).status).toBe(200)
    clock(days[1]!, '08:45')
    expect((await look(id, 1, 'noor')).status).toBe(404)
    expect((await call('noor', 'get', `/partner/providers/${sitters.noor}/sittings/${id}`)).status).toBe(404)

    clock(first, '13:00')
    expect((await call('ravi', 'post', `/sittings/${id}/replacements/${replacementId}`, { approve: true })).status).toBe(404)
    const oldCode = String(table('petSitting')[0]!.startCode)
    expect((await owner(id, `replacements/${replacementId}`, { approve: true })).data).toMatchObject({ sitter: { name: 'noor' }, replacement: null, stopped: null, needsCode: true })
    expect((await read(id)).startCode).toMatch(/^\d{4}$/)
    expect(oldCode).toMatch(/^\d{4}$/)
    expect(await seenBy('noor', id)).toMatchObject({ isMine: true, address: { line: address.line }, routine: 'Walk, then a nap' })
    expect(await seenBy('mira', id)).toMatchObject({ isMine: false, address: null, backup: null, routine: '', visits: [{ state: 'done' }] })

    clock(days[1]!, '08:45')
    expect((await look(id, 1, 'noor')).data.secret).toBe(SECRET)
    expect((await look(id, 1, 'mira')).code).toBe('REPLACED')
    await doVisit(id, 1, 'noor')
    await doVisit(id, 2, 'noor')
    await partner('noor', id, 'ready', { note: 'All well.' })
    await owner(id, 'confirm')
    expect([(await earned('mira')).duePaise, (await earned('noor')).duePaise]).toEqual([27_000, 54_000])
  })
  it('gives back all that was not done when nobody is found', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    await partner('mira', id, 'stop', { reason: 'I am ill' })
    expect(await read(id)).toMatchObject({ stopped: { reason: 'I am ill' }, cancelRefundPaise: 60_000 })
    await propose(id)
    const [offer] = await offers('noor')
    await answer('noor', offer!.id, 'decline')
    expect((await read(id)).replacement).toMatchObject({ status: 'declined' })
    expect((await owner(id, 'end', { reason: 'Nobody is free' })).data).toMatchObject({ refundPaise: 60_000 })
    expect(balance()).toBe(60_000)
  })
  it('a report of the owner is about the sitter who was there', async () => {
    const id = await confirmed()
    const reports = () => table('petIncident').map(({ providerId }) => providerId)
    await db.petProvider.update({ where: { id: sitters.mira! }, data: { works: ['sitting', 'training'] } })
    await call('asha', 'post', '/incidents', { orderId: id, kind: 'cruelty' })
    // Nobody was there yet, so nobody is hidden.
    expect((await db.petProvider.findUniqueOrThrow({ where: { id: sitters.mira! } })).pausedAt ?? null).toBeNull()
    await doVisit(id, 0)
    await propose(id)
    const [offer] = await offers('noor')
    await answer('noor', offer!.id, 'accept')
    await owner(id, `replacements/${(await read(id)).replacement!.id}`, { approve: true })
    await call('asha', 'post', '/incidents', { orderId: id, kind: 'cruelty' })
    expect(reports()).toEqual([sitters.mira, sitters.mira])
    expect((await db.petProvider.findUniqueOrThrow({ where: { id: sitters.mira! } })).pausedAt).not.toBeNull()
    // The one who was replaced changes nothing any more.
    expect((await partner('mira', id, 'cancel', { reason: 'I cannot come' })).code).toBe('REPLACED')
    expect((await read(id)).status).toBe('in_care')
  })
  it('does not take over two visits at the same time', async () => {
    const id = await confirmed()
    await propose(id)
    const [offer] = await offers('noor')
    await answer('noor', offer!.id, 'accept')
    const own = (await call('noor', 'post', `/partner/providers/${sitters.noor}/sitting-services`, visit)).data.id
    expect((await ask({ petIds: [await pet('Rex', 'ravi')], serviceId: own }, 'ravi')).status).toBe(201)
    const { replacement } = await read(id)
    expect((await owner(id, `replacements/${replacement!.id}`, { approve: true })).code).toBe('NOT_FREE')
    expect((await read(id)).sitter.name).toBe('mira')
  })
})

describe('when something goes wrong', () => {
  it('settles damage out of the part of the sitter, never more than it is worth', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    const made = (await partner('mira', id, 'claims', claim)).data.claims[0]
    expect(made).toMatchObject({ status: 'open', by: 'partner' })
    expect((await partner('mira', id, `claims/${made.id}/answer`, { agree: true })).status).toBe(404)
    expect((await owner(id, `claims/${made.id}/answer`, { agree: false })).fields).toEqual(['answer'])
    expect((await owner(id, `claims/${made.id}/answer`, { agree: true })).data.claims[0].status).toBe('agreed')
    expect((await desk(id, `claims/${made.id}/settle`, { amountPaise: 30_001, note: 'Lamp' })).fields).toEqual(['amountPaise'])
    expect((await desk(id, `claims/${made.id}/settle`, { amountPaise: 20_000, note: 'Lamp' })).data).toMatchObject({ refundPaise: 20_000 })
    expect((await desk(id, `claims/${made.id}/settle`, { amountPaise: 10_000, note: 'Lamp' })).code).toBe('ALREADY_SETTLED')
    for (const n of [1, 2]) await doVisit(id, n)
    await partner('mira', id, 'ready', { note: 'All well.' })
    await owner(id, 'confirm')
    expect(balance()).toBe(20_000)
    expect(await earned('mira')).toMatchObject({ soldPaise: 70_000, duePaise: 63_000 })
  })
  it('bills a vet within the limit at once, above it only with a yes', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    expect((await partner('mira', id, 'emergency', { note: 'Bruno cannot stand' })).data).toMatchObject({ status: 'emergency', customer: { phone: 'phone-of-asha' }, backup: { name: 'Neha' } })
    expect(table('petIncident')).toHaveLength(1)
    await partner('mira', id, 'claims', { ...claim, kind: 'vet', amountPaise: 150_000 })
    expect((await read(id)).duePaise).toBe(150_000)
    const over = (await partner('mira', id, 'claims', { ...claim, kind: 'vet', amountPaise: 60_000 })).data.claims[1]
    expect(over.status).toBe('open')
    await owner(id, `claims/${over.id}/answer`, { agree: false, answer: 'Nobody asked me' })
    expect(await pay(id, 150_000)).toBe(true)
    expect(await read(id)).toMatchObject({ duePaise: 0, paidOnlinePaise: 240_000 })
    expect((await owner(id, 'claims', { ...claim, kind: 'vet' })).fields).toEqual(['kind'])
    expect((await desk(id, 'emergency-over')).data.status).toBe('in_care')
    for (const n of [1, 2]) await doVisit(id, n)
    await partner('mira', id, 'ready', { note: 'All well.' })
    await owner(id, 'confirm')
    // No commission on what was laid out.
    expect((await earned('mira')).duePaise).toBe(81_000 + 150_000)
  })
  it('lets our team end what nobody can end', async () => {
    const id = await confirmed({ access: { method: 'key', secret: '' } })
    await partner('mira', id, 'key', { step: 'received' })
    clock(first, '09:00')
    await checkIn(id, 0)
    expect((await owner(id, 'end', {})).status).toBe(409)
    expect((await desk(id, 'end', { note: 'The sitter is gone' })).code).toBe('KEY_OUT')
    expect((await desk(id, 'end', { note: 'The sitter is gone', isKeyBack: true })).data).toMatchObject({ status: 'completed', refundPaise: 60_000 })
    expect((await earned('mira')).soldPaise).toBe(30_000)
  })
})

describe('messages to the phone of the owner', () => {
  it('tell each visit once, and the end', async () => {
    const id = await confirmed()
    await doVisit(id, 0)
    await doVisit(id, 1)
    await doVisit(id, 2)
    await partner('mira', id, 'ready', { note: 'All well.' })
    await owner(id, 'confirm')
    const visits = days.flatMap(() => ['A visit has started', 'A visit is finished'])
    expect(told(id)).toEqual(['Your sitting is accepted', 'Your sitting is confirmed', ...visits, 'Your sitting has ended'])
  })
  it('ask once who is at the door, and for help when it stays closed', async () => {
    const id = await confirmed()
    clock(first, '09:05')
    for (let i = 0; i < 2; i++) expect((await checkIn(id, 0, 'mira', { location: null })).code).toBe('NO_LOCATION')
    await partner('mira', id, `visits/${await visitId(id, 0)}/no-entry`, { note: 'Nobody opens.' })
    expect(told(id).slice(2)).toEqual(['Is your sitter at the door?', 'Please open the app now'])
  })
  it('ask the owner about another sitter only when that one said yes', async () => {
    const id = await confirmed()
    expect((await partner('mira', id, 'replacements', { sitterId: sitters.noor, reason: 'I am ill' })).status).toBe(201)
    expect(told(id).at(-1)).toBe('Your sitter cannot go on')
    const [offer] = (await call('noor', 'get', `/partner/providers/${sitters.noor}/sitting-offers`)).data
    await call('noor', 'post', `/partner/providers/${sitters.noor}/sitting-offers/${offer.id}/accept`)
    expect(told(id).slice(2)).toEqual(['Your sitter cannot go on', 'Is another sitter all right for you?'])
    expect(lastBody()).toBe('Please answer in the app. Nobody else comes without your yes.')
    await call('noor', 'post', `/partner/providers/${sitters.noor}/sitting-offers/${offer.id}/decline`)
    expect(told(id).at(-1)).toBe('The other sitter cannot come')
  })
})
