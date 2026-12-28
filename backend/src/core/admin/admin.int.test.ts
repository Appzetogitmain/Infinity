import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashPassword } from '../auth/password'

const run = randomUUID().slice(0, 8)
const password = 'test-password-123'
const admin = `admin-${run}@example.com`
const developer = `dev-${run}@example.com`
/** Not built yet. Other test files run at the same time, so a module they use must stay on. */
const unusedModule = 'laundry'

const signIn = async (panel: string, email: string) => {
  const response = await request(app).post(`/api/v1/${panel}/auth/login`).send({ email, password })
  return { response, auth: { Authorization: `Bearer ${response.body.data?.token}` } }
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password)
  await db.adminUser.createMany({
    data: [
      { email: admin, name: 'Admin', passwordHash },
      { email: developer, name: 'Developer', passwordHash, isDeveloper: true },
    ],
  })
})

afterAll(async () => {
  await db.moduleSetting.deleteMany({ where: { moduleId: { in: [unusedModule, `shown:${unusedModule}`] } } })
  await db.category.deleteMany({ where: { slug: { endsWith: run } } })
  await db.adminUser.deleteMany({ where: { email: { in: [admin, developer] } } })
  await db.$disconnect()
  redis.disconnect()
})

describe('admin and developer panels', () => {
  it('adds up the orders of each module for the overall report', async () => {
    const { auth } = await signIn('admin', admin)
    const customerId = randomUUID()
    const order = (status: string, totalPaise: number, createdAt: Date) =>
      db.order.create({ data: { module: 'laundry', status, totalPaise, createdAt, customerId, idempotencyKey: randomUUID() } })
    // A day no other test makes orders on.
    const day = new Date('2001-03-05T12:00:00+05:30')
    await Promise.all([order('delivered', 700, day), order('completed', 300, day), order('cancelled', 900, day), order('placed', 50, day)])
    const report = await request(app).get('/api/v1/admin/reports/overall?from=2001-03-05&to=2001-03-05').set(auth).expect(200)
    expect(report.body.data.modules).toEqual([{ module: 'laundry', orders: 4, completed: 2, cancelled: 1, salesPaise: 1000 }])
    await db.order.deleteMany({ where: { customerId } })
    await request(app).get('/api/v1/admin/reports/overall').expect(401)
  })

  it('saves developer keys encrypted and refuses start-up settings', async () => {
    const { auth } = await signIn('developer', developer)
    const name = `TEST_${run.toUpperCase()}`
    const patch = (body: object) =>
      request(app).patch('/api/v1/developer/env-settings').set(auth).send(body)

    const saved = await patch({ [name]: 'plain-secret' }).expect(200)
    expect(saved.body.data.keys[name].value).toBe('plain-secret')
    const row = await db.appSetting.findUniqueOrThrow({ where: { key: name } })
    expect(row.value).not.toContain('plain-secret')

    await patch({ DATABASE_URL: 'x' }).expect(422)
    await patch({ [name]: '' }).expect(200)
    expect(await db.appSetting.count({ where: { key: name } })).toBe(0)
  })

  it('keeps each panel session to its own panel', async () => {
    const { auth } = await signIn('admin', admin)
    await request(app).get('/api/v1/admin/me').set(auth).expect(200)
    await request(app).get('/api/v1/developer/me').set(auth).expect(401)
    await request(app).get('/api/v1/admin/overview').expect(401)

    const refused = await signIn('developer', admin)
    expect(refused.response.status).toBe(401)
  })

  it('ends the session on sign-out', async () => {
    const { auth } = await signIn('admin', admin)
    await request(app).post('/api/v1/admin/auth/logout').set(auth).expect(200)
    await request(app).get('/api/v1/admin/me').set(auth).expect(401)
  })

  it('manages categories and rejects a repeated slug', async () => {
    const { auth } = await signIn('admin', admin)
    const url = '/api/v1/admin/categories'
    const top = { name: 'Travel', slug: `travel-${run}` }

    const created = await request(app).post(url).set(auth).send(top).expect(201)
    const child = await request(app)
      .post(url)
      .set(auth)
      .send({ name: 'Flights', slug: `flights-${run}`, parentId: created.body.data.id })
      .expect(201)
    expect(child.body.data.module).toBe(top.slug)

    await request(app).post(url).set(auth).send(top).expect(422)
    const off = await request(app)
      .patch(`${url}/${created.body.data.id}`)
      .set(auth)
      .send({ isActive: false })
      .expect(200)
    expect(off.body.data.isActive).toBe(false)
  })

  it('lets an admin hide a module from customers without switching its server off', async () => {
    const { auth } = await signIn('admin', admin)
    const url = '/api/v1/admin/modules'
    const shown = async () => (await request(app).get('/api/v1/modules').expect(200)).body.data.modules

    const hidden = await request(app).patch(url).set(auth).send({ [unusedModule]: false }).expect(200)
    expect(hidden.body.data).toContainEqual(expect.objectContaining({ id: unusedModule, enabled: true, shown: false }))
    expect(await shown()).not.toContain(unusedModule)

    await request(app).patch(url).set(auth).send({ [unusedModule]: true }).expect(200)
    expect(await shown()).toContain(unusedModule)
    await request(app).patch(url).set(auth).send({ nothing: true }).expect(422)
    await request(app).get(url).expect(401)
  })

  it('lets a developer switch a module off', async () => {
    const { auth } = await signIn('developer', developer)
    const url = '/api/v1/developer/feature-flags'
    const changed = await request(app).patch(url).set(auth).send({ [unusedModule]: false }).expect(200)
    expect(changed.body.data).toContainEqual(expect.objectContaining({ id: unusedModule, enabled: false }))
    await request(app).patch(url).set(auth).send({ nothing: true }).expect(422)
  })
})
