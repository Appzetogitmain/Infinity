import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { driverSchema } from '@contracts/accounts'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '../auth/tokens'

const [driverToken, adminToken] = [newToken(), newToken()]
const expiresAt = new Date(Date.now() + 3_600_000)
let driverId: string
let adminId: string
const call = (method: 'get' | 'put' | 'post', path: string, token: string, body?: object) =>
  request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body)

beforeAll(async () => {
  const driver = await db.account.create({
    data: {
      phone: `7${String(randomInt(1e9)).padStart(9, '0')}`, role: 'driver',
      sessions: { create: { tokenHash: hashToken(driverToken), expiresAt } },
    },
  })
  const admin = await db.adminUser.create({
    data: {
      email: `drivers-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(adminToken), panel: 'admin', expiresAt } },
    },
  })
  driverId = driver.id
  adminId = admin.id
})
afterAll(async () => {
  await db.driver.deleteMany({ where: { accountId: driverId } })
  await db.account.delete({ where: { id: driverId } })
  await db.adminUser.delete({ where: { id: adminId } })
  await db.$disconnect()
  redis.disconnect()
})

describe('driver applications', () => {
  const papers = {
    vehicleModel: 'Swift Dzire', licenceNumber: 'MP0920200001234', licenceUntil: '2031-05-20', insuranceUntil: '2027-03-31',
  }
  const application = { name: 'Ravi Kumar', vehicleType: 'car', vehicleNumber: 'MP09AB1234', ...papers }
  const apply = (body: object) => call('put', '/driver/application', driverToken, body)

  it('refuses a date that does not exist', async () => {
    for (const licenceUntil of ['2027-02-30', '20/05/2031', '']) {
      const refused = await apply({ ...application, licenceUntil }).expect(422)
      expect(refused.body.fieldErrors).toHaveProperty('licenceUntil')
    }
    await apply({ ...application, insuranceUntil: 'soon' }).expect(422)
    expect((await call('get', '/driver', driverToken).expect(200)).body.data).toBeNull()
  })

  it('keeps the licence and insurance of a driver, also when they apply again', async () => {
    const saved = await apply({ ...application, licenceNumber: ' mp0920200001234 ' }).expect(200)
    expect(driverSchema.parse(saved.body.data)).toMatchObject({ ...application, status: 'pending' })

    await call('post', `/admin/drivers/${driverId}/decision`, adminToken, { decision: 'reject', reason: 'Old insurance' }).expect(200)
    await apply({ ...application, insuranceUntil: '2028-03-31' }).expect(200)
    const seen = await call('get', '/driver', driverToken).expect(200)
    expect(driverSchema.parse(seen.body.data)).toMatchObject({ ...papers, insuranceUntil: '2028-03-31', status: 'pending', rejectionReason: '' })
  })

  it('lets one captain hold ride and delivery jobs together, as they choose', async () => {
    const seen = async () => driverSchema.parse((await call('get', '/driver', driverToken).expect(200)).body.data)
    // A new captain starts with every job.
    expect(await seen()).toMatchObject({ services: ['ride', 'parcel', 'outstation'], deliveries: ['food', 'grocery', 'beauty', 'laundry'] })

    await call('put', '/driver/jobs', driverToken, { jobs: ['food', 'ride', 'food'] }).expect(200)
    expect(await seen()).toMatchObject({ services: ['ride'], deliveries: ['food'] })

    await call('put', '/driver/jobs', driverToken, { jobs: ['cleaning'] }).expect(422)
    await call('put', '/driver/jobs', adminToken, { jobs: [] }).expect(401)
    expect(await seen()).toMatchObject({ services: ['ride'], deliveries: ['food'] })
  })

  it('records every look of an admin at the drivers', async () => {
    const looks = () => db.auditLog.count({ where: { actorId: adminId, action: 'driver.list' } })
    await call('get', '/admin/drivers', driverToken).expect(401)
    expect(await looks()).toBe(0)
    const list = driverSchema.array().parse((await call('get', '/admin/drivers', adminToken).expect(200)).body.data)
    expect(list.find((one) => one.accountId === driverId)).toMatchObject({ licenceNumber: papers.licenceNumber })
    expect(await looks()).toBe(1)
  })
})
