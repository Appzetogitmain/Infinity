import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { customerDetailSchema, customersSchema } from '@contracts/customers'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '../auth/tokens'

const [customerToken, adminToken] = [newToken(), newToken()]
const expiresAt = new Date(Date.now() + 3_600_000)
const phone = `7${String(randomInt(1e9)).padStart(9, '0')}`
let customerId: string
let adminId: string

const call = (method: 'get' | 'put', url: string, token: string, body?: object) =>
  request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body)

beforeAll(async () => {
  const customer = await db.account.create({
    data: { phone, role: 'customer', sessions: { create: { tokenHash: hashToken(customerToken), expiresAt } } },
  })
  customerId = customer.id
  const admin = await db.adminUser.create({
    data: {
      email: `customers-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(adminToken), panel: 'admin', expiresAt } },
    },
  })
  adminId = admin.id
})
afterAll(async () => {
  await db.account.delete({ where: { id: customerId } })
  await db.adminUser.delete({ where: { id: adminId } })
  await db.$disconnect()
  redis.disconnect()
})

describe('customers in the admin panel', () => {
  it('finds a customer by phone', async () => {
    const found = await call('get', `/admin/customers?search=${phone}`, adminToken).expect(200)
    const { rows, total } = customersSchema.parse(found.body.data)
    expect(total).toBe(1)
    expect(rows[0]).toMatchObject({ id: customerId, isActive: true, orders: 0 })
  })

  it('is for staff only', async () => {
    await call('get', '/admin/customers', customerToken).expect(401)
  })

  it('blocks and unblocks an account', async () => {
    const blocked = await call('put', `/admin/customers/${customerId}/active`, adminToken, { isActive: false }).expect(200)
    expect(customerDetailSchema.parse(blocked.body.data).isActive).toBe(false)
    const listed = await call('get', `/admin/customers?status=blocked&search=${phone}`, adminToken).expect(200)
    expect(customersSchema.parse(listed.body.data).total).toBe(1)
    await call('put', `/admin/customers/${customerId}/active`, adminToken, { isActive: true }).expect(200)
  })
})
