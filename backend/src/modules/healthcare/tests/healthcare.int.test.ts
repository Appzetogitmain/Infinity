import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { weekdays } from '@contracts/booking'
import { appointmentSchema, doctorSchema, slotListSchema } from '@contracts/healthcare'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, dateOf } from '@/core/booking/hours'
import { balanceOf, postEntry } from '@/core/payments/wallet'
import { settlePaid, sweepAppointments } from '../appointments.service'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

type Auth = Record<string, string>
const call = (method: 'get' | 'post' | 'put' | 'patch', path: string, auth: Auth = {}, body?: object) => {
  const sent = request(app)[method](`/api/v1${path}`).set(auth)
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + 3_600_000)
const tomorrow = addDays(dateOf(new Date()), 1)
const hours = Object.fromEntries(weekdays.map((day) => [day, [{ open: '10:00', close: '14:00' }]]))
const FEE = 50_000

async function login(role: string) {
  const token = newToken()
  const { id } = await db.account.create({
    data: {
      phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role, name: `Test ${role}`,
      sessions: { create: { tokenHash: hashToken(token), expiresAt } },
    },
  })
  return { id, auth: { Authorization: `Bearer ${token}` } as Auth }
}
type Person = Awaited<ReturnType<typeof login>>

let admin: Auth
let owner: Person
let customer: Person
let placeId: string
let doctorId: string
const doctor = {
  name: 'Asha Rao', specialties: ['heart'], qualification: 'MBBS, MD', council: 'Test Medical Council', registrationNumber: `T-${randomUUID()}`,
  experienceYears: 8, feePaise: FEE, minutes: 30,
}

beforeAll(async () => {
  const token = newToken()
  await db.adminUser.create({
    data: {
      email: `health-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { Authorization: `Bearer ${token}` }
  owner = await login('partner')
  customer = await login('customer')
  const place = await call('post', '/healthcare/partner/places', owner.auth, {
    kind: 'clinic', name: 'Test Clinic', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001',
    location: { latitude: 22.72, longitude: 75.86 }, registrationNumber: 'C-1', hours,
  }).expect(201)
  placeId = place.body.data.id
  const created = await call('post', `/healthcare/partner/places/${placeId}/doctors`, owner.auth, doctor).expect(201)
  doctorId = created.body.data.id
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

const freeTimes = async () =>
  slotListSchema.parse((await call('get', `/healthcare/doctors/${doctorId}/slots?date=${tomorrow}`).expect(200)).body.data).slots.map(({ startAt }) => startAt)
const book = (auth: Auth, startAt: string, more: object = {}, key: string = randomUUID()) =>
  call('post', '/healthcare/appointments', { ...auth, 'Idempotency-Key': key }, {
    doctorId, startAt, payBy: 'clinic', expectedFeePaise: FEE, patient: { name: 'Ravi', age: 30, phone: '9000000001' }, ...more,
  })
const step = (orderId: string, body: object, by = owner.auth) =>
  call('post', `/healthcare/partner/places/${placeId}/appointments/${orderId}/status`, by, body)
const statusOf = async (orderId: string) => (await db.order.findUniqueOrThrow({ where: { id: orderId } })).status

describe('Healthcare appointments', () => {
  it('hides a doctor until an admin has checked the clinic and the doctor', async () => {
    const path = `/healthcare/doctors/${doctorId}`
    await call('get', path).expect(404)
    await call('post', `/healthcare/admin/doctors/${doctorId}/decision`, owner.auth, { decision: 'approve' }).expect(401)
    await call('post', `/healthcare/admin/places/${placeId}/decision`, admin, { decision: 'approve' }).expect(200)
    await call('get', path).expect(404)
    await call('post', `/healthcare/admin/doctors/${doctorId}/decision`, admin, { decision: 'approve' }).expect(200)
    doctorSchema.parse((await call('get', path).expect(200)).body.data)
    const found = await call('get', '/healthcare/doctors?latitude=22.72&longitude=75.86&specialty=heart&search=heart').expect(200)
    expect(found.body.data.map(({ id }: { id: string }) => id)).toContain(doctorId)
    expect(await db.auditLog.count({ where: { entityId: doctorId, action: 'healthcare.doctor.approve' } })).toBe(1)
  })

  it('hides a doctor again when the registration number changes', async () => {
    const path = `/healthcare/partner/places/${placeId}/doctors/${doctorId}`
    const cheaper = await call('put', path, owner.auth, { ...doctor, about: 'New text' }).expect(200)
    expect(cheaper.body.data.status).toBe('approved')
    const other = await call('put', path, owner.auth, { ...doctor, registrationNumber: 'OTHER-1' }).expect(200)
    expect(other.body.data.status).toBe('pending')
    await call('get', `/healthcare/doctors/${doctorId}`).expect(404)
    await call('put', path, owner.auth, doctor).expect(200)
    await call('post', `/healthcare/admin/doctors/${doctorId}/decision`, admin, { decision: 'approve' }).expect(200)
  })

  it('gives one time to only one of two customers', async () => {
    const [first] = await freeTimes()
    const other = await login('customer')
    const answers = await Promise.all([book(customer.auth, first!), book(other.auth, first!)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(await freeTimes()).not.toContain(first)
    const [winner, loser] = answers[0]!.status === 201 ? [customer, other] : [other, customer]
    const id = answers.find(({ status }) => status === 201)!.body.data.id as string
    await call('get', `/healthcare/appointments/${id}`, loser.auth).expect(404)
    await call('post', `/healthcare/appointments/${id}/cancel`, winner.auth, {}).expect(200)
    expect(await freeTimes()).toContain(first)
  })

  it('makes one appointment from a repeated request, and refuses an old fee', async () => {
    const [first] = await freeTimes()
    await book(customer.auth, first!, { expectedFeePaise: FEE - 1 }).expect(409)
    const key = randomUUID()
    const [a, b] = [await book(customer.auth, first!, {}, key).expect(201), await book(customer.auth, first!, {}, key).expect(201)]
    expect(b.body.data.id).toBe(a.body.data.id)
    await call('post', `/healthcare/appointments/${a.body.data.id}/cancel`, customer.auth, {}).expect(200)
  })

  it('goes from the request to a review, and the clinic owes nothing without a commission', async () => {
    const [first] = await freeTimes()
    const id = (await book(customer.auth, first!).expect(201)).body.data.id as string
    const stranger = await login('partner')
    await step(id, { to: 'confirmed' }, stranger.auth).expect(404)
    await step(id, { to: 'confirmed' }).expect(200)
    // Not today yet.
    await step(id, { to: 'arrived' }).expect(409)
    await db.healthAppointment.update({ where: { orderId: id }, data: { startAt: new Date() } })
    await step(id, { to: 'arrived' }).expect(200)
    await step(id, { to: 'completed' }).expect(422)
    const done = appointmentSchema.parse((await step(id, { to: 'completed', paidBy: 'cash' }).expect(200)).body.data)
    expect(done).toMatchObject({ status: 'completed', paidPaise: FEE, duePaise: 0 })
    expect(await balanceOf(owner.id)).toBe(0)
    await call('post', `/healthcare/appointments/${id}/review`, customer.auth, { rating: 4 }).expect(201)
    await call('post', `/healthcare/appointments/${id}/review`, customer.auth, { rating: 4 }).expect(409)
    expect((await call('get', `/healthcare/doctors/${doctorId}`).expect(200)).body.data).toMatchObject({ rating: 4, ratingCount: 1 })
  })

  it('gives an online payment back when the clinic declines', async () => {
    const payer = await login('customer')
    await db.$transaction((tx) => postEntry(tx, { accountId: payer.id, amountPaise: FEE, kind: 'topup', reference: `test:${randomUUID()}` }))
    const [first] = await freeTimes()
    const booked = await book(payer.auth, first!, { payBy: 'online' }).expect(201)
    const id = booked.body.data.id as string
    expect(booked.body.data.status).toBe('awaiting_payment')
    await step(id, { to: 'confirmed' }).expect(409)
    await call('post', '/payments/wallet', payer.auth, { orderId: id }).expect(200)
    expect(await balanceOf(payer.id)).toBe(0)
    await settlePaid(id)
    expect(await statusOf(id)).toBe('requested')
    await step(id, { to: 'declined', reason: 'The doctor is away.' }).expect(200)
    expect(await balanceOf(payer.id)).toBe(FEE)
  })

  it('ends what was not paid or answered in time', async () => {
    const other = await login('customer')
    const [first, second] = await freeTimes()
    const unpaid = (await book(other.auth, first!, { payBy: 'online' }).expect(201)).body.data.id as string
    const unanswered = (await book(other.auth, second!).expect(201)).body.data.id as string
    await db.healthAppointment.updateMany({ where: { orderId: { in: [unpaid, unanswered] } }, data: { answerBy: new Date(Date.now() - 60_000) } })
    await sweepAppointments()
    expect([await statusOf(unpaid), await statusOf(unanswered)]).toEqual(['expired', 'declined'])
    expect(await freeTimes()).toEqual(expect.arrayContaining([first, second]))
  })

  it('logs every look of an admin at the appointments', async () => {
    const where = { action: 'healthcare.appointments.read' }
    const before = await db.auditLog.count({ where })
    await call('get', '/healthcare/admin/appointments', customer.auth).expect(401)
    await call('get', '/healthcare/admin/appointments', admin).expect(200)
    expect(await db.auditLog.count({ where })).toBe(before + 1)
  })
})
