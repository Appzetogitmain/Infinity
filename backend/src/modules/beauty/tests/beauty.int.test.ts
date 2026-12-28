import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appointmentSchema, salonDaySchema, slotListSchema } from '@contracts/beauty'
import { weekdays } from '@contracts/booking'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, dateOf } from '@/core/booking/hours'

type Auth = Record<string, string>
const call = (method: 'get' | 'post' | 'put' | 'patch', path: string, auth: Auth = {}, body?: object) => {
  const sent = request(app)[method](`/api/v1/beauty${path}`).set(auth)
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + 3_600_000)
const tomorrow = addDays(dateOf(new Date()), 1)
const hours = Object.fromEntries(weekdays.map((day) => [day, [{ open: '10:00', close: '12:00' }]]))

async function login(role: string): Promise<Auth> {
  const token = newToken()
  await db.account.create({
    data: {
      phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role, name: `Test ${role}`,
      sessions: { create: { tokenHash: hashToken(token), expiresAt } },
    },
  })
  return { Authorization: `Bearer ${token}` }
}

let admin: Auth
let owner: Auth
let customer: Auth
let salonId: string
let serviceId: string

beforeAll(async () => {
  const token = newToken()
  await db.adminUser.create({
    data: {
      email: `beauty-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { Authorization: `Bearer ${token}` }
  owner = await login('partner')
  customer = await login('customer')

  const salon = await call('post', '/partner/salons', owner, {
    name: 'Test Salon', ownerName: 'Test Owner', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh',
    pincode: '452001', location: { latitude: 22.72, longitude: 75.86 }, serves: 'all', hours,
  }).expect(201)
  salonId = salon.body.data.id
  const service = await call('post', `/partner/salons/${salonId}/services`, owner, {
    category: 'hair', name: 'Haircut', options: [{ id: 'cut', label: 'Cut', pricePaise: 50_000, minutes: 60 }],
  }).expect(201)
  serviceId = service.body.data.id
  await call('post', `/partner/salons/${salonId}/chairs`, owner, { name: 'Chair 1' }).expect(201)
  await call('post', `/partner/salons/${salonId}/staff`, owner, { name: 'Asha', gender: 'female', serviceIds: [serviceId] }).expect(201)
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

const items = () => [{ serviceId, optionId: 'cut' }]
const slots = async () =>
  slotListSchema.parse((await call('post', '/slots/search', {}, { salonId, items: items(), date: tomorrow }).expect(200)).body.data).slots
const book = (auth: Auth, startAt: string, key: string = randomUUID()) =>
  call('post', '/appointments', { ...auth, 'Idempotency-Key': key }, {
    salonId, items: items(), startAt, payBy: 'salon', expectedTotalPaise: 50_000,
  })

describe('Beauty visits', () => {
  it('hides a salon until an admin approves it', async () => {
    await call('get', `/salons/${salonId}`).expect(404)
    await call('post', `/admin/salons/${salonId}/decision`, owner, { decision: 'approve' }).expect(401)
    await call('post', `/admin/salons/${salonId}/decision`, admin, { decision: 'approve' }).expect(200)
    await call('get', `/salons/${salonId}`).expect(200)
  })

  it('books a spa service in a room and never at a chair', async () => {
    const base = `/partner/salons/${salonId}`
    const spa = await call('post', `${base}/services`, owner, {
      category: 'spa', name: 'Body massage', options: [{ id: 'full', label: 'Full', pricePaise: 90_000, minutes: 60 }],
    }).expect(201)
    const spaId = spa.body.data.id as string
    await call('post', `${base}/staff`, owner, { name: 'Ravi', gender: 'male', serviceIds: [spaId] }).expect(201)
    const search = { salonId, items: [{ serviceId: spaId, optionId: 'full' }], date: tomorrow }
    await call('post', '/slots/search', {}, search).expect(422)
    await call('post', `${base}/chairs`, owner, { name: 'Room 1', kind: 'room' }).expect(201)
    const [first] = slotListSchema.parse((await call('post', '/slots/search', {}, search).expect(200)).body.data).slots
    const booked = await call('post', '/appointments', { ...customer, 'Idempotency-Key': randomUUID() }, {
      salonId, items: search.items, startAt: first!.startAt, payBy: 'salon', expectedTotalPaise: 90_000,
    }).expect(201)
    expect(appointmentSchema.parse(booked.body.data).items[0]!.chair).toBe('Room 1')
    // The chair and the hairdresser are still free at that time.
    expect((await slots()).map(({ startAt }) => startAt)).toContain(first!.startAt)
    await call('post', `/appointments/${booked.body.data.id}/cancel`, customer, {}).expect(200)
  })

  it('gives one time to only one of two customers', async () => {
    const [first] = await slots()
    const other = await login('customer')
    const answers = await Promise.all([book(customer, first!.startAt), book(other, first!.startAt)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect((await slots()).map(({ startAt }) => startAt)).not.toContain(first!.startAt)
    const winner = answers.findIndex(({ status }) => status === 201)
    const auth = [customer, other][winner]!
    const id = answers[winner]!.body.data.id as string
    await call('get', `/appointments/${id}`, [other, customer][winner]!).expect(404)
    const cancelled = await call('post', `/appointments/${id}/cancel`, auth, { reason: 'Test' }).expect(200)
    expect(appointmentSchema.parse(cancelled.body.data).status).toBe('cancelled')
    expect((await slots()).map(({ startAt }) => startAt)).toContain(first!.startAt)
  })

  it('answers a repeated booking with the first visit, and refuses an old price', async () => {
    const [first] = await slots()
    const key = randomUUID()
    const one = await book(customer, first!.startAt, key).expect(201)
    const two = await book(customer, first!.startAt, key).expect(201)
    expect(two.body.data.id).toBe(one.body.data.id)
    await call('post', '/appointments', { ...customer, 'Idempotency-Key': randomUUID() }, {
      salonId, items: items(), startAt: (await slots())[0]!.startAt, payBy: 'salon', expectedTotalPaise: 1,
    }).expect(409)
    await call('post', `/appointments/${one.body.data.id}/cancel`, customer, {}).expect(200)
  })

  it('takes a visit through the salon to a bill and a review', async () => {
    const [first] = await slots()
    const { id } = (await book(customer, first!.startAt).expect(201)).body.data as { id: string }
    const visit = `/partner/salons/${salonId}/visits/${id}`
    const stranger = await login('partner')
    await call('get', visit, stranger).expect(404)
    await call('post', `${visit}/status`, owner, { to: 'checked_in' }).expect(409) // only on the day itself
    await db.beautyAppointment.update({ where: { orderId: id }, data: { startAt: new Date() } })
    const arrived = await call('post', `${visit}/status`, owner, { to: 'checked_in' }).expect(200)
    const itemId = appointmentSchema.parse(arrived.body.data).items[0]!.id
    await call('post', `${visit}/bill`, owner, { paidBy: 'cash' }).expect(409)
    await call('post', `${visit}/items/${itemId}/start`, owner, {}).expect(200)
    await call('post', `${visit}/bill`, owner, { paidBy: 'cash' }).expect(409)
    await call('post', `${visit}/items/${itemId}/finish`, owner, { record: 'Short layers' }).expect(200)
    await call('post', `${visit}/bill`, owner, {}).expect(422)
    const done = await call('post', `${visit}/bill`, owner, { paidBy: 'cash' }).expect(200)
    expect(appointmentSchema.parse(done.body.data)).toMatchObject({ status: 'completed', duePaise: 0, paidPaise: 50_000 })
    await call('post', `/appointments/${id}/review`, customer, { rating: 5 }).expect(201)
    await call('post', `/appointments/${id}/review`, customer, { rating: 1 }).expect(409)
    const day = await call('get', `/partner/salons/${salonId}/day?date=${dateOf(new Date())}`, owner).expect(200)
    expect(salonDaySchema.parse(day.body.data)).toMatchObject({ visits: 1, salesPaise: 50_000, salonPaise: 50_000 })
  })
})
