import { randomInt, randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminApplicationSchema, partnerSignupSchema } from '@contracts/partners'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '../auth/tokens'
import { storageRoot } from '../media/files'

const [partnerToken, otherToken, adminToken] = [newToken(), newToken(), newToken()]
const expiresAt = new Date(Date.now() + 3_600_000)
let partnerId: string
let otherId: string
let adminId: string

const call = (method: 'get' | 'put' | 'post', url: string, token: string, body?: object) =>
  request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body)
const jpg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n])
const sendPaper = (key: string, number = '', expiresOn = '', bytes = jpg(key.length)) =>
  request(app)
    .post('/api/v1/partner/signup/documents')
    .set('Authorization', `Bearer ${partnerToken}`)
    .field('key', key)
    .field('number', number)
    .field('expiresOn', expiresOn)
    .attach('file', bytes, { filename: `${key}.jpg`, contentType: 'image/jpeg' })

const partner = async (token: string) =>
  (
    await db.account.create({
      data: {
        phone: `7${String(randomInt(1e9)).padStart(9, '0')}`, role: 'partner',
        sessions: { create: { tokenHash: hashToken(token), expiresAt } },
      },
    })
  ).id

beforeAll(async () => {
  partnerId = await partner(partnerToken)
  otherId = await partner(otherToken)
  const admin = await db.adminUser.create({
    data: {
      email: `partners-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(adminToken), panel: 'admin', expiresAt } },
    },
  })
  adminId = admin.id
})
afterAll(async () => {
  await db.account.deleteMany({ where: { id: { in: [partnerId, otherId] } } })
  await db.adminUser.delete({ where: { id: adminId } })
  await rm(path.join(storageRoot, 'private', 'partner-documents', partnerId), { recursive: true, force: true })
  await db.$disconnect()
  redis.disconnect()
})

const profile = { ownerName: 'Ravi Kumar', email: '', addressLine: '12, MG Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001' }
const business = { businessName: 'Ravi Sweets', offers: [], about: '' }

describe('partner sign-up', () => {
  it('asks for the details before the business', async () => {
    const refused = await call('put', '/partner/signup/services/restaurant', partnerToken, business).expect(409)
    expect(refused.body.code).toBe('PROFILE_MISSING')
    const saved = await call('put', '/partner/signup/profile', partnerToken, profile).expect(200)
    expect(partnerSignupSchema.parse(saved.body.data).profile).toMatchObject(profile)
  })

  it('does not send an application that misses a paper', async () => {
    await call('put', '/partner/signup/services/restaurant', partnerToken, business).expect(200)
    const refused = await call('post', '/partner/signup/services/restaurant/submit', partnerToken).expect(422)
    expect(Object.keys(refused.body.fieldErrors)).toEqual(['pan', 'aadhaar', 'owner_photo', 'bank_proof', 'address_proof', 'fssai'])
  })

  it('checks each paper and gives its file only to its owner', async () => {
    await sendPaper('pan', 'nonsense').expect(422)
    await sendPaper('aadhaar', '123456789012').expect(422)
    await sendPaper('pan', 'ABCDE1234F', '', Buffer.from('not a picture')).expect(422)
    const paper = (await sendPaper('pan', 'abcde1234f').expect(201)).body.data
    expect(paper).toMatchObject({ key: 'pan', number: 'ABCDE1234F', status: 'pending' })
    const file = await call('get', `/partner/signup/documents/${paper.id}/file`, partnerToken).expect(200)
    expect(file.headers['cache-control']).toBe('private, no-store')
    await call('get', `/partner/signup/documents/${paper.id}/file`, otherToken).expect(404)
  })

  it('sends it once every paper is there, and a second tap changes nothing', async () => {
    await sendPaper('aadhaar', '1234').expect(201)
    for (const key of ['owner_photo', 'bank_proof', 'address_proof']) await sendPaper(key).expect(201)
    await sendPaper('fssai', '12345678901234', '2031-05-20').expect(201)
    const first = await call('post', '/partner/signup/services/restaurant/submit', partnerToken).expect(200)
    const again = await call('post', '/partner/signup/services/restaurant/submit', partnerToken).expect(200)
    expect(again.body.data.applications).toEqual(first.body.data.applications)
    expect(first.body.data.applications[0].status).toBe('pending')
    await call('put', '/partner/signup/services/restaurant', partnerToken, business).expect(409)
  })

  it('lets an admin refuse a paper, which sends the application back', async () => {
    const [row] = (await call('get', '/admin/partners/applications?search=Ravi Sweets', adminToken).expect(200)).body.data
    const open = adminApplicationSchema.parse((await call('get', `/admin/partners/applications/${row.id}`, adminToken).expect(200)).body.data)
    const pan = open.documents.find(({ rule }) => rule.key === 'pan')!.document!
    await call('post', `/admin/partners/documents/${pan.id}/decision`, adminToken, {
      decision: 'reject', reason: 'The photo is not clear.', uploadedAt: pan.uploadedAt,
    }).expect(200)
    const mine = (await call('get', '/partner/signup', partnerToken).expect(200)).body.data
    expect(mine.applications[0]).toMatchObject({ status: 'rejected', rejectionReason: 'PAN card: The photo is not clear.' })
    await call('post', '/partner/signup/services/restaurant/submit', partnerToken).expect(422)
  })

  it('approves it once it is sent again and each paper was approved', async () => {
    await sendPaper('pan', 'ABCDE1234F', '', jpg(99)).expect(201)
    await call('post', '/partner/signup/services/restaurant/submit', partnerToken).expect(200)
    const [row] = (await call('get', '/admin/partners/applications?status=pending&service=restaurant&search=Ravi Sweets', adminToken)).body.data
    const decide = () => call('post', `/admin/partners/applications/${row.id}/decision`, adminToken, { decision: 'approve' })
    expect((await decide().expect(409)).body.code).toBe('DOCUMENTS_NOT_CHECKED')
    const { documents } = adminApplicationSchema.parse((await call('get', `/admin/partners/applications/${row.id}`, adminToken).expect(200)).body.data)
    for (const { document } of documents) {
      if (document) await call('post', `/admin/partners/documents/${document.id}/decision`, adminToken, { decision: 'approve', uploadedAt: document.uploadedAt }).expect(200)
    }
    const approved = await decide().expect(200)
    expect(approved.body.data.status).toBe('approved')
    expect(approved.body.data.documents.filter((line: { document: { status: string } | null }) => line.document).every(
      (line: { document: { status: string } }) => line.document.status === 'approved'
    )).toBe(true)
    await call('put', '/partner/signup/profile', partnerToken, profile).expect(409)
    await sendPaper('pan', 'ABCDE1234F', '', jpg(100)).expect(409)
  })

  it('is closed to everyone who is not signed in', async () => {
    await request(app).get('/api/v1/partner/signup').expect(401)
    await request(app).get('/api/v1/admin/partners/applications').expect(401)
    await call('get', '/admin/partners/applications', partnerToken).expect(401)
  })
})
