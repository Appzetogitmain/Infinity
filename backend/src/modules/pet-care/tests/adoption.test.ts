import { rm } from 'node:fs/promises'
import express from 'express'
import request from 'supertest'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  adminApplicationSchema, adminListingSchema, adoptionListingSchema, adoptionPageSchema, applicationSchema, listingReportSchema, ownedListingSchema, type AdoptionAnimal,
} from '@contracts/pet-care/adoption'
import { alertSchema, goingSchema, partnerItemSchema } from '@contracts/pet-care/features'
import { healthRecordSchema, petSchema } from '@contracts/pet-care'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { pushClosed } from '@/core/notifications/push'
import { errorHandler } from '@/middleware/errorHandler'
import { canMove } from '../adoption.flow'
import { addMonths, ageGroupOf, marksOf, wildIn, yearsOld } from '../adoption.rules'
import { addDays, momentOf, plusMinutes, today } from '../days'
import { petCareRoutes } from '../pet-care.routes'
import { keepTimeLimits } from '../time-limits'
import { told } from './told'

/** Whole adoptions through the real routes, from the review of a listing to the follow-ups, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: vi.fn(async () => undefined) }))
// The photos of these tests are real files, because the check for the same photo reads them.
vi.hoisted(() => {
  process.env.STORAGE_ROOT = `${process.env.TMPDIR ?? '/tmp'}/pet-adoption-test-${process.pid}`
})

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put'
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: (answer.body.fieldErrors ?? {}) as Record<string, string> }
}
const upload = async (who: string, at: string, words: string) => {
  const bytes = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.from(words)])
  const answer = await request(app).post(at).set('Authorization', `Bearer ${who}`).attach('file', bytes, { filename: 'a.jpg', contentType: 'image/jpeg' })
  expect(answer.status).toBe(201)
  return answer.body.data.path as string
}

const people = ['asha', 'ravi', 'meena', 'john'] as const
let shelter: string, other: string, photo: string
const ids: Record<string, string> = {}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 9_999_999)
  const accounts = [...people.map((one) => [one, 'customer'] as const), ['kind', 'partner'], ['rival', 'partner']] as const
  for (const [i, [token, role]] of accounts.entries()) {
    const { id } = await db.account.create({ data: { phone: `90000000${10 + i}`, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  const base = {
    works: ['adoption'], species: ['dog', 'cat'], about: '', state: 'MP', pincode: '452001', area: 'Palasia', image: '', photos: [], concerns: [], languages: [], addressLine: '12 MG Road', city: 'Indore', latitude: 22.72, longitude: 75.86,
    homeRadiusKm: 0, homeFeePaise: 0, visitFeePaise: 0, emergencyPhone: '', capacity: 1, commissionBps: 0, vetName: '', registrationNumber: '', registrationUntil: null, ownerName: 'Meera', approvalStatus: 'approved', isActive: true,
  }
  shelter = (await db.petProvider.create({ data: { ...base, ownerId: ids.kind!, name: 'Kind Paws', phone: '9000000001' } })).id
  other = (await db.petProvider.create({ data: { ...base, ownerId: ids.rival!, name: 'Second Home', phone: '9000000002' } })).id
  photo = await upload('kind', '/partner/photo', 'bruno')
})
afterEach(() => void vi.useRealTimers())
afterAll(() => rm(process.env.STORAGE_ROOT!, { recursive: true, force: true }))

const bruno = (change: object = {}): object => ({
  name: 'Bruno', species: 'dog', breed: 'Indie', sex: 'male', birthMonth: '2024-03', size: 'medium', photos: [photo], vaccinated: 'yes',
  vaccinations: [{ title: 'Rabies', vaccine: 'rabies', happenedOn: '2026-01-10', validUntil: '2027-01-09' }], neutered: 'yes', illnesses: 'Limps a little on cold days', specialNeeds: '',
  temperament: 'friendly', behaviourNote: 'Afraid of fireworks', goodWithChildren: 'yes', goodWithDogs: 'yes', goodWithCats: 'unknown', flatIsFine: true, story: 'He was found near the station and loves people.',
  process: 'You visit us twice, then we visit you.', ...change,
})
const at = (id = shelter) => `/partner/providers/${id}/adoption`
const write = (change: object = {}, who = 'kind', id = shelter) => call(who, 'post', `${at(id)}/listings`, bruno(change))
const reviews = async () => adminListingSchema.array().parse((await call('admin', 'get', '/admin/adoption/reviews')).data)
const decide = async (id: string, answer: object = { decision: 'approve' }) => {
  const one = (await reviews()).find((listing) => listing.id === id)!
  return call('admin', 'post', `/admin/adoption/listings/${id}/decision`, { versionId: one.nextId, sentAt: one.next!.sentAt, ...answer })
}
const listed = async (change: object = {}) => {
  const { id } = ownedListingSchema.parse((await write(change)).data)
  expect((await decide(id)).status).toBe(200)
  return id
}
const browse = async (query = '', who = 'asha') => adoptionPageSchema.parse((await call(who, 'get', `/adoption/animals${query}`)).data).listings
const owned = async (id: string) => ownedListingSchema.parse((await call('kind', 'get', `${at()}/listings/${id}`)).data)

const address = { label: 'Home', line: '4 Lake View', landmark: '', city: 'Indore', pincode: '452001', location: { latitude: 22.72, longitude: 75.86 } }
const answers = (who: string, change: object = {}) => ({
  fullName: `${who} Verma`, birthDate: '1990-05-01', isAdult: true, maySend: true, why: 'We always had dogs and miss one.', address,
  home: { type: 'flat', owned: 'rented', landlordAllows: true, hasGarden: false, people: 3, childrenAges: [9], otherPets: '', hoursAlone: 3, experience: 'Two dogs before' }, ...change,
})
const ask = (id: string, who = 'asha', change: object = {}, key?: string) => call(who, 'post', `/adoption/animals/${id}/applications`, answers(who, change), key)
const applied = async (id: string, who = 'asha') => applicationSchema.parse((await ask(id, who)).data).id
const shelterDoes = (id: string, step: string, body: object = {}) => call('kind', 'post', `${at()}/applications/${id}/${step}`, body)
const customerDoes = (who: string, id: string, step: string, body: object = {}) => call(who, 'post', `/adoption/applications/${id}/${step}`, body)
const mine = async (who: string, id: string) => applicationSchema.parse((await call(who, 'get', `/adoption/applications/${id}`)).data)
const theirs = async (id: string) => applicationSchema.parse((await call('kind', 'get', `${at()}/applications/${id}`)).data)
const visit = () => ({ kind: 'visit', at: momentOf(addDays(today(), 2), '11:00').toISOString(), place: '12 MG Road', note: 'Ring twice' })
const agreement = { agreement: 'Bruno sleeps inside the house and is walked twice a day.' }
const met = async (listing: string, who = 'asha') => {
  const id = await applied(listing, who)
  expect((await shelterDoes(id, 'screen')).status).toBe(200)
  expect((await shelterDoes(id, 'meeting', visit())).status).toBe(200)
  return id
}
const signed = async (listing: string, who = 'asha') => {
  const id = await met(listing, who)
  expect((await shelterDoes(id, 'approve', agreement)).status).toBe(200)
  expect((await customerDoes(who, id, 'sign', { name: `${who} verma`, isAgreed: true })).status).toBe(200)
  return id
}
const adopted = async (listing: string, who = 'asha') => {
  const id = await signed(listing, who)
  expect((await shelterDoes(id, 'hand-over', { code: (await mine(who, id)).code })).status).toBe(200)
  return id
}
const pass = (days: number) => vi.setSystemTime(plusMinutes(new Date(), days * 24 * 60))
const going = async (who: string) => goingSchema.array().parse((await call(who, 'get', '/going')).data)
const work = async () => partnerItemSchema.array().parse((await call('kind', 'get', `/partner/providers/${shelter}/work`)).data)
const alerts = async () => Object.fromEntries(alertSchema.array().parse((await call('admin', 'get', '/admin/summary')).data.alerts).filter(({ feature }) => feature === 'adoption').map(({ title, value }) => [title, value]))

describe('the rules', () => {
  const kinds = (story: string) => marksOf({ ...(bruno() as AdoptionAnimal), specialNeeds: '', homeNote: '', area: '', feePaise: 0, feeWhy: '', story }).map(({ kind }) => kind)
  it.each(['Only ₹ 5000', 'rs. 500', 'Rs500', 'five hundred rupees', 'price on call', '5k only', '4.5 K final', '12,000 and he is yours', '8000/-', '५००० में', 'केवल 500 रुपये', 'कीमत फोन पर', '2 हजार', 'Ｒｓ 900'])('finds a price in "%s"', (story) =>
    expect(kinds(story)).toContain('price')
  )
  it.each(['He weighs 12 kg and walks 5 km.', 'Born in 2024, found in June 2025.', 'Two years old, eats 3 times a day.', 'First, he likes parks.'])('finds nothing in "%s"', (story) => expect(kinds(story)).toEqual([]))
  it('finds words for selling, also in Hindi', () => {
    expect(['Puppies for sale', 'the breeder', 'पिल्ला बिकाऊ है'].map(kinds)).toEqual([['sale'], ['sale'], ['sale']])
  })
  it('knows protected wild animals, and is not fooled by cats and hounds', () => {
    expect(['Rose-ringed Parakeet', 'star tortoise', 'Barn owl', 'तोता', 'Hill Mynah', 'peacock', 'snake'].every(wildIn)).toBe(true)
    expect(['Tortoiseshell', 'Tortoise shell cat', 'Beagle', 'Irish Wolfhound', 'Budgerigar', 'Cockatiel', 'Labrador'].map(wildIn).join('')).toBe('')
  })
  it('counts ages and months', () => {
    expect(['2026-02', '2024-06', '2020-01', '2015-01'].map((born) => ageGroupOf(born, '2026-12-28'))).toEqual(['baby', 'young', 'adult', 'senior'])
    expect([yearsOld('2008-12-28', '2026-12-28'), yearsOld('2008-12-29', '2026-12-28')]).toEqual([18, 17])
    expect([addMonths('2026-01-31', 1), addMonths('2026-11-30', 3), addMonths('2026-12-28', 1)]).toEqual(['2026-02-28', '2027-02-28', '2027-01-28'])
  })
  it('lets nobody skip a step', () => {
    expect([canMove('partner', 'submitted', 'approved'), canMove('partner', 'submitted', 'rejected'), canMove('partner', 'approved', 'withdrawn'), canMove('customer', 'adopted', 'withdrawn')]).toEqual([false, false, false, false])
  })
})

describe('a listing', () => {
  it('is never public before it was reviewed', async () => {
    const { data } = await write()
    const { id, status, live, next } = ownedListingSchema.parse(data)
    expect([status, live, next?.state]).toEqual(['draft', null, 'review'])
    expect(await browse()).toEqual([])
    expect((await call('asha', 'get', `/adoption/animals/${id}`)).status).toBe(404)
    expect((await ask(id)).status).toBe(404)
    expect((await call('kind', 'post', `${at()}/listings/${id}/switch`, { to: 'open' })).code).toBe('NOT_REVIEWED')
    expect((await decide(id)).status).toBe(200)
    expect((await browse()).map((one) => one.id)).toEqual([id])
    expect(adoptionListingSchema.parse((await call('asha', 'get', `/adoption/animals/${id}`)).data)).toMatchObject({ canApply: true, minAge: 18, animal: { vaccinated: 'yes' } })
  })
  it('stays hidden when it is refused, and comes back with better words', async () => {
    const { id } = (await write()).data
    expect((await decide(id, { decision: 'refuse', reason: 'Please add a clear photo.' })).status).toBe(200)
    expect((await owned(id)).next).toMatchObject({ state: 'refused', reason: 'Please add a clear photo.' })
    expect(await browse()).toEqual([])
    await call('kind', 'put', `${at()}/listings/${id}`, bruno({ story: 'He was found and is well now, a happy dog.' }))
    expect((await decide(id)).status).toBe(200)
    expect(await browse()).toHaveLength(1)
  })
  it('goes to the review with a mark when there is a price in the text', async () => {
    const { id } = (await write({ story: 'A lovely dog. Only 5k, call me today.' })).data
    expect(await browse()).toEqual([])
    const [one] = await reviews()
    expect(one).toMatchObject({ id, marks: [{ kind: 'price', found: '5k' }] })
  })
  it('has no price field', async () => {
    const { id } = (await write({ pricePaise: 500_000, price: 5000 })).data
    expect(JSON.stringify(await owned(id))).not.toContain('price')
    expect(JSON.stringify(table('petAdoptionVersion'))).not.toContain('price')
  })
  it('shows a fee only with an explanation, and only after the approval', async () => {
    expect((await write({ feePaise: 50_000 })).fields).toHaveProperty('feeWhy')
    const id = await listed()
    await call('kind', 'put', `${at()}/listings/${id}`, bruno({ feePaise: 50_000, feeWhy: 'The vaccination and the operation' }))
    expect((await browse())[0]!.animal.feePaise).toBe(0)
    expect((await reviews())[0]!.marks).toEqual([{ kind: 'fee', found: 'The vaccination and the operation' }])
    await decide(id)
    expect((await browse())[0]!.animal).toMatchObject({ feePaise: 50_000, feeWhy: 'The vaccination and the operation' })
  })
  it('refuses protected wild animals at once', async () => {
    const parrot = await write({ species: 'bird', breed: 'Green parrot' })
    expect([parrot.status, parrot.fields.breed]).toEqual([422, expect.stringContaining('protected wild animal')])
    expect((await write({ species: 'turtle' })).fields).toHaveProperty('species')
    expect((await write({ species: 'bird', breed: '' })).fields).toHaveProperty('breed')
    expect(table('petAdoptionListing')).toEqual([])
    await write({ story: 'He grew up with a parrot in a small village.' })
    expect((await reviews())[0]!.marks).toEqual([{ kind: 'wild', found: 'parrot' }])
  })
  it('keeps the old version public while a change waits, and refuses an answer to an older one', async () => {
    const id = await listed()
    await call('kind', 'put', `${at()}/listings/${id}`, bruno({ name: 'Bruno the Second' }))
    const [seen] = await reviews()
    expect(seen).toMatchObject({ live: { name: 'Bruno' }, next: { animal: { name: 'Bruno the Second' } } })
    expect((await browse())[0]!.animal.name).toBe('Bruno')
    pass(0.01)
    await call('kind', 'put', `${at()}/listings/${id}`, bruno({ name: 'Bruno the Third' }))
    expect((await call('admin', 'post', `/admin/adoption/listings/${id}/decision`, { decision: 'approve', versionId: seen!.nextId, sentAt: seen!.next!.sentAt })).code).toBe('CHANGED')
    await decide(id)
    expect((await browse())[0]!.animal.name).toBe('Bruno the Third')
  })
  it('gets a fraud check when another listing has the same photo, also under another address', async () => {
    await listed()
    // The same bytes, sent to another folder by someone else.
    const copy = await upload('asha', '/pets/photo', 'bruno')
    expect(copy).not.toBe(photo)
    await write({ name: 'Rocky', photos: [copy] }, 'rival', other)
    expect((await reviews())[0]!.marks).toEqual([{ kind: 'photo', found: 'Bruno of Kind Paws' }])
    expect(await alerts()).toMatchObject({ 'Adoption fraud checks': 1, 'Adoption listings to review': 1 })
    // A photo of its own is no reason to look.
    await write({ name: 'Moti', photos: [await upload('rival', '/partner/photo', 'moti')] }, 'rival', other)
    expect((await reviews())[1]!.marks).toEqual([])
  })
  it('needs a shelter, belongs to it, and is hidden with it', async () => {
    const id = await listed()
    expect((await call('rival', 'get', `${at(other)}/listings/${id}`)).status).toBe(404)
    expect((await call('rival', 'put', `${at(other)}/listings/${id}`, bruno())).status).toBe(404)
    expect((await call('rival', 'get', `${at()}/listings`)).status).toBe(404)
    expect((await call('asha', 'get', '/admin/adoption/reviews')).status).toBe(401)
    await db.petProvider.update({ where: { id: shelter }, data: { pausedAt: new Date() } })
    expect(await browse()).toEqual([])
    await db.petProvider.update({ where: { id: other }, data: { works: ['walking'] } })
    expect((await write({}, 'rival', other)).code).toBe('NOT_A_SHELTER')
  })
  it('is found by animal, age, home, company, place and words', async () => {
    const born = `${Number(today().slice(0, 4)) - 10}-01`
    await listed()
    await listed({ name: 'Kitty', species: 'cat', breed: 'Persian', birthMonth: born, flatIsFine: false, needsGarden: true, goodWithChildren: 'no', photos: [await upload('kind', '/partner/photo', 'kitty')] })
    const names = async (query: string) => (await browse(query)).map(({ animal }) => animal.name).sort()
    expect(await names('')).toEqual(['Bruno', 'Kitty'])
    expect(await names('?species=cat')).toEqual(['Kitty'])
    expect(await names('?age=senior')).toEqual(['Kitty'])
    expect(await names('?home=flat')).toEqual(['Bruno'])
    expect(await names('?home=house')).toEqual(['Bruno', 'Kitty'])
    expect(await names('?children=true')).toEqual(['Bruno'])
    // "Not known" is not "yes".
    expect(await names('?cats=true')).toEqual([])
    expect(await names('?search=persian%20indore')).toEqual(['Kitty'])
    expect(await names('?latitude=22.73&longitude=75.86')).toEqual(['Bruno', 'Kitty'])
    expect(await names('?latitude=28.6&longitude=77.2')).toEqual([])
    expect(await names('?page=2')).toEqual([])
  })
  it('is reserved, closed and opened again without a review', async () => {
    const id = await listed()
    const application = await applied(id)
    const turn = (to: string) => call('kind', 'post', `${at()}/listings/${id}/switch`, { to })
    await turn('reserved')
    expect((await browse('', 'ravi'))[0]).toMatchObject({ isReserved: true, canApply: false })
    expect((await ask(id, 'ravi')).code).toBe('RESERVED')
    await turn('closed')
    expect(await browse()).toEqual([])
    expect(await mine('asha', application)).toMatchObject({ status: 'rejected', endReason: expect.stringContaining('Thank you') })
    await turn('open')
    expect((await browse())[0]).toMatchObject({ isReserved: false, canApply: true })
    expect(await reviews()).toEqual([])
  })
})

describe('reports', () => {
  const say = (who: string, id: string, reason = 'money') => call(who, 'post', `/adoption/animals/${id}/report`, { reason })
  it('of three different people hide a listing until our team has looked', async () => {
    const id = await listed()
    const application = await met(id, 'john')
    await say('asha', id)
    await say('asha', id, 'bad_treatment')
    await say('asha', id)
    await say('ravi', id)
    expect(await browse()).toHaveLength(1)
    expect((await call('asha', 'post', `/adoption/animals/${id}/report`, { reason: 'other' })).status).toBe(422)
    await say('meena', id, 'wrong_animal')
    expect(await browse()).toEqual([])
    expect((await owned(id)).isHidden).toBe(true)
    expect((await shelterDoes(application, 'approve', agreement)).code).toBe('HIDDEN')
    const [one] = listingReportSchema.array().parse((await call('admin', 'get', '/admin/adoption/reports')).data)
    expect(one).toMatchObject({ listingId: id, isHidden: true, animal: 'Bruno' })
    expect(one!.reports.map(({ reason }) => reason)).toEqual(['money', 'money', 'wrong_animal'])
    expect(await alerts()).toMatchObject({ 'Reported animals': 1 })

    expect((await call('admin', 'post', `/admin/adoption/listings/${id}/reports`, { decision: 'keep', reason: 'We called them, all is well.' })).status).toBe(200)
    expect(await browse()).toHaveLength(1)
    expect((await call('admin', 'get', '/admin/adoption/reports')).data).toEqual([])
    expect((await shelterDoes(application, 'approve', agreement)).status).toBe(200)
  })
  it('can end with taking the listing away, also when someone is approved', async () => {
    const id = await listed()
    const application = await signed(id)
    await say('ravi', id)
    const gone = await call('admin', 'post', `/admin/adoption/listings/${id}/reports`, { decision: 'remove', reason: 'They asked for money.' })
    expect(adminListingSchema.parse(gone.data)).toMatchObject({ status: 'removed', removeReason: 'They asked for money.', openReports: 0 })
    expect(await mine('asha', application)).toMatchObject({ status: 'rejected', code: null })
    expect((await call('kind', 'put', `${at()}/listings/${id}`, bruno())).code).toBe('LISTING_ENDED')
    expect((await call('kind', 'post', `${at()}/listings/${id}/switch`, { to: 'open' })).status).toBe(409)
    expect(table('auditLog').map(({ action }) => action)).toContain('pet-care.adoption.report-remove')
  })
})

describe('an application', () => {
  it('needs an adult, by the settings of our team', async () => {
    const id = await listed()
    const year = Number(today().slice(0, 4))
    expect((await ask(id, 'asha', { birthDate: `${year - 17}${today().slice(4)}` })).fields).toHaveProperty('birthDate')
    expect((await ask(id, 'asha', { isAdult: false })).fields).toHaveProperty('isAdult')
    const settings = (await call('admin', 'get', '/admin/settings')).data
    await call('admin', 'put', '/admin/settings', { ...settings, adoption: { ...settings.adoption, minAge: 21 } })
    expect((await ask(id, 'asha', { birthDate: `${year - 20}-01-01` })).status).toBe(422)
    expect(table('petAdoptionApplication')).toEqual([])
    expect((await ask(id, 'asha', { birthDate: `${year - 22}-01-01` })).status).toBe(201)
  })
  it('asks a tenant for the permission of the landlord', async () => {
    const id = await listed()
    const { home } = answers('asha')
    expect((await ask(id, 'asha', { home: { ...home, landlordAllows: null } })).status).toBe(422)
    expect(applicationSchema.parse((await ask(id, 'asha', { home: { ...home, landlordAllows: false } })).data).home!.landlordAllows).toBe(false)
  })
  it('exists once for each customer and animal, also when it is sent twice', async () => {
    const id = await listed()
    const [first, again] = await Promise.all([ask(id, 'asha', {}, 'the-same-key'), ask(id, 'asha', {}, 'the-same-key')])
    expect(again.data.id).toBe(first.data.id)
    expect((await ask(id)).code).toBe('ALREADY_APPLIED')
    const both = await Promise.all([ask(id, 'ravi'), ask(id, 'ravi')])
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409])
    await customerDoes('asha', first.data.id, 'withdraw', {})
    expect((await ask(id)).status).toBe(201)
  })
  it('gives the shelter the phone after its first answer, and the address only for a meeting', async () => {
    const id = await applied(await listed())
    const phone = table('account').find((one) => one.name === 'asha')!.phone
    expect((await theirs(id)).applicant).toMatchObject({ fullName: 'asha Verma', phone: '', address: null, city: 'Indore' })
    expect((await mine('asha', id)).shelter.phone).toBe('')
    await shelterDoes(id, 'screen')
    expect((await theirs(id)).applicant).toMatchObject({ phone, address: null })
    await shelterDoes(id, 'meeting', visit())
    expect((await theirs(id)).applicant).toMatchObject({ phone, address })
    await shelterDoes(id, 'reject', { reason: 'Bruno needs a home with a garden, we are sorry.' })
    expect((await theirs(id)).applicant).toMatchObject({ phone: '', address: null })
    // Nothing private is readable in the tables.
    expect(JSON.stringify(table('petAdoptionApplication'))).not.toMatch(/Lake View|1990-05-01|miss one|Ring twice/)
  })
  it('is only for the applicant and that shelter', async () => {
    const id = await applied(await listed())
    expect((await call('ravi', 'get', `/adoption/applications/${id}`)).status).toBe(404)
    expect((await customerDoes('ravi', id, 'withdraw')).status).toBe(404)
    expect((await call('rival', 'get', `${at(other)}/applications/${id}`)).status).toBe(404)
    expect((await call('rival', 'post', `${at(other)}/applications/${id}/screen`)).status).toBe(404)
    const [seen] = adminApplicationSchema.array().parse((await call('admin', 'get', '/admin/adoption/applications')).data)
    expect(JSON.stringify(seen)).not.toMatch(/Lake View|miss one|Two dogs/)
  })
  it('has questions and answers, at most 20', async () => {
    const id = await applied(await listed())
    expect((await shelterDoes(id, 'questions', { question: 'Who walks him?' })).code).toBe('INVALID_TRANSITION')
    await shelterDoes(id, 'screen')
    for (let i = 0; i < 20; i++) expect((await shelterDoes(id, 'questions', { question: `Question ${i}?` })).status).toBe(200)
    expect((await shelterDoes(id, 'questions', { question: 'One more?' })).code).toBe('TOO_MANY_QUESTIONS')
    expect((await going('asha'))[0]).toMatchObject({ ask: 'The shelter asks you something', isCurrent: true })
    const [first] = (await mine('asha', id)).questions
    expect((await customerDoes('asha', id, `questions/${first!.id}`, { answer: 'My mother, twice a day.' })).status).toBe(200)
    expect((await customerDoes('asha', id, `questions/${crypto.randomUUID()}`, { answer: 'x' })).status).toBe(404)
    expect((await theirs(id)).questions[0]!.answer).toBe('My mother, twice a day.')
  })
  it('gets a meeting, and the applicant can ask for another time', async () => {
    const id = await met(await listed())
    expect((await mine('asha', id)).meeting).toMatchObject({ kind: 'visit', answer: 'waiting', note: 'Ring twice' })
    expect((await customerDoes('asha', id, 'meeting', { answer: 'other_time' })).fields).toHaveProperty('wish')
    await customerDoes('asha', id, 'meeting', { answer: 'other_time', wish: 'Any evening' })
    expect((await work())[0]).toMatchObject({ label: 'Asks for another time', isToday: true })
    expect((await shelterDoes(id, 'meeting', { ...visit(), at: plusMinutes(new Date(), -5).toISOString() })).fields).toHaveProperty('at')
    await shelterDoes(id, 'meeting', visit())
    expect((await theirs(id)).meeting).toMatchObject({ answer: 'waiting', wish: '' })
    await customerDoes('asha', id, 'meeting', { answer: 'confirmed' })
    pass(2)
    expect((await work())[0]!.isToday).toBe(true)
  })
  it('is rejected only from screening and meeting, with a reason', async () => {
    const id = await applied(await listed())
    const reason = { reason: 'Bruno needs more company during the day.' }
    expect((await shelterDoes(id, 'reject', reason)).code).toBe('INVALID_TRANSITION')
    await shelterDoes(id, 'screen')
    expect((await shelterDoes(id, 'reject', { reason: 'no' })).status).toBe(422)
    expect((await shelterDoes(id, 'reject', reason)).data).toMatchObject({ status: 'rejected', endReason: reason.reason })
    expect((await shelterDoes(id, 'meeting', visit())).status).toBe(409)
  })
  it('that waits too long tells our team and is never refused by itself', async () => {
    const id = await applied(await listed())
    expect((await work())[0]).toMatchObject({ needsAnswer: true, label: 'New application' })
    pass(4)
    await keepTimeLimits()
    expect(await mine('asha', id)).toMatchObject({ status: 'submitted', isAnswerLate: true })
    expect(await alerts()).toMatchObject({ 'Adoptions that wait too long': 1 })
  })
})

describe('the approval', () => {
  it('is for one applicant at a time, also at the same moment', async () => {
    const listing = await listed()
    const [asha, ravi] = [await met(listing), await met(listing, 'ravi')]
    const both = await Promise.all([shelterDoes(asha, 'approve', agreement), shelterDoes(ravi, 'approve', agreement)])
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409])
    const all = [{ who: 'asha', id: asha }, { who: 'ravi', id: ravi }]
    const [winner, waiting] = both[0]!.status === 200 ? [all[0]!, all[1]!] : [all[1]!, all[0]!]
    expect([(await mine(winner.who, winner.id)).status, (await mine(waiting.who, waiting.id)).status]).toEqual(['approved', 'meeting'])
    expect((await browse('', 'meena'))[0]).toMatchObject({ isReserved: true, canApply: false })
    expect((await call('kind', 'post', `${at()}/listings/${listing}/switch`, { to: 'closed' })).code).toBe('APPROVED')
    await customerDoes(winner.who, winner.id, 'withdraw', { reason: 'We move to another city' })
    expect((await shelterDoes(waiting.id, 'approve', agreement)).status).toBe(200)
  })
  it('stores the exact text, and is signed with the full name', async () => {
    const id = await met(await listed())
    await shelterDoes(id, 'approve', agreement)
    const before = await mine('asha', id)
    expect(before).toMatchObject({ status: 'approved', code: null })
    for (const words of [agreement.agreement, 'goes back to Kind Paws first', 'never sold', 'Nobody pays or asks for money', 'may visit Bruno', 'a vet when Bruno is ill']) expect(before.agreement!.text).toContain(words)
    expect((await shelterDoes(id, 'hand-over', { code: '0000' })).code).toBe('NOT_SIGNED')
    expect((await customerDoes('asha', id, 'sign', { name: 'Someone Else', isAgreed: true })).fields).toHaveProperty('name')
    expect((await customerDoes('asha', id, 'sign', { name: 'asha Verma', isAgreed: false })).fields).toHaveProperty('isAgreed')
    await customerDoes('asha', id, 'sign', { name: ' Asha  verma ', isAgreed: true })
    const after = await mine('asha', id)
    expect(after.agreement).toMatchObject({ text: before.agreement!.text, signedName: 'Asha  verma', signedAt: expect.any(String) })
    expect(after.code).toMatch(/^\d{4}$/)
    expect((await theirs(id)).code).toBeNull()
  })
  it('ends by itself when nobody signs, and the animal is free again', async () => {
    const listing = await listed()
    const id = await met(listing)
    await shelterDoes(id, 'approve', agreement)
    pass(6.9)
    await keepTimeLimits()
    expect((await mine('asha', id)).status).toBe('approved')
    pass(0.2)
    expect((await customerDoes('asha', id, 'sign', { name: 'asha Verma', isAgreed: true })).code).toBe('TOO_LATE')
    await keepTimeLimits()
    expect(await mine('asha', id)).toMatchObject({ status: 'withdrawn', endReason: 'The agreement was not signed in time.' })
    expect((await browse())[0]).toMatchObject({ isReserved: false, canApply: true })
  })
  it('gets its time to sign again after our team has looked at reports', async () => {
    const listing = await listed()
    const id = await met(listing)
    await shelterDoes(id, 'approve', agreement)
    for (const who of ['ravi', 'meena', 'john']) await call(who, 'post', `/adoption/animals/${listing}/report`, { reason: 'money' })
    expect((await customerDoes('asha', id, 'sign', { name: 'asha Verma', isAgreed: true })).code).toBe('HIDDEN')
    pass(8)
    await keepTimeLimits()
    expect((await mine('asha', id)).status).toBe('approved')
    await call('admin', 'post', `/admin/adoption/listings/${listing}/reports`, { decision: 'keep', reason: 'All is well there.' })
    await keepTimeLimits()
    expect((await customerDoes('asha', id, 'sign', { name: 'asha Verma', isAgreed: true })).status).toBe(200)
  })
  it('that was signed waits for the handover, and our team can end it', async () => {
    const id = await signed(await listed())
    pass(8)
    await keepTimeLimits()
    expect((await mine('asha', id)).status).toBe('approved')
    expect(await alerts()).toMatchObject({ 'Adoptions that wait too long': 1 })
    expect(adminApplicationSchema.parse((await call('admin', 'post', `/admin/adoption/applications/${id}/end`, { reason: 'Nobody could be reached.' })).data).status).toBe('withdrawn')
    expect((await browse())[0]!.canApply).toBe(true)
  })
})

describe('the handover', () => {
  it('needs the code, and gives a new one after five wrong tries', async () => {
    const id = await signed(await listed())
    const { code } = await mine('asha', id)
    const wrong = code === '1111' ? '2222' : '1111'
    for (let i = 0; i < 4; i++) expect((await shelterDoes(id, 'hand-over', { code: wrong })).fields.code).toContain('wrong')
    expect(table('petAdoptionApplication')[0]!.codeAttempts).toBe(4)
    expect((await shelterDoes(id, 'hand-over', { code: wrong })).fields.code).toContain('new one')
    expect(table('petAdoptionApplication')[0]!.codeAttempts).toBe(0)
    expect((await shelterDoes(id, 'hand-over', { code: (await mine('asha', id)).code })).status).toBe(200)
  })
  it('closes the other applications with a kind message and takes the animal out of the search', async () => {
    const listing = await listed()
    const [ravi, meena] = [await met(listing, 'ravi'), await applied(listing, 'meena')]
    const asha = await adopted(listing)
    expect(await mine('asha', asha)).toMatchObject({ status: 'adopted', code: null })
    for (const [who, id] of [['ravi', ravi], ['meena', meena]] as const) {
      expect(await mine(who, id)).toMatchObject({ status: 'rejected', endReason: expect.stringMatching(/found a home.*Thank you/) })
    }
    expect(await browse()).toEqual([])
    expect((await owned(listing)).status).toBe('adopted')
    expect((await ask(listing, 'john')).status).toBe(404)
    expect((await mine('asha', asha)).events.map(({ actor, from, to }) => `${actor}: ${from} > ${to}`)).toEqual([
      'customer:  > submitted', 'partner: submitted > screening', 'partner: screening > meeting', 'partner: meeting > approved', 'partner: approved > adopted',
    ])
  })
  it('makes the profile of the new pet with its history', async () => {
    const { petId } = await mine('asha', await adopted(await listed()))
    const [pet] = petSchema.array().parse((await call('asha', 'get', '/pets')).data)
    expect(pet).toMatchObject({ id: petId, name: 'Bruno', species: 'dog', breed: 'Indie', sex: 'male', birthDate: '2024-03-01', size: 'medium', temperament: 'friendly', behaviourNote: 'Afraid of fireworks', photo, nextVaccination: { name: 'Rabies' } })
    const health = healthRecordSchema.array().parse((await call('asha', 'get', `/pets/${petId}/health`)).data)
    expect(health.map(({ kind, title, note, writtenBy }) => [kind, title, note, writtenBy]).sort()).toEqual([
      ['medicine', 'Known illnesses', 'Limps a little on cold days', 'Kind Paws'], ['vaccination', 'Rabies', '', 'Kind Paws'],
    ])
  })
  it('takes over the coat that the shelter wrote', async () => {
    const coatOf = async (change: object) => {
      const { petId } = await mine('asha', await adopted(await listed(change)))
      return petSchema.array().parse((await call('asha', 'get', '/pets')).data).find(({ id }) => id === petId)!.coat
    }
    expect(await coatOf({ coat: 'long' })).toBe('long')
  })
  it('changes nothing when the adopter has too many pets', async () => {
    const listing = await listed()
    const other = await met(listing, 'ravi')
    const id = await signed(listing)
    for (let i = 0; i < 30; i++) await db.petProfile.create({ data: { ownerId: ids.asha!, name: `Pet ${i}`, species: 'cat', size: 'small', temperament: 'calm' } })
    expect((await shelterDoes(id, 'hand-over', { code: (await mine('asha', id)).code })).code).toBe('TOO_MANY_PETS')
    expect([(await mine('asha', id)).status, (await mine('ravi', other)).status, table('petProfile').length]).toEqual(['approved', 'meeting', 30])
  })
  it('happens once when it is sent twice', async () => {
    const id = await signed(await listed())
    const { code } = await mine('asha', id)
    const both = await Promise.all([shelterDoes(id, 'hand-over', { code }), shelterDoes(id, 'hand-over', { code })])
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409])
    expect([table('petProfile').length, table('petAdoptionFollowUp').length]).toEqual([1, 2])
  })
})

describe('after the handover', () => {
  it('asks for photos after 1 and 3 months, and the shelter answers', async () => {
    const id = await adopted(await listed())
    const day = today()
    const { followUps } = await mine('asha', id)
    expect(followUps.map(({ months, dueOn, isDue }) => [months, dueOn, isDue])).toEqual([[1, addMonths(day, 1), false], [3, addMonths(day, 3), false]])
    const first = `follow-ups/${followUps[0]!.id}`
    const words = { photos: [photo], note: 'He sleeps on the sofa.' }
    expect((await customerDoes('asha', id, first, words)).code).toBe('NOT_DUE')
    expect(await work()).toEqual([])
    vi.setSystemTime(momentOf(addMonths(day, 1), '10:00'))
    expect((await going('asha'))[0]).toMatchObject({ ask: 'Send photos of Bruno', isCurrent: true })
    pass(14)
    expect((await work())[0]).toMatchObject({ label: 'Follow-up is late', tone: 'danger' })
    expect((await shelterDoes(id, first, { answer: 'Lovely!' })).code).toBe('NOT_SENT')
    expect((await customerDoes('asha', id, first, words)).status).toBe(200)
    expect((await customerDoes('asha', id, first, words)).code).toBe('ALREADY_SENT')
    expect((await work())[0]).toMatchObject({ label: 'Photos came in' })
    await shelterDoes(id, first, { answer: 'Lovely!' })
    expect((await mine('asha', id)).followUps[0]).toMatchObject({ note: words.note, answer: 'Lovely!', isDue: false })
    expect(await work()).toEqual([])
  })
  it('sends an animal back to the shelter first when it does not work out', async () => {
    const listing = await listed()
    const id = await adopted(listing)
    const { petId } = await mine('asha', id)
    expect((await shelterDoes(id, 'returned')).code).toBe('NO_RETURN')
    expect((await customerDoes('asha', id, 'return', { reason: 'My son is allergic.' })).status).toBe(200)
    expect((await work())[0]).toMatchObject({ label: 'Wants to give it back', needsAnswer: true })
    pass(3)
    expect(await alerts()).toMatchObject({ 'Adoptions that wait too long': 1 })
    await shelterDoes(id, 'return-day', { day: momentOf(addDays(today(), 1), '10:00').toISOString(), note: 'Bring his blanket' })
    expect((await mine('asha', id)).comeback).toMatchObject({ reason: 'My son is allergic.', note: 'Bring his blanket', returnedAt: null })
    // The profile stays until the shelter has the animal.
    expect((await call('asha', 'get', `/pets/${petId}`)).status).toBe(200)
    expect((await shelterDoes(id, 'returned', { note: 'Healthy' })).status).toBe(200)
    expect((await call('asha', 'get', `/pets/${petId}`)).status).toBe(404)
    const back = await owned(listing)
    expect(back).toMatchObject({ status: 'draft', hasApproved: false, next: { state: 'draft', animal: { name: 'Bruno' } } })
    expect(back.events.map(({ to }) => to)).toEqual(['review', 'reviewed', 'adopted', 'return_asked', 'returned'])
    expect(await browse()).toEqual([])
    expect(await reviews()).toEqual([])
    // It looks for a home again, after a new review.
    await call('kind', 'put', `${at()}/listings/${listing}`, bruno({ goodWithChildren: 'unknown' }))
    await decide(listing)
    expect((await browse())[0]).toMatchObject({ canApply: true, animal: { goodWithChildren: 'unknown' } })
    expect((await adopted(listing, 'ravi'))).toBeTruthy()
  })
  it('lets the adopter keep it after all', async () => {
    const id = await adopted(await listed())
    await customerDoes('asha', id, 'return', { reason: 'He barks all night.' })
    await customerDoes('asha', id, 'stay')
    expect((await mine('asha', id)).comeback).toBeNull()
    expect((await shelterDoes(id, 'returned')).code).toBe('NO_RETURN')
  })
})

describe('a shelter that is stopped', () => {
  const stop = (change: object) => db.petProvider.update({ where: { id: shelter }, data: change })
  it.each([{ pausedAt: new Date() }, { isActive: false, approvalStatus: 'pending' }, { works: ['walking'] }])('gives no animal away with %o', async (change) => {
    const listing = await listed()
    const [fresh, checked, planned] = [await applied(listing), await applied(listing, 'ravi'), await met(listing, 'meena')]
    await shelterDoes(checked, 'screen')
    await stop(change)
    expect((await shelterDoes(fresh, 'screen')).code).toBe('NOT_APPROVED')
    expect((await shelterDoes(checked, 'meeting', visit())).code).toBe('NOT_APPROVED')
    expect((await shelterDoes(planned, 'approve', agreement)).code).toBe('NOT_APPROVED')
    expect((await shelterDoes(planned, 'reject', { reason: 'We cannot go on now' })).status).toBe(200)
  })
  it('hands nothing over, and a try is not counted', async () => {
    const id = await signed(await listed())
    await stop({ pausedAt: new Date() })
    expect((await shelterDoes(id, 'hand-over', { code: '0000' })).code).toBe('NOT_APPROVED')
    expect(table('petAdoptionApplication')[0]!.codeAttempts).toBe(0)
    await stop({ pausedAt: null })
    expect((await shelterDoes(id, 'hand-over', { code: (await mine('asha', id)).code })).status).toBe(200)
  })
  it('still takes an animal back', async () => {
    const id = await adopted(await listed())
    await stop({ pausedAt: new Date() })
    expect((await customerDoes('asha', id, 'return', { reason: 'We move to another country' })).status).toBe(200)
    expect((await shelterDoes(id, 'return-day', { day: plusMinutes(new Date(), 60).toISOString(), note: '' })).status).toBe(200)
    expect((await shelterDoes(id, 'returned', { note: 'Healthy' })).status).toBe(200)
  })
})

describe('an application that ended', () => {
  const secret = (id: string) => theirs(id).then(({ home, why, photos, questions }) => ({ home, why, photos, answers: questions.map(({ answer }) => answer) }))
  it.each(['withdraw', 'reject'])('hides from the shelter what the applicant wrote: %s', async (how) => {
    const id = await met(await listed())
    await shelterDoes(id, 'questions', { question: 'Who walks the dog?' })
    const { questions } = await mine('asha', id)
    await customerDoes('asha', id, `questions/${questions[0]!.id}`, { answer: 'My son in the morning' })
    expect(await secret(id)).toMatchObject({ home: { type: 'flat' }, why: 'We always had dogs and miss one.', answers: ['My son in the morning'] })
    await (how === 'withdraw' ? customerDoes('asha', id, 'withdraw', { reason: 'We found another dog' }) : shelterDoes(id, 'reject', { reason: 'Too far away' }))
    expect(await secret(id)).toEqual({ home: null, why: '', photos: [], answers: [''] })
    expect(await mine('asha', id)).toMatchObject({ home: { type: 'flat' }, why: 'We always had dogs and miss one.', questions: [{ answer: 'My son in the morning' }] })
  })
  it('takes the cards of all others off the phones, once it is saved', async () => {
    const listing = await listed()
    const [first, second] = [await applied(listing), await applied(listing, 'ravi')]
    const statuses: unknown[] = []
    vi.mocked(pushClosed).mockClear()
    vi.mocked(pushClosed).mockImplementation(async (id) => void statuses.push([id, table('petAdoptionApplication').find((row) => row.id === id)!.status]))
    expect((await call('kind', 'post', `${at()}/listings/${listing}/switch`, { to: 'closed' })).status).toBe(200)
    expect(statuses.sort()).toEqual([[first, 'rejected'], [second, 'rejected']].sort())
    vi.mocked(pushClosed).mockImplementation(async () => undefined)
  })
})

describe('messages to the phone of the applicant', () => {
  it('tell each step, and the others kindly that it is over', async () => {
    const listing = await listed()
    const [other, id] = [await applied(listing, 'ravi'), await adopted(listing)]
    await vi.waitFor(() => expect(told(other)).toEqual(['Your application has ended']))
    expect(told(id)).toEqual(['The shelter is looking at your application', 'The shelter wants to meet you', 'Your application is approved', 'Welcome home'])
  })
  it('tell when nobody signed in time, and nothing when it was signed', async () => {
    const [late, inTime] = [await met(await listed()), await signed(await listed({ name: 'Moti', story: 'A second dog with another story.' }), 'ravi')]
    await shelterDoes(late, 'approve', agreement)
    pass(30)
    await keepTimeLimits()
    expect(told(late).at(-1)).toBe('Your application has ended')
    expect(told(inTime).at(-1)).toBe('Your application is approved')
  })
})
