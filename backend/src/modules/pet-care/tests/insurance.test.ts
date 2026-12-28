import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { alertSchema, goingSchema, partnerItemSchema } from '@contracts/pet-care/features'
import {
  adminCoverSchema, adminReferralSchema, consentTextFor, coverPageSchema, coverSchema, insurerSchema, leadNumber, partnerLeadSchema, referralPreviewSchema, referralSchema,
} from '@contracts/pet-care/insurance'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { pushRequest } from '@/core/notifications/push'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, dateOf, momentOf, plusMinutes, today } from '../days'
import { features } from '../features'
import { petCareRoutes } from '../pet-care.routes'
import { keepTimeLimits } from '../time-limits'
import { told } from './told'

/** Pet insurance through the real routes, from the text of a partner to the deleted lead, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: vi.fn(async () => undefined), pushClosed: async () => undefined }))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

async function call(who: string, method: 'get' | 'post' | 'put', at: string, body: object = {}) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, fields: Object.keys(answer.body.fieldErrors ?? {}), text: JSON.stringify(answer.body) }
}

const cover = {
  covered: 'Accidents and illness at a clinic.', notCovered: 'Illness from before the start.', waitingPeriods: '30 days for illness.', species: ['dog', 'cat'],
  supportPhone: '1800 000 0001', claimsPhone: '', claimsEmail: 'claims@example.com', website: 'https://example.com', regulatorText: 'Read the policy terms carefully before you buy.',
}
let insurer: string, dog: string, rival: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.mocked(pushRequest).mockClear()
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = plusMinutes(new Date(), 9_999_999)
  const ids: Record<string, string> = {}
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['safe', 'partner'], ['rival', 'partner'], ['vet', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: `90000000${Object.keys(ids).length + 10}`, role, isActive: true, name: `Name of ${token}` } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })
  const add = async (owner: string, name: string, works = ['insurance']) =>
    (await db.petProvider.create({
      data: {
        ownerId: ids[owner]!, works, name, species: ['dog', 'cat'], state: 'MP', pincode: '452001', addressLine: '12 MG Road', city: 'Indore', latitude: 22.72, longitude: 75.86,
        commissionBps: 0, registrationNumber: 'IN-1', registrationUntil: dateOf(addDays(today(), 400)), phone: '9000000001', ownerName: 'Meera', approvalStatus: 'approved', isActive: true,
      },
    })).id
  insurer = await add('safe', 'Safe Paws')
  rival = await add('rival', 'Another Cover')
  await add('vet', 'Happy Vet', ['grooming'])
  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', breed: 'Labrador', sex: 'male', birthDate: '2022-05-01', size: 'large', temperament: 'playful', microchip: '123456789012345' })).data.id
  await call('asha', 'post', `/pets/${dog}/health`, { kind: 'allergy', title: 'Chicken', note: 'Secret rash' })
})
afterEach(() => void vi.useRealTimers())

const own = (who = 'safe', id = insurer) => ({
  get: (at: string) => call(who, 'get', `/partner/providers/${id}${at}`),
  post: (at: string, body?: object) => call(who, 'post', `/partner/providers/${id}${at}`, body),
  put: (at: string, body?: object) => call(who, 'put', `/partner/providers/${id}${at}`, body),
})
const nameOf = (id: string) => table('petProvider').find((row) => row.id === id)!.name as string
const decide = (sentAt: string, answer: object = { decision: 'approve' }, id = insurer) => call('admin', 'post', `/admin/insurance-pages/${id}/decision`, { name: nameOf(id), ...answer, sentAt })
const publish = async (who = 'safe', id = insurer, text: object = cover) => {
  const { sentAt } = coverPageSchema.parse((await own(who, id).put('/insurance-page', text)).data)
  expect((await decide(sentAt, undefined, id)).status).toBe(200)
}
const partners = async () => insurerSchema.array().parse((await call('asha', 'get', '/insurance-partners')).data)
const preview = async (who = 'asha', petId = dog) => referralPreviewSchema.parse((await call(who, 'get', `/insurance-partners/${insurer}/preview?petId=${petId}`)).data)
const agree = async (change: object = {}) => {
  const { shared, consentText } = await preview()
  return call('asha', 'post', '/insurance-referrals', { providerId: insurer, petId: dog, isAgreed: true, shared, consentText, ...change })
}
const sent = async () => referralSchema.parse((await agree()).data).id
const lead = async (id: string) => partnerLeadSchema.parse((await own().get(`/insurance-leads/${id}`)).data)
const status = (id: string, to: string) => own().post(`/insurance-leads/${id}/status`, { status: to })
const mine = async (id: string) => referralSchema.parse((await call('asha', 'get', `/insurance-referrals/${id}`)).data)
const accepting = (isAccepting: boolean) => own().put('/accepting', { isAccepting })

describe('the text of a partner', () => {
  it('is shown only after our team has approved it', async () => {
    expect((await own().get('/insurance-page')).data).toBeNull()
    const { sentAt, status: state } = coverPageSchema.parse((await own().put('/insurance-page', cover)).data)
    expect(state).toBe('waiting')
    expect(await partners()).toEqual([])
    expect((await call('asha', 'get', `/insurance-partners/${insurer}`)).status).toBe(404)
    expect(adminCoverSchema.array().parse((await call('admin', 'get', '/admin/insurance-pages')).data)).toMatchObject([{ status: 'waiting', approved: null, isShown: false }])
    expect(adminCoverSchema.parse((await decide(sentAt)).data)).toMatchObject({ status: 'approved', isShown: true })
    expect(await partners()).toMatchObject([{ id: insurer, isAvailable: true, licence: { number: 'IN-1' }, cover: { supportPhone: '18000000001' } }])
    expect(table('auditLog')).toMatchObject([{ action: 'pet-care.insurance.approve' }])
  })

  it('keeps the approved text public while a change waits or is refused', async () => {
    await publish()
    const { sentAt } = (await own().put('/insurance-page', { ...cover, covered: 'Everything, the best cover of all.' })).data
    expect((await partners())[0]!.cover.covered).toBe(cover.covered)
    expect((await decide(sentAt, { decision: 'reject', reason: '' })).status).toBe(422)
    expect((await decide(sentAt, { decision: 'reject', reason: 'Do not say that it is the best.' })).status).toBe(200)
    expect(coverPageSchema.parse((await own().get('/insurance-page')).data)).toMatchObject({
      status: 'refused', refusalReason: 'Do not say that it is the best.', latest: { covered: 'Everything, the best cover of all.' }, approved: { covered: cover.covered },
    })
    expect((await partners())[0]!.cover.covered).toBe(cover.covered)
    expect((await decide(sentAt)).code).toBe('CHANGED')
  })

  it('cannot be approved unread when the partner has sent a newer one', async () => {
    const { sentAt } = (await own().put('/insurance-page', cover)).data
    vi.setSystemTime(plusMinutes(new Date(), 1))
    await own().put('/insurance-page', { ...cover, covered: 'Something else entirely.' })
    expect((await decide(sentAt)).code).toBe('CHANGED')
    expect(await partners()).toEqual([])
  })

  it('shows only what our team has read: not the words and the picture of the business', async () => {
    await db.petProvider.update({ where: { id: insurer }, data: { about: 'The best and cheapest cover', image: '/files/public/pet-care/pets/ad.jpg' } })
    await publish()
    for (const at of ['/insurance-partners', `/insurance-partners/${insurer}`]) {
      const { text } = await call('asha', 'get', at)
      expect(text).not.toContain('cheapest')
      expect(text).not.toContain('ad.jpg')
    }
  })

  it('needs a new review for a new name, and customers read the old one until then', async () => {
    await publish()
    const id = await sent()
    await db.petProvider.update({ where: { id: insurer }, data: { name: 'Government Pet Insurance' } })
    expect((await partners())[0]!.name).toBe('Safe Paws')
    expect((await preview()).consentText).toBe(consentTextFor('Safe Paws'))
    expect((await mine(id)).partner.name).toBe('Safe Paws')
    expect((await call('asha', 'get', '/going')).text).not.toContain('Government')
    const [page] = adminCoverSchema.array().parse((await call('admin', 'get', '/admin/insurance-pages')).data)
    expect(page).toMatchObject({ status: 'waiting', approvedName: 'Safe Paws', provider: { name: 'Government Pet Insurance' }, isShown: true })
    const alerts = z.object({ alerts: z.array(alertSchema) }).parse((await call('admin', 'get', '/admin/summary')).data).alerts
    expect(alerts.find(({ title }) => title === 'Insurance texts')!.value).toBe(1)
    // The admin read another name than the one it has now.
    expect((await decide(page!.sentAt, { decision: 'approve', name: 'Paws and Co' })).code).toBe('CHANGED')
    expect((await decide(page!.sentAt, { decision: 'reject', reason: 'This is not your name.' })).status).toBe(200)
    expect((await partners())[0]!.name).toBe('Safe Paws')
    await publish()
    expect((await partners())[0]!.name).toBe('Government Pet Insurance')
  })

  it('checks the form, and is only for an insurance company', async () => {
    expect((await own().put('/insurance-page', { ...cover, claimsEmail: '', website: 'http://example.com', supportPhone: '12' })).fields.sort()).toEqual(['claimsPhone', 'supportPhone', 'website'])
    const wrong = coverSchema.safeParse({ ...cover, claimsEmail: 'claims', claimsPhone: '12', website: 'example.com' }).error!.issues.map(({ message }) => message)
    expect(wrong).toEqual(['Enter a phone number with 8 to 13 digits.', 'Enter an email address.', 'Enter an address that starts with https://'])
    expect((await own().put('/insurance-page', { ...cover, claimsEmail: '' })).fields).toEqual(['claimsPhone'])
    const vet = table('petProvider').find(({ name }) => name === 'Happy Vet')!.id as string
    expect((await own('vet', vet).put('/insurance-page', cover)).code).toBe('NOT_AN_INSURER')
    expect((await own('rival', insurer).put('/insurance-page', cover)).status).toBe(404)
    expect((await call('asha', 'get', '/admin/insurance-pages')).status).toBe(401)
  })

  it('lists partners by name and never with a price', async () => {
    await publish()
    await publish('rival', rival)
    expect((await partners()).map(({ name }) => name)).toEqual(['Another Cover', 'Safe Paws'])
    // PRD: no payment screen exists in this feature, and no premium is stored.
    expect(Object.keys(coverSchema.shape).concat(Object.keys(insurerSchema.shape), Object.keys(referralSchema.shape)).filter((key) => /price|paise|premium|rating|total/i.test(key))).toEqual([])
    expect(features.find(({ id }) => id === 'insurance')!.order).toBeUndefined()
  })
})

describe('an expired licence', () => {
  it('stops the partner on its last day, not before', async () => {
    await publish()
    vi.setSystemTime(momentOf(addDays(today(), 400), '23:00'))
    expect(await partners()).toHaveLength(1)
    vi.setSystemTime(plusMinutes(new Date(), 2 * 60))
    expect(await partners()).toEqual([])
  })

  it('hides the partner and stops new leads', async () => {
    await publish()
    const id = await sent()
    vi.setSystemTime(momentOf(addDays(today(), 401), '10:00'))
    expect(await partners()).toEqual([])
    expect((await call('asha', 'get', `/insurance-partners/${insurer}`)).status).toBe(404)
    const shared = (await mine(id)).shared
    await call('asha', 'post', `/insurance-referrals/${id}/withdraw`)
    expect((await call('asha', 'post', '/insurance-referrals', { providerId: insurer, petId: dog, isAgreed: true, shared, consentText: consentTextFor('Safe Paws') })).status).toBe(404)
    // The contact for a claim stays with the owner.
    expect((await mine(id)).partner).toMatchObject({ claimsEmail: 'claims@example.com', supportPhone: '18000000001' })
  })
})

describe('sending the details', () => {
  beforeEach(() => publish())

  it('shows exactly what is shared, and never a health record', async () => {
    const before = await preview()
    expect(before).toEqual({
      shared: { petName: 'Bruno', species: 'dog', breed: 'Labrador', birthDate: '2022-05-01', sex: 'male', ownerName: 'Name of asha', ownerPhone: '9000000010' },
      consentText: consentTextFor('Safe Paws'), isAvailable: true, isCovered: true, openReferralId: null,
    })
    expect(before.consentText).toContain('Safe Paws')
    const id = await sent()
    expect((await lead(id)).shared).toEqual(before.shared)
    const seen = await own().get(`/insurance-leads/${id}`)
    for (const secret of ['Secret rash', 'Chicken', '123456789012345', 'customerId']) expect(seen.text).not.toContain(secret)
    expect(vi.mocked(pushRequest)).toHaveBeenCalledTimes(1)
  })

  it('stores nothing without consent', async () => {
    for (const isAgreed of [false, undefined]) expect((await agree({ isAgreed })).fields).toEqual(['isAgreed'])
    expect(table('petInsuranceReferral')).toEqual([])
    const id = await sent()
    expect(table('petInsuranceReferral')).toMatchObject([{ id, consentText: consentTextFor('Safe Paws'), consentVersion: 1, consentAt: expect.any(Date) }])
  })

  it('refuses when the details or the words are not those the owner saw', async () => {
    const { shared, consentText } = await preview()
    await call('asha', 'put', `/pets/${dog}`, { name: 'Bruno II', species: 'dog', size: 'large', temperament: 'playful' })
    const body = { providerId: insurer, petId: dog, isAgreed: true, shared, consentText }
    expect((await call('asha', 'post', '/insurance-referrals', body)).code).toBe('DETAILS_CHANGED')
    expect((await agree({ consentText: 'I agree to everything.' })).code).toBe('DETAILS_CHANGED')
    expect(table('petInsuranceReferral')).toEqual([])
  })

  it('keeps one open lead for a pet and partner, also with two taps at once', async () => {
    const [first, second] = await Promise.all([agree(), agree()])
    expect(first.data.id).toBe(second.data.id)
    expect(table('petInsuranceReferral')).toHaveLength(1)
    expect(vi.mocked(pushRequest)).toHaveBeenCalledTimes(1)
    expect((await preview()).openReferralId).toBe(first.data.id)
    await status(first.data.id, 'received')
    await status(first.data.id, 'closed')
    expect((await preview()).openReferralId).toBeNull()
    expect(await sent()).not.toBe(first.data.id)
  })

  it('shows the contact and stores no lead when the partner is not available', async () => {
    const { shared, consentText } = await preview()
    const body = { providerId: insurer, petId: dog, isAgreed: true, shared, consentText }
    await accepting(false)
    expect(await partners()).toMatchObject([{ isAvailable: false, cover: { supportPhone: '18000000001' } }])
    expect((await call('asha', 'post', '/insurance-referrals', body)).code).toBe('NOT_AVAILABLE')
    await accepting(true)
    await call('admin', 'put', `/admin/providers/${insurer}/pause`, { reason: 'A complaint' })
    expect(await partners()).toEqual([])
    expect(insurerSchema.parse((await call('asha', 'get', `/insurance-partners/${insurer}`)).data)).toMatchObject({ isAvailable: false, cover: { supportPhone: '18000000001' } })
    expect((await call('asha', 'post', '/insurance-referrals', body)).code).toBe('NOT_AVAILABLE')
    expect(table('petInsuranceReferral')).toEqual([])
  })

  it('refuses an animal that is not insured, and the pet of someone else', async () => {
    const bird = (await call('asha', 'post', '/pets', { name: 'Kiwi', species: 'bird', size: 'small', temperament: 'calm' })).data.id
    const { shared, consentText, isCovered } = await preview('asha', bird)
    expect(isCovered).toBe(false)
    expect((await agree({ petId: bird, shared, consentText })).fields).toEqual(['petId'])
    expect((await call('ravi', 'get', `/insurance-partners/${insurer}/preview?petId=${dog}`)).status).toBe(404)
    expect((await call('ravi', 'post', '/insurance-referrals', { providerId: insurer, petId: dog, isAgreed: true, shared, consentText })).status).toBe(404)
  })
})

describe('working on a lead', () => {
  beforeEach(() => publish())

  it('rings at the partner without personal data, and the answer there marks it as received', async () => {
    const id = await sent()
    const { to, request: ring } = (await vi.mocked(pushRequest).mock.calls[0]![0]())!
    expect(to).toEqual([table('petProvider').find((row) => row.id === insurer)!.ownerId])
    for (const secret of ['Bruno', 'Name of asha', '9000000010']) expect(JSON.stringify(ring)).not.toContain(secret)
    expect((await call('safe', 'post', ring.accept!.path.replace('/pet-care', ''), ring.accept!.body)).data).toMatchObject({ id, status: 'received' })
    // Nothing rings any more once it is answered.
    expect(await vi.mocked(pushRequest).mock.calls[0]![0]()).toBeNull()
  })

  it('goes from sent to closed, step by step', async () => {
    const id = await sent()
    expect((await status(id, 'contacted')).code).toBe('INVALID_TRANSITION')
    for (const to of ['received', 'received', 'contacted', 'closed']) expect((await status(id, to)).data.status).toBe(to)
    expect((await status(id, 'received')).code).toBe('INVALID_TRANSITION')
    expect((await status(id, 'withdrawn')).status).toBe(422)
    expect((await mine(id)).status).toBe('closed')
  })

  it('belongs to one customer and one partner', async () => {
    const id = await sent()
    expect((await call('ravi', 'get', `/insurance-referrals/${id}`)).status).toBe(404)
    expect((await call('ravi', 'post', `/insurance-referrals/${id}/withdraw`)).status).toBe(404)
    expect((await own('rival', rival).get(`/insurance-leads/${id}`)).status).toBe(404)
    expect((await own('rival', rival).post(`/insurance-leads/${id}/status`, { status: 'received' })).status).toBe(404)
    expect((await own('rival', rival).post(`/insurance-leads/${id}/deleted`)).status).toBe(404)
    expect((await own('rival', rival).get('/insurance-leads')).data).toEqual([])
  })

  it('is wiped when the owner withdraws, and the partner confirms the deletion', async () => {
    const id = await sent()
    await status(id, 'received')
    expect((await own().post(`/insurance-leads/${id}/deleted`)).code).toBe('NOT_WITHDRAWN')
    expect(referralSchema.parse((await call('asha', 'post', `/insurance-referrals/${id}/withdraw`)).data)).toMatchObject({ status: 'withdrawn', shared: null, partnerDeletedAt: null })
    // Nothing of the person is left in the row. The record of the consent is.
    const row = table('petInsuranceReferral')[0]!
    for (const secret of ['Bruno', 'Labrador', 'Name of asha', '9000000010']) expect(JSON.stringify(row)).not.toContain(secret)
    expect(row).toMatchObject({ birthDate: null, openKey: null, consentText: consentTextFor('Safe Paws') })
    expect((await own().get('/insurance-leads')).text).not.toContain('Bruno')
    expect((await status(id, 'contacted')).code).toBe('INVALID_TRANSITION')

    const [task] = partnerItemSchema.array().parse((await own().get('/work')).data)
    expect(task).toMatchObject({ id, title: 'Delete this lead', line: expect.stringContaining(leadNumber(id)) })
    const { partnerDeletedAt } = partnerLeadSchema.parse((await own().post(`/insurance-leads/${id}/deleted`)).data)
    expect(partnerDeletedAt).not.toBeNull()
    vi.setSystemTime(plusMinutes(new Date(), 5))
    expect((await own().post(`/insurance-leads/${id}/deleted`)).data.partnerDeletedAt).toBe(partnerDeletedAt)
    expect((await own().get('/work')).data).toEqual([])
    expect((await mine(id)).partnerDeletedAt).toBe(partnerDeletedAt)
    // Withdrawing again changes nothing, and a new consent makes a new lead.
    const before = (await mine(id)).withdrawnAt
    expect((await call('asha', 'post', `/insurance-referrals/${id}/withdraw`)).data.withdrawnAt).toBe(before)
    expect(await sent()).not.toBe(id)
  })

  it('can be withdrawn after the partner closed it', async () => {
    const id = await sent()
    await status(id, 'received')
    await status(id, 'closed')
    expect((await call('asha', 'post', `/insurance-referrals/${id}/withdraw`)).data).toMatchObject({ status: 'withdrawn', shared: null })
    expect((await own().get('/insurance-leads')).data).toMatchObject([{ id, status: 'withdrawn' }])
  })

  it('is deleted after the days in the settings', async () => {
    const id = await sent()
    vi.setSystemTime(plusMinutes(new Date(), 179 * 24 * 60))
    await keepTimeLimits()
    expect((await lead(id)).shared).not.toBeNull()
    vi.setSystemTime(plusMinutes(new Date(), 2 * 24 * 60))
    await keepTimeLimits()
    expect(await lead(id)).toMatchObject({ status: 'closed', shared: null })
    expect(JSON.stringify(table('petInsuranceReferral'))).not.toContain('9000000010')
    // The partner may still have it, so the consent can still be withdrawn.
    expect((await call('asha', 'post', `/insurance-referrals/${id}/withdraw`)).data.status).toBe('withdrawn')
  })
})

describe('the first pages', () => {
  it('tells the customer, the partner and our team what waits', async () => {
    const waiting = async () => alertSchema.array().parse((await call('admin', 'get', '/admin/summary')).data.alerts).filter(({ feature }) => feature === 'insurance').map(({ value }) => value)
    await own().put('/insurance-page', cover)
    expect(await waiting()).toEqual([1, 0])
    await publish()
    expect(await waiting()).toEqual([0, 0])
    const id = await sent()
    expect(goingSchema.array().parse((await call('asha', 'get', '/going')).data)).toMatchObject([{ feature: 'insurance', id, title: 'Insurance contact for Bruno', isCurrent: true }])
    expect(partnerItemSchema.array().parse((await own().get('/work')).data)).toMatchObject([{ id, needsAnswer: true }])
    await status(id, 'received')
    expect((await own().get('/work')).data).toMatchObject([{ id, needsAnswer: false }])
    await call('asha', 'post', `/insurance-referrals/${id}/withdraw`)
    expect((await call('asha', 'get', '/going')).data).toMatchObject([{ isCurrent: false }])
    vi.setSystemTime(plusMinutes(new Date(), 8 * 24 * 60))
    expect(await waiting()).toEqual([0, 1])
  })

  it('shows our team no personal data', async () => {
    await publish()
    await sent()
    const answer = await call('admin', 'get', '/admin/insurance-referrals')
    expect(adminReferralSchema.array().parse(answer.data)).toMatchObject([{ petName: 'Bruno', partner: { name: 'Safe Paws' }, status: 'sent' }])
    for (const secret of ['Name of asha', '9000000010', 'Labrador', '2022-05-01']) expect(answer.text).not.toContain(secret)
  })
})

describe('messages to the phone of the owner', () => {
  it('say that the partner has the request, and that it is closed', async () => {
    await publish()
    const id = await sent()
    for (const to of ['received', 'contacted', 'closed']) expect((await status(id, to)).status).toBe(200)
    await vi.waitFor(() => expect(told(id)).toEqual(['Your insurance request has arrived', 'Your insurance request is closed']))
  })
})
