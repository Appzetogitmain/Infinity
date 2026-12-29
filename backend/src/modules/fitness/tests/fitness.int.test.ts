import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { serviceIds } from '@contracts/fitness/services'
import { rulesFor } from '@contracts/partners'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { documentLists } from '@/core/partners-kyc/partners.service'
import { fitnessModule } from '../fitness.module'
import { onBookingPaid } from '../bookings.service'
import { onMembershipPaid } from '../memberships.service'
import { onPackagePaid } from '../packages.service'
import { DAY, HOUR, addDays, dayIn } from '../rules'
import { sweep } from '../sweep'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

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
  await call('put', `/partner/venues/${venueId}/setup`, owner.auth, { services: serviceIds, workplace: 'both', travelKm: 10, travelFeePaise: 5_000 }).expect(200)
  await call('get', `/venues/${venueId}`).expect(404)
  await call('post', `/admin/venues/${venueId}/approve`, admin).expect(200)
  await call('put', `/admin/venues/${venueId}/commission`, admin, { commissionBps: 1_000 }).expect(200)
  await call('get', `/venues/${venueId}`).expect(200)
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

/** Each class has its own trainer: nobody gives two at once. */
let trainers = 0
const addClass = async (capacity: number, inHours = 24, more = {}) =>
  (
    await call('post', `/partner/venues/${venueId}/sessions`, owner.auth, {
      name: 'Morning Zumba', category: 'zumba', trainerName: `Meera ${++trainers}`, startsAt: new Date(Date.now() + inHours * HOUR).toISOString(),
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
    expect((await call('get', `/bookings/${first}`, a.auth)).body.data).toMatchObject({ cancelRefundPaise: price, session: { trainerBefore: expect.stringMatching(/^Meera/) } })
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

describe('courts, trainers and lessons', () => {
  const day = addDays(dayIn(new Date()), 2)
  const resource = async (more: object) =>
    (
      await call('post', `/partner/venues/${venueId}/resources`, owner.auth, {
        pricePaise: price, openTime: '06:00', closeTime: '10:00', days: [0, 1, 2, 3, 4, 5, 6], ...more,
      }).expect(201)
    ).body.data.id as string
  const court = (name: string, more = {}) => resource({ kind: 'space', name, skills: ['Football'], capacity: 10, ...more })
  const hours = async (id: string) => (await call('get', `/resources/${id}/slots?day=${day}`).expect(200)).body.data as { startsAt: string; isFree: boolean }[]
  const take = (who: Person, resourceId: string, startsAt: string, more = {}) =>
    call('post', '/slot-bookings', who.auth, { resourceId, startsAt, expectedTotalPaise: price, cautionRead: true, ...more })

  it('sells an hour once, blocks both halves with the whole, and frees it again', async () => {
    const whole = await court('Turf')
    const [a, b] = [await court('Half A', { parentId: whole }), await court('Half B', { parentId: whole })]
    const first = (await hours(whole))[0]!.startsAt
    const [x, y] = [await person('customer'), await person('customer')]
    const answers = await Promise.all([take(x, whole, first), take(y, whole, first)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    for (const half of [a, b]) expect((await hours(half))[0]!.isFree).toBe(false)
    const [won, who] = answers[0].status === 201 ? [answers[0], x] : [answers[1], y]
    await call('post', `/bookings/${won.body.data.id}/cancel`, who.auth).expect(200)
    expect((await hours(whole))[0]!.isFree).toBe(true)

    await take(x, a, first).expect(201)
    expect([(await hours(whole))[0]!.isFree, (await hours(b))[0]!.isFree]).toEqual([false, true])
  })

  it('pays everyone back when a court is closed', async () => {
    const id = await court('Court to close')
    const who = await person('customer')
    const booking = (await take(who, id, (await hours(id))[0]!.startsAt).expect(201)).body.data.id
    await payBooking(booking)
    await call('post', `/partner/venues/${venueId}/resources/${id}/close`, owner.auth, { from: day, to: day, reason: 'The floor is wet.' }).expect(200)
    expect((await call('get', `/bookings/${booking}`, who.auth)).body.data).toMatchObject({ status: 'cancelled', refundPaise: price })
    expect((await hours(id)).some(({ isFree }) => isFree)).toBe(false)
  })

  it('lets only a trainer who is approved for children teach them, and asks for a guardian', async () => {
    const trainerId = await resource({ kind: 'trainer', name: 'Dev', skills: ['Swimming'], certificate: 'Test 12345' })
    await call('get', `/resources/${trainerId}`).expect(404)
    const lesson = {
      name: 'Kids', category: 'swimming', trainerName: 'Dev', startsAt: `${day}T12:00:00Z`, lengthMinutes: 45, pricePaise: 0, capacity: 2,
      minAge: 6, maxAge: 12, coaches: 1, learnersPerCoach: 2, safety: 'Lifeguard', trainerId,
    }
    await call('post', `/admin/trainers/${trainerId}/approve`, admin, { childSafe: false }).expect(200)
    await call('post', `/partner/venues/${venueId}/sessions`, owner.auth, lesson).expect(422)
    await call('post', `/admin/trainers/${trainerId}/approve`, admin, { childSafe: true }).expect(200)
    const sessionId = (await call('post', `/partner/venues/${venueId}/sessions`, owner.auth, lesson).expect(201)).body.data[0].id
    await call('post', `/partner/venues/${venueId}/sessions`, owner.auth, lesson).expect(409)

    const parent = await person('customer')
    const child = { name: 'Aarav', age: 8, guardianName: 'Asha', guardianPhone: '9000000002' }
    const join = (learner: object) => book(parent, sessionId, { expectedTotalPaise: 0, joinWaitlist: false, learner })
    await join({ name: 'Aarav', age: 8 }).expect(422)
    await join({ ...child, age: 13 }).expect(422)
    expect((await join(child).expect(201)).body.data.learner).toEqual(child)
    await join({ ...child, name: 'Meera' }).expect(201)
    await join({ ...child, name: 'Kabir' }).expect(409)
  })
})

describe('an upgrade on a real database', () => {
  it('moves the bookings and ends the old membership without a refund', async () => {
    const plan = async (name: string, pricePaise: number) =>
      (await call('post', `/partner/venues/${venueId}/plans`, owner.auth, { name, months: 1, pricePaise, includesClasses: true, refundUnused: true }).expect(201)).body.data.id
    const who = await person('customer')
    const today = dayIn(new Date())
    const buy = (planId: string, expectedTotalPaise: number, more = {}) => call('post', '/memberships', who.auth, { planId, startDay: today, expectedTotalPaise, cautionRead: true, ...more })
    const old = (await buy(await plan('Basic', 100_000), 100_000).expect(201)).body.data.id
    await db.$transaction((tx) => onMembershipPaid(tx, old, 100_000))
    await call('get', `/memberships/${old}`, who.auth).expect(200)
    const class1 = (await book(who, await addClass(5, 70), { useMembership: true, expectedTotalPaise: 0 }).expect(201)).body.data.id

    const better = await plan('Plus', 200_000)
    const { totalPaise } = (await call('get', `/memberships/quote?planId=${better}&startDay=${today}&upgradeFrom=${old}`, who.auth).expect(200)).body.data
    expect(totalPaise).toBeLessThan(200_000)
    const next = (await buy(better, totalPaise, { upgradeFrom: old }).expect(201)).body.data.id
    await call('post', `/memberships/${old}/cancel`, who.auth).expect(409)
    await db.$transaction((tx) => onMembershipPaid(tx, next, totalPaise))
    expect((await call('get', `/memberships/${next}`, who.auth)).body.data.status).toBe('active')
    expect((await call('get', `/memberships/${old}`, who.auth)).body.data).toMatchObject({ status: 'cancelled', refundPaise: 0 })
    expect((await call('get', `/bookings/${class1}`, who.auth)).body.data).toMatchObject({ status: 'confirmed', usesMembership: true })
    expect(await balance(who)).toBe(0)
  })
})

/* ---------- Release 3 ---------- */

const venuePath = () => `/partner/venues/${venueId}`
const payPackage = (id: string, paise: number) => db.$transaction((tx) => onPackagePaid(tx, id, paise))
const approvedTrainer = async (name: string) => {
  const made = await call('post', `${venuePath()}/resources`, owner.auth, {
    kind: 'trainer', name, skills: ['Strength'], pricePaise: 49_900, openTime: '06:00', closeTime: '22:00', days: [0, 1, 2, 3, 4, 5, 6], certificate: 'Test certificate 1',
  }).expect(201)
  await call('post', `/admin/trainers/${made.body.data.id}/approve`, admin, { childSafe: false }).expect(200)
  return made.body.data.id as string
}
const freeSlots = async (id: string, inDays: number) =>
  ((await call('get', `/resources/${id}/slots?day=${addDays(dayIn(new Date()), inDays)}`).expect(200)).body.data as { startsAt: string; isFree: boolean }[]).filter(({ isFree }) => isFree)

describe('a package of sessions', () => {
  it('gives each session once and takes it back once', async () => {
    const who = await person('customer')
    const trainer = await approvedTrainer('Package Trainer')
    const offer = await call('post', `${venuePath()}/offers`, owner.auth, { service: 'personal_training', name: 'Two sessions', sessions: 2, validDays: 45, pricePaise: 80_000 }).expect(201)
    const bought = await call('post', '/packages', who.auth, { offerId: offer.body.data.id, expectedTotalPaise: 80_000, cautionRead: true }).expect(201)
    const id = bought.body.data.id
    expect(await payPackage(id, 80_000)).toBe(true)
    expect(await payPackage(id, 80_000)).toBe(false)
    expect((await call('get', `/packages/${id}`, who.auth)).body.data).toMatchObject({ status: 'active', left: 2 })
    const slots = await freeSlots(trainer, 3)
    const bookOne = (i: number) => call('post', '/slot-bookings', who.auth, { resourceId: trainer, startsAt: slots[i]!.startsAt, packageId: id, expectedTotalPaise: 0, cautionRead: true })
    const first = await bookOne(0).expect(201)
    // Two at once for the one session that is left.
    const both = await Promise.all([bookOne(1), bookOne(2)])
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409])
    const cancel = () => call('post', `/bookings/${first.body.data.id}/cancel`, who.auth, {})
    const twice = await Promise.all([cancel(), cancel()])
    expect(twice.filter(({ status }) => status === 200)).toHaveLength(1)
    expect((await call('get', `/packages/${id}`, who.auth)).body.data.left).toBe(1)
  })
})

describe('a batch', () => {
  it('sells its last place once, on every date, and pays back a date that is cancelled', async () => {
    const day = (i: number) => addDays(dayIn(new Date()), i)
    const made = await call('post', `${venuePath()}/batches`, owner.auth, {
      name: 'Learn to swim', category: 'swimming', trainerName: 'Batch Coach', pricePaise: 100_000, capacity: 1, fromDay: day(2), toDay: day(5), days: [0, 1, 2, 3, 4, 5, 6], time: '06:00', lengthMinutes: 60,
    }).expect(201)
    const batch = made.body.data
    expect(batch.dates).toHaveLength(4)
    const people = await Promise.all([person('customer'), person('customer')])
    const join = await Promise.all(people.map((who) => call('post', '/enrolments', who.auth, { batchId: batch.id, expectedTotalPaise: 100_000, cautionRead: true })))
    expect(join.map(({ status }) => status).sort()).toEqual([201, 409])
    const at = join.findIndex(({ status }) => status === 201)
    await payPackage(join[at]!.body.data.id, 100_000)
    await call('get', `/packages/${join[at]!.body.data.id}`, people[at]!.auth).expect(200)
    // Its dates cannot be booked one by one.
    await call('post', '/bookings', people[1 - at]!.auth, { sessionId: batch.dates[0].sessionId, expectedTotalPaise: 0, cautionRead: true }).expect(404)
    await call('post', `${venuePath()}/sessions/${batch.dates[0].sessionId}/cancel`, owner.auth, { reason: 'Pool repair' }).expect(200)
    await sweep()
    expect(await balance(people[at]!)).toBe(25_000)
  })
})

describe('the desk', () => {
  it('sells a plan for cash: it runs at once, is found by phone, and is never part of a payout', async () => {
    const who = await person('customer')
    const { phone } = await db.account.findUniqueOrThrow({ where: { id: who.id } })
    const plan = await call('post', `${venuePath()}/plans`, owner.auth, { name: 'Desk plan', months: 1, pricePaise: 150_000 }).expect(201)
    const due = (await call('get', `${venuePath()}/earnings`, owner.auth)).body.data.earnedPaise
    await call('post', `${venuePath()}/offline-sales`, owner.auth, { phone, name: 'Walk In', method: 'cash', planId: plan.body.data.id, expectedTotalPaise: 150_000 }).expect(201)
    const [member] = (await call('get', '/memberships', who.auth)).body.data
    expect(member).toMatchObject({ status: 'active', paymentStatus: 'offline' })
    expect((await call('get', `${venuePath()}/earnings`, owner.auth)).body.data.earnedPaise).toBe(due)
    const letIn = () => call('post', `${venuePath()}/members/${member.id}/check-in`, owner.auth, { reason: 'Phone at home' })
    const twice = await Promise.all([letIn(), letIn()])
    expect(twice.map(({ status }) => status).sort()).toEqual([201, 409])
  })
  it('gives each role only what it may do, also when it asks the server directly', async () => {
    const reception = await person('partner')
    const { phone } = await db.account.findUniqueOrThrow({ where: { id: reception.id } })
    await call('get', `${venuePath()}/visits`, reception.auth).expect(404)
    await call('post', `${venuePath()}/staff`, owner.auth, { phone, name: 'Front Desk', role: 'receptionist' }).expect(201)
    await call('get', `${venuePath()}/visits`, reception.auth).expect(404)
    const [invite] = (await call('get', '/partner/invites', reception.auth)).body.data
    await call('post', `/partner/invites/${invite.id}/accept`, reception.auth).expect(200)
    await call('get', `${venuePath()}/visits`, reception.auth).expect(200)
    for (const path of ['earnings', 'report?from=2027-01-01&to=2027-01-02', 'staff', `clients/${reception.id}/progress`]) await call('get', `${venuePath()}/${path}`, reception.auth).expect(403)
  })
})

describe('a service that is switched off', () => {
  it('stops new sales and keeps what was sold', async () => {
    const who = await person('customer')
    const id = await addClass(5)
    const booking = await book(who, id).expect(201)
    await payBooking(booking.body.data.id)
    const setup = (services: string[]) => call('put', `${venuePath()}/setup`, owner.auth, { services, workplace: 'both', travelKm: 10, travelFeePaise: 5_000 }).expect(200)
    await setup(serviceIds.filter((one) => one !== 'zumba'))
    await book(await person('customer'), id).expect(404)
    expect((await call('get', `/bookings/${booking.body.data.id}`, who.auth)).body.data.status).toBe('confirmed')
    const again = await setup([...serviceIds])
    expect(again.body.data.services.find((one: { service: string }) => one.service === 'zumba')).toMatchObject({ isOn: true, approvalStatus: 'approved' })
    await book(await person('customer'), id).expect(201)
  })
})

describe('joining', () => {
  const services = ['yoga', 'zumba']
  /** A partner who sent papers, then filled in a gym with two services while they are checked. */
  async function joins(hasPapers: boolean) {
    const who = await person('partner')
    await db.partnerProfile.create({ data: { accountId: who.id, ownerName: 'New Owner', email: '', addressLine: '1 Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001' } })
    const signup = await db.partnerApplication.create({ data: { accountId: who.id, service: 'fitness', businessName: 'New Gym', offers: ['Yoga'], status: 'pending', submittedAt: new Date() } })
    if (hasPapers) {
      const keys = rulesFor(await documentLists(), 'fitness').map(({ key }) => key)
      await db.partnerDocument.createMany({ data: keys.map((key) => ({ accountId: who.id, key, fileName: `${key}.jpg`, filePath: `test/${key}.jpg` })) })
    }
    const made = await call('post', '/partner/venues', who.auth, {
      name: 'New Gym', ownerName: 'New Owner', phone: '9000000003', addressLine: '1 Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001', location: { latitude: 22.72, longitude: 75.86 },
    }).expect(201)
    const id = made.body.data.id as string
    await call('put', `/partner/venues/${id}/setup`, who.auth, { services }).expect(200)
    const listed = async () => (await call('get', '/admin/venues', admin)).body.data.find((one: { id: string }) => one.id === id)
    return { id, listed, signup, who }
  }
  type Service = { service: string; isOn: boolean; approvalStatus: string }

  it('is one approval for the papers, the gym and all its services, and a service that is added later waits for its own', async () => {
    const { id, listed, signup, who } = await joins(true)
    expect(await listed()).toMatchObject({ approvalStatus: 'pending', signup: { id: signup.id, status: 'pending' } })
    await call('post', `/admin/venues/${id}/services/approve`, admin, { services }).expect(409)
    await call('post', `/admin/venues/${id}/approve`, admin).expect(200)
    const open = await listed()
    expect(open).toMatchObject({ approvalStatus: 'approved', isActive: true, signup: { status: 'approved' } })
    expect(open.services.map((one: Service) => [one.service, one.approvalStatus])).toEqual([['yoga', 'approved'], ['zumba', 'approved']])

    const flip = (service: string, isOn: boolean) => call('put', `/partner/venues/${id}/services/${service}`, who.auth, { isOn })
    const stateOf = (answer: { body: { data: { services: Service[] } } }, name: string) => answer.body.data.services.find(({ service }) => service === name)
    // An approved one is off and on at once. New ones wait, and are approved together.
    expect(stateOf(await flip('zumba', false).expect(200), 'zumba')).toMatchObject({ isOn: false, approvalStatus: 'approved' })
    expect(stateOf(await flip('zumba', true).expect(200), 'zumba')).toMatchObject({ isOn: true, approvalStatus: 'approved' })
    expect(stateOf(await flip('pilates', true).expect(200), 'pilates')).toMatchObject({ isOn: true, approvalStatus: 'pending' })
    await flip('meditation', true).expect(200)
    await flip('home_training', true).expect(409)
    await call('post', `/admin/venues/${id}/services/approve`, admin, { services: ['pilates', 'meditation'] }).expect(200)
    expect((await listed()).services.every((one: Service) => one.approvalStatus === 'approved')).toBe(true)
    // Someone else's gym is not theirs to change.
    await call('put', `/partner/venues/${id}/services/yoga`, owner.auth, { isOn: false }).expect(404)
  })

  it('refuses while a required paper is missing, and opens nothing', async () => {
    const { id, listed } = await joins(false)
    const answer = await call('post', `/admin/venues/${id}/approve`, admin).expect(409)
    expect(answer.body.code).toBe('DOCUMENTS_MISSING')
    expect(await listed()).toMatchObject({ approvalStatus: 'pending', signup: { status: 'pending' } })
  })

  it('sends a rejected service again when it is switched on, and keeps the last one on', async () => {
    const { id, who } = await joins(true)
    await call('post', `/admin/venues/${id}/approve`, admin).expect(200)
    await call('post', `/admin/venues/${id}/services/zumba/answer`, admin, { isApproved: false, reason: 'No certificate' }).expect(200)
    const flip = (service: string, isOn: boolean) => call('put', `/partner/venues/${id}/services/${service}`, who.auth, { isOn })
    expect((await flip('yoga', false).expect(409)).body.code).toBe('LAST_SERVICE')
    const again = await flip('zumba', true).expect(200)
    expect(again.body.data.services.find(({ service }: Service) => service === 'zumba')).toMatchObject({ isOn: true, approvalStatus: 'pending', rejectionReason: '' })
  })
})

describe('progress', () => {
  it('is read by a venue only while the customer shares it', async () => {
    const who = await person('customer')
    await call('post', '/progress/measurements', who.auth, { day: dayIn(new Date()), weightGrams: 56_000 }).expect(201)
    const read = () => call('get', `${venuePath()}/clients/${who.id}/progress`, owner.auth)
    await read().expect(403)
    await call('put', `/progress/shares/${venueId}`, who.auth, { isShared: true }).expect(200)
    // Sharing alone is not enough: they must be a client here.
    await read().expect(403)
    const offer = await call('post', `${venuePath()}/offers`, owner.auth, { service: 'fitness_assessment', name: 'Free check', sessions: 1, validDays: 10, pricePaise: 0, isTrial: true }).expect(201)
    await call('post', '/packages', who.auth, { offerId: offer.body.data.id, expectedTotalPaise: 0, cautionRead: true }).expect(201)
    expect((await read().expect(200)).body.data.measurements[0].weightGrams).toBe(56_000)
    await call('put', `/progress/shares/${venueId}`, who.auth, { isShared: false }).expect(200)
    await read().expect(403)
  })
})
