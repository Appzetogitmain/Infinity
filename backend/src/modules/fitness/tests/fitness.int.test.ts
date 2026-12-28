import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { fitnessModule } from '../fitness.module'
import { onBookingPaid } from '../bookings.service'
import { onMembershipPaid } from '../memberships.service'
import { DAY, HOUR, addDays, dayIn } from '../rules'
import { sweep } from '../sweep'

/** Needs a database, so only GitHub runs it. */
type Auth = { Authorization: string }
type Person = { auth: Auth; id: string }
const call = (method: 'get' | 'post' | 'put' | 'patch', path: string, auth?: Auth, body?: object) => {
  const sent = request(app)[method](`/api/v1/fitness${path}`).set(auth ?? {}).set('Idempotency-Key', randomUUID())
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + DAY)

async function person(role: string): Promise<Person> {
  const token = newToken()
  const { id } = await db.account.create({
    data: { phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role, name: 'Test person', sessions: { create: { tokenHash: hashToken(token), expiresAt } } },
  })
  return { id, auth: { Authorization: `Bearer ${token}` } }
}

let admin: Auth
let owner: Person
let venueId: string
const price = 20_000

beforeAll(async () => {
  expect(fitnessModule.id).toBe('fitness')
  const token = newToken()
  await db.adminUser.create({
    data: {
      email: `fitness-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { Authorization: `Bearer ${token}` }
  owner = await person('partner')
  const venue = await call('post', '/partner/venues', owner.auth, {
    name: 'Test Gym', ownerName: 'Test Owner', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh',
    pincode: '452001', location: { latitude: 22.72, longitude: 75.86 }, dayPassPaise: 15_000,
  }).expect(201)
  venueId = venue.body.data.id
  await call('get', `/venues/${venueId}`).expect(404)
  await call('post', `/admin/venues/${venueId}/approve`, admin).expect(200)
  await call('put', `/admin/venues/${venueId}/commission`, admin, { commissionBps: 1_000 }).expect(200)
  await call('get', `/venues/${venueId}`).expect(200)
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

const addClass = async (capacity: number, inHours = 24, more = {}) =>
  (
    await call('post', `/partner/venues/${venueId}/sessions`, owner.auth, {
      name: 'Morning Zumba', category: 'zumba', trainerName: 'Meera', startsAt: new Date(Date.now() + inHours * HOUR).toISOString(),
      lengthMinutes: 60, pricePaise: price, capacity, ...more,
    }).expect(201)
  ).body.data[0].id as string
const book = (who: Person, sessionId: string, more = {}) =>
  call('post', '/bookings', who.auth, { sessionId, expectedTotalPaise: price, cautionRead: true, joinWaitlist: true, ...more })
const payBooking = (id: string) => db.$transaction((tx) => onBookingPaid(tx, id, price))
const balance = async (who: Person) =>
  (await db.walletEntry.aggregate({ where: { accountId: who.id }, _sum: { amountPaise: true } }))._sum.amountPaise ?? 0

describe('classes', () => {
  it('gives the last place to one of two people and makes the other number 1 on the waitlist', async () => {
    const sessionId = await addClass(1)
    const [a, b] = [await person('customer'), await person('customer')]
    const answers = await Promise.all([book(a, sessionId), book(b, sessionId)])
    expect(answers.map(({ body }) => body.data.status).sort()).toEqual(['awaiting_payment', 'waitlisted'])
    expect(answers.map(({ body }) => body.data.waitlistNumber).filter(Boolean)).toEqual([1])
    expect((await db.fitnessSession.findUniqueOrThrow({ where: { id: sessionId } })).held).toBe(1)
  })

  it('offers a freed place, passes it on when nobody answers, and gives the money back', async () => {
    const sessionId = await addClass(1)
    const [a, b, c] = [await person('customer'), await person('customer'), await person('customer')]
    const first = (await book(a, sessionId)).body.data.id
    expect(await payBooking(first)).toBe(true)
    expect(await payBooking(first)).toBe(false)
    expect((await call('get', `/bookings/${first}`, a.auth)).body.data.status).toBe('confirmed')
    const second = (await book(b, sessionId)).body.data.id
    const third = (await book(c, sessionId)).body.data.id

    await call('post', `/bookings/${first}/cancel`, a.auth).expect(200)
    expect(await balance(a)).toBe(price)
    expect((await call('get', `/bookings/${second}`, b.auth)).body.data).toMatchObject({ isOffered: true, status: 'waitlisted' })

    await db.fitnessBooking.update({ where: { orderId: second }, data: { deadlineAt: new Date(Date.now() - 1000) } })
    await call('post', `/bookings/${second}/accept`, b.auth).expect(409)
    await sweep()
    expect((await call('get', `/bookings/${second}`, b.auth)).body.data.status).toBe('expired')
    const taken = await call('post', `/bookings/${third}/accept`, c.auth).expect(200)
    expect(taken.body.data.status).toBe('awaiting_payment')
    expect((await db.fitnessSession.findUniqueOrThrow({ where: { id: sessionId } })).held).toBe(1)
  })

  it('counts guests, refuses overlaps and hides the booking from others', async () => {
    const sessionId = await addClass(2)
    const [a, b] = [await person('customer'), await person('customer')]
    await book(a, sessionId, { guests: ['Ravi', 'Kabir'], expectedTotalPaise: price * 3 }).expect(409)
    const mine = await book(a, sessionId, { guests: ['Ravi'], expectedTotalPaise: price * 2 }).expect(201)
    await call('get', `/bookings/${mine.body.data.id}`, b.auth).expect(404)
    await book(b, sessionId, { joinWaitlist: false }).expect(409)
    const other = await addClass(5)
    const refused = await book(a, other).expect(409)
    expect(refused.body.code ?? refused.body.error?.code).toBe('OVERLAPS')
  })

  it('gives everyone their money back when the class is cancelled', async () => {
    const sessionId = await addClass(3, 2)
    const a = await person('customer')
    const id = (await book(a, sessionId)).body.data.id
    await payBooking(id)
    await call('post', `/partner/venues/${venueId}/sessions/${sessionId}/cancel`, owner.auth, { reason: 'The music system failed.' }).expect(200)
    expect((await call('get', `/bookings/${id}`, a.auth)).body.data).toMatchObject({ status: 'cancelled', refundPaise: price })
    expect(await balance(a)).toBe(price)
  })

  it('offers the new places of a bigger class at once', async () => {
    const sessionId = await addClass(1, 26)
    const [a, b] = [await person('customer'), await person('customer')]
    await book(a, sessionId).expect(201)
    const waiting = (await book(b, sessionId)).body.data.id
    await call('patch', `/partner/venues/${venueId}/sessions/${sessionId}`, owner.auth, { capacity: 2, note: '', trainerName: 'Meera' }).expect(200)
    expect((await call('get', `/bookings/${waiting}`, b.auth)).body.data.isOffered).toBe(true)
  })

  it('shows paid day passes to the owner only', async () => {
    const a = await person('customer')
    const day = dayIn(new Date())
    const pass = await call('post', '/day-passes', a.auth, { venueId, day, expectedTotalPaise: 15_000, cautionRead: true }).expect(201)
    const path = `/partner/venues/${venueId}/day-passes?from=${day}&to=${day}`
    expect((await call('get', path, owner.auth).expect(200)).body.data).toEqual([])
    await db.$transaction((tx) => onBookingPaid(tx, pass.body.data.id, 15_000))
    await sweep()
    expect((await call('get', path, owner.auth)).body.data).toMatchObject([{ id: pass.body.data.id, status: 'confirmed' }])
    await call('get', path, (await person('partner')).auth).expect(404)
    await call('post', `/partner/venues/${venueId}/bookings/${pass.body.data.id}/no-show`, owner.auth).expect(409)
  })

  it('needs an introduction first', async () => {
    const sessionId = await addClass(3, 30, { category: 'crossfit', entry: 'after_introduction' })
    await book(await person('customer'), sessionId).expect(409)
  })
})

describe('memberships and the door', () => {
  it('sells, freezes by exactly the days, lets in once per code and pays month by month', async () => {
    const plan = await call('post', `/partner/venues/${venueId}/plans`, owner.auth, {
      name: 'Quarter', months: 3, pricePaise: 300_000, joiningFeePaise: 50_000, freezeDays: 15, includesClasses: true,
    }).expect(201)
    const a = await person('customer')
    const today = dayIn(new Date())
    const order = { planId: plan.body.data.id, startDay: today, expectedTotalPaise: 350_000, cautionRead: true }
    await call('post', '/memberships', a.auth, { ...order, expectedTotalPaise: 1 }).expect(409)
    const { id, endDay } = (await call('post', '/memberships', a.auth, order).expect(201)).body.data
    expect(await db.$transaction((tx) => onMembershipPaid(tx, id, 350_000))).toBe(true)
    expect((await call('get', `/memberships/${id}`, a.auth)).body.data.status).toBe('active')
    await call('post', '/memberships', a.auth, order).expect(409)

    const free = await book(a, await addClass(5, 50), { useMembership: true, expectedTotalPaise: 0 }).expect(201)
    expect(free.body.data.status).toBe('confirmed')

    const { code } = (await call('post', '/entry-code', a.auth, { kind: 'membership', id }).expect(201)).body.data
    await call('post', `/partner/venues/${venueId}/check-ins`, owner.auth, { code }).expect(201)
    await call('post', `/partner/venues/${venueId}/check-ins`, owner.auth, { code }).expect(400)

    const frozen = await call('post', `/memberships/${id}/freeze`, a.auth, { from: today, to: addDays(today, 9) }).expect(200)
    expect(frozen.body.data).toMatchObject({ status: 'frozen', endDay: addDays(endDay, 10), freezeDaysLeft: 5 })
    expect((await call('get', `/bookings/${free.body.data.id}`, a.auth)).body.data.status).toBe('cancelled')
    await call('post', '/entry-code', a.auth, { kind: 'membership', id }).expect(409)
    const resumed = await call('post', `/memberships/${id}/resume`, a.auth).expect(200)
    expect(resumed.body.data).toMatchObject({ status: 'active', endDay, freezeDaysLeft: 15 })

    const { laterPaise } = (await call('get', `/partner/venues/${venueId}/earnings`, owner.auth).expect(200)).body.data
    expect(laterPaise).toBe(300_000)
  })

  it('moves the end by the closed days, cancels what is booked on them, and takes them back', async () => {
    const plan = await call('post', `/partner/venues/${venueId}/plans`, owner.auth, { name: 'Month', months: 1, pricePaise: 100_000 }).expect(201)
    const a = await person('customer')
    const today = dayIn(new Date())
    const order = { planId: plan.body.data.id, startDay: today, expectedTotalPaise: 100_000, cautionRead: true }
    const { id, endDay } = (await call('post', '/memberships', a.auth, order).expect(201)).body.data
    await db.$transaction((tx) => onMembershipPaid(tx, id, 100_000))
    await call('get', `/memberships/${id}`, a.auth).expect(200)
    const sessionId = await addClass(3, 10 * 24)
    const booked = (await book(a, sessionId).expect(201)).body.data.id
    await payBooking(booked)
    await sweep()

    const from = dayIn(new Date(Date.now() + 10 * DAY))
    const closure = { from, to: addDays(from, 4), reason: 'New floor.' }
    const path = `/partner/venues/${venueId}/closures`
    const [saved] = (await call('post', path, owner.auth, closure).expect(201)).body.data
    await call('post', path, owner.auth, closure).expect(422)
    expect((await call('get', `/memberships/${id}`, a.auth)).body.data).toMatchObject({ endDay: addDays(endDay, 5), closedDays: 5, closure })
    expect((await call('get', `/bookings/${booked}`, a.auth)).body.data).toMatchObject({ status: 'cancelled', refundPaise: price })
    await call('post', '/day-passes', a.auth, { venueId, day: from, expectedTotalPaise: 15_000, cautionRead: true }).expect(422)
    expect((await call('get', `/venues/${venueId}`)).body.data.venue.closures).toEqual([closure])

    await call('post', `${path}/${saved.id}/end`, (await person('partner')).auth).expect(404)
    await call('post', `${path}/${saved.id}/end`, owner.auth).expect(200)
    expect((await call('get', `/memberships/${id}`, a.auth)).body.data).toMatchObject({ endDay, closedDays: 0, closure: null })

    const ended = await call('post', `/partner/venues/${venueId}/members/${id}/end`, owner.auth, { reason: 'Moving out.' }).expect(200)
    expect(ended.body.data.status).toBe('cancelled')
    expect(ended.body.data.refundPaise).toBeGreaterThan(90_000)
  })

  it('lets a customer cancel for free when the trainer changed after booking', async () => {
    const sessionId = await addClass(3, 2)
    const [a, b] = [await person('customer'), await person('customer')]
    const first = (await book(a, sessionId).expect(201)).body.data.id
    await payBooking(first)
    const change = { trainerName: 'Kabir', note: '', capacity: 3 }
    await call('patch', `/partner/venues/${venueId}/sessions/${sessionId}`, owner.auth, change).expect(200)
    const second = (await book(b, sessionId).expect(201)).body.data.id
    await payBooking(second)
    expect((await call('get', `/bookings/${first}`, a.auth)).body.data).toMatchObject({ cancelRefundPaise: price, session: { trainerBefore: 'Meera' } })
    expect((await call('get', `/bookings/${second}`, b.auth)).body.data).toMatchObject({ cancelRefundPaise: 0, session: { trainerBefore: '' } })
    await call('post', `/bookings/${first}/cancel`, a.auth, {}).expect(200)
    expect(await balance(a)).toBe(price)
  })

  it('never writes down a payout above what is due, and keeps other partners out', async () => {
    const { duePaise } = (await call('get', `/admin/money/${venueId}`, admin).expect(200)).body.data
    expect(duePaise).toBeGreaterThan(0)
    await call('post', `/admin/money/${venueId}/payouts`, admin, { amountPaise: duePaise + 1, reference: 'UTR0001' }).expect(422)
    const paid = await call('post', `/admin/money/${venueId}/payouts`, admin, { amountPaise: duePaise, reference: 'UTR0001' }).expect(201)
    expect(paid.body.data.duePaise).toBe(0)
    const stranger = await person('partner')
    await call('get', `/partner/venues/${venueId}/earnings`, stranger.auth).expect(404)
    await call('get', '/admin/summary', stranger.auth).expect(401)
  })
})
