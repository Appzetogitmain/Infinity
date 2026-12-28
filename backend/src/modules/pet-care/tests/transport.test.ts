import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { earningsSchema } from '@contracts/pet-care/partner'
import {
  adminVehicleSchema, crateChecks, crateFor, liveTripSchema, otherVehicleSchema, tripOfferSchema, tripOptionsSchema, tripQuoteSchema, tripSchema, vehicleSchema, type TripDto,
} from '@contracts/pet-care/transport'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { momentOf, plusMinutes } from '../days'
import { petCareRoutes } from '../pet-care.routes'
import { keepTimeLimits } from '../time-limits'
import { transport } from '../transport.feature'
import { cancelRefundOf, driveMinutes, drivenMeters, overlaps, searchEnd, waitFee } from '../transport.rules'
import { onTripPaid } from '../transport.money'
import { lastBody, told } from './told'

/** Whole trips through the real routes, from the vehicle to the payout, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
type Card = { to: string[]; request: { title: string; accept: { path: string } } }
const cards = vi.hoisted(() => ({ sent: [] as unknown[], closed: [] as string[][] }))
vi.mock('@/core/notifications/push', () => ({
  pushNotice: vi.fn(async () => undefined),
  pushRequest: async (build: () => Promise<unknown>) => void cards.sent.push(await build()),
  pushClosed: async (_key: string, to: () => Promise<string[]>) => void cards.closed.push(await to()),
}))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put'
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: Object.keys(answer.body.fieldErrors ?? {}) }
}

const photo = '/files/public/pet-care/pets/a.jpg'
const noon = momentOf('2027-03-10', '12:00')
const later = (minutes: number) => vi.setSystemTime(plusMinutes(new Date(), minutes))
const prices = { basePaise: 10_000, perKmPaise: 2_000, cratePaise: 5_000, waitPaise: 3_000, freeWaitMinutes: 15, cancelFeePaise: 5_000, searchMinutes: 15, maxKm: 300, breakMinutes: 120 }
const home = { label: 'Home', line: '12 MG Road', landmark: 'Blue gate', city: 'Indore', pincode: '452001', location: { latitude: 22.72, longitude: 75.86 } }
const clinic = { label: 'Clinic', line: '5 Ring Road', landmark: '', city: 'Indore', pincode: '452010', location: { latitude: 22.8, longitude: 75.86 } }
const checks = { isChecked: true, ...Object.fromEntries(crateChecks.map((name) => [name, true])) }
const van = { name: 'Maruti Eeco', plate: 'mp 09 ab 1234', isClosedCabin: true, hasAc: true, hasAirFlow: true, crates: { small: 1, medium: 0, large: 1, giant: 0 }, photo: '' }
const ids: Record<string, string> = {}
const provider: Record<string, string> = {}
let dog: string, vehicle: string

const newProvider = async (owner: string, change: object = {}) =>
  (await db.petProvider.create({
    data: {
      ownerId: ids[owner]!, works: ['transport'], name: `${owner} cabs`, species: ['dog', 'cat'], about: '', state: 'MP', pincode: '452001', area: '', image: '', photos: [], concerns: [], languages: [],
      addressLine: '1 Main Road', city: 'Indore', latitude: 22.72, longitude: 75.86, homeRadiusKm: 10, homeFeePaise: 0, visitFeePaise: 0, emergencyPhone: '', capacity: 1, commissionBps: 1_000,
      vetName: '', registrationNumber: '', registrationUntil: null, phone: `90000000${owner.length}1`, ownerName: owner, approvalStatus: 'approved', isActive: true, ...change,
    },
  })).id

beforeEach(async () => {
  // Only the clock is made up. Everything else runs as it is.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(noon)
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 999_999)
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['driver', 'partner'], ['rival', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  for (const name of ['driver', 'rival']) provider[name] = await newProvider(name)
  expect((await call('admin', 'put', '/admin/settings', { transport: prices })).status).toBe(200)
  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful' })).data.id
  vehicle = await addVehicle('driver')
})
afterEach(() => void vi.useRealTimers())

const drive = (who: string, method: Method, path: string, body?: object) => call(who, method, `/partner/providers/${provider[who]}${path}`, body)
const decide = (id: string, requestedAt: string, isApproved = true, reason = '') => call('admin', 'post', `/admin/vehicles/${id}/decision`, { isApproved, reason, requestedAt })
async function addVehicle(who: string, change: object = {}, isApproved = true) {
  const made = vehicleSchema.parse((await drive(who, 'post', '/vehicles', { ...van, ...change })).data)
  if (isApproved) expect(adminVehicleSchema.parse((await decide(made.id, made.requestedAt)).data).approvalStatus).toBe('approved')
  return made.id
}
const quote = async (change: object = {}) =>
  tripQuoteSchema.parse((await call('asha', 'post', '/trips/quote', { pickup: home.location, drop: clinic.location, isOwnCarrier: false, ...change })).data)
/** 8.9 km in a straight line, and about 11.6 by road. */
const FARE = 10_000 + 23_154 + 5_000
const ask = (change: object = {}, who = 'asha', key?: string) =>
  call(who, 'post', '/trips', {
    petId: dog, pickup: home, drop: clinic, startsAt: null, travelsAlong: false, isOwnCarrier: false, crateSize: 'large', receiver: { name: 'Neha', phone: '9000000009' },
    ifAbsent: { plan: 'back', waitMinutes: 30, contact: null }, handlingNote: 'Afraid of horns', hasPapers: false, expectedTotalPaise: FARE, ...change,
  }, key)
const asked = async (change: object = {}) => {
  const answer = await ask(change)
  expect(answer.status).toBe(201)
  return tripSchema.parse(answer.data).id
}
const trip = async (id: string) => tripSchema.parse((await call('asha', 'get', `/trips/${id}`)).data)
const offers = async (who = 'driver') => tripOfferSchema.array().parse((await drive(who, 'get', '/trip-offers')).data)
const step = (id: string, name: string, body?: object, who = 'driver') => drive(who, 'post', `/trips/${id}/${name}`, body)
const ok = async (id: string, name: string, body?: object, who = 'driver'): Promise<TripDto> => {
  const answer = await step(id, name, body, who)
  expect([name, answer.status, answer.code]).toEqual([name, 200, undefined])
  return tripSchema.parse(answer.data)
}
const taken = async (change: object = {}) => {
  const id = await asked(change)
  await ok(id, 'accept')
  return id
}
const loaded = async (change: object = {}) => {
  const id = await taken(change)
  await ok(id, 'receive', { ...checks, code: (await trip(id)).startCode, photo })
  return id
}
const started = async (change: object = {}) => {
  const id = await loaded(change)
  await ok(id, 'start', { isNeverAlone: true })
  return id
}
const pay = (id: string, paise: number) => db.$transaction((tx) => onTripPaid(tx, id, paise))
const refunds = () => table('walletEntry').map(({ amountPaise }) => Number(amountPaise))
const earnings = async (who = 'driver') => earningsSchema.parse((await drive(who, 'get', '/earnings')).data)

describe('the rules of a trip', () => {
  it('takes the bigger one of size and weight for the crate', () => {
    expect([
      crateFor({ size: 'small', weightGrams: null }), crateFor({ size: 'small', weightGrams: 9_000 }), crateFor({ size: 'large', weightGrams: 5_000 }), crateFor({ size: 'medium', weightGrams: 45_000 }),
    ]).toEqual(['small', 'medium', 'large', 'giant'])
  })
  it('charges only full quarters after the free time, and not without an end', () => {
    const fee = (minutes: number) => waitFee({ since: noon, until: plusMinutes(noon, minutes), freeMinutes: 15, stepPaise: 3_000, mostMinutes: 60 })
    expect([10, 15, 29, 30, 45, 60, 500].map(fee)).toEqual([0, 0, 0, 3_000, 6_000, 9_000, 9_000])
  })
  it('looks for a driver until an hour before a planned trip', () => {
    expect(searchEnd(plusMinutes(noon, 300), 15, noon)).toEqual(plusMinutes(noon, 240))
    expect(searchEnd(plusMinutes(noon, 40), 15, noon)).toEqual(plusMinutes(noon, 15))
  })
  it('holds a vehicle that is still on the way', () => {
    const trip = { startsAt: noon, endsAt: plusMinutes(noon, 60) }
    const next = { startsAt: plusMinutes(noon, 60), endsAt: plusMinutes(noon, 120) }
    expect(overlaps(next, { ...trip, status: 'assigned' }, noon)).toBe(false)
    expect(overlaps(next, { ...trip, status: 'in_progress' }, plusMinutes(noon, 55))).toBe(true)
  })
  it('leaves out the jumps of a phone, and never gives back less than nothing', () => {
    const at = (minutes: number, latitude: number) => ({ at: plusMinutes(noon, minutes), latitude, longitude: 75.86 })
    expect(drivenMeters([at(0, 22.72), at(1, 23.72), at(2, 22.73)])).toBe(1_113)
    expect([cancelRefundOf(38_128, 5_000, false), cancelRefundOf(3_000, 5_000, false), cancelRefundOf(3_000, 5_000, true)]).toEqual([33_128, 0, 3_000])
    expect(driveMinutes(25_000)).toBe(60)
  })
})

describe('the vehicles', () => {
  it('needs our approval again after each change', async () => {
    const [mine] = vehicleSchema.array().parse((await drive('driver', 'get', '/vehicles')).data)
    expect(mine).toMatchObject({ plate: 'MP09AB1234', approvalStatus: 'approved' })
    later(1)
    expect((await drive('driver', 'put', `/vehicles/${vehicle}`, van)).data.approvalStatus).toBe('approved')
    expect((await drive('driver', 'put', `/vehicles/${vehicle}`, { ...van, hasAc: false })).data.approvalStatus).toBe('pending')
    // The admin looked at the version before.
    expect((await decide(vehicle, mine!.requestedAt)).code).toBe('CHANGED')
  })
  it('says it beside the plate when the same one is saved twice at once', async () => {
    const read = vi.spyOn(db.petVehicle, 'findMany').mockResolvedValueOnce([])
    const again = await drive('driver', 'post', '/vehicles', van)
    read.mockRestore()
    expect([again.status, again.fields]).toEqual([422, ['plate']])
  })
  it('refuses one without fresh air, a second one with the same plate and one of someone else', async () => {
    const id = await addVehicle('rival', { hasAirFlow: false }, false)
    const { requestedAt } = (await drive('rival', 'get', '/vehicles')).data[0]
    expect((await decide(id, requestedAt)).code).toBe('NOT_FIT')
    expect((await decide(id, requestedAt, false)).fields).toEqual(['reason'])
    expect((await decide(id, requestedAt, false, 'No air at the back')).data).toMatchObject({ approvalStatus: 'refused', refusalReason: 'No air at the back' })
    expect((await drive('driver', 'post', '/vehicles', van)).fields).toEqual(['plate'])
    expect((await drive('driver', 'put', `/vehicles/${id}`, van)).status).toBe(404)
    expect((await drive('driver', 'post', '/vehicles', { ...van, plate: 'MP09ZZ1', crates: { small: 0, medium: 0, large: 0, giant: 0 } })).fields).toEqual(['crates'])
  })
})

describe('asking for a trip', () => {
  it('is closed until there are prices', async () => {
    await call('admin', 'put', '/admin/settings', { transport: { ...prices, basePaise: 0, perKmPaise: 0 } })
    expect((await call('asha', 'get', '/trips/options')).code).toBe('NO_PRICES')
    expect((await ask()).code).toBe('NO_PRICES')
  })
  it('shows the fare before, and refuses another one', async () => {
    expect(await quote()).toMatchObject({ totalPaise: FARE, backPaise: 23_154, waitPaise: 3_000, cancelFeePaise: 5_000 })
    expect((await quote({ isOwnCarrier: true })).totalPaise).toBe(FARE - 5_000)
    expect((await ask({ expectedTotalPaise: FARE - 1 })).code).toBe('PRICE_CHANGED')
  })
  it('refuses a crate that is too small, a bad time, a place too far and a trip without papers', async () => {
    expect((await ask({ crateSize: 'medium' })).fields).toEqual(['crateSize'])
    expect((await ask({ startsAt: plusMinutes(noon, 10).toISOString() })).fields).toEqual(['startsAt'])
    expect((await ask({ startsAt: plusMinutes(noon, 32 * 1440).toISOString() })).fields).toEqual(['startsAt'])
    expect((await ask({ drop: home })).fields).toEqual(['drop'])
    expect((await ask({ drop: { ...clinic, location: { latitude: 26, longitude: 75.86 } } })).fields).toEqual(['drop'])
    expect((await ask({ drop: { ...clinic, city: 'Dewas' } })).fields).toEqual(['hasPapers'])
    expect((await ask({ drop: { ...clinic, city: 'Dewas' }, hasPapers: true })).status).toBe(201)
    expect((await ask({ drop: { ...clinic, city: ' indore ' } })).status).toBe(201)
    expect((await ask({ ifAbsent: { plan: 'contact', waitMinutes: 30, contact: null } })).status).toBe(422)
  })
  it('makes one trip of a request that is sent twice, and only for the own pet', async () => {
    const key = crypto.randomUUID()
    const [one, two] = [await ask({}, 'asha', key), await ask({}, 'asha', key)]
    expect(two.data.id).toBe(one.data.id)
    expect(table('petTrip')).toHaveLength(1)
    expect((await ask({}, 'ravi')).status).toBe(404)
    expect((await call('ravi', 'get', `/trips/${one.data.id}`)).status).toBe(404)
  })
  it('offers a confirmed visit as the drop', async () => {
    const center = await newProvider('rival', { works: ['grooming'], name: 'Happy Paws', ...clinic.location })
    const service = await db.petService.create({ data: { providerId: center, serviceType: 'bathing', name: 'Bath', pricePaise: 1, durationMinutes: 30 } as never })
    const order = await db.order.create({ data: { module: 'pet-care', customerId: ids.asha!, status: 'confirmed', totalPaise: 1n, idempotencyKey: 'x' } })
    await db.petBooking.create({ data: { orderId: order.id, petId: dog, providerId: center, serviceId: service.id, place: 'center', startsAt: momentOf('2027-03-11', '10:00') } as never })
    const { suggestions } = tripOptionsSchema.parse((await call('asha', 'get', '/trips/options')).data)
    expect(suggestions).toMatchObject([{ petId: dog, name: 'Happy Paws', work: 'grooming', startsAt: momentOf('2027-03-11', '09:00').toISOString(), drop: { location: clinic.location } }])
  })
})

describe('who gets the offer', () => {
  it('goes only to a tagged vehicle that fits and is near', async () => {
    const id = await asked()
    expect(await offers()).toHaveLength(1)
    // PRD: a driver without the pet tag gets no offers, also not by id.
    const other = await addVehicle('rival', {}, false)
    expect(await offers('rival')).toEqual([])
    expect((await step(id, 'accept', {}, 'rival')).code).toBe('NOT_FREE')
    expect((await step(id, 'accept', { vehicleId: other }, 'rival')).code).toBe('NOT_FREE')
    expect((await drive('rival', 'get', `/trips/${id}`)).status).toBe(404)
    expect((await decide(other, (await drive('rival', 'get', '/vehicles')).data[0].requestedAt)).status).toBe(200)
    expect(await offers('rival')).toHaveLength(1)
    for (const change of [{ isAccepting: false }, { works: ['grooming'] }, { isActive: false }, { species: ['cat'] }, { latitude: 23.2 }]) {
      const before = { ...(await db.petProvider.findUniqueOrThrow({ where: { id: provider.rival! } })) }
      await db.petProvider.update({ where: { id: provider.rival! }, data: change })
      expect([change, await offers('rival')]).toEqual([change, []])
      await db.petProvider.update({ where: { id: provider.rival! }, data: Object.fromEntries(Object.keys(change).map((name) => [name, before[name as keyof typeof before]])) })
    }
    await db.petVehicle.update({ where: { id: other }, data: { cratesLarge: 0, cratesGiant: 2 } })
    expect(await offers('rival')).toEqual([])
  })
  it('tells no address, name or number before it is taken', async () => {
    await asked()
    const text = JSON.stringify((await drive('driver', 'get', '/trip-offers')).data)
    for (const secret of [home.line, home.landmark, clinic.line, 'Neha', '9000000009', '75.86', 'asha']) expect(text).not.toContain(secret)
    expect((await offers())[0]).toMatchObject({ earnPaise: FARE - 3_815, from: 'Indore 452001', handlingNote: 'Afraid of horns' })
  })
  it('gives it to one of two drivers, and a vehicle only one trip at a time', async () => {
    await addVehicle('rival')
    const id = await asked()
    const answers = await Promise.all([step(id, 'accept'), step(id, 'accept', {}, 'rival')])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    const winner = answers[0]!.status === 200 ? 'driver' : 'rival'
    const second = await asked()
    expect(await offers(winner)).toEqual([])
    expect((await step(second, 'accept', {}, winner)).code).toBe('NOT_FREE')
    const planned = await asked({ startsAt: plusMinutes(noon, 300).toISOString() })
    expect((await offers(winner)).map((offer) => offer.id)).toEqual([planned])
  })
  it('ends when nobody takes it, and money goes back', async () => {
    const id = await asked()
    await ok(id, 'accept')
    expect(await pay(id, FARE)).toBe(true)
    expect((await step(id, 'give-back')).status).toBe(200)
    expect(await trip(id)).toMatchObject({ status: 'requested', driver: null })
    expect(await offers()).toEqual([])
    later(16)
    await keepTimeLimits()
    expect(await trip(id)).toMatchObject({ status: 'unfilled', refundPaise: FARE, duePaise: 0 })
    expect(refunds()).toEqual([FARE])
  })
  it('keeps a planned trip open until an hour before', async () => {
    const id = await asked({ startsAt: plusMinutes(noon, 300).toISOString() })
    later(200)
    await keepTimeLimits()
    expect((await trip(id)).status).toBe('requested')
    later(41)
    await keepTimeLimits()
    expect((await trip(id)).status).toBe('unfilled')
  })
})

describe('a whole trip', () => {
  it('goes from the door to the receiver, and to the payout', async () => {
    const id = await taken()
    const mine = await trip(id)
    expect(mine).toMatchObject({ status: 'assigned', driver: { name: 'driver cabs' }, vehicle: { plate: 'MP09AB1234' }, returnCode: null, canPayOnline: true, duePaise: FARE })
    // The driver now sees the address, and never a code.
    const seen = tripSchema.parse((await drive('driver', 'get', `/trips/${id}`)).data)
    expect(seen).toMatchObject({ pickup: { line: home.line }, receiver: { phone: expect.stringContaining('9000000009') }, startCode: null, returnCode: null })
    expect((await step(id, 'arrive', { location: clinic.location })).code).toBe('NOT_THERE')
    await ok(id, 'arrive', { location: home.location })
    later(30)
    expect((await trip(id)).waiting).toMatchObject({ place: 'pickup', paise: 3_000 })

    // PRD: the crate check is mandatory.
    const full = { ...checks, code: mine.startCode, photo }
    for (const name of [...crateChecks, 'isChecked']) expect((await step(id, 'receive', { ...full, [name]: false })).fields).toEqual([name])
    expect((await step(id, 'receive', { code: mine.startCode, photo })).status).toBe(422)
    expect((await step(id, 'receive', { ...full, photo: '' })).fields).toEqual(['photo'])
    expect((await step(id, 'start', { isNeverAlone: true })).status).toBe(409)
    await ok(id, 'receive', full)
    expect((await call('asha', 'get', `/trips/${id}/live`)).code).toBe('NOT_LIVE')
    expect((await step(id, 'start', {})).fields).toEqual(['isNeverAlone'])
    await ok(id, 'start', { isNeverAlone: true })

    const points = [0, 1].map((i) => ({ at: plusMinutes(new Date(), i / 2).toISOString(), location: { latitude: 22.72 + i / 200, longitude: 75.86 } }))
    for (let i = 0; i < 2; i++) expect((await step(id, 'points', { points })).status).toBe(200)
    expect(liveTripSchema.parse((await call('asha', 'get', `/trips/${id}/live`)).data)).toMatchObject({ isLost: false, route: { length: 2 } })
    expect((await call('ravi', 'get', `/trips/${id}/live`)).status).toBe(404)

    const due = (await trip(id)).breakDueAt!
    expect(due).toBe(plusMinutes(new Date(), 120).toISOString())
    later(60)
    const water = { id: crypto.randomUUID(), kind: 'water', note: '', at: new Date().toISOString() }
    for (let i = 0; i < 2; i++) expect((await step(id, 'events', water)).status).toBe(200)
    expect((await step(id, 'events', { ...water, id: crypto.randomUUID(), kind: 'stop' })).fields).toEqual(['note'])
    const now = await trip(id)
    expect(now).toMatchObject({ events: { length: 1 }, breakDueAt: plusMinutes(new Date(), 120).toISOString(), totalPaise: FARE + 3_000 })

    // PRD: it cannot end without the code of the receiver.
    expect((await step(id, 'return', { photo })).fields).toEqual(['code'])
    const wrong = now.returnCode === '1111' ? '2222' : '1111'
    expect((await step(id, 'return', { code: wrong, photo })).fields).toEqual(['code'])
    expect((await step(id, 'return', { code: now.returnCode, photo: '' })).fields).toEqual(['photo'])
    expect((await trip(id)).status).toBe('in_progress')
    const end = await ok(id, 'return', { code: now.returnCode, photo, note: 'All well' })
    expect(end).toMatchObject({ status: 'returned', returnNote: 'All well', drivenMeters: 557, duePaise: FARE + 3_000 })

    expect((await step(id, 'cash', { amountPaise: 100 })).fields).toEqual(['amountPaise'])
    await ok(id, 'cash', { amountPaise: FARE + 3_000 })
    expect((await step(id, 'cash', { amountPaise: FARE + 3_000 })).code).toBe('NOTHING_TO_PAY')
    // Cash is with the driver, who owes us the commission.
    expect((await earnings()).duePaise).toBe(-Math.round((FARE + 3_000) / 10))
    expect((await call('asha', 'post', `/trips/${id}/review`, { rating: 5, comment: 'Kind' })).status).toBe(201)
    expect((await trip(id)).review).toEqual({ rating: 5, comment: 'Kind' })
    expect((await call('asha', 'get', `/trips/${id}/live`)).code).toBe('NOT_LIVE')
    later(400 * 1440)
    await keepTimeLimits()
    expect(table('petTripPoint')).toEqual([])
  })
  it('pays the driver what was paid online, less commission', async () => {
    const id = await started()
    expect(await pay(id, FARE - 1)).toBe(false)
    expect(await pay(id, FARE)).toBe(true)
    await ok(id, 'return', { code: (await trip(id)).returnCode, photo })
    expect(await earnings()).toMatchObject({ duePaise: FARE - 3_815 })
  })
  it('makes a new code after five wrong ones', async () => {
    const id = await taken()
    const { startCode } = await trip(id)
    const wrong = startCode === '1111' ? '2222' : '1111'
    for (let i = 0; i < 5; i++) expect((await step(id, 'receive', { ...checks, code: wrong, photo })).fields).toEqual(['code'])
    expect(table('petTrip')[0]).toMatchObject({ startCodeAttempts: 0 })
    expect((await trip(id)).status).toBe('assigned')
    // At the same moment they count too.
    await Promise.all(Array.from({ length: 5 }, () => step(id, 'receive', { ...checks, code: wrong === (rows.petTrip![0]!.startCode as string) ? '3333' : wrong, photo })))
    expect(table('petTrip')[0]).toMatchObject({ startCodeAttempts: 0 })
  })
  it('lets only our team end it without a code, and writes that down', async () => {
    const id = await loaded()
    expect((await call('admin', 'post', `/admin/trips/${id}/end`, { note: '' })).status).toBe(422)
    const end = tripSchema.parse((await call('admin', 'post', `/admin/trips/${id}/end`, { note: 'The receiver lost the phone' })).data)
    expect(end).toMatchObject({ status: 'returned', returnNote: 'The receiver lost the phone', totalPaise: FARE })
    expect(table('auditLog').map(({ action }) => action)).toContain('pet-care.trip.end')
  })
})

describe('cancelling', () => {
  const cancel = (id: string) => call('asha', 'post', `/trips/${id}/cancel`, { reason: 'Changed plans' })
  it('is free at first, and costs the fee later', async () => {
    const first = await taken()
    await pay(first, FARE)
    later(5)
    expect((await cancel(first)).data).toMatchObject({ status: 'cancelled', refundPaise: FARE })
    const second = await taken()
    await pay(second, FARE)
    later(6)
    expect((await trip(second)).cancelRefundPaise).toBe(FARE - 5_000)
    expect((await cancel(second)).data).toMatchObject({ refundPaise: FARE - 5_000 })
    expect((await cancel(second)).status).toBe(409)
    expect(refunds()).toEqual([FARE, FARE - 5_000])
    expect((await earnings()).duePaise).toBe(4_500)
  })
  it('locks the balance before the trip, as a payment does', async () => {
    const id = await taken()
    const locks = vi.spyOn(db, '$queryRaw')
    await cancel(id)
    const tables = locks.mock.calls.map(([sql]) => /FROM (\w+)/.exec((sql as TemplateStringsArray).join(''))![1])
    locks.mockRestore()
    expect(tables).toEqual(['accounts', 'pet_trips'])
  })
  it('is free long before a planned trip, and when the driver does not come', async () => {
    const id = await taken({ startsAt: plusMinutes(noon, 600).toISOString() })
    await pay(id, FARE)
    later(200)
    expect((await trip(id)).cancelRefundPaise).toBe(FARE)
    later(300)
    expect((await trip(id)).cancelRefundPaise).toBe(FARE - 5_000)
    later(116)
    expect(await trip(id)).toMatchObject({ isLate: true, cancelRefundPaise: FARE })
  })
  it('gives everything back when our team cancels, and is not possible with the pet on board', async () => {
    const id = await taken()
    await pay(id, FARE)
    later(20)
    expect((await call('admin', 'post', `/admin/trips/${id}/cancel`, { reason: 'No vehicle', keepFee: false })).data).toMatchObject({ refundPaise: FARE })
    expect((await cancel(await loaded())).status).toBe(409)
    expect((await call('ravi', 'post', `/trips/${id}/cancel`, { reason: 'Changed plans' })).status).toBe(404)
  })
})

describe('problems on the way', () => {
  it('brings the pet back when nobody is there, after the time the owner agreed to', async () => {
    const id = await started()
    const before = (await trip(id)).returnCode
    expect((await step(id, 'back')).code).toBe('STILL_WAITING')
    // A kilometre away is still on the road.
    expect((await step(id, 'arrive', { location: { ...clinic.location, latitude: clinic.location.latitude - 0.009 } })).code).toBe('NOT_THERE')
    await ok(id, 'arrive', { location: clinic.location })
    later(29)
    expect((await step(id, 'back')).code).toBe('STILL_WAITING')
    later(1)
    expect(await ok(id, 'back')).toMatchObject({ isBack: true, waiting: null, returnCode: null })
    expect((await step(id, 'back')).status).toBe(409)
    const now = await trip(id)
    expect(now.totalPaise).toBe(FARE + 3_000 + 23_154)
    // The code that the receiver has no longer ends it. One time in ten thousand the new one is the same.
    if (before !== now.returnCode) expect((await step(id, 'return', { code: before, photo })).fields).toEqual(['code'])
    later(40)
    expect(await ok(id, 'return', { code: now.returnCode, photo })).toMatchObject({ status: 'returned', totalPaise: FARE + 26_154 })
  })
  it('waits twice as long when there is a second contact', async () => {
    const id = await started({ ifAbsent: { plan: 'contact', waitMinutes: 15, contact: { name: 'Uncle', phone: '9000000008' } } })
    await ok(id, 'arrive', { location: clinic.location })
    later(20)
    expect((await step(id, 'back')).code).toBe('STILL_WAITING')
    later(10)
    await ok(id, 'back')
  })
  it('stops the trip for a sick pet, shows clinics, and goes on', async () => {
    const id = await started()
    expect(await ok(id, 'problem', { kind: 'unwell', note: 'It vomits' })).toMatchObject({ status: 'incident', needsVehicle: false })
    expect(table('petIncident')).toHaveLength(1)
    expect((await drive('driver', 'get', `/trips/${id}/clinics`)).status).toBe(200)
    expect((await transport.alerts!()).find(({ title }) => title === 'Pet trips with a problem')).toMatchObject({ value: 1, isUrgent: true })
    expect((await step(id, 'start', { isNeverAlone: false })).status).toBe(422)
    expect((await ok(id, 'start', { isNeverAlone: true })).status).toBe('in_progress')
  })
  it('hands the pet to another tagged vehicle with a photo and a code, and splits the cash right', async () => {
    const other = await addVehicle('rival')
    const id = await started()
    await ok(id, 'cash', { amountPaise: FARE })
    expect((await drive('driver', 'get', `/trips/${id}/others`)).code).toBe('NOT_NEEDED')
    expect(await ok(id, 'problem', { kind: 'vehicle' })).toMatchObject({ status: 'incident', needsVehicle: true })
    expect((await transport.alerts!()).find(({ title }) => title === 'Another vehicle needed')).toMatchObject({ value: 1, isUrgent: true })
    expect((await drive('rival', 'get', `/trips/${id}`)).status).toBe(404)
    const [found] = otherVehicleSchema.array().parse((await drive('driver', 'get', `/trips/${id}/others`)).data)
    expect(found).toMatchObject({ vehicleId: other, provider: { phone: '' } })
    const { swapCode } = await ok(id, 'give-to', { vehicleId: other })
    expect(swapCode).toMatch(/^\d{4}$/)

    const asked = tripSchema.parse((await drive('rival', 'get', `/trips/${id}`)).data)
    expect(asked).toMatchObject({ isNext: true, swapCode: null, pickup: { line: '', location: null }, customer: { phone: '' }, receiver: { phone: '' }, driver: { name: 'driver cabs' } })
    expect((await transport.work!(provider.rival!)).find((item) => item.id === id)).toMatchObject({ needsAnswer: true })
    // It is not theirs yet.
    expect((await step(id, 'start', { isNeverAlone: true }, 'rival')).status).toBe(404)
    const wrong = swapCode === '1111' ? '2222' : '1111'
    expect((await step(id, 'take-over', { ...checks, code: wrong, photo }, 'rival')).fields).toEqual(['code'])
    expect((await step(id, 'take-over', { code: swapCode, photo }, 'rival')).status).toBe(422)
    await ok(id, 'take-over', { ...checks, code: swapCode, photo }, 'rival')
    expect((await drive('driver', 'get', `/trips/${id}`)).status).toBe(404)
    expect(await trip(id)).toMatchObject({ needsVehicle: false, handovers: [{ from: 'driver cabs', to: 'rival cabs', photo }] })
    await ok(id, 'start', { isNeverAlone: true }, 'rival')
    await ok(id, 'return', { code: (await trip(id)).returnCode, photo }, 'rival')
    // The first driver has the cash and owes it. The second one earned it.
    expect([(await earnings()).duePaise, (await earnings('rival')).duePaise]).toEqual([-FARE, FARE - 3_815])
  })
  it('goes on at once in another vehicle of the same partner', async () => {
    const [second, other] = [await addVehicle('driver', { plate: 'MP09ZZ1' }), await addVehicle('rival')]
    const id = await started()
    await ok(id, 'cash', { amountPaise: FARE })
    await ok(id, 'problem', { kind: 'vehicle' })
    await ok(id, 'give-to', { vehicleId: other })
    const found = otherVehicleSchema.array().parse((await drive('driver', 'get', `/trips/${id}/others`)).data)
    // Whoever was asked already is not in the list.
    expect(found.map(({ vehicleId, isOwn }) => [vehicleId, isOwn])).toEqual([[second, true]])
    expect(await ok(id, 'give-to', { vehicleId: second })).toMatchObject({ isNext: false, next: null, swapCode: null, needsVehicle: false, vehicle: { plate: 'MP09ZZ1' }, handovers: [], customer: { name: 'asha' } })
    expect((await drive('rival', 'get', `/trips/${id}`)).status).toBe(404)
    await ok(id, 'start', { isNeverAlone: true })
    await ok(id, 'return', { code: (await trip(id)).returnCode, photo })
    expect((await earnings()).duePaise).toBe(-3_815)
  })
  it('tells the asked partner at once, and lets the driver ask someone else', async () => {
    const first = await addVehicle('rival')
    provider.ravi = await newProvider('ravi')
    const id = await started()
    await ok(id, 'problem', { kind: 'vehicle' })
    cards.sent = []
    cards.closed = []
    const { swapCode } = await ok(id, 'give-to', { vehicleId: first })
    await vi.waitFor(() => expect(cards.sent).toHaveLength(1))
    const [card] = cards.sent as Card[]
    expect(card).toMatchObject({ to: [ids.rival], request: { accept: { path: `/pet-care/partner/providers/${provider.rival}/trips/${id}/seen` } } })
    for (const secret of [home.line, clinic.line, 'Neha', swapCode]) expect(JSON.stringify(card)).not.toContain(secret)
    expect((await step(id, 'seen', {}, 'rival')).data).toMatchObject({ isNext: true })
    const van3 = await db.petVehicle.create({ data: { ...(await db.petVehicle.findUniqueOrThrow({ where: { id: first } })), id: crypto.randomUUID(), providerId: provider.ravi } })
    expect(await ok(id, 'give-to', { vehicleId: van3.id })).toMatchObject({ next: { name: 'ravi cabs' } })
    expect((await step(id, 'seen', {}, 'rival')).status).toBe(404)
    await vi.waitFor(() => expect([cards.sent.length, cards.closed]).toEqual([2, [[ids.rival]]]))
  })
  it('lets the asked partner say no, and our team give it to someone', async () => {
    const other = await addVehicle('rival')
    const id = await started()
    expect((await call('admin', 'post', `/admin/trips/${id}/assign`, { vehicleId: other })).data).toMatchObject({ next: { name: 'rival cabs' } })
    expect((await step(id, 'refuse-over', {}, 'rival')).status).toBe(200)
    expect(await trip(id)).toMatchObject({ next: null, needsVehicle: true })
    expect((await drive('rival', 'get', `/trips/${id}`)).status).toBe(404)
  })
  it('gives an untaken or an assigned trip to another partner at once', async () => {
    const other = await addVehicle('rival')
    const id = await asked()
    expect((await call('admin', 'post', `/admin/trips/${id}/assign`, { vehicleId: vehicle })).data).toMatchObject({ status: 'assigned', driver: { name: 'driver cabs' } })
    expect((await call('admin', 'post', `/admin/trips/${id}/assign`, { vehicleId: other })).data).toMatchObject({ status: 'assigned', driver: { name: 'rival cabs' } })
    expect((await step(id, 'receive', { ...checks, code: '1111', photo })).status).toBe(404)
    expect((await call('admin', 'post', `/admin/trips/${id}/assign`, { vehicleId: crypto.randomUUID() })).code).toBe('NOT_FREE')
    expect((await call('asha', 'post', `/admin/trips/${id}/assign`, { vehicleId: other })).status).toBeGreaterThanOrEqual(401)
  })
  it('tells our team about a planned trip that has not started 15 minutes after its time', async () => {
    await taken({ startsAt: plusMinutes(noon, 60).toISOString() })
    const late = async () => (await transport.alerts!()).find(({ title }) => title === 'Pet trips that are late')!.value
    later(75)
    expect(await late()).toBe(0)
    later(1)
    expect(await late()).toBe(1)
    expect(await transport.going!(ids.asha!)).toMatchObject([{ label: 'Driver found', isCurrent: true }])
  })
})

describe('messages to the phone of the owner', () => {
  it('tell each step of a trip once', async () => {
    const id = await taken()
    for (let i = 0; i < 2; i++) await ok(id, 'arrive', { location: home.location })
    await ok(id, 'receive', { ...checks, code: (await trip(id)).startCode, photo })
    await ok(id, 'start', { isNeverAlone: true })
    await ok(id, 'problem', { kind: 'unwell', note: 'He is panting' })
    await ok(id, 'start', { isNeverAlone: true })
    await ok(id, 'arrive', { location: clinic.location })
    await ok(id, 'return', { code: (await trip(id)).returnCode, photo, note: '' })
    expect(told(id)).toEqual(['Your trip has a driver', 'Your driver is at the pickup', 'Your trip has started', 'Please open the app now', 'Your trip goes on', 'Your driver is at the drop', 'Your trip is finished'])
    expect(lastBody()).toBe('Please pay the rest in the app.')
  })
})
