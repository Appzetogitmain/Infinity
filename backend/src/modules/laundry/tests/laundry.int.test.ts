import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { OrderDto } from '@contracts/laundry'
import type { PartnerOrder } from '@contracts/laundry/partner'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, dateOf } from '@/core/booking/hours'
import { balanceOf } from '@/core/payments/wallet'
import { laundryModule } from '../laundry.module'
import { onPaid } from '../orders.service'
import { onPlanPaid } from '../plans.service'
import { sweepLaundry } from '../sweep'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

/** The acceptance scenarios A to E of the SOP. Needs a database, so only GitHub runs it. */
type Auth = { Authorization: string }
type Person = { auth: Auth; id: string; phone: string }
const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, auth?: Auth, body?: object, key: string = randomUUID()) => {
  const sent = request(app)[method](`/api/v1/laundry${path}`).set(auth ?? {}).set('Idempotency-Key', key)
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + 86_400_000)
const location = { latitude: 22.72, longitude: 75.86 }
const address = { label: 'Home', line: '12 Test Lane', landmark: 'Near the park', city: 'Indore', pincode: '452001', location }

async function person(role: string, name = 'Test person'): Promise<Person> {
  const token = newToken()
  const phone = `8${String(randomInt(1e9)).padStart(9, '0')}`
  const { id } = await db.account.create({ data: { phone, role, name, sessions: { create: { tokenHash: hashToken(token), expiresAt } } } })
  return { id, phone, auth: { Authorization: `Bearer ${token}` } }
}
async function captain() {
  const one = await person('driver', 'Test captain')
  await db.driver.create({ data: { accountId: one.id, vehicleType: 'scooter', vehicleNumber: '', vehicleModel: '', licenceNumber: '', status: 'approved', services: ['laundry'], isOnline: true, ...location, locatedAt: new Date() } })
  return one
}

let admin: Auth
let owner: Person
let shopId: string
let wash: string
let blazer: string
let sofa: string
let gown: string
const at = (path: string) => `/partner/shops/${shopId}${path}`

async function makeShop(who: Person) {
  const made = await call('post', '/partner/shops', who.auth, {
    name: 'FreshWash Test', ownerName: 'Test Owner', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001', location, photos: ['/files/public/laundry/test.jpg'], openTime: '08:00', closeTime: '20:00',
    radiusKm: 10, pickupBy: 'infinity', returnBy: 'infinity', takesSelfDrop: true, takesCash: true, pickupPaise: 3000, returnPaise: 3000, ordersPerWindow: 0,
  }).expect(201)
  return made.body.data.id as string
}

beforeAll(async () => {
  expect(laundryModule.id).toBe('laundry')
  const token = newToken()
  await db.adminUser.create({ data: { email: `laundry-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x', sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } } } })
  admin = { Authorization: `Bearer ${token}` }
  await call('put', '/admin/settings', admin, { claimHours: 0 }).expect(200)
  owner = await person('partner')
  shopId = await makeShop(owner)
  await call('put', at('/services'), owner.auth, {
    services: [
      { service: 'wash_fold', places: ['shop'], hours: 24 }, { service: 'dry_cleaning', places: ['shop'], hours: 24 }, { service: 'sofa_cleaning', places: ['home'], hours: 24 }, { service: 'wedding_dress', places: ['shop'], hours: 72 },
      { service: 'subscription', places: [], hours: 24 },
    ],
  }).expect(200)
  const rate = async (body: object, name: string) => {
    const { body: answer } = await call('post', at('/rates'), owner.auth, body).expect(201)
    return (answer.data as { id: string; name: string }[]).find((one) => one.name === name)!.id
  }
  wash = await rate({ service: 'wash_fold', name: 'Wash and fold', unit: 'kg', pricePaise: 7900 }, 'Wash and fold')
  blazer = await rate({ service: 'dry_cleaning', name: 'Blazer', unit: 'piece', pricePaise: 25_000 }, 'Blazer')
  sofa = await rate({ service: 'sofa_cleaning', name: 'Sofa seat', unit: 'seat', pricePaise: 29_900 }, 'Sofa seat')
  gown = await rate({ service: 'wedding_dress', name: 'Lehenga', unit: 'quote', pricePaise: 0 }, 'Lehenga')
  // It cannot be sent before everything is there, and customers do not see it before the approval.
  await call('post', at('/submit'), owner.auth).expect(422)
  await call('post', at('/plans'), owner.auth, { name: 'Standard', pricePaise: 179_900, days: 30, grams: 30_000, pieces: 10, pickups: 8, extraKgPaise: 6500, maxPauseDays: 10, isActive: true }).expect(201)
  await call('post', at('/submit'), owner.auth).expect(200)
  const customer = await person('customer')
  await call('get', `/shops/${shopId}`, customer.auth).expect(404)
  await call('post', `/admin/shops/${shopId}/answer`, admin, { answer: 'approve' }).expect(200)
  await call('get', `/shops/${shopId}`, customer.auth).expect(200)
})
afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

type Line = { rateId: string; quantity: number }
async function order(customer: Person, lines: Line[], more: object = {}) {
  const cart = { shopId, kind: 'collect', lines, pickupAddress: address, returnAddress: address, ...more }
  const seen = (await call('post', '/preview', customer.auth, cart).expect(200)).body.data
  const free = seen.days.find((one: { hours: number[] }) => one.hours.length)
  const body = { ...cart, start: { day: free.day, hour: free.hours.at(-1) }, bags: 2, expectedPaise: seen.bill.totalPaise, ...more }
  const { body: answer } = await call('post', '/orders', customer.auth, body).expect(201)
  return answer.data as OrderDto
}
const mine = async (who: Person, id: string) => (await call('get', `/orders/${id}`, who.auth).expect(200)).body.data as OrderDto
const theirs = async (id: string) => (await call('get', at(`/orders/${id}`), owner.auth).expect(200)).body.data as PartnerOrder
const shop = (path: string, body: object = {}) => call('post', at(path), owner.auth, body)
const pay = (id: string, paise: number) => db.$transaction((tx) => onPaid(tx, id, paise))
const running = (one: OrderDto, leg: string) => one.tasks.findLast((task) => task.leg === leg && ['open', 'assigned', 'arrived', 'carrying'].includes(task.status))!

/** From the door to the shop, with a captain. */
async function collect(customer: Person, id: string, bagCodes: string[]) {
  await shop(`/orders/${id}/accept`).expect(200)
  const rider = await captain()
  const task = running(await mine(customer, id), 'pickup')
  await call('post', `/driver/orders/${task.id}/accept`, rider.auth).expect(200)
  await call('post', `/driver/orders/${task.id}/move`, rider.auth, { to: 'arrived' }).expect(200)
  await call('post', `/driver/orders/${task.id}/move`, rider.auth, { to: 'carrying', bagCodes, code: task.code, operation: randomUUID() }).expect(200)
  return { rider, task }
}
const takeIn = (taskId: string, bagCodes: string[], operation: string = randomUUID()) => shop(`/tasks/${taskId}/take-in`, { bagCodes, operation })

type Found = { quantity?: number; pieces?: number } & Record<string, unknown>
const inspect = async (id: string, change: (item: OrderDto['items'][number], i: number) => Found, more: object = {}) => {
  const { items } = await theirs(id)
  return shop(`/orders/${id}/inspect`, { items: items.map((item, i) => ({ itemId: item.id, rateId: item.rateId, service: item.service, quantity: item.declared, pieces: 1, tag: `G${i}-${item.id.slice(-4)}`, ...change(item, i) })), ...more })
}
const answer = (customer: Person, id: string, version: number, body: object) => call('post', `/orders/${id}/quotes/${version}`, customer.auth, body)

/** All steps of one item, and the check of the quality lead. */
async function finish(id: string, itemId: string) {
  await shop(`/orders/${id}/items/${itemId}/move`, { to: 'quality_check' }).expect(200)
  await shop(`/orders/${id}/items/${itemId}/check`, { isGood: true }).expect(200)
}
async function deliver(customer: Person, id: string, cashPaise = 0) {
  await shop(`/orders/${id}/send`).expect(200)
  const rider = await captain()
  const task = running(await mine(customer, id), 'return')
  await call('post', `/driver/orders/${task.id}/accept`, rider.auth).expect(200)
  await call('post', `/driver/orders/${task.id}/move`, rider.auth, { to: 'arrived' }).expect(200)
  await shop(`/tasks/${task.id}/hand-out`, { bagCodes: task.bagCodes, operation: randomUUID() }).expect(200)
  const done = (code: string, operation: string = randomUUID()) => call('post', `/driver/orders/${task.id}/move`, rider.auth, { to: 'done', code, cashPaise, operation })
  return { rider, task, done }
}

describe('A: two riders', () => {
  it('goes from the door to the shop and back with the numbers of the SOP', async () => {
    const customer = await person('customer', 'Asha Test')
    const code = `T${randomInt(1e6, 1e7)}`
    const today = dateOf(Date.now())
    await call('post', '/admin/coupons', admin, { code, percentBps: 0, amountPaise: 5000, minimumPaise: 0, fromDay: today, toDay: addDays(today, 5), maxUses: 1, isActive: true }).expect(201)
    const booked = await order(customer, [{ rateId: wash, quantity: 5000 }, { rateId: blazer, quantity: 1000 }], { coupon: code })
    expect(booked.totalPaise).toBe(66_500)
    const { rider, task } = await collect(customer, booked.id, ['B01', 'B02'])
    // One captain has one journey, and nobody else can take it.
    await call('post', `/driver/orders/${task.id}/accept`, (await captain()).auth).expect(409)
    // The rider cannot say by themselves that the shop has it.
    await call('post', `/driver/orders/${task.id}/move`, rider.auth, { to: 'done', operation: randomUUID() }).expect(409)
    await takeIn(task.id, ['B01', 'B02', 'X99']).expect(409)
    const operation = randomUUID()
    await takeIn(task.id, ['B01', 'B02'], operation).expect(200)
    // The same scan sent again after a lost answer changes nothing.
    await takeIn(task.id, ['B01', 'B02'], operation).expect(200)
    expect(await db.laundryHandover.count({ where: { orderId: booked.id } })).toBe(2)

    await (await inspect(booked.id, (item) => (item.unit === 'kg' ? { grossGrams: 6650, tareGrams: 250, pieces: 14, tag: '' } : { condition: 'One loose button' })))
    let now = await mine(customer, booked.id)
    expect(now.status).toBe('awaiting_approval')
    expect(now.quotes[0]).toMatchObject({ version: 1, oldPaise: 66_500, totalPaise: 77_560 })
    await shop(`/orders/${booked.id}/start`).expect(409)
    await answer(customer, booked.id, 1, { answer: 'approve' }).expect(200)
    await shop(`/orders/${booked.id}/start`).expect(409) // not paid
    expect(await pay(booked.id, 77_560)).toBe(true)
    // The gateway says it twice: the second time is not used, so the core puts it in the wallet.
    expect(await pay(booked.id, 77_560)).toBe(false)
    await shop(`/orders/${booked.id}/start`).expect(200)
    for (const { id } of now.items) await finish(booked.id, id)
    const all = { bags: [{ code: 'R01', rack: 'A-12', items: [{ itemId: now.items[0]!.id, packed: 13 }] }, { code: 'R02', rack: 'A-12', items: [{ itemId: now.items[1]!.id, packed: 1 }] }] }
    await shop(`/orders/${booked.id}/pack`, all).expect(409) // 14 came in
    all.bags[0]!.items[0]!.packed = 14
    await shop(`/orders/${booked.id}/pack`, all).expect(200)

    const { done, task: back, rider: second } = await deliver(customer, booked.id)
    expect(back.id).not.toBe(task.id)
    expect(second.id).not.toBe(rider.id)
    if (task.code !== back.code) await done(task.code).expect(422) // the pickup code is never valid for a return
    await done(back.code).expect(200)
    now = await mine(customer, booked.id)
    expect(now.status).toBe('delivered')
    expect(now.bagList.filter(({ kind }) => kind === 'out').every(({ holder }) => holder === 'customer')).toBe(true)
    await sweepLaundry()
    const seen = (await call('get', `/admin/orders/${booked.id}`, admin).expect(200)).body.data
    expect(seen.status).toBe('completed')
    expect(seen.settled.customerPaise).toBe(77_560)
    expect(seen.settled.shopPaise + seen.settled.ridersPaise + seen.settled.platformPaise).toBe(77_560)
    expect(seen.settled.ridersPaise).toBe(5000)
    await call('post', `/orders/${booked.id}/review`, customer.auth, { stars: 5, text: 'Good' }).expect(201)
    await call('post', `/orders/${booked.id}/review`, customer.auth, { stars: 1 }).expect(409)
    // The coupon had one use.
    await call('post', '/preview', (await person('customer')).auth, { shopId, kind: 'collect', lines: [{ rateId: blazer, quantity: 1000 }], coupon: code }).expect(422)
  })
})

describe('B: reject and return', () => {
  it('starts no work, gives the money back and ends when the bags are back', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: wash, quantity: 3000 }])
    const total = 3 * 7900 + 7000
    expect(await pay(id, total)).toBe(true)
    const { task } = await collect(customer, id, ['B01'])
    await call('post', `/orders/${id}/cancel`, customer.auth, { reason: 'Changed my mind' }).expect(409)
    await takeIn(task.id, ['B01']).expect(200)
    await (await inspect(id, () => ({ quantity: 6000, tag: '' })))
    await answer(customer, id, 1, { answer: 'correct', note: 'Please weigh it again' }).expect(200)
    await (await inspect(id, () => ({ quantity: 5000, tag: '' })))
    await answer(customer, id, 1, { answer: 'approve' }).expect(409) // an old version
    await answer(customer, id, 2, { answer: 'reject' }).expect(200)
    expect(await balanceOf(customer.id)).toBe(total)
    await shop(`/orders/${id}/start`).expect(409)
    const { task: back, done } = await deliver(customer, id)
    expect((await mine(customer, id)).status).toBe('returning')
    const operation = randomUUID()
    await done(back.code, operation).expect(200)
    await done(back.code, operation).expect(200)
    const now = await mine(customer, id)
    expect(now).toMatchObject({ status: 'returned', totalPaise: 0, refundPaise: total })
    expect(now.bagList.every(({ holder }) => holder === 'customer')).toBe(true)
    expect(await balanceOf(customer.id)).toBe(total)
  })
  it('needs no second yes for the same work at the same price, and gives back what is too much', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: wash, quantity: 5000 }])
    await pay(id, 5 * 7900 + 7000)
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await (await inspect(id, () => ({ quantity: 4000, tag: '' })))
    expect(await mine(customer, id)).toMatchObject({ status: 'confirmed', refundPaise: 7900, duePaise: 0 })
    expect(await balanceOf(customer.id)).toBe(7900)
  })
  it('asks for a yes when there was no price before, and when an item cannot be done', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: gown, quantity: 1000 }, { rateId: blazer, quantity: 1000 }])
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    expect((await inspect(id, () => ({}))).status).toBe(422) // no price for the lehenga
    expect((await inspect(id, (item) => (item.unit === 'quote' ? { quotePaise: 150_000 } : { isAccepted: false, refusal: 'Leather parts' }))).status).toBe(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'awaiting_approval', totalPaise: 32_000 })
    await answer(customer, id, 1, { answer: 'approve' }).expect(200)
    expect((await mine(customer, id)).totalPaise).toBe(157_000)
  })
})

describe('C: split and recover', () => {
  it('delivers the good part, does the rest again and charges nothing twice', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: wash, quantity: 2000 }, { rateId: blazer, quantity: 1000 }], { payBy: 'cash' })
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await (await inspect(id, (item) => (item.unit === 'kg' ? { tag: '' } : {})))
    await shop(`/orders/${id}/start`).expect(200) // the customer agreed to pay in cash
    const { items, totalPaise } = await mine(customer, id)
    const [clothes, jacket] = items as [OrderDto['items'][number], OrderDto['items'][number]]
    await finish(id, clothes.id)
    await shop(`/orders/${id}/items/${jacket.id}/move`, { to: 'quality_check' }).expect(200)
    await shop(`/orders/${id}/items/${jacket.id}/check`, { isGood: false, note: 'Stain is still there', backTo: 'dry_cleaning' }).expect(200)
    const part = { bags: [{ code: 'R01', items: [{ itemId: clothes.id, packed: 1 }] }] }
    await shop(`/orders/${id}/pack`, part).expect(409) // the customer has not agreed to a split
    await call('post', `/orders/${id}/split`, customer.auth).expect(200)
    await shop(`/orders/${id}/pack`, part).expect(200)
    const first = await deliver(customer, id, totalPaise)
    await first.done(first.task.code).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'processing', totalPaise, duePaise: 0 })
    await finish(id, jacket.id)
    await shop(`/orders/${id}/pack`, { bags: [{ code: 'R02', items: [{ itemId: jacket.id, packed: 1 }] }] }).expect(200)
    const second = await deliver(customer, id)
    await second.done(second.task.code).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'delivered', totalPaise, paidPaise: totalPaise })
  })
  it('does it again free of charge after a complaint', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }], { isSelfDrop: true, isSelfCollect: true, payBy: 'cash' })
    await shop(`/orders/${id}/accept`).expect(200)
    await shop(`/orders/${id}/receive`, { count: 1, operation: randomUUID() }).expect(200)
    await (await inspect(id, () => ({})))
    await shop(`/orders/${id}/start`).expect(200)
    const { items, totalPaise } = await mine(customer, id)
    expect(totalPaise).toBe(26_000) // no fee for journeys that nobody makes
    await finish(id, items[0]!.id)
    await shop(`/orders/${id}/pack`, { bags: [{ code: 'R01', items: [{ itemId: items[0]!.id, packed: 1 }] }] }).expect(200)
    await shop(`/orders/${id}/send`).expect(200)
    const task = running(await mine(customer, id), 'return')
    await shop(`/tasks/${task.id}/release`, { code: task.code, operation: randomUUID() }).expect(409) // not paid
    await shop(`/orders/${id}/money`, { amountPaise: totalPaise, method: 'upi', operation: randomUUID() }).expect(200)
    await shop(`/tasks/${task.id}/release`, { code: task.code, operation: randomUUID() }).expect(200)
    const claim = (await call('post', `/orders/${id}/claims`, customer.auth, { problem: 'stain', itemIds: [items[0]!.id], details: 'The stain is still there' })).body
    // With 0 hours in the settings of this test, the time for complaints is not limited.
    expect(claim.success).toBe(true)
    await sweepLaundry()
    expect((await mine(customer, id)).status).toBe('delivered') // an open case keeps the money of the shop waiting
    await call('post', `/admin/claims/${claim.data.id}/decide`, admin, { decision: 'rewash', note: 'The shop does it again' }).expect(200)
    const again = await db.laundryOrder.findFirstOrThrow({ where: { rewashOfId: id }, include: { order: true, items: true } })
    expect(again).toMatchObject({ commissionBps: 0, servicePaise: 0, order: { totalPaise: 0n } })
    expect(again.items).toHaveLength(1)
  })
})

describe('D: walk-in and home', () => {
  it('writes a counter sale down and never pays it out', async () => {
    const before = (await call('get', at('/earnings'), owner.auth).expect(200)).body.data
    const key = randomUUID()
    const day = addDays(dateOf(Date.now()), 2)
    const sale = { phone: '9000000077', name: 'Walk In', lines: [{ rateId: wash, quantity: 2000 }], due: { day, hour: 10 }, paidPaise: 15_800, method: 'upi' }
    const made = (await call('post', at('/orders'), owner.auth, sale, key).expect(201)).body.data as PartnerOrder
    const same = (await call('post', at('/orders'), owner.auth, sale, key).expect(201)).body.data as PartnerOrder
    expect(same.id).toBe(made.id)
    expect(made).toMatchObject({ status: 'confirmed', totalPaise: 15_800, duePaise: 0, customer: { name: 'Walk In', phone: '9000000077' } })
    await shop(`/orders/${made.id}/start`).expect(200)
    await finish(made.id, made.items[0]!.id)
    await shop(`/orders/${made.id}/pack`, { bags: [{ code: 'R01', items: [{ itemId: made.items[0]!.id, packed: 1 }] }] }).expect(200)
    await shop(`/orders/${made.id}/send`).expect(200)
    const { code, id: taskId } = await db.laundryTask.findFirstOrThrow({ where: { orderId: made.id } })
    await shop(`/tasks/${taskId}/release`, { code, operation: randomUUID() }).expect(200)
    await sweepLaundry()
    const after = (await call('get', at('/earnings'), owner.auth).expect(200)).body.data
    expect(after.offlinePaise - before.offlinePaise).toBe(15_800)
    // What it earned is what it took itself, so this sale adds nothing to a payout.
    const { settled } = (await call('get', `/admin/orders/${made.id}`, admin).expect(200)).body.data
    expect(settled).toMatchObject({ customerPaise: 15_800, shopPaise: 15_800, commissionPaise: 0, ridersPaise: 0, platformPaise: 0 })
    expect((await db.laundryOrder.findUniqueOrThrow({ where: { orderId: made.id } })).commissionBps).toBe(0)
  })
  it('cleans only the seats that were agreed', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: sofa, quantity: 3000 }], { kind: 'visit', payBy: 'cash' })
    await shop(`/orders/${id}/accept`).expect(200)
    await shop(`/orders/${id}/arrive`).expect(200)
    await (await inspect(id, () => ({ quantity: 4000, tag: '' }), { reason: 'There are four seats' }))
    await answer(customer, id, 1, { answer: 'correct', note: 'Only the three seats' }).expect(200)
    await (await inspect(id, () => ({ tag: '' })))
    // The extra seat was refused, so the first agreement has to be confirmed again.
    await answer(customer, id, 2, { answer: 'approve' }).expect(200)
    const now = await mine(customer, id)
    expect(now.totalPaise).toBe(3 * 29_900 + 3000 + 1000)
    await shop(`/orders/${id}/start-visit`, { code: now.startCode === '0000' ? '0001' : '0000' }).expect(422)
    await shop(`/orders/${id}/start-visit`, { code: now.startCode }).expect(200)
    await shop(`/orders/${id}/finish-visit`, { spentPaise: 100 }).expect(422) // no spending limit was given
    await shop(`/orders/${id}/finish-visit`).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'completed', duePaise: 0 })
  })
})

describe('E: reliability and access', () => {
  it('gives the last window to one customer', async () => {
    const other = await person('partner')
    const small = await makeShop(other)
    await db.laundryShop.update({ where: { id: small }, data: { ordersPerWindow: 1, isActive: true, approvalStatus: 'approved', services: { create: { service: 'wash_fold', approvalStatus: 'approved', hours: 24 } }, rates: { create: { service: 'wash_fold', name: 'Wash', unit: 'kg', pricePaise: 5000 } } } })
    const { id: rateId } = await db.laundryRate.findFirstOrThrow({ where: { shopId: small } })
    const start = { day: addDays(dateOf(Date.now()), 1), hour: 10 }
    const people = await Promise.all(Array.from({ length: 5 }, () => person('customer')))
    const answers = await Promise.all(people.map(({ auth }) => call('post', '/orders', auth, { shopId: small, kind: 'collect', lines: [{ rateId, quantity: 2000 }], pickupAddress: address, start, expectedPaise: 17_000 })))
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409])
  })
  it('makes one order for a double tap and refuses another price', async () => {
    const customer = await person('customer')
    const start = { day: addDays(dateOf(Date.now()), 1), hour: 12 }
    const body = { shopId, kind: 'collect', lines: [{ rateId: blazer, quantity: 1000 }], pickupAddress: address, start, expectedPaise: 32_000 }
    const key = randomUUID()
    const both = await Promise.all([call('post', '/orders', customer.auth, body, key), call('post', '/orders', customer.auth, body, key)])
    expect(new Set(both.map((one) => one.body.data.id)).size).toBe(1)
    await call('post', '/orders', customer.auth, { ...body, expectedPaise: 31_999 }).expect(409)
  })
  it('hides orders of others, and what a role may not do', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }])
    await call('get', `/orders/${id}`, (await person('customer')).auth).expect(404)
    const stranger = await person('partner')
    await call('get', at(`/orders/${id}`), stranger.auth).expect(404)
    await makeShop(stranger)
    await call('get', at(`/orders/${id}`), stranger.auth).expect(404)
    const washer = await person('partner')
    const staff = (await shop('/staff', { phone: washer.phone, name: 'Washer', role: 'production' }).expect(201)).body.data.find((one: { phone: string }) => one.phone === washer.phone)
    await call('get', at(`/orders/${id}`), washer.auth).expect(404) // invited is not enough
    await call('post', `/partner/invites/${staff.id}/accept`, washer.auth).expect(200)
    await call('get', at(`/orders/${id}`), washer.auth).expect(404) // nothing is given to them
    await call('get', at('/earnings'), washer.auth).expect(403)
    await call('post', at(`/orders/${id}/accept`), washer.auth).expect(403)
    await call('delete', at(`/staff/${staff.id}`), owner.auth).expect(200)
    await call('get', at('/board'), washer.auth).expect(404)
    await call('get', '/admin/shops', customer.auth).expect(401)
  })
  it('keeps a missing bag with its last holder and opens a case', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: wash, quantity: 2000 }])
    const { task } = await collect(customer, id, ['B01', 'B02'])
    await takeIn(task.id, ['B01']).expect(200)
    const now = await mine(customer, id)
    expect(now.status).toBe('collected')
    expect(now.bagList).toMatchObject([{ code: 'B01', holder: 'shop', isMissing: false }, { code: 'B02', holder: 'rider', isMissing: true }])
    expect(now.claims).toMatchObject([{ problem: 'lost_bag', status: 'open' }])
    await call('post', `/admin/orders/${id}/handover`, admin, { to: 'shop', bagCodes: ['B02'], note: 'Rider brought it, shop confirmed by phone', operation: randomUUID() }).expect(200)
    expect((await mine(customer, id)).status).toBe('received')
  })
  it('expires an order that the shop does not answer', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }])
    await pay(id, 32_000)
    await db.laundryOrder.update({ where: { orderId: id }, data: { createdAt: new Date(Date.now() - 3_600_000) } })
    await Promise.all([sweepLaundry(), sweepLaundry()])
    expect((await mine(customer, id)).status).toBe('expired')
    expect(await balanceOf(customer.id)).toBe(32_000)
  })
})

describe('plans', () => {
  it('takes kilos once, charges the extra and books each day once', async () => {
    const customer = await person('customer')
    const { id: planId } = await db.laundryPlan.findFirstOrThrow({ where: { shopId } })
    const today = dateOf(Date.now())
    const bought = (await call('post', `/plans/${planId}/buy`, customer.auth, { startDay: today, expectedPaise: 179_900 }).expect(201)).body.data
    expect(bought.status).toBe('awaiting_payment')
    expect(await db.$transaction((tx) => onPlanPaid(tx, bought.id, 179_900))).toBe(true)
    expect(await db.$transaction((tx) => onPlanPaid(tx, bought.id, 179_900))).toBe(false)
    // 28 kg are used already, so 5 kg leave 3 kg at Rs 65.
    await db.laundrySubscription.update({ where: { orderId: bought.id }, data: { grams: 2000 } })
    const seen = (await call('post', '/preview', customer.auth, { shopId, kind: 'collect', lines: [{ rateId: wash, quantity: 5000 }], subscriptionId: bought.id }).expect(200)).body.data
    expect(seen.bill).toMatchObject({ servicePaise: 19_500, pickupPaise: 0, returnPaise: 0, totalPaise: 19_500 })
    const start = { day: addDays(today, 1), hour: 14 }
    const body = { shopId, kind: 'collect', lines: [{ rateId: wash, quantity: 2000 }], subscriptionId: bought.id, pickupAddress: address, start, expectedPaise: 0 }
    // Two orders at the same moment want the same two kilos.
    const both = await Promise.all([call('post', '/orders', customer.auth, body), call('post', '/orders', customer.auth, body)])
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409])

    await db.laundrySubscription.update({ where: { orderId: bought.id }, data: { grams: 30_000 } })
    await call('put', `/subscriptions/${bought.id}/schedule`, customer.auth, { weekdays: [0, 1, 2, 3, 4, 5, 6], hour: 16, address }).expect(200)
    await Promise.all([sweepLaundry(), sweepLaundry()])
    await sweepLaundry()
    const plan = (await call('get', `/subscriptions/${bought.id}`, customer.auth).expect(200)).body.data
    expect(plan.usedPickups).toBe(2)
    expect(await db.laundryPlanUse.count({ where: { subscriptionId: bought.id, day: { not: null } } })).toBe(1)
    await call('post', `/subscriptions/${bought.id}/pause`, customer.auth).expect(200)
    await call('post', '/preview', customer.auth, { shopId, kind: 'collect', lines: [{ rateId: wash, quantity: 1000 }], subscriptionId: bought.id }).expect(200).expect(({ body: b }) => expect(b.data.problem).toContain('paused'))
    await call('post', `/subscriptions/${bought.id}/cancel`, customer.auth, { reason: 'Moving away' }).expect(409) // an order on it is open
  })
})
