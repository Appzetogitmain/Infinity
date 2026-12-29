import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import express from 'express'
import request from 'supertest'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { earningsSchema } from '@contracts/pet-care/partner'
import {
  advanceOf, askShootSchema, photographerCardSchema, photographerPageSchema, portfolioSchema, repeatMinutesOf, shootCardSchema, shootPackageInputSchema, shootPackageSchema, shootSchema, type ShootDto,
} from '@contracts/pet-care/photography'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, momentOf, plusMinutes, today } from '../days'
import { placeOf } from '../files'
import { petCareRoutes } from '../pet-care.routes'
import { lateDaysOf, lateOffOf, shootRefund } from '../photography.rules'
import { onShootPaid, shootDue } from '../photography.service'
import { keepTimeLimits } from '../time-limits'
import { told } from './told'

/** Whole photo sessions through the real routes, from the search to the payout, with the acceptance tests of the PRD. */

const { storage } = vi.hoisted(() => ({ storage: { root: '' } }))
vi.mock('@/core/media/files', async (original) => {
  storage.root = await mkdtemp(path.join(tmpdir(), 'pet-photos-'))
  return { ...(await original<object>()), storageRoot: storage.root, saveFile: async (folder: string, _bytes: Uint8Array, extension: string) => `/files/public/${folder}/copy${extension}` }
})
afterAll(() => rm(storage.root, { force: true, recursive: true }))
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
/** A JPG that is different for each word. */
const jpg = (word: string) => Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.from(word)])
const upload = async (at: string, bytes: Buffer, who = 'lens', name = 'a.jpg') => {
  const answer = await request(app).post(at).set('Authorization', `Bearer ${who}`).attach('file', bytes, name)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string }
}

const day = addDays(today(), 10)
const at = (time: string, on = day) => momentOf(on, time).toISOString()
const clock = (on: string, time: string) => vi.setSystemTime(momentOf(on, time))
const home = { label: 'Home', line: '5 Palasia', landmark: '', city: 'Indore', pincode: '452001', location: { latitude: 22.721, longitude: 75.861 } }
const PRICE = 200_000
const ADVANCE = 60_000
let lens: string, dog: string, studio: string, park: string, visit: string

const offer = {
  name: 'Classic', about: 'Clean light and one backdrop.', style: 'portrait', place: 'studio', minutes: 60, maxAnimals: 2, maxPeople: 2, photos: 2, deliveryDays: 5, pricePaise: PRICE, extraPhotoPaise: 15_000,
}
const own = (to: string) => `/partner/providers/${lens}/photography/${to}`

beforeEach(async () => {
  // Only the clock is made up. Everything else runs as it is.
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 999_999)
  const ids: Record<string, string> = {}
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['lens', 'partner'], ['rival', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  lens = (await db.petProvider.create({
    data: {
      ownerId: ids.lens!, works: ['photography'], name: 'Happy Tails Studio', species: ['dog', 'cat'], about: '', state: 'MP', pincode: '452001', area: '', image: '', photos: [],
      concerns: [], languages: [], addressLine: '12 MG Road', city: 'Indore', latitude: 22.72, longitude: 75.86, homeRadiusKm: 10, homeFeePaise: 0, visitFeePaise: 0,
      emergencyPhone: '', capacity: 1, commissionBps: 1_000, vetName: '', registrationNumber: '', registrationUntil: null, phone: '9000000001', ownerName: 'Meera',
      approvalStatus: 'approved', isActive: true,
    },
  })).id
  const week = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => (['center', 'home'] as const).map((kind) => ({ weekday, kind, from: '09:00', to: '18:00' })))
  expect((await call('lens', 'put', `/partner/providers/${lens}/hours`, { week, closedDays: [] })).status).toBe(200)
  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful' })).data.id
  const add = async (change: object) => shootPackageSchema.parse((await call('lens', 'post', own('packages'), { ...offer, ...change })).data).id
  studio = await add({})
  park = await add({ name: 'In the park', place: 'outdoor', meetingPoint: 'Main gate of the park', style: 'action' })
  visit = await add({ name: 'At your home', place: 'home', style: 'natural' })
})
afterEach(() => void vi.useRealTimers())

const ask = (change: object = {}, who = 'asha', key?: string) =>
  call(who, 'post', '/shoots', { packageId: studio, petId: dog, startsAt: at('11:00'), animals: 1, people: 1, scares: 'Loud claps', treatsAllowed: true, expectedTotalPaise: PRICE, ...change }, key)
const partner = (id: string, step: string, body: object = {}, method: Method = 'post') => call('lens', method, own(`shoots/${id}${step && `/${step}`}`), body)
const shoot = async (id: string) => shootSchema.parse((await call('asha', 'get', `/shoots/${id}`)).data)
const forPartner = async (id: string) => shootSchema.parse((await partner(id, '', {}, 'get')).data)
const pay = (id: string, paise: number) => db.$transaction((tx) => onShootPaid(tx, id, paise))
const refunds = () => table('walletEntry').map(({ amountPaise, reference }) => [Number(amountPaise), String(reference).split(':')[0]])
const asked = async (change: object = {}) => shootSchema.parse((await ask(change)).data).id
const accepted = async (change: object = {}) => {
  const id = await asked(change)
  expect((await partner(id, 'confirm')).status).toBe(200)
  return id
}
const booked = async (change: object = {}) => {
  const id = await accepted(change)
  expect(await pay(id, ADVANCE)).toBe(true)
  return id
}
const start = async (id: string) => partner(id, 'start', { code: (await shoot(id)).startCode, isRightPet: true })
const arrived = async (change: object = {}) => {
  const id = await booked(change)
  clock(day, '11:00')
  expect((await start(id)).status).toBe(200)
  return id
}
/** Pictures taken, and four previews sent. */
const previewed = async (change: object = {}) => {
  const id = await arrived(change)
  expect((await partner(id, 'finish')).status).toBe(200)
  for (const word of ['one', 'two', 'three', 'four']) expect((await upload(own(`shoots/${id}/photos`), jpg(word))).status).toBe(201)
  expect((await partner(id, 'previews')).status).toBe(200)
  return id
}
const choose = async (id: string, count: number, expectedExtraPaise = Math.max(0, count - 2) * 15_000) =>
  call('asha', 'post', `/shoots/${id}/choice`, { photoIds: (await shoot(id)).photos.slice(0, count).map((photo) => photo.id), note: 'A little brighter', expectedExtraPaise })
const sendFinals = async (id: string) => {
  for (const photo of (await forPartner(id)).photos.filter(({ isChosen }) => isChosen))
    expect((await upload(own(`shoots/${id}/photos/${photo.id}/final`), jpg(`final ${photo.id}`))).status).toBe(201)
}
const delivered = async (count = 2, change: object = {}) => {
  const id = await previewed(change)
  expect((await choose(id, count)).status).toBe(200)
  expect(await pay(id, (await shoot(id)).duePaise)).toBe(true)
  await sendFinals(id)
  expect((await partner(id, 'deliver')).status).toBe(200)
  return id
}
const opens = async (dto: ShootDto, who = 'asha', kind = 'final') => {
  const answers = await Promise.all(dto.photos.map((photo) => request(app).get(`/shoots/${dto.id}/photos/${photo.id}/${kind}`).set('Authorization', `Bearer ${who}`)))
  return answers.filter(({ status }) => status === 200).length
}

describe('the rules', () => {
  it('rounds the advance up to whole rupees and never above the price', () => {
    expect([advanceOf(200_000, 3_000), advanceOf(99_950, 3_000), advanceOf(150, 10_000), advanceOf(200_000, 0)]).toEqual([60_000, 30_000, 150, 0])
  })
  it('makes a second try half as long, in steps of half an hour', () => {
    expect([30, 60, 90, 120, 480].map(repeatMinutesOf)).toEqual([30, 30, 60, 60, 240])
  })
  it('counts each started day after the last one, up to the limit', () => {
    const row = { pricePaise: 200_000, lateBps: 500, maxLateBps: 3_000, lateDays: 0, deliverBy: new Date('2026-05-05T00:00:00Z'), deliveredAt: null }
    expect(['2026-05-04', '2026-05-05', '2026-05-06', '2026-05-08', '2026-05-30'].map((on) => lateOffOf(row, lateDaysOf(row, on)))).toEqual([0, 0, 10_000, 30_000, 60_000])
  })
  it('keeps the advance only when the owner cancels late', () => {
    const row = {
      pricePaise: 200_000, advancePaise: 60_000, extraPaise: 0, lateOffPaise: 0, paidOnlinePaise: 60_000, refundPaise: 0, lateBps: 500, maxLateBps: 3_000, lateDays: 0, deliverBy: null, deliveredAt: null,
      startsAt: momentOf('2026-05-05', '18:00'), isRepeat: false, cancelRule: 'normal',
    }
    const back = (by: 'customer' | 'partner' | 'admin', time: string, change = {}, keepFee = false) =>
      shootRefund({ ...row, ...change }, { by, now: momentOf('2026-05-05', time), day: '2026-05-05', freeCancelHours: 6, keepFee })
    expect([back('customer', '12:00'), back('customer', '12:01'), back('partner', '17:00'), back('admin', '17:00'), back('admin', '10:00', {}, true)]).toEqual([60_000, 0, 60_000, 60_000, 0])
    // The photographer chose the new date, or the owner moved it too late.
    expect([back('customer', '17:00', { cancelRule: 'free' }), back('customer', '08:00', { cancelRule: 'fee' })]).toEqual([60_000, 0])
  })
  it('asks for a meeting point only outdoors, and keeps marketing off by default', () => {
    expect(shootPackageInputSchema.safeParse({ ...offer, place: 'outdoor' }).success).toBe(false)
    expect(shootPackageInputSchema.safeParse({ ...offer, meetingPoint: 'Gate' }).success).toBe(false)
    expect(askShootSchema.parse({ packageId: crypto.randomUUID(), petId: crypto.randomUUID(), startsAt: at('11:00'), animals: 1, people: 0, expectedTotalPaise: 100 }).allowsMarketing).toBe(false)
  })
})

describe('finding and asking', () => {
  it('shows photographers by place and style, with past work and packages', async () => {
    expect((await call('lens', 'post', own('portfolio'), { photo: '/files/public/pet-care/providers/a.jpg', place: 'outdoor', style: 'action', words: 'Running' })).status).toBe(201)
    const find = async (more = '') => photographerCardSchema.array().parse((await call('asha', 'get', `/photographers?petId=${dog}&latitude=22.72&longitude=75.86${more}`)).data)
    expect(await find('&place=outdoor&style=action')).toMatchObject([{ id: lens, packages: 1, fromPaise: PRICE, photos: ['/files/public/pet-care/providers/a.jpg'] }])
    expect(await find('&place=outdoor&style=festive')).toEqual([])
    // Someone without a pet can look around too.
    expect((await call('ravi', 'get', '/photographers?latitude=22.72&longitude=75.86')).data).toMatchObject([{ id: lens }])
    const page = photographerPageSchema.parse((await call('asha', 'get', `/photographers/${lens}`)).data)
    expect([page.packages.length, page.portfolio.length, page.terms.advanceBps]).toEqual([3, 1, 3_000])
  })
  it('sells a time once, also to two people at the same moment', async () => {
    const cat = (await call('ravi', 'post', '/pets', { name: 'Kali', species: 'cat', size: 'small', temperament: 'calm' })).data.id
    const answers = await Promise.all([ask(), ask({ petId: cat }, 'ravi')])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect((await call('asha', 'get', `/shoot-packages/${studio}/slots?day=${day}`)).data).not.toContain(at('11:30'))
    expect((await ask({ startsAt: at('10:30') })).code).toBe('NOT_FREE')
    expect((await ask({ startsAt: at('12:00') })).status).toBe(201)
  })
  it('never has two sessions at once, also when the business takes several pets', async () => {
    await db.petProvider.update({ where: { id: lens }, data: { capacity: 3 } })
    await asked()
    expect((await ask({ startsAt: at('11:30') })).code).toBe('NOT_FREE')
  })
  it('gives the same session for the same key', async () => {
    const key = crypto.randomUUID()
    const [one, two] = [await ask({}, 'asha', key), await ask({}, 'asha', key)]
    expect(two.data.id).toBe(one.data.id)
    expect(table('petShoot')).toHaveLength(1)
  })
  it('checks the price, the numbers, the address and the pet', async () => {
    expect((await ask({ expectedTotalPaise: 1 })).code).toBe('PRICE_CHANGED')
    expect((await ask({ animals: 3 })).fields).toEqual(['animals'])
    expect((await ask({ people: 3 })).fields).toEqual(['people'])
    expect((await ask({ packageId: visit })).fields).toEqual(['address'])
    expect((await ask({ packageId: visit, address: { ...home, location: { latitude: 23.5, longitude: 75.86 } } })).fields).toEqual(['address'])
    expect((await ask({}, 'ravi')).status).toBe(404)
  })
  it('needs a way to travel for a package away from the studio', async () => {
    await db.petProvider.update({ where: { id: lens }, data: { homeRadiusKm: 0 } })
    expect((await call('lens', 'post', own('packages'), { ...offer, place: 'home' })).fields).toEqual(['place'])
  })
  it('says no flash by itself for a nervous animal, and on request for others', async () => {
    expect((await shoot(await asked())).noFlash).toBe(false)
    expect((await shoot(await asked({ startsAt: at('13:00'), isLightSensitive: true }))).noFlash).toBe(true)
    await db.petProfile.update({ where: { id: dog }, data: { temperament: 'nervous' } })
    expect((await forPartner(await asked({ startsAt: at('15:00') }))).noFlash).toBe(true)
  })
  it('hides the phone number and the address until the session is accepted', async () => {
    const id = await asked({ packageId: visit, address: home })
    expect(await forPartner(id)).toMatchObject({ address: null, customer: { phone: '' }, city: 'Indore', scares: 'Loud claps', startCode: null })
    await partner(id, 'confirm')
    expect(await forPartner(id)).toMatchObject({ address: { line: '5 Palasia' }, customer: { phone: 'asha' }, startCode: null })
    expect(table('petShoot')[0]!.scares).not.toContain('Loud')
  })
  it('does not show a session to others', async () => {
    const id = await asked()
    expect((await call('ravi', 'get', `/shoots/${id}`)).status).toBe(404)
    expect((await call('ravi', 'post', `/shoots/${id}/cancel`, { reason: 'Not mine' })).status).toBe(404)
    expect((await call('rival', 'get', own(`shoots/${id}`))).status).toBeGreaterThanOrEqual(403)
  })
})

describe('answering and paying', () => {
  it('declines what was not answered in time', async () => {
    const id = await asked()
    vi.setSystemTime(plusMinutes(new Date(), 31))
    expect((await partner(id, 'confirm')).code).toBe('TOO_LATE')
    await keepTimeLimits()
    expect((await shoot(id)).status).toBe('declined')
  })
  it('asks for the advance after the answer, and ends without it after a day', async () => {
    const id = await asked()
    await expect(db.$transaction((tx) => shootDue(tx, id))).rejects.toMatchObject({ code: 'NOTHING_TO_PAY' })
    await partner(id, 'confirm')
    expect(await shoot(id)).toMatchObject({ stage: 'to_pay', duePaise: ADVANCE, startCode: null })
    expect(await pay(id, ADVANCE - 100)).toBe(false)
    vi.setSystemTime(plusMinutes(new Date(), 24 * 60 - 1))
    await keepTimeLimits()
    expect((await shoot(id)).status).toBe('confirmed')
    vi.setSystemTime(plusMinutes(new Date(), 2))
    await keepTimeLimits()
    expect((await shoot(id)).status).toBe('cancelled')
    // Money that comes now goes to the balance.
    expect(await pay(id, ADVANCE)).toBe(false)
  })
  it('wants the advance before a start that is sooner than a day', async () => {
    clock(day, '08:00')
    expect((await shoot(await accepted())).payBy).toBe(at('11:00'))
  })
  it('gives money back by who cancels and when', async () => {
    const early = await booked()
    expect((await shoot(early)).cancelRefundPaise).toBe(ADVANCE)
    await call('asha', 'post', `/shoots/${early}/cancel`, { reason: 'Changed plans' })
    expect(refunds()).toEqual([[ADVANCE, 'pet-refund']])
    const late = await booked()
    clock(day, '06:00')
    await call('asha', 'post', `/shoots/${late}/cancel`, { reason: 'Changed plans' })
    expect([(await shoot(late)).refundPaise, refunds().length]).toEqual([0, 1])
    // Kept as a fee, less our 10%.
    expect(earningsSchema.parse((await call('lens', 'get', `/partner/providers/${lens}/earnings`)).data)).toMatchObject({ soldPaise: ADVANCE, commissionPaise: 6_000 })
    const theirs = await booked({ startsAt: at('16:00') })
    clock(day, '15:00')
    await partner(theirs, 'cancel', { reason: 'I am ill today' })
    expect((await shoot(theirs)).refundPaise).toBe(ADVANCE)
  })
  it('keeps the advance when the owner does not come', async () => {
    const id = await booked()
    expect((await partner(id, 'no-show')).code).toBe('TOO_EARLY')
    clock(day, '11:20')
    expect((await partner(id, 'no-show')).status).toBe(200)
    expect(await shoot(id)).toMatchObject({ status: 'no_show', refundPaise: 0, stage: 'over' })
  })
})

describe('rain', () => {
  const rain = (id: string, startsAt: string, who = 'asha') =>
    who === 'asha' ? call('asha', 'post', `/shoots/${id}/date`, { startsAt, weather: 'rain' }) : partner(id, 'date', { startsAt, weather: 'rain' })
  it('moves a session outdoors for free, three times, until it starts', async () => {
    const id = await booked({ packageId: park })
    const next = addDays(day, 1)
    expect((await rain(id, at('11:00', next))).data).toMatchObject({ changesLeft: 2, startsAt: at('11:00', next) })
    expect((await rain(id, at('19:00', next), 'lens')).code).toBe('NOT_FREE')
    expect((await rain(id, at('14:00', next), 'lens')).data).toMatchObject({ changesLeft: 1, changes: [{ by: 'customer' }, { by: 'partner', weather: 'rain' }] })
    expect((await rain(id, at('10:00', next))).status).toBe(200)
    expect((await rain(id, at('15:00', next))).code).toBe('TOO_MANY_CHANGES')
    expect(refunds()).toEqual([])
  })
  it('moves by half an hour, into its own old time', async () => {
    const id = await booked({ packageId: park })
    expect((await call('asha', 'get', `/shoots/${id}/slots?day=${day}`)).data).toContain(at('11:30'))
    expect((await call('asha', 'post', `/shoots/${id}/date`, { startsAt: at('11:30'), weather: 'rain' })).data).toMatchObject({ startsAt: at('11:30'), endsAt: at('12:30') })
  })
  it('tells the other side', async () => {
    const label = async (who: string) => (await call(who, 'get', who === 'lens' ? `/partner/providers/${lens}/work` : '/going')).data.find((one: { feature: string }) => one.feature === 'photography').label
    const id = await booked({ packageId: park })
    await rain(id, at('14:00', addDays(day, 1)))
    expect(await label('lens')).toBe('Owner chose a new date')
    await rain(id, at('10:00', addDays(day, 1)), 'lens')
    expect([await label('lens'), await label('asha')]).toEqual(['Confirmed', 'Moved to a new date'])
  })
  it('moves nothing indoors or after the start', async () => {
    expect((await rain(await booked(), at('14:00'))).code).toBe('NOT_OUTDOORS')
    const id = await booked({ packageId: park, startsAt: at('13:00') })
    clock(day, '13:00')
    expect((await rain(id, at('16:00'))).code).toBe('TOO_LATE')
  })
  it('is no way around the fee for the owner, and costs nothing when the photographer moved it', async () => {
    const mine = await booked({ packageId: park })
    const theirs = await booked({ packageId: park, startsAt: at('14:00') })
    clock(day, '10:00')
    await rain(mine, at('11:00', addDays(day, 1)))
    await rain(theirs, at('16:00'), 'lens')
    expect([(await shoot(mine)).cancelRefundPaise, (await shoot(theirs)).cancelRefundPaise]).toEqual([0, ADVANCE])
  })
})

describe('the session', () => {
  it('starts with the code of the owner, on the day, once the advance is paid', async () => {
    const unpaid = await accepted()
    clock(day, '10:55')
    // The advance was due yesterday, but the job has not run yet.
    expect((await partner(unpaid, 'start', { code: '0000', isRightPet: true })).code).toBe('NOT_PAID')
  })
  it('counts wrong codes that come at the same moment', async () => {
    const id = await booked()
    clock(day, '11:00')
    const { startCode } = await shoot(id)
    const wrong = startCode === '1111' ? '2222' : '1111'
    await Promise.all(Array.from({ length: 5 }, () => partner(id, 'start', { code: wrong, isRightPet: true })))
    expect(table('petShoot')[0]).toMatchObject({ startCodeAttempts: 0, arrivedAt: null })
    expect((await partner(id, 'start', { code: wrong, isRightPet: true })).fields).toEqual(['code'])
    expect(table('petShoot')[0]!.startCodeAttempts).toBe(1)
  })
  it('gives a new code after five wrong ones', async () => {
    const id = await booked()
    expect((await start(id)).code).toBe('TOO_EARLY')
    // The right day is not enough: it opens an hour before the session.
    clock(day, '08:00')
    expect((await start(id)).code).toBe('TOO_EARLY')
    clock(day, '11:00')
    const { startCode } = await shoot(id)
    const wrong = startCode === '1111' ? '2222' : '1111'
    for (let n = 0; n < 5; n++) expect((await partner(id, 'start', { code: wrong, isRightPet: true })).fields).toEqual(['code'])
    expect(table('petShoot')[0]!.startCodeAttempts).toBe(0)
    expect((await start(id)).status).toBe(200)
  })
  it('records breaks and ends the last one', async () => {
    const id = await arrived()
    expect((await partner(id, 'go-on')).status).toBe(409)
    await partner(id, 'break')
    await partner(id, 'break')
    expect((await forPartner(id)).breaks).toHaveLength(1)
    await partner(id, 'finish')
    const { breaks, stage, deliverBy } = await forPartner(id)
    expect([breaks[0]!.endedAt === null, stage, deliverBy]).toEqual([false, 'previews', addDays(day, 5)])
  })
  it('gives half of the price back when the owner agrees, never more than was paid', async () => {
    const id = await arrived()
    await partner(id, 'offer', { way: 'refund' })
    expect((await shoot(id)).offer).toMatchObject({ way: 'refund', refundPaise: ADVANCE })
    expect((await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })).code).toBe('OFFER_GONE')
    await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'refund' })
    expect(await shoot(id)).toMatchObject({ status: 'refused', refundPaise: ADVANCE })
    expect(refunds()).toEqual([[ADVANCE, 'pet-refund']])
  })
  it('allows one short second try', async () => {
    const id = await arrived()
    const next = addDays(day, 2)
    await partner(id, 'offer', { way: 'repeat', startsAt: at('10:00', next) })
    expect((await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })).data).toMatchObject({ isRepeat: true, startsAt: at('10:00', next), endsAt: at('10:30', next), stage: 'booked' })
    expect((await call('asha', 'get', `/shoot-packages/${studio}/slots?day=${next}`)).data).not.toContain(at('10:00', next))
    clock(next, '10:00')
    expect((await start(id)).status).toBe(200)
    expect((await partner(id, 'offer', { way: 'repeat', startsAt: at('10:00', addDays(next, 1)) })).code).toBe('ALREADY_REPEATED')
    expect((await forPartner(id)).deliverBy).toBe(addDays(next, 5))
  })
  it('does not give all back when the owner cancels the second try', async () => {
    const id = await arrived()
    await partner(id, 'offer', { way: 'repeat', startsAt: at('10:00', addDays(day, 2)) })
    expect((await call('ravi', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })).status).toBe(404)
    await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })
    clock(addDays(day, 2), '08:00')
    await call('asha', 'post', `/shoots/${id}/cancel`, { reason: 'Not again' })
    expect(await shoot(id)).toMatchObject({ status: 'cancelled', refundPaise: 0 })
  })
  it('may use its own time again for the second try, the same day', async () => {
    const id = await arrived()
    expect((await partner(id, `slots?day=${day}`, {}, 'get')).data).toContain(at('11:30'))
    expect((await partner(id, 'offer', { way: 'repeat', startsAt: at('11:30') })).status).toBe(200)
    expect((await shoot(id)).offer!.answerBy).toBe(at('11:30'))
    // Less than the usual notice, but it was offered in time.
    clock(day, '11:20')
    expect((await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })).data).toMatchObject({ isRepeat: true, startsAt: at('11:30'), endsAt: at('12:00') })
  })
  it('ends an offer when its time has come', async () => {
    const id = await arrived()
    await partner(id, 'offer', { way: 'repeat', startsAt: at('12:00') })
    clock(day, '12:01')
    expect((await shoot(id)).offer).toBeNull()
    expect((await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })).code).toBe('OFFER_GONE')
  })
  it('does not take a time that was sold meanwhile', async () => {
    const id = await arrived()
    await partner(id, 'offer', { way: 'repeat', startsAt: at('14:00') })
    await asked({ startsAt: at('14:00') })
    expect((await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'repeat' })).code).toBe('NOT_FREE')
  })
  it('closes an offer after a day', async () => {
    const id = await arrived()
    await partner(id, 'offer', { way: 'refund' })
    vi.setSystemTime(plusMinutes(new Date(), 24 * 60 + 1))
    expect((await shoot(id)).offer).toBeNull()
    expect((await call('asha', 'post', `/shoots/${id}/offer`, { agree: true, way: 'refund' })).code).toBe('OFFER_GONE')
  })
  it('cannot be cancelled by the owner once it runs', async () => {
    const id = await arrived()
    expect((await call('asha', 'post', `/shoots/${id}/cancel`, { reason: 'Too long' })).code).toBe('TOO_LATE')
  })
})

/** The tests have no real locks, so this checks the order in which they are asked for. */
describe('locks', () => {
  const client = db as unknown as { $queryRaw: (words: TemplateStringsArray) => Promise<unknown[]> }
  const lockedBy = async (work: () => Promise<unknown>) => {
    const [before, tables] = [client.$queryRaw, [] as string[]]
    client.$queryRaw = async (words) => {
      tables.push(/FROM (\w+)/.exec(words.join(''))![1]!)
      return []
    }
    await work().finally(() => void (client.$queryRaw = before))
    return tables
  }
  it('take the wallet before the session, as a payment out of the wallet does', async () => {
    const id = await booked()
    expect(await lockedBy(() => call('asha', 'post', `/shoots/${id}/cancel`, { reason: 'Not now' }))).toEqual(['accounts', 'pet_shoots'])
  })
  it('take the order before the session when the choice changes the price', async () => {
    const id = await previewed()
    expect(await lockedBy(() => choose(id, 3))).toEqual(['orders', 'pet_shoots'])
    expect(table('order')[0]!.totalPaise).toBe(PRICE + 15_000)
  })
})

describe('the photos', () => {
  it('downloads as many photos as the package has', async () => {
    const id = await delivered()
    const dto = await shoot(id)
    expect(dto).toMatchObject({ status: 'completed', stage: 'delivered', totalPaise: PRICE, paidPaise: PRICE, duePaise: 0, canDownload: true, lateDays: 0 })
    expect([dto.photos.length, await opens(dto)]).toEqual([4, 2])
    expect(earningsSchema.parse((await call('lens', 'get', `/partner/providers/${lens}/earnings`)).data)).toMatchObject({ soldPaise: PRICE, commissionPaise: 20_000, duePaise: 180_000 })
  })
  it('downloads more only when extra photos are bought', async () => {
    const id = await previewed()
    expect((await choose(id, 1)).fields).toEqual(['photoIds'])
    expect((await choose(id, 3, 0)).code).toBe('PRICE_CHANGED')
    expect((await choose(id, 3)).data).toMatchObject({ extraPhotos: 1, extraPaise: 15_000, totalPaise: PRICE + 15_000, duePaise: PRICE + 15_000 - ADVANCE, deliverBy: addDays(day, 5) })
    expect((await choose(id, 4)).status).toBe(409)
    await sendFinals(id)
    await partner(id, 'deliver')
    // Delivered, but the rest is not paid yet.
    expect(await opens(await shoot(id))).toBe(0)
    expect(await pay(id, PRICE + 15_000 - ADVANCE)).toBe(true)
    expect(await opens(await shoot(id))).toBe(3)
  })
  it('gives the files to the owner only', async () => {
    const dto = await shoot(await delivered())
    expect([await opens(dto, 'ravi'), await opens(dto, 'ravi', 'preview'), await opens(dto, 'asha', 'preview')]).toEqual([0, 0, 4])
    const chosen = dto.photos.find(({ isChosen }) => isChosen)!
    expect((await call('lens', 'get', own(`shoots/${dto.id}/photos/${chosen.id}/final`))).status).toBeGreaterThanOrEqual(403)
    expect((await call('rival', 'get', own(`shoots/${dto.id}/photos/${chosen.id}/preview`))).status).toBeGreaterThanOrEqual(403)
  })
  it('shows previews only once they are sent, and wants enough of them', async () => {
    const id = await arrived()
    expect((await upload(own(`shoots/${id}/photos`), jpg('early'))).status).toBe(409)
    await partner(id, 'finish')
    await upload(own(`shoots/${id}/photos`), jpg('one'))
    await upload(own(`shoots/${id}/photos`), jpg('one'))
    expect((await upload(own(`shoots/${id}/photos`), Buffer.from('%PDF-1.4'))).status).toBe(422)
    expect([(await forPartner(id)).photos.length, (await shoot(id)).photos.length]).toEqual([1, 0])
    expect((await partner(id, 'previews')).code).toBe('TOO_FEW_PHOTOS')
    const [photo] = (await forPartner(id)).photos
    const file = placeOf(String(table('petShootPhoto')[0]!.previewPath))
    expect(existsSync(file)).toBe(true)
    await partner(id, `photos/${photo!.id}`, {}, 'delete')
    expect(existsSync(file)).toBe(false)
  })
  it('delivers only when every chosen photo is there', async () => {
    const id = await previewed()
    await choose(id, 2)
    const [chosen, second, other] = (await forPartner(id)).photos
    expect((await upload(own(`shoots/${id}/photos/${other!.id}/final`), jpg('x'))).code).toBe('NOT_CHOSEN')
    expect((await upload(own(`shoots/${id}/photos/${chosen!.id}/final`), jpg('x'))).status).toBe(201)
    expect((await upload(own(`shoots/${id}/photos/${second!.id}/final`), jpg('x'))).status).toBe(422)
    expect((await partner(id, 'deliver')).code).toBe('PHOTOS_MISSING')
  })
  it('raises an alert when the last day is missed, and pays for each late day', async () => {
    const id = await previewed()
    await choose(id, 2)
    await pay(id, PRICE - ADVANCE)
    await sendFinals(id)
    const alert = async () => (await call('admin', 'get', '/admin/summary')).data.alerts.find(({ title }: { title: string }) => title === 'Late photos').value
    clock(addDays(day, 5), '23:00')
    expect(await alert()).toBe(0)
    clock(addDays(day, 7), '09:00')
    expect(await alert()).toBe(1)
    expect((await call('lens', 'get', `/partner/providers/${lens}/work`)).data.find((one: { id: string }) => one.id === id)).toMatchObject({ label: 'Photos are late', tone: 'danger' })
    await partner(id, 'deliver')
    expect(await shoot(id)).toMatchObject({ lateDays: 2, lateOffPaise: 20_000, refundPaise: 20_000, totalPaise: PRICE - 20_000, duePaise: 0 })
    expect([refunds(), await alert()]).toEqual([[[20_000, 'pet-refund']], 0])
  })
  it('counts late previews, but not the time in which the owner chooses', async () => {
    const id = await arrived()
    await partner(id, 'finish')
    clock(addDays(day, 6), '09:00')
    for (const word of ['one', 'two']) await upload(own(`shoots/${id}/photos`), jpg(word))
    await partner(id, 'previews')
    clock(addDays(day, 20), '09:00')
    expect(await shoot(id)).toMatchObject({ lateDays: 1, deliverBy: null })
    expect((await call('asha', 'get', '/shoots')).data.map((one: object) => shootCardSchema.parse(one).stage)).toEqual(['choosing'])
    await choose(id, 2)
    expect((await shoot(id)).deliverBy).toBe(addDays(day, 25))
    await sendFinals(id)
    await partner(id, 'deliver')
    // Taken off the rest that is still to pay.
    expect(await shoot(id)).toMatchObject({ lateDays: 1, refundPaise: 0, duePaise: PRICE - 10_000 - ADVANCE })
  })
  it('gives everything back when our team cancels a delivery that never came', async () => {
    const id = await previewed()
    await choose(id, 2)
    await pay(id, PRICE - ADVANCE)
    clock(addDays(day, 30), '09:00')
    expect((await call('admin', 'post', `/admin/photography/shoots/${id}/cancel`, { reason: 'Never delivered', keepFee: false })).data).toMatchObject({ status: 'cancelled', refundPaise: PRICE })
    expect(table('auditLog')).toHaveLength(1)
    expect(refunds()).toEqual([[PRICE, 'pet-refund']])
  })
  it('deletes the files after their time', async () => {
    const id = await delivered()
    const files = table('petShootPhoto').flatMap(({ previewPath, finalPath }) => [previewPath, finalPath]).filter(Boolean).map((one) => placeOf(String(one)))
    clock(addDays(day, 365), '12:00')
    await keepTimeLimits()
    expect(files.every((file) => existsSync(file))).toBe(true)
    clock(addDays(day, 366), '12:00')
    await keepTimeLimits()
    expect([files.some((file) => existsSync(file)), (await shoot(id)).areFilesDeleted, await opens(await shoot(id))]).toEqual([false, true, 0])
  })
  it('takes one review, only after the delivery', async () => {
    const id = await previewed()
    const review = (one: string) => call('asha', 'post', `/shoots/${one}/review`, { rating: 5, comment: 'Lovely' })
    expect((await review(id)).code).toBe('NOT_FINISHED')
    await choose(id, 2)
    await sendFinals(id)
    await partner(id, 'deliver')
    expect((await review(id)).status).toBe(200)
    expect([(await review(id)).code, (await shoot(id)).review?.rating]).toEqual(['ALREADY_RATED', 5])
  })
})

describe('marketing', () => {
  const show = async (id: string) => partner(id, `photos/${(await forPartner(id)).photos[0]!.id}/portfolio`, { words: 'Bruno' })
  it('is off by default, and then nothing can be shown', async () => {
    const id = await delivered()
    expect((await forPartner(id)).allowsMarketing).toBe(false)
    expect((await show(id)).code).toBe('NOT_ALLOWED')
    expect(table('petPortfolioPhoto')).toHaveLength(0)
  })
  it('shows a photo with permission, until the owner takes it back', async () => {
    const id = await delivered(2, { allowsMarketing: true })
    expect((await show(id)).data.photos[0]).toMatchObject({ isInPortfolio: true })
    const list = async () => portfolioSchema.array().parse((await call('lens', 'get', own('portfolio'))).data)
    const [shown] = await list()
    expect(shown).toMatchObject({ isFromSession: true, words: 'Bruno' })
    // Its address is no way around the permission.
    expect((await call('lens', 'post', own('portfolio'), { photo: shown!.photo, place: 'studio', style: 'portrait' })).status).toBe(422)
    await call('asha', 'put', `/shoots/${id}/marketing`, { isAllowed: false })
    expect(await list()).toEqual([])
    expect((await show(id)).code).toBe('NOT_ALLOWED')
  })
})

describe('messages to the phone of the owner', () => {
  it('tell each step up to the photos, and those only once', async () => {
    const id = await delivered()
    expect(told(id)).toEqual(['Your photo session is accepted', 'Your photo session has started', 'Choose your photos', 'Your photos are ready'])
  })
})
