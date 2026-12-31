import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { weekdays } from '@contracts/booking'
import { ambulanceSchema, appointmentSchema, callSchema, chatSchema, doctorSchema, healthcareHomePageSchema, offerSchema, ownRecordSchema, slotListSchema } from '@contracts/healthcare'
import { adminHealthWithdrawalSchema, healthPaymentSchema, healthReportSchema, ownerMoneySchema, settlementSchema } from '@contracts/healthcare/admin'
import { historySchema } from '@contracts/healthcare/history'
import { patientFileSchema, prescriptionSchema } from '@contracts/healthcare/medical'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, dateOf } from '@/core/booking/hours'
import { balanceOf, postEntry } from '@/core/payments/wallet'
import { saveAppSettings } from '@/core/settings/app-settings'
import { settlePaid, sweepAppointments } from '../appointments.service'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

type Auth = Record<string, string>
const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, auth: Auth = {}, body?: object) => {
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
let adminId: string
const doctor = {
  name: 'Asha Rao', specialties: ['heart'], qualification: 'MBBS, MD', council: 'Test Medical Council', registrationNumber: `T-${randomUUID()}`,
  experienceYears: 8, feePaise: FEE, minutes: 30,
}

beforeAll(async () => {
  const token = newToken()
  const staff = await db.adminUser.create({
    data: {
      email: `health-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  adminId = staff.id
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
    mode: 'clinic', doctorId, startAt, payBy: 'clinic', expectedFeePaise: FEE, patient: { name: 'Ravi', age: 30, phone: '9000000001' }, ...more,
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

  it('shows the owner every request, and later bookings that were confirmed by themselves', async () => {
    const before = new Date(Date.now() - 60_000).toISOString()
    const incoming = async (query = '', auth = owner.auth) => (await call('get', `/healthcare/partner/incoming${query}`, auth).expect(200)).body.data.map(({ id }: { id: string }) => id)
    const [first] = await freeTimes()
    const id = (await book(customer.auth, first!).expect(201)).body.data.id as string
    expect(await incoming()).toContain(id)
    expect(await incoming('', (await login('partner')).auth)).toEqual([])
    await step(id, { to: 'confirmed' }).expect(200)
    // The owner answered it, so it is not new.
    expect(await incoming(`?since=${before}`)).not.toContain(id)
    await db.healthPlace.update({ where: { id: placeId }, data: { autoConfirm: true } })
    expect(await incoming(`?since=${before}`)).toContain(id)
    expect(await incoming(`?since=${new Date(Date.now() + 60_000).toISOString()}`)).not.toContain(id)
    expect(await incoming()).not.toContain(id)
    await db.healthPlace.update({ where: { id: placeId }, data: { autoConfirm: false } })
    await step(id, { reason: 'Test is over', to: 'cancelled' }).expect(200)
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
    const history = `/healthcare/partner/places/${placeId}/history`
    await call('get', history, stranger.auth).expect(404)
    const past = historySchema.parse((await call('get', `${history}?view=completed`, owner.auth).expect(200)).body.data)
    expect(past.totals).toMatchObject({ completed: 1, feesPaise: FEE, commissionPaise: 0, earnedPaise: FEE, collectedPaise: FEE, balancePaise: 0 })
    expect(past.items).toMatchObject([{ id, collectedBy: 'cash', earnedPaise: FEE }])
    const missed = historySchema.parse((await call('get', `${history}?view=missed`, owner.auth).expect(200)).body.data)
    expect(missed.items.map((one) => one.id)).not.toContain(id)
    expect(missed.totals).toEqual(past.totals)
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

const address = { label: 'Home', line: '2 Test Road', landmark: '', city: 'Indore', pincode: '452001', location: { latitude: 22.73, longitude: 75.86 } }
const topUp = (id: string, amountPaise: number) =>
  db.$transaction((tx) => postEntry(tx, { accountId: id, amountPaise, kind: 'topup', reference: `test:${randomUUID()}` }))

describe('Care at home and check-ups', () => {
  const nurse = { kind: 'nurse', name: 'Nurse visit', pricePaise: 60_000, minutes: 60, travelMinutes: 30, radiusKm: 5, capacity: 1, council: 'Test Nursing Council', registrationNumber: 'N-1' }

  it('is checked by an admin, comes only so far, and sends one nurse to one patient at a time', async () => {
    const offerId = (await call('post', `/healthcare/partner/places/${placeId}/offers`, owner.auth, nurse).expect(201)).body.data.id as string
    await call('get', `/healthcare/offers/${offerId}`).expect(404)
    await call('post', `/healthcare/admin/offers/${offerId}/decision`, admin, { decision: 'approve' }).expect(200)
    offerSchema.parse((await call('get', `/healthcare/offers/${offerId}`).expect(200)).body.data)
    const near = await call('get', '/healthcare/offers?mode=home&latitude=22.73&longitude=75.86').expect(200)
    expect(near.body.data.map(({ id }: { id: string }) => id)).toContain(offerId)
    const far = await call('get', '/healthcare/offers?mode=home&latitude=22.9&longitude=75.86').expect(200)
    expect(far.body.data.map(({ id }: { id: string }) => id)).not.toContain(offerId)

    const times = async () =>
      slotListSchema.parse((await call('get', `/healthcare/offers/${offerId}/slots?date=${tomorrow}`).expect(200)).body.data).slots.map(({ startAt }) => startAt)
    const [first, second] = await times()
    const visit = (auth: Auth, more: object = {}) =>
      book(auth, first!, { mode: 'home', offerId, doctorId: undefined, address, expectedFeePaise: nurse.pricePaise, ...more })
    await visit(customer.auth, { address: { ...address, location: { latitude: 22.9, longitude: 75.86 } } }).expect(409)
    await visit(customer.auth, { mode: 'checkup' }).expect(404)
    const other = await login('customer')
    const answers = await Promise.all([visit(customer.auth), visit(other.auth)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    const made = appointmentSchema.parse(answers.find(({ status }) => status === 201)!.body.data)
    expect(made).toMatchObject({ mode: 'home', title: 'Nurse visit', doctor: null, address })
    // The visit and the way after it are taken too.
    expect(await times()).not.toContain(second)
  })
})

describe('Online consultation', () => {
  const settings = { AGORA_APP_ID: 'a'.repeat(32), AGORA_APP_CERTIFICATE: 'b'.repeat(32) }
  afterAll(() => saveAppSettings({ AGORA_APP_ID: '', AGORA_APP_CERTIFICATE: '' }, adminId))

  /** A paid and confirmed video consultation that starts now. */
  async function consultation(person: Person) {
    await topUp(person.id, 30_000)
    const [first] = await freeTimes()
    const id = (await book(person.auth, first!, { mode: 'video', payBy: 'online', expectedFeePaise: 30_000 }).expect(201)).body.data.id as string
    await call('post', '/payments/wallet', person.auth, { orderId: id }).expect(200)
    await settlePaid(id)
    await step(id, { to: 'confirmed' }).expect(200)
    return id
  }
  const move = (orderId: string, minutes: number) =>
    db.healthAppointment.update({ where: { orderId }, data: { startAt: new Date(Date.now() + minutes * 60_000), endAt: new Date(Date.now() + (minutes + 30) * 60_000) } })

  it('needs the keys and a payment, and starts when both sides are in the call', async () => {
    await call('put', `/healthcare/partner/places/${placeId}/doctors/${doctorId}`, owner.auth, { ...doctor, onlineModes: ['video'], onlineFeePaise: 30_000 }).expect(200)
    const [first] = await freeTimes()
    await book(customer.auth, first!, { mode: 'video', payBy: 'online', expectedFeePaise: 30_000 }).expect(409)
    await saveAppSettings(settings, adminId)
    await book(customer.auth, first!, { mode: 'video', payBy: 'clinic', expectedFeePaise: 30_000 }).expect(422)
    await book(customer.auth, first!, { mode: 'audio', payBy: 'online', expectedFeePaise: 30_000 }).expect(409)

    const patient = await login('customer')
    const id = await consultation(patient)
    const join = (auth: Auth) => call('post', `/healthcare/appointments/${id}/call`, auth)
    const joinClinic = () => call('post', `/healthcare/partner/places/${placeId}/appointments/${id}/call`, owner.auth)
    await join(patient.auth).expect(409)
    await move(id, 0)
    await join(customer.auth).expect(404)
    const mine = callSchema.parse((await join(patient.auth).expect(200)).body.data)
    expect(await statusOf(id)).toBe('confirmed')
    await step(id, { to: 'no_show' }).expect(409)
    const theirs = callSchema.parse((await joinClinic().expect(200)).body.data)
    expect([theirs.channel, theirs.uid === mine.uid]).toEqual([mine.channel, false])
    expect(await statusOf(id)).toBe('arrived')
    await step(id, { to: 'completed' }).expect(200)
  })

  it('gives everything back when the doctor never joined', async () => {
    const patient = await login('customer')
    const id = await consultation(patient)
    await move(id, -60)
    await sweepAppointments()
    expect(await statusOf(id)).toBe('cancelled')
    expect(await balanceOf(patient.id)).toBe(30_000)
  })
})

describe('Chat consultation', () => {
  afterAll(() => saveAppSettings({ HEALTHCARE_RECORDS_ENABLED: '' }, adminId))

  it('needs the switch and consent, is encrypted, and only the two sides read it', async () => {
    await call('put', `/healthcare/partner/places/${placeId}/doctors/${doctorId}`, owner.auth, { ...doctor, onlineModes: ['chat'], onlineFeePaise: 0 }).expect(200)
    const patient = await login('customer')
    const chat = { mode: 'chat', payBy: 'clinic', expectedFeePaise: 0, consent: 'yes' }
    const [first] = await freeTimes()
    await book(patient.auth, first!, chat).expect(409)
    await saveAppSettings({ HEALTHCARE_RECORDS_ENABLED: 'true' }, adminId)
    await book(patient.auth, first!, { ...chat, consent: 'no' }).expect(422)
    const id = (await book(patient.auth, first!, chat).expect(201)).body.data.id as string
    await step(id, { to: 'confirmed' }).expect(200)

    const mine = `/healthcare/appointments/${id}/messages`
    const theirs = `/healthcare/partner/places/${placeId}/appointments/${id}/messages`
    const message = { id: randomUUID(), text: 'A private question' }
    await call('post', mine, patient.auth, message).expect(409)
    await db.healthAppointment.update({ where: { orderId: id }, data: { startAt: new Date(), endAt: new Date(Date.now() + 1_800_000) } })
    await call('post', mine, patient.auth, message).expect(201)
    const again = chatSchema.parse((await call('post', mine, patient.auth, message).expect(201)).body.data)
    expect(again.messages).toHaveLength(1)
    expect((await db.healthMessage.findUniqueOrThrow({ where: { id: message.id } })).text).not.toContain('private')
    await call('get', mine, customer.auth).expect(404)
    await call('get', theirs, (await login('partner')).auth).expect(404)
    expect(await statusOf(id)).toBe('confirmed')

    const answer = chatSchema.parse((await call('post', theirs, owner.auth, { id: randomUUID(), text: 'Hello' }).expect(201)).body.data)
    expect(answer.messages.map(({ isMine, text }) => [isMine, text])).toEqual([[false, message.text], [true, 'Hello']])
    expect(await statusOf(id)).toBe('arrived')
    await step(id, { to: 'completed' }).expect(200)
    await call('post', mine, patient.auth, { id: randomUUID(), text: 'Late' }).expect(409)
    expect((await call('get', mine, patient.auth).expect(200)).body.data).toMatchObject({ canWrite: false })
  })
})

describe('The first page', () => {
  it('is written by an admin and shows only the banners that are on', async () => {
    const page = async () => healthcareHomePageSchema.parse((await call('get', '/healthcare/home').expect(200)).body.data)
    const before = await page()
    expect(before.banners).toEqual([])
    const banner = { id: randomUUID(), image: '/files/public/healthcare/a.jpg', title: 'Check-ups', linkType: 'service', linkValue: 'checkup' }
    await call('put', '/healthcare/admin/banners', owner.auth, [banner]).expect(401)
    await call('put', '/healthcare/admin/banners', admin, [{ ...banner, linkValue: 'nothing' }]).expect(422)
    await call('put', '/healthcare/admin/banners', admin, [banner, { ...banner, id: randomUUID(), isActive: false }]).expect(200)
    await call('put', '/healthcare/admin/home', admin, { ...before.home, title: 'Health' }).expect(200)
    const after = await page()
    expect(after.home.title).toBe('Health')
    expect(after.banners.map(({ id }) => id)).toEqual([banner.id])
  })
})

describe('Ambulances', () => {
  const ambulance = { kind: 'basic', phone: '9000000003', registrationNumber: 'MP09 AB 1234', isDayAndNight: true, radiusKm: 10 }
  const near = async (latitude: number) =>
    ambulanceSchema.array().parse((await call('get', `/healthcare/ambulances?latitude=${latitude}&longitude=75.86`).expect(200)).body.data).map(({ id }) => id)

  it('shows a number only after an admin checked it, and only nearby', async () => {
    const path = `/healthcare/partner/places/${placeId}/ambulances`
    const id = (await call('post', path, owner.auth, ambulance).expect(201)).body.data.id as string
    expect(await near(22.73)).not.toContain(id)
    await call('post', `/healthcare/admin/ambulances/${id}/decision`, owner.auth, { decision: 'approve' }).expect(401)
    await call('post', `/healthcare/admin/ambulances/${id}/decision`, admin, { decision: 'approve' }).expect(200)
    expect(await near(22.73)).toContain(id)
    expect(await near(22.9)).not.toContain(id)
    await call('put', `${path}/${id}`, owner.auth, { ...ambulance, fareNote: 'Free' }).expect(200)
    expect(await near(22.73)).toContain(id)
    await call('put', `${path}/${id}`, owner.auth, { ...ambulance, phone: '9000000004' }).expect(200)
    expect(await near(22.73)).not.toContain(id)
  })
})

describe('Medical records', () => {
  const file = Buffer.from('%PDF-1.7 secret result')
  const add = (auth: Auth, consent = 'yes') =>
    request(app).post('/api/v1/healthcare/records').set(auth).field({ title: 'Blood test', kind: 'report', patientName: 'Ravi', consent }).attach('file', file, { filename: 'a.pdf', contentType: 'application/pdf' })
  afterAll(() => saveAppSettings({ HEALTHCARE_RECORDS_ENABLED: '' }, adminId))

  it('does not exist until it is switched on', async () => {
    await call('get', '/healthcare/records', customer.auth).expect(404)
    await add(customer.auth).expect(404)
  })

  it('is encrypted, and opens only for the customer and the clinic they chose', async () => {
    await saveAppSettings({ HEALTHCARE_RECORDS_ENABLED: 'true' }, adminId)
    const patient = await login('customer')
    await add(patient.auth, 'no').expect(422)
    const id = (await add(patient.auth).expect(201)).body.data.id as string
    const row = await db.healthRecord.findUniqueOrThrow({ where: { id } })
    expect(row.details).not.toContain('Blood')
    await call('post', `/healthcare/records/${id}/link`, customer.auth).expect(404)

    const [first] = await freeTimes()
    const appointmentId = (await book(patient.auth, first!).expect(201)).body.data.id as string
    const shared = `/healthcare/partner/places/${placeId}/appointments/${appointmentId}/records`
    expect((await call('get', shared, owner.auth).expect(200)).body.data).toEqual([])
    await call('post', `${shared}/${id}/link`, owner.auth).expect(404)
    await call('post', `/healthcare/records/${id}/shares`, patient.auth, { appointmentId }).expect(201)
    expect((await call('get', shared, owner.auth).expect(200)).body.data).toHaveLength(1)
    const link = (await call('post', `${shared}/${id}/link`, owner.auth).expect(201)).body.data.path as string
    const opened = await request(app).get(`/api/v1${link}`).buffer().expect(200)
    expect(opened.headers['cache-control']).toBe('private, no-store')
    expect(Buffer.from(opened.body as Buffer).toString()).toBe(file.toString())
    await call('get', `${link}x`).expect(404)

    const log = await call('get', `/healthcare/records/${id}/log`, patient.auth).expect(200)
    expect(log.body.data.map(({ action, by }: { action: string; by: string }) => [action, by])).toEqual([['open', 'Test Clinic'], ['share', 'You'], ['add', 'You']])

    await call('delete', `/healthcare/records/${id}/shares/${appointmentId}`, patient.auth).expect(200)
    await call('post', `${shared}/${id}/link`, owner.auth).expect(404)
    expect(ownRecordSchema.array().parse((await call('get', '/healthcare/records', patient.auth).expect(200)).body.data)[0]!.shares).toEqual([])
    await call('delete', `/healthcare/records/${id}`, patient.auth).expect(200)
    await call('get', link).expect(404)
  })
})

describe('The patient, the code at the desk and the prescription', () => {
  afterAll(() => saveAppSettings({ HEALTHCARE_RECORDS_ENABLED: '' }, adminId))
  const today = (orderId: string) => db.healthAppointment.update({ where: { orderId }, data: { startAt: new Date(), endAt: new Date(Date.now() + 1_800_000) } })

  it('gives the code to the customer only, and tells the clinic who did not come before', async () => {
    const patient = await login('customer')
    const [first, second] = await freeTimes()
    const missed = (await book(patient.auth, second!).expect(201)).body.data.id as string
    await step(missed, { to: 'confirmed' }).expect(200)
    await today(missed)
    await step(missed, { to: 'no_show' }).expect(200)

    const child = { name: 'Mina', age: 6, phone: '9000000001', gender: 'female', bookedFor: 'child' }
    const id = (await book(patient.auth, first!, { patient: child, isFollowUp: true }).expect(201)).body.data.id as string
    await step(id, { to: 'confirmed' }).expect(200)
    const mine = appointmentSchema.parse((await call('get', `/healthcare/appointments/${id}`, patient.auth).expect(200)).body.data)
    expect(mine).toMatchObject({ patient: child, isFollowUp: true, customer: null })
    expect(mine.arrivalCode).toMatch(/^\d{4}$/)
    const theirs = appointmentSchema.parse((await call('get', `/healthcare/partner/places/${placeId}/appointments/${id}`, owner.auth).expect(200)).body.data)
    expect(theirs).toMatchObject({ arrivalCode: '', hasArrivalCode: true, customer: { visits: 0, missed: 1 } })
    expect((await call('get', '/healthcare/patients', patient.auth).expect(200)).body.data).toMatchObject([child, { name: 'Ravi' }])

    await today(id)
    await step(id, { to: 'arrived', code: mine.arrivalCode === '0000' ? '0001' : '0000' }).expect(422)
    const arrived = appointmentSchema.parse((await step(id, { to: 'arrived', code: mine.arrivalCode }).expect(200)).body.data)
    expect(arrived).toMatchObject({ status: 'arrived', isArrivalChecked: true })
    await step(id, { to: 'completed', paidBy: 'cash' }).expect(200)
  })

  it('needs the switch and consent, is encrypted, and only the two sides read it', async () => {
    const patient = await login('customer')
    const [first] = await freeTimes()
    const id = (await book(patient.auth, first!).expect(201)).body.data.id as string
    const mine = `/healthcare/appointments/${id}`
    const theirs = `/healthcare/partner/places/${placeId}/appointments/${id}`
    const intake = { problem: 'A private problem', since: '3 days', consent: 'yes' }
    const written = { diagnosis: 'A private diagnosis', medicines: [{ name: 'Paracetamol', dose: '500 mg', times: ['morning'], food: 'after', days: 3 }], followUpDays: 7, approved: 'yes' }
    await call('put', `${mine}/intake`, patient.auth, intake).expect(404)
    await call('put', `${theirs}/prescription`, owner.auth, written).expect(404)
    await saveAppSettings({ HEALTHCARE_RECORDS_ENABLED: 'true' }, adminId)

    await call('put', `${mine}/intake`, patient.auth, { ...intake, consent: 'no' }).expect(422)
    await call('put', `${mine}/intake`, customer.auth, intake).expect(404)
    await call('put', `${mine}/intake`, patient.auth, intake).expect(200)
    expect((await db.healthIntake.findUniqueOrThrow({ where: { appointmentId: id } })).details).not.toContain('private')
    await call('get', `${theirs}/patient`, (await login('partner')).auth).expect(404)
    const file = patientFileSchema.parse((await call('get', `${theirs}/patient`, owner.auth).expect(200)).body.data)
    expect(file).toMatchObject({ intake: { problem: intake.problem }, prescription: null, past: [] })
    expect(file.blocked).not.toBeNull()

    await call('put', `${theirs}/prescription`, owner.auth, written).expect(409)
    await step(id, { to: 'confirmed' }).expect(200)
    await today(id)
    await step(id, { to: 'arrived' }).expect(200)
    await call('put', `${theirs}/prescription`, owner.auth, { ...written, approved: 'no' }).expect(422)
    await call('put', `${theirs}/prescription`, owner.auth, written).expect(200)
    expect((await db.healthPrescription.findUniqueOrThrow({ where: { appointmentId: id } })).details).not.toContain('private')
    const own = prescriptionSchema.parse((await call('get', `${mine}/prescription`, patient.auth).expect(200)).body.data)
    expect(own).toMatchObject({ diagnosis: written.diagnosis, doctor: { name: doctor.name, registrationNumber: doctor.registrationNumber }, patient: { name: 'Ravi' } })
    await call('get', `${mine}/prescription`, customer.auth).expect(404)
    const link = (await call('post', `${mine}/prescription/link`, patient.auth).expect(201)).body.data.path as string
    const page = await call('get', link).expect(200)
    expect(page.headers['cache-control']).toBe('private, no-store')
    expect(page.text).toContain(written.diagnosis)
    await call('get', `${link}x`).expect(404)

    await call('delete', `${mine}/intake`, patient.auth).expect(200)
    expect((await call('get', `${mine}/intake`, patient.auth).expect(200)).body.data).toBeNull()
    expect((await db.healthMedicalLog.findMany({ where: { appointmentId: id, actorId: owner.id } })).map(({ action }) => action)).toContain('file.read')
    await step(id, { to: 'completed', paidBy: 'cash' }).expect(200)
  })
})

describe('Healthcare money for the admin', () => {
  it('takes a coupon off a booking once for each customer', async () => {
    const code = `H${randomInt(1e8)}`
    const coupon = { code, usedFor: 'doctor', discountType: 'percent', percentBps: 2_000, perUserLimit: 1 }
    await call('post', '/healthcare/admin/coupons', owner.auth, coupon).expect(401)
    await call('post', '/healthcare/admin/coupons', admin, coupon).expect(201)
    const buyer = await login('customer')
    const [first] = await freeTimes()
    await book(buyer.auth, first!, { couponCode: code }).expect(409)
    const more = { couponCode: code, expectedFeePaise: FEE * 0.8 }
    const booked = appointmentSchema.parse((await book(buyer.auth, first!, more).expect(201)).body.data)
    expect(booked).toMatchObject({ feePaise: FEE * 0.8, couponPaise: FEE * 0.2 })
    await book(buyer.auth, (await freeTimes())[0]!, more).expect(409)
    await call('post', `/healthcare/appointments/${booked.id}/cancel`, buyer.auth, {}).expect(200)
  })

  it('holds the money of a payout request until an admin answers', async () => {
    await postEntry(db, { accountId: owner.id, amountPaise: 100_000, kind: 'healthcare.appointment', reference: `test:${randomUUID()}` })
    const before = await balanceOf(owner.id)
    const path = '/healthcare/partner/withdrawals'
    const body = { amountPaise: 60_000, payTo: { type: 'upi', upiId: 'clinic@upi' } }
    const twice = await Promise.all([call('post', path, owner.auth, body), call('post', path, owner.auth, body)])
    expect(twice.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(await balanceOf(owner.id)).toBe(before - 60_000)
    const listed = adminHealthWithdrawalSchema.array().parse((await call('get', '/healthcare/admin/withdrawals?status=requested', admin).expect(200)).body.data)
    const first = ownerMoneySchema.parse((await call('get', path, owner.auth).expect(200)).body.data).requests[0]!
    expect(listed.find(({ id }) => id === first.id)?.payTo).toEqual(body.payTo)
    const answer = (id: string, sent: object) => call('post', `/healthcare/admin/withdrawals/${id}/answer`, admin, sent)
    await answer(first.id, { to: 'paid', reference: 'UTR1' }).expect(409)
    await answer(first.id, { to: 'rejected', reason: 'Wrong UPI' }).expect(200)
    expect(await balanceOf(owner.id)).toBe(before)
    const second = ownerMoneySchema.parse((await call('post', path, owner.auth, body).expect(201)).body.data).requests[0]!
    await answer(second.id, { to: 'approved' }).expect(200)
    await answer(second.id, { to: 'paid', reference: 'UTR2' }).expect(200)
    const rows = settlementSchema.array().parse((await call('get', '/healthcare/admin/settlements', admin).expect(200)).body.data)
    expect(rows.find(({ ownerId }) => ownerId === owner.id)).toMatchObject({ paidPaise: 60_000, balancePaise: before - 60_000 })
  })

  it('gives reports and payments to admins only, and records who looked', async () => {
    const today = dateOf(new Date())
    const path = `/healthcare/admin/report?from=${today}&to=${today}`
    await call('get', path, owner.auth).expect(401)
    healthReportSchema.parse((await call('get', path, admin).expect(200)).body.data)
    for (const view of ['all', 'online', 'clinic', 'refunded']) {
      healthPaymentSchema.array().parse((await call('get', `/healthcare/admin/payments?view=${view}`, admin).expect(200)).body.data)
    }
    expect(await db.auditLog.count({ where: { action: 'healthcare.payments.read', actorId: adminId } })).toBe(4)
    await call('get', '/healthcare/admin/reviews', admin).expect(200)
  })
})
