import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import express from 'express'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { petSchema, healthRecordSchema } from '@contracts/pet-care'
import { adminProviderSchema } from '@contracts/pet-care/admin'
import { ownedProviderSchema } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, dateOf, today } from '../days'
import { petCareRoutes } from '../pet-care.routes'

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
// The files of these tests go to a folder of their own, not to the photos of this computer.
const { storage } = vi.hoisted(() => ({ storage: { root: '' } }))
vi.mock('@/core/media/files', async (original) => {
  storage.root = await mkdtemp(path.join(tmpdir(), 'pet-care-'))
  return { ...(await original<object>()), storageRoot: storage.root }
})
afterAll(() => rm(storage.root, { force: true, recursive: true }))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

const later = new Date(Date.now() + 86_400_000)
async function account(token: string, role: string) {
  const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
  await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt: later } })
}
beforeEach(async () => {
  for (const name of Object.keys(rows)) rows[name] = []
  for (const token of ['asha', 'ravi']) await account(token, 'customer')
  for (const token of ['clinic', 'rival']) await account(token, 'partner')
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt: later } })
})

const as = (token: string) => ({
  get: (at: string) => request(app).get(at).set('Authorization', `Bearer ${token}`),
  post: (at: string, body: object = {}) => request(app).post(at).set('Authorization', `Bearer ${token}`).send(body),
  put: (at: string, body: object) => request(app).put(at).set('Authorization', `Bearer ${token}`).send(body),
  remove: (at: string) => request(app).delete(at).set('Authorization', `Bearer ${token}`),
  file: (at: string, bytes: Buffer, name = 'paper.pdf', fields: Record<string, string> = {}) =>
    request(app).post(at).set('Authorization', `Bearer ${token}`).field(fields).attach('file', bytes, name),
})

const dog = { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful', weightGrams: 28_500 }
const rabies = { kind: 'vaccination', title: 'Rabies', happenedOn: '2026-01-10', validUntil: addDays(today(), 60) }
const pdf = Buffer.from('%PDF-1.7 test')

describe('the pets of a customer', () => {
  const addPet = async (token = 'asha') => petSchema.parse((await as(token).post('/pets', dog).expect(201)).body.data)

  it('needs the login of a customer', async () => {
    await request(app).get('/pets').expect(401)
    await as('clinic').get('/pets').expect(403)
  })

  it('are only seen and changed by their owner', async () => {
    const pet = await addPet()
    expect((await as('asha').get('/pets').expect(200)).body.data).toHaveLength(1)
    expect((await as('ravi').get('/pets').expect(200)).body.data).toEqual([])
    await as('ravi').get(`/pets/${pet.id}`).expect(404)
    await as('ravi').put(`/pets/${pet.id}`, dog).expect(404)
    await as('ravi').remove(`/pets/${pet.id}`).expect(404)
    await as('ravi').get(`/pets/${pet.id}/health`).expect(404)
    await as('ravi').post(`/pets/${pet.id}/health`, rabies).expect(404)
    const changed = await as('asha').put(`/pets/${pet.id}`, { ...dog, name: 'Bruno Rao' }).expect(200)
    expect(changed.body.data.name).toBe('Bruno Rao')
  })

  it('are complete once the weight and a vaccination are written down', async () => {
    const pet = await addPet()
    expect(pet).toMatchObject({ isComplete: false, nextVaccination: null })
    await as('asha').post(`/pets/${pet.id}/health`, rabies).expect(201)
    expect((await as('asha').get(`/pets/${pet.id}`)).body.data).toMatchObject({
      isComplete: true, nextVaccination: { name: 'Rabies', validUntil: rabies.validUntil, isOverdue: false },
    })
    expect((await as('asha').put(`/pets/${pet.id}`, { ...dog, weightGrams: null })).body.data.isComplete).toBe(false)
  })

  it('are hidden when removed, and the row stays', async () => {
    const pet = await addPet()
    await as('asha').remove(`/pets/${pet.id}`).expect(200)
    await as('asha').get(`/pets/${pet.id}`).expect(404)
    expect(table('petProfile')).toMatchObject([{ isArchived: true }])
  })

  it('refuse a birthday that has not come yet', async () => {
    const answer = await as('asha').post('/pets', { ...dog, birthDate: addDays(today(), 1) }).expect(422)
    expect(answer.body.fieldErrors).toHaveProperty('birthDate')
  })

  it('keep a photo only when it really is one', async () => {
    await as('asha').file('/pets/photo', pdf, 'dog.jpg').expect(422)
    await request(app).post('/pets/photo').expect(401)
  })
})

describe('health records', () => {
  const allergy = { kind: 'allergy', title: 'Chicken', note: 'Itches for two days' }
  const start = async () => {
    const { body } = await as('asha').post('/pets', dog)
    return `/pets/${body.data.id}/health`
  }

  it('are stored encrypted and read back by the owner', async () => {
    const at = await start()
    await as('asha').post(at, allergy).expect(201)
    expect(JSON.stringify(table('petHealthRecord'))).not.toContain('Itches')
    const [record] = healthRecordSchema.array().parse((await as('asha').get(at).expect(200)).body.data)
    expect(record).toMatchObject({ ...allergy, writtenBy: null, hasFile: false })
  })

  it('can be changed and removed by the owner', async () => {
    const at = await start()
    const { id } = (await as('asha').post(at, allergy)).body.data
    expect((await as('asha').put(`${at}/${id}`, { ...allergy, note: '' }).expect(200)).body.data.note).toBe('')
    await as('asha').remove(`${at}/${id}`).expect(200)
    expect((await as('asha').get(at)).body.data).toEqual([])
  })

  it('cannot be changed by the owner when a clinic wrote them', async () => {
    const at = await start()
    const { id } = (await as('asha').post(at, rabies)).body.data
    Object.assign(table('petHealthRecord')[0]!, { providerId: '019b0000-0000-7000-8000-000000000001' })
    await as('asha').put(`${at}/${id}`, { ...rabies, validUntil: addDays(today(), 900) }).expect(404)
    await as('asha').remove(`${at}/${id}`).expect(404)
    expect(table('petHealthRecord')).toHaveLength(1)
  })

  it('refuse a vaccine without its dates, one from the future, and a paper without a file', async () => {
    const at = await start()
    await as('asha').post(at, { ...rabies, validUntil: '' }).expect(422)
    await as('asha').post(at, { ...rabies, happenedOn: addDays(today(), 1), validUntil: addDays(today(), 9) }).expect(422)
    await as('asha').post(at, { kind: 'document', title: 'Blood report' }).expect(422)
  })
})

describe('a partner', () => {
  const clinic = {
    works: ['veterinary'], name: 'Happy Paws Clinic', ownerName: 'Meera Rao', phone: '9000000001', addressLine: '12 MG Road', city: 'Indore', state: 'Madhya Pradesh',
    pincode: '452001', location: { latitude: 22.72, longitude: 75.86 }, species: ['dog', 'cat'], vetName: 'Dr. Meera Rao', registrationNumber: 'MP-1234',
    registrationUntil: addDays(today(), 200),
  }
  const register = async (input: object = clinic) => ownedProviderSchema.parse((await as('clinic').post('/partner/providers', input).expect(201)).body.data)
  const send = (id: string, kind: string, bytes = pdf, name = 'paper.pdf') => as('clinic').file(`/partner/providers/${id}/documents`, bytes, name, { kind })
  const mine = async () => ownedProviderSchema.parse((await as('clinic').get('/partner/providers')).body.data[0])
  const answer = async (id: string, body: object) => {
    const { requestedAt } = await mine()
    return as('admin').post(`/admin/providers/${id}/decision`, { requestedAt, ...body })
  }
  const approved = async () => {
    const { id } = await register()
    await send(id, 'identity').expect(201)
    await send(id, 'vet_registration').expect(201)
    expect((await answer(id, { decision: 'approve' })).status).toBe(200)
    return id
  }

  it('is hidden until an admin approved the papers', async () => {
    const { id, approvalStatus, isActive } = await register()
    expect([approvalStatus, isActive]).toEqual(['pending', false])
    expect((await answer(id, { decision: 'approve' })).body).toMatchObject({ success: false, code: 'NOT_READY' })
    await send(id, 'identity').expect(201)
    expect((await answer(id, { decision: 'approve' })).status).toBe(409)
    await send(id, 'vet_registration').expect(201)
    const done = await answer(id, { decision: 'approve' })
    expect(adminProviderSchema.parse(done.body.data)).toMatchObject({ approvalStatus: 'approved', isActive: true, isExpired: false })
    expect(table('auditLog')).toMatchObject([{ action: 'pet-care.provider.approve', entityId: id }])
  })

  it('reads why it was rejected, and waits again after a change', async () => {
    const { id } = await register()
    expect((await answer(id, { decision: 'reject', reason: 'The photo is not sharp' })).status).toBe(200)
    expect(await mine()).toMatchObject({ approvalStatus: 'rejected', rejectionReason: 'The photo is not sharp' })
    await send(id, 'identity').expect(201)
    expect(await mine()).toMatchObject({ approvalStatus: 'pending', rejectionReason: '' })
  })

  it('is not approved on something the admin did not see', async () => {
    const { id, requestedAt } = await register()
    await send(id, 'identity').expect(201)
    await send(id, 'vet_registration').expect(201)
    const old = await as('admin').post(`/admin/providers/${id}/decision`, { decision: 'approve', requestedAt }).expect(409)
    expect(old.body.code).toBe('CHANGED')
    expect((await mine()).approvalStatus).toBe('pending')
  })

  it('waits again when the registration or a needed paper changes, not for other details', async () => {
    const id = await approved()
    const at = `/partner/providers/${id}`
    expect((await as('clinic').put(at, { ...clinic, about: 'Open all day' }).expect(200)).body.data.approvalStatus).toBe('approved')
    await send(id, 'certificate').expect(201)
    expect((await mine()).approvalStatus).toBe('approved')
    const changed = await as('clinic').put(at, { ...clinic, registrationNumber: 'MP-9999' }).expect(200)
    expect(changed.body.data).toMatchObject({ approvalStatus: 'pending', isActive: false })
    expect((await answer(id, { decision: 'approve' })).status).toBe(200)
    await send(id, 'identity', Buffer.from('%PDF-1.7 other')).expect(201)
    expect((await mine()).approvalStatus).toBe('pending')
  })

  it('cannot be approved, or be seen, after the registration ended', async () => {
    await as('clinic').post('/partner/providers', { ...clinic, registrationUntil: addDays(today(), -1) }).expect(422)
    const id = await approved()
    expect((await as('admin').get('/admin/summary')).body.data).toMatchObject({ providers: 1, waitingProviders: 0, endingRegistrations: 0, pets: 0 })
    Object.assign(table('petProvider')[0]!, { registrationUntil: dateOf(addDays(today(), -1)) })
    expect((await as('admin').get('/admin/summary')).body.data).toMatchObject({ providers: 0, endingRegistrations: 1 })
    expect((await as('admin').get('/admin/providers')).body.data).toMatchObject([{ id, isExpired: true }])
  })

  it('keeps no registration when it is no vet', async () => {
    const groomer = await register({ ...clinic, works: ['grooming'], concerns: ['skin'] })
    expect(groomer).toMatchObject({ vetName: '', registrationNumber: '', registrationUntil: null, concerns: [] })
  })

  it('is out of reach of another partner, and its papers too', async () => {
    const { id } = await register()
    const paper = (await send(id, 'identity')).body.data
    const at = `/partner/providers/${id}`
    await as('rival').put(at, clinic).expect(404)
    await as('rival').get(`${at}/documents`).expect(404)
    await as('rival').file(`${at}/documents`, pdf, 'paper.pdf', { kind: 'identity' }).expect(404)
    await as('asha').get(`/admin/documents/${paper.id}/file`).expect(401)
    await as('clinic').get(`/admin/documents/${paper.id}/file`).expect(401)
    const file = await as('admin').get(`/admin/documents/${paper.id}/file`).expect(200)
    expect(file.headers).toMatchObject({ 'cache-control': 'private, no-store', 'content-type': 'application/pdf' })
  })

  it('has one paper of each kind: a new one replaces the old file', async () => {
    const { id } = await register()
    await send(id, 'identity').expect(201)
    await send(id, 'identity', Buffer.from('%PDF-1.7 newer'), 'new.pdf').expect(201)
    expect((await as('clinic').get(`/partner/providers/${id}/documents`)).body.data).toMatchObject([{ kind: 'identity', fileName: 'new.pdf' }])
    expect(await readdir(path.join(storage.root, 'private/pet-care/providers', id, 'identity'))).toHaveLength(1)
    await send(id, 'identity', Buffer.from('<html>'), 'fake.pdf').expect(422)
    await send(id, 'passport').expect(422)
  })

  it('can have its papers added by an admin, which is written to the audit log', async () => {
    const { id } = await register()
    await as('clinic').file(`/admin/providers/${id}/documents`, pdf, 'paper.pdf', { kind: 'identity' }).expect(401)
    for (const kind of ['identity', 'vet_registration']) await as('admin').file(`/admin/providers/${id}/documents`, pdf, 'paper.pdf', { kind }).expect(201)
    expect(table('auditLog').map(({ action }) => action)).toEqual(['pet-care.provider.document', 'pet-care.provider.document'])
    expect((await answer(id, { decision: 'approve' })).status).toBe(200)
  })

  it('is switched off and given its commission by an admin only', async () => {
    const { id } = await register()
    await as('admin').put(`/admin/providers/${id}/active`, { isActive: true }).expect(409)
    await as('clinic').put(`/admin/providers/${id}/commission`, { commissionBps: 0 }).expect(401)
    expect((await as('admin').put(`/admin/providers/${id}/commission`, { commissionBps: 1250 }).expect(200)).body.data.commissionBps).toBe(1250)
    // A partner cannot give themself anything the form does not have.
    const sneaky = { ...clinic, commissionBps: 0, isActive: true, approvalStatus: 'approved' }
    expect((await as('clinic').put(`/partner/providers/${id}`, sneaky).expect(200)).body.data).toMatchObject({ commissionBps: 1250, isActive: false, approvalStatus: 'pending' })
  })

  it('can stop taking requests by itself', async () => {
    const { id } = await register()
    expect((await as('clinic').put(`/partner/providers/${id}/accepting`, { isAccepting: false }).expect(200)).body.data.isAccepting).toBe(false)
  })
})
