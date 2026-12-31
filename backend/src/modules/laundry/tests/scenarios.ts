import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import * as c from '@contracts/laundry'
import type { OrderDto } from '@contracts/laundry'
import * as a from '@contracts/laundry/admin'
import * as b from '@contracts/laundry/board'
import { laundryTaskSchema } from '@contracts/laundry/driver'
import * as p from '@contracts/laundry/partner'
import type { PartnerOrder } from '@contracts/laundry/partner'
import { defaultDocumentLists, rulesFor } from '@contracts/partners'
import { app } from '@/app'
import { db } from '@/config/database'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, dateOf } from '@/core/booking/hours'
import { balanceOf } from '@/core/payments/wallet'
import { laundryModule } from '../laundry.module'
import { onPaid } from '../orders.service'
import { onPlanPaid } from '../plans.service'
import * as sweeper from '../sweep'

/**
 * The acceptance scenarios A to E of the SOP, through the real routes. `laundry.test.ts` runs them on every PC with a stand-in
 * for the database, and `laundry.int.test.ts` runs them on GitHub with PostgreSQL.
 */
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
afterAll(() => db.$disconnect())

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
/** The time for complaints is 0 here, and Prisma's clock can be some milliseconds ahead of ours. So wait until "just delivered" is in the past. */
const sweepLaundry = async () => {
  await new Promise((done) => setTimeout(done, 100))
  return sweeper.sweepLaundry()
}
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
const inspect = async (id: string, change: (item: OrderDto['items'][number], i: number) => Found, more: object = {}, status = 200) => {
  const { items } = await theirs(id)
  await shop(`/orders/${id}/inspect`, { items: items.map((item, i) => ({ itemId: item.id, rateId: item.rateId, service: item.service, quantity: item.declared, pieces: 1, tag: `G${i}-${item.id.slice(-4)}`, ...change(item, i) })), ...more }).expect(status)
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
    // The pay is in the wallet that the captain has for every job, once.
    expect(await balanceOf(rider.id)).toBe(2500)

    await inspect(booked.id, (item) => (item.unit === 'kg' ? { grossGrams: 6650, tareGrams: 250, pieces: 14, tag: '' } : { condition: 'One loose button' }))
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
    const handedOver = randomUUID()
    await done(back.code, handedOver).expect(200)
    await done(back.code, handedOver).expect(200)
    expect(await balanceOf(second.id)).toBe(2500) // paid in the app, so no cash is taken off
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
    await inspect(id, () => ({ quantity: 6000, tag: '' }))
    await answer(customer, id, 1, { answer: 'correct', note: 'Please weigh it again' }).expect(200)
    await inspect(id, () => ({ quantity: 5000, tag: '' }))
    // The price beside "You said 3 kg" is that of 3 kg, not that of the first weighing.
    expect((await mine(customer, id)).quotes[0]!.lines[0]).toMatchObject({ before: 3000, beforePaise: 3 * 7900, quantity: 5000, pricePaise: 5 * 7900 })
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
    await inspect(id, () => ({ quantity: 4000, tag: '' }))
    expect(await mine(customer, id)).toMatchObject({ status: 'confirmed', refundPaise: 7900, duePaise: 0 })
    expect(await balanceOf(customer.id)).toBe(7900)
  })
  it('asks for a yes when there was no price before, and when an item cannot be done', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: gown, quantity: 1000 }, { rateId: blazer, quantity: 1000 }])
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await inspect(id, () => ({}), {}, 422) // no price for the lehenga
    await inspect(id, (item) => (item.unit === 'quote' ? { quotePaise: 150_000 } : { isAccepted: false, refusal: 'Leather parts' }))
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
    await inspect(id, (item) => (item.unit === 'kg' ? { tag: '' } : {}))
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
    await inspect(id, () => ({}))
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
    await sweepLaundry()
    expect((await mine(customer, id)).status).toBe('delivered') // the item is not back yet
    const again = await db.laundryOrder.findFirstOrThrow({ where: { rewashOfId: id }, include: { order: true, items: true } })
    expect(again).toMatchObject({ commissionBps: 0, servicePaise: 0, order: { totalPaise: 0n } })
    expect(again.items).toHaveLength(1)
    // The repeat goes the same way as any order. When it is back, the case and the first order are closed by themselves.
    await shop(`/orders/${again.orderId}/accept`).expect(200)
    await shop(`/orders/${again.orderId}/receive`, { count: 1, operation: randomUUID() }).expect(200)
    await inspect(again.orderId, () => ({}))
    expect((await mine(customer, again.orderId)).status).toBe('confirmed')
    await shop(`/orders/${again.orderId}/start`).expect(200)
    await finish(again.orderId, again.items[0]!.id)
    await shop(`/orders/${again.orderId}/pack`, { bags: [{ code: 'R01', items: [{ itemId: again.items[0]!.id, packed: 1 }] }] }).expect(200)
    await shop(`/orders/${again.orderId}/send`).expect(200)
    const back = running(await mine(customer, again.orderId), 'return')
    await shop(`/tasks/${back.id}/release`, { code: back.code, operation: randomUUID() }).expect(200)
    await sweepLaundry()
    await sweepLaundry()
    expect(await mine(customer, id)).toMatchObject({ status: 'completed', claims: [{ status: 'closed' }] })
    expect(await db.walletEntry.count({ where: { accountId: customer.id } })).toBe(0)
  })
})

describe('D: walk-in and home', () => {
  it('writes a counter sale down and never pays it out', async () => {
    await sweepLaundry()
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
    const { updatedAt } = await db.order.findUniqueOrThrow({ where: { id: made.id } })
    const age = Date.now() - updatedAt.getTime()
    const swept = await sweepLaundry()
    // Says what is in the way when the order is not completed, not only that the money is missing.
    const row = await db.laundryOrder.findUniqueOrThrow({ where: { orderId: made.id }, include: { order: true, tasks: true, bagList: true } })
    expect({
      failed: swept.failed, status: row.order.status, paid: row.paidPaise, offline: row.offlinePaise,
      tasks: row.tasks.map(({ status }) => status), out: row.bagList.filter(({ kind }) => kind === 'out').map(({ holder }) => holder),
    }, `delivered ${age} ms before the sweep`).toEqual({ failed: 0, status: 'completed', paid: 15_800, offline: 15_800, tasks: ['done'], out: ['customer'] })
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
    await inspect(id, () => ({ quantity: 4000, tag: '' }), { reason: 'There are four seats' })
    await answer(customer, id, 1, { answer: 'correct', note: 'Only the three seats' }).expect(200)
    await inspect(id, () => ({ tag: '' }))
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

describe('journeys that do not work out', () => {
  it('brings bags back to the shop when nobody is there, and tries again', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }], { payBy: 'cash' })
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await inspect(id, () => ({}))
    await shop(`/orders/${id}/start`).expect(200)
    const { items, totalPaise } = await mine(customer, id)
    await finish(id, items[0]!.id)
    await shop(`/orders/${id}/pack`, { bags: [{ code: 'R01', rack: 'A-1', items: [{ itemId: items[0]!.id, packed: 1 }] }] }).expect(200)
    const first = await deliver(customer, id)
    await first.done(first.task.code).expect(422) // no cash was taken
    const failed = await call('post', `/driver/orders/${first.task.id}/fail`, first.rider.auth, { reason: 'customer_absent', note: 'Called twice' }).expect(200)
    expect(failed.body.data).toMatchObject({ status: 'carrying', failReason: 'customer absent: Called twice' })
    await shop(`/tasks/${first.task.id}/take-in`, { bagCodes: ['R01'], operation: randomUUID() }).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'ready', bagList: [{ code: 'B01' }, { code: 'R01', holder: 'shop' }] })
    const second = await deliver(customer, id, totalPaise)
    expect(second.task.attempt).toBe(2)
    await second.done(second.task.code).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'delivered', duePaise: 0, paidPaise: totalPaise })
    const money = (await call('get', `/admin/captains?from=${dateOf(Date.now())}&to=${dateOf(Date.now())}`, admin).expect(200)).body.data
    expect(money.find((one: { id: string }) => one.id === second.rider.id)).toMatchObject({ cashPaise: totalPaise, journeys: 1 })
    // Below zero is cash that the captain holds for us. The journey that was not finished is not paid.
    expect(await balanceOf(second.rider.id)).toBe(2500 - totalPaise)
    expect(await balanceOf(first.rider.id)).toBe(0)
    const history = (await call('get', `/admin/tasks/history?search=${second.rider.phone}`, admin).expect(200)).body.data
    expect(history).toMatchObject({ total: 1, rows: [{ leg: 'return', attempt: 2, status: 'done', cashPaise: totalPaise, payPaise: 2500 }] })
    expect((await call('get', `/admin/tasks/history?search=${first.rider.phone}`, admin).expect(200)).body.data.rows).toMatchObject([{ status: 'failed' }])
    expect(money.find((one: { id: string }) => one.id === first.rider.id)).toBeUndefined() // nothing for a journey that failed
  })
  it('plans a new pickup, lets a rider give one back, and stops after five wrong codes', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }])
    await shop(`/orders/${id}/accept`).expect(200)
    const [one, two] = [await captain(), await captain()]
    const { id: taskId, code } = running(await mine(customer, id), 'pickup')
    expect((await call('get', '/driver/orders', one.auth).expect(200)).body.data).toEqual([])
    await call('post', `/driver/orders/${taskId}/accept`, one.auth).expect(200)
    await call('get', `/driver/orders/${taskId}`, two.auth).expect(404)
    await call('post', `/driver/orders/${taskId}/release`, one.auth, { reason: 'My bike broke down' }).expect(200)
    await call('post', `/driver/orders/${taskId}/accept`, two.auth).expect(200)
    await call('post', `/driver/orders/${taskId}/move`, two.auth, { to: 'arrived' }).expect(200)
    const wrong = code === '1111' ? '2222' : '1111'
    for (let i = 0; i < 5; i++) await call('post', `/driver/orders/${taskId}/move`, two.auth, { to: 'carrying', bagCodes: ['B01'], code: wrong, operation: randomUUID() }).expect(422)
    await call('post', `/driver/orders/${taskId}/move`, two.auth, { to: 'carrying', bagCodes: ['B01'], code, operation: randomUUID() }).expect(409)
    await call('post', `/driver/orders/${taskId}/fail`, two.auth, { reason: 'other' }).expect(200)
    const again = running(await mine(customer, id), 'pickup')
    expect(again).toMatchObject({ attempt: 2, status: 'open' })
    // The customer moves it, and later cancels without a fee.
    const days = (await call('get', `/orders/${id}/windows`, customer.auth).expect(200)).body.data as { day: string; hours: number[] }[]
    const free = days.findLast(({ hours }) => hours.length)!
    await call('post', `/orders/${id}/move`, customer.auth, { start: { day: free.day, hour: free.hours[0] } }).expect(200)
    await call('post', `/orders/${id}/cancel`, customer.auth, { reason: 'Not needed any more' }).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'cancelled', totalPaise: 0 })
    expect((await mine(customer, id)).tasks.every(({ status }) => ['failed', 'cancelled'].includes(status))).toBe(true)
  })
})

describe('the shop and its people', () => {
  it('lets a small shop drive itself, and keeps someone who carries bags', async () => {
    const boss = await person('partner')
    const small = await makeShop(boss)
    await db.laundryShop.update({ where: { id: small }, data: { pickupBy: 'own', returnBy: 'own', isActive: true, approvalStatus: 'approved', services: { create: { service: 'wash_fold', approvalStatus: 'approved', hours: 24 } }, rates: { create: { service: 'wash_fold', name: 'Wash', unit: 'kg', pricePaise: 5000 } } } })
    const { id: rateId } = await db.laundryRate.findFirstOrThrow({ where: { shopId: small } })
    const here = (path: string, body: object = {}) => call('post', `/partner/shops/${small}${path}`, boss.auth, body)
    const rider = await person('partner')
    const staff = (await here('/staff', { phone: rider.phone, name: 'Own rider', role: 'rider' }).expect(201)).body.data as { id: string; role: string; phone: string }[]
    const { id: staffId } = staff.find(({ phone }) => phone === rider.phone)!
    expect(staff[0]).toMatchObject({ role: 'owner', id: boss.id })
    await call('post', `/partner/invites/${staffId}/accept`, rider.auth).expect(200)
    const customer = await person('customer')
    const start = { day: addDays(dateOf(Date.now()), 1), hour: 10 }
    const { id } = (await call('post', '/orders', customer.auth, { shopId: small, kind: 'collect', lines: [{ rateId, quantity: 2000 }], pickupAddress: address, start, expectedPaise: 17_000, payBy: 'cash' }).expect(201)).body.data
    await here(`/orders/${id}/accept`).expect(200)
    const task = running(await mine(customer, id), 'pickup')
    expect(task).toMatchObject({ by: 'own', status: 'open' })
    await here(`/tasks/${task.id}/give`, { staffId }).expect(200)
    const drive = (who: Person, path: string, body: object) => call('post', `/partner/shops/${small}/journeys/${task.id}${path}`, who.auth, body)
    await drive(rider, '/move', { to: 'arrived' }).expect(200)
    await drive(rider, '/move', { to: 'carrying', bagCodes: ['BAG17'], code: task.code, operation: randomUUID() }).expect(200)
    await call('delete', `/partner/shops/${small}/staff/${staffId}`, boss.auth).expect(409)
    await here(`/tasks/${task.id}/take-in`, { bagCodes: ['BAG17'], operation: randomUUID() }).expect(200)
    await call('delete', `/partner/shops/${small}/staff/${staffId}`, boss.auth).expect(200)
    const seen = (await call('get', `/partner/shops/${small}/orders/${id}`, boss.auth).expect(200)).body.data as PartnerOrder
    await here(`/orders/${id}/inspect`, { items: [{ itemId: seen.items[0]!.id, rateId, service: 'wash_fold', quantity: 2000, pieces: 8 }] }).expect(200)
    await here(`/orders/${id}/start`).expect(200)
    await here(`/orders/${id}/items/${seen.items[0]!.id}/move`, { to: 'quality_check' }).expect(200)
    await here(`/orders/${id}/items/${seen.items[0]!.id}/check`, { isGood: true }).expect(200)
    await here(`/orders/${id}/pack`, { bags: [{ code: 'R01', items: [{ itemId: seen.items[0]!.id, packed: 7, missing: 1 }] }] }).expect(200)
    expect((await mine(customer, id)).claims).toMatchObject([{ problem: 'missing', status: 'open' }])
    // The owner brings it back in person, with the cash.
    await here(`/orders/${id}/send`, { staffId: boss.id }).expect(200)
    const back = running(await mine(customer, id), 'return')
    expect(back.rider?.name).toBe('Test person')
    await here(`/tasks/${back.id}/hand-out`, { bagCodes: ['R01'], operation: randomUUID() }).expect(200)
    await call('post', `/partner/shops/${small}/journeys/${back.id}/move`, boss.auth, { to: 'done', code: back.code, cashPaise: 17_000, operation: randomUUID() }).expect(200)
    expect(await mine(customer, id)).toMatchObject({ status: 'delivered', duePaise: 0 })
    const { settled } = (await call('get', `/admin/orders/${id}`, admin).expect(200)).body.data
    // 10,000 for the washing without 12%, and both fees, because its own people drove.
    expect(settled).toMatchObject({ commissionPaise: 1200, shopPaise: 14_800, ridersPaise: 0, platformPaise: 2200 })
  })
  it('gives washing staff the work without the customer and the money', async () => {
    const washer = await person('partner')
    const staff = (await shop('/staff', { phone: washer.phone, name: 'Washer', role: 'production' }).expect(201)).body.data as { id: string; phone: string }[]
    await call('post', `/partner/invites/${staff.find(({ phone }) => phone === washer.phone)!.id}/accept`, washer.auth).expect(200)
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: wash, quantity: 2000 }], { payBy: 'cash', note: 'Two white shirts' })
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await inspect(id, () => ({ tag: '' }))
    await call('get', at(`/orders/${id}`), washer.auth).expect(404)
    await shop(`/orders/${id}/start`).expect(200)
    const work = (await call('get', at('/work'), washer.auth).expect(200)).body.data as { orderId: string; item: { id: string; linePaise: number } }[]
    const mineToo = work.find(({ orderId }) => orderId === id)!
    expect(mineToo.item.linePaise).toBe(0)
    await call('post', at(`/orders/${id}/items/${mineToo.item.id}/move`), washer.auth, { to: 'washing' }).expect(200)
    const seen = (await call('get', at(`/orders/${id}`), washer.auth).expect(200)).body.data as PartnerOrder
    expect(seen).toMatchObject({ customer: { name: '', phone: '' }, pickupAddress: null, totalPaise: 0, items: [{ stage: 'washing', linePaise: 0 }] })
    expect(seen.items[0]!.staffId).not.toBeNull()
    await call('post', at(`/orders/${id}/items/${mineToo.item.id}/move`), washer.auth, { to: 'sorting' }).expect(409) // never back
    await call('post', at(`/orders/${id}/items/${mineToo.item.id}/check`), washer.auth, { isGood: true }).expect(403)
  })
  it('sells a plan at the counter that Infinity never pays out', async () => {
    const customer = await person('customer')
    const { id: planId } = await db.laundryPlan.findFirstOrThrow({ where: { shopId } })
    const before = (await call('get', at('/earnings'), owner.auth).expect(200)).body.data.plansPaise
    const sale = { phone: customer.phone, startDay: dateOf(Date.now()), method: 'cash' }
    const key = randomUUID()
    await call('post', at(`/plans/${planId}/sell`), owner.auth, sale, key).expect(201)
    await call('post', at(`/plans/${planId}/sell`), owner.auth, sale, key).expect(201)
    await call('post', at(`/plans/${planId}/sell`), owner.auth, { ...sale, phone: '9111111111' }).expect(422)
    const plans = (await call('get', '/subscriptions', customer.auth).expect(200)).body.data
    expect(plans).toMatchObject([{ status: 'active', usedPickups: 0 }])
    expect((await call('get', at('/earnings'), owner.auth).expect(200)).body.data.plansPaise).toBe(before)
    await call('post', `/subscriptions/${plans[0].id}/cancel`, customer.auth, { reason: 'Moving away' }).expect(200)
    expect(await balanceOf(customer.id)).toBe(0) // the shop gives back what it took
  })
})

describe('our team', () => {
  it('approves no shop whose papers were sent back or not sent', async () => {
    const who = await person('partner')
    const id = await makeShop(who)
    await call('put', `/partner/shops/${id}/services`, who.auth, { services: [{ service: 'wash_fold', places: ['shop'], hours: 24 }] }).expect(200)
    await call('post', `/partner/shops/${id}/rates`, who.auth, { service: 'wash_fold', name: 'Wash and fold', unit: 'kg', pricePaise: 7900 }).expect(201)
    await call('post', `/partner/shops/${id}/submit`, who.auth).expect(200)
    await db.partnerProfile.create({ data: { accountId: who.id, ownerName: 'Test Owner', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001' } })
    const { id: signupId } = await db.partnerApplication.create({ data: { accountId: who.id, service: 'laundry', businessName: 'Papers Test', status: 'rejected' } })
    const approve = () => call('post', `/admin/shops/${id}/answer`, admin, { answer: 'approve' })
    for (const status of ['rejected', 'draft']) {
      await db.partnerApplication.update({ where: { id: signupId }, data: { status } })
      expect((await approve().expect(409)).body.code).toBe('PAPERS_SENT_BACK')
      expect(await db.laundryService.count({ where: { shopId: id, approvalStatus: 'approved' } })).toBe(0)
    }
    // One approval, but only after someone has answered each paper that is asked for.
    await db.partnerApplication.update({ where: { id: signupId }, data: { status: 'pending' } })
    const keys = rulesFor(defaultDocumentLists, 'laundry').map(({ key }) => key)
    for (const key of keys) await db.partnerDocument.create({ data: { accountId: who.id, key, filePath: `partners/${who.id}/${key}.png`, fileName: `${key}.png` } })
    expect((await approve().expect(409)).body.code).toBe('DOCUMENTS_NOT_CHECKED')
    await db.partnerDocument.updateMany({ where: { accountId: who.id, key: { not: keys[0]! } }, data: { status: 'approved' } })
    expect((await approve().expect(409)).body.message).toContain('PAN card')
    expect((await db.laundryShop.findUniqueOrThrow({ where: { id } })).approvalStatus).toBe('pending')
    await db.partnerDocument.updateMany({ where: { accountId: who.id }, data: { status: 'approved' } })
    expect((await approve().expect(200)).body.data).toMatchObject({ approvalStatus: 'approved', signup: { status: 'approved' } })
  })
  it('says what is missing when a shop has no location', () => {
    const { error } = p.saveShopSchema.safeParse({})
    expect(error!.issues.find(({ path }) => path[0] === 'location')!.message).toMatch(/location of the shop/)
  })
  it('pays complaints once and shops never more than is due', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }])
    await pay(id, 32_000)
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await inspect(id, () => ({}))
    await shop(`/orders/${id}/start`).expect(200)
    const [item] = (await mine(customer, id)).items
    await finish(id, item!.id)
    await shop(`/orders/${id}/pack`, { bags: [{ code: 'R01', items: [{ itemId: item!.id, packed: 1 }] }] }).expect(200)
    const { task: back, done } = await deliver(customer, id)
    await done(back.code).expect(200)
    const claim = (await call('post', `/orders/${id}/claims`, customer.auth, { problem: 'tear', details: 'The sleeve is torn' }).expect(201)).body.data
    await shop(`/claims/${claim.id}/answer`, { answer: 'It was whole when we packed it' }).expect(200)
    await call('post', `/admin/claims/${claim.id}/take`, admin).expect(200)
    await call('post', `/admin/claims/${claim.id}/decide`, admin, { decision: 'refund', note: 'We give it back', refundPaise: 32_001 }).expect(422)
    const later = async () => (await call('get', at('/earnings'), owner.auth).expect(200)).body.data.laterPaise as number
    const laterBefore = await later()
    const answers = await Promise.all([1, 2].map(() => call('post', `/admin/claims/${claim.id}/decide`, admin, { decision: 'refund', note: 'We give half back', refundPaise: 10_000, paidBy: 'shop' })))
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    // The shop sees at once that the refund is taken from the money that waits.
    expect(await later()).toBe(laterBefore - 10_000)
    expect(await balanceOf(customer.id)).toBe(10_000)
    await sweepLaundry()
    const { duePaise } = (await call('get', `/admin/money/${shopId}`, admin).expect(200)).body.data
    expect(duePaise).toBeGreaterThan(0)
    const payout = (amountPaise: number, reference: string) => call('post', `/admin/money/${shopId}/payouts`, admin, { amountPaise, reference })
    await payout(duePaise + 1, 'UTR-1').expect(422)
    await payout(duePaise, 'UTR-2').expect(201)
    await payout(1, 'UTR-2').expect(422)
    expect((await call('get', at('/earnings'), owner.auth).expect(200)).body.data.duePaise).toBe(0)
  })
  it('stops a shop, and gives a journey to a captain by hand', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }])
    await shop(`/orders/${id}/accept`).expect(200)
    const { id: taskId } = running(await mine(customer, id), 'pickup')
    const chosen = await captain()
    const free = (await call('get', `/admin/tasks/${taskId}/drivers`, admin).expect(200)).body.data as { id: string }[]
    expect(free.some((one) => one.id === chosen.id)).toBe(true)
    await call('post', `/admin/tasks/${taskId}/assign`, admin, { driverId: chosen.id, note: 'Nobody took it' }).expect(200)
    expect((await call('get', '/driver/orders?group=live', chosen.auth).expect(200)).body.data).toMatchObject([{ id: taskId, status: 'assigned' }])
    await call('post', `/admin/shops/${shopId}/answer`, admin, { answer: 'suspend' }).expect(422)
    await call('post', `/admin/shops/${shopId}/answer`, admin, { answer: 'suspend', reason: 'Too many complaints' }).expect(200)
    await call('get', `/shops/${shopId}`, customer.auth).expect(404)
    await call('get', at(`/orders/${id}`), owner.auth).expect(200) // it still finishes what it has
    await call('post', `/admin/shops/${shopId}/answer`, admin, { answer: 'restore' }).expect(200)
    await call('get', `/shops/${shopId}`, customer.auth).expect(200)
  })
})

describe('the numbers of our team', () => {
  const get = async (path: string) => (await call('get', `/admin${path}`, admin).expect(200)).body.data
  it('adds the same orders up to the same money on every page', async () => {
    const today = dateOf(Date.now())
    const board = (await get('/board')) as b.AdminBoard
    const { money } = board
    expect(money.orders).toBeGreaterThan(3)
    expect(money.shopPaise + money.ridersPaise + money.platformPaise).toBe(money.revenuePaise)
    expect(money.servicePaise - money.discountPaise + money.journeysPaise + money.platformFeePaise).toBe(money.revenuePaise)
    // The list of payments, the shops, the days and the profit say the same.
    const { totals, total } = (await get('/payments?only=delivered&limit=1')) as b.Payments
    expect(total).toBe(money.orders)
    expect(totals).toMatchObject({ totalPaise: money.revenuePaise, commissionPaise: money.commissionPaise, shopPaise: money.shopPaise, ridersPaise: money.ridersPaise, platformPaise: money.platformPaise })
    expect(board.shops.reduce((sum, one) => sum + one.revenuePaise, 0)).toBe(money.revenuePaise)
    const trends = (await get('/board/trends')) as b.BoardTrends
    expect(trends.days.at(-1)).toMatchObject({ day: today, orders: money.orders, salesPaise: money.revenuePaise })
    expect(trends.months.at(-1)!.newCustomers + trends.months.at(-1)!.repeatCustomers).toBeGreaterThan(0)
    for (const range of [`month=${today.slice(0, 7)}`, `year=${today.slice(0, 4)}`]) {
      const { rows } = (await get(`/board/profit?${range}`)) as b.BoardProfit
      expect(rows.reduce((sum, one) => sum + one.profitPaise, 0)).toBe(money.profitPaise)
    }
    // Every order has one state, and days without orders have no money.
    const counted = Object.values(board.byStatus).reduce((sum, one) => sum + (one ?? 0), 0)
    expect((await get('/orders?group=all')).total).toBe(counted)
    expect((await get('/board?from=2020-01-01&to=2020-01-31')).money).toMatchObject({ orders: 0, revenuePaise: 0, profitPaise: 0 })
    expect((await get('/board?city=nowhere')).shops).toEqual([])
  })
  it('finds orders by the filters of the list', async () => {
    const customer = await person('customer', 'Filter Test')
    const { id, totalPaise } = await order(customer, [{ rateId: blazer, quantity: 1000 }], { payBy: 'cash' })
    const today = dateOf(Date.now())
    const found = async (query: string) => ((await get(`/orders?group=all&search=Filter Test&${query}`)).rows as { id: string }[]).map((one) => one.id)
    expect(await found(`payBy=cash&status=pending&from=${today}&to=${today}&minPaise=${totalPaise}&maxPaise=${totalPaise}`)).toEqual([id])
    for (const query of ['payBy=online', 'status=delivered', `to=${addDays(today, -1)}`, `minPaise=${totalPaise + 1}`]) expect(await found(query)).toEqual([])
    expect((await get('/orders?group=new&search=Filter Test')).rows[0]).toMatchObject({ payment: 'due', payBy: 'cash', rider: null })
    await call('get', '/admin/board', customer.auth).expect(401)
  })
})

describe('every page', () => {
  it('gets an answer that fits its contract', async () => {
    const customer = await person('customer', 'Contract Test')
    const { id } = await order(customer, [{ rateId: wash, quantity: 3000 }, { rateId: blazer, quantity: 1000 }], { payBy: 'cash', preferences: [] })
    const today = dateOf(Date.now())
    const near = `latitude=${location.latitude}&longitude=${location.longitude}`
    const list = (one: z.ZodType) => z.array(one)
    const fine = async (who: Auth, path: string, schema: z.ZodType) => {
      const { body, status } = await call('get', path, who)
      expect(status, path).toBe(200)
      const checked = schema.safeParse(body.data)
      expect(checked.error?.issues ?? [], path).toEqual([])
      return checked.data
    }
    await call('post', '/measurements', customer.auth, { label: 'Me', unit: 'in', values: { Chest: 38 }, sharedWith: [shopId] }).expect(201)
    await call('put', `/shops/${shopId}/favourite`, customer.auth, { isOn: true }).expect(200)
    const mineToo = [
      ['/home', c.homeSchema], [`/shops?${near}&sort=rating&only=saved,plans`, list(c.shopCardSchema)], [`/shops/${shopId}?${near}`, c.shopPageSchema], [`/match?${near}&service=wash_fold`, c.matchSchema], [`/match?${near}&service=sofa_cleaning`, c.matchSchema],
      ['/orders?group=scheduled', list(c.orderCardSchema)], [`/orders/${id}`, c.orderSchema], [`/orders/${id}/windows`, c.daysSchema], ['/claims', list(c.claimSchema)], ['/subscriptions', list(c.subscriptionSchema)], ['/measurements', list(c.measurementSchema)],
    ] as const
    for (const [path, schema] of mineToo) await fine(customer.auth, path, schema)
    expect(await fine(customer.auth, `/match?${near}&service=wash_fold`, c.matchSchema)).not.toBeNull()
    const theShop = [
      ['', p.ownShopSchema], ['/rates', list(c.rateSchema)], ['/plans', list(c.planSchema)], ['/closures', list(p.closureSchema)], ['/staff', list(p.staffSchema)], ['/coupons', list(p.couponSchema)], ['/board', p.boardSchema], ['/customers?search=', list(p.customerSchema)],
      ['/subscribers', list(p.subscriberSchema)], ['/earnings', p.earningsSchema], [`/report?from=${today}&to=${today}`, p.reportSchema], ['/work', list(p.workItemSchema)], [`/calendar?from=${today}&to=${addDays(today, 10)}`, p.calendarSchema], ['/reviews', list(c.reviewSchema)],
      ['/claims', list(c.claimSchema)], [`/orders/${id}`, p.partnerOrderSchema], ['/journeys', list(laundryTaskSchema)], ...(['new', 'pickup', 'received', 'approval', 'processing', 'ready', 'out', 'visits', 'done', 'cancelled', 'late'].map((group) => [`/orders?group=${group}&search=`, list(c.orderCardSchema)] as const)),
    ] as const
    for (const [path, schema] of theShop) await fine(owner.auth, at(path), schema)
    await fine(owner.auth, '/partner/shops', list(p.ownShopSchema))
    await fine(owner.auth, '/partner/invites', list(p.inviteSchema))
    const ours = [
      ['/board', b.adminBoardSchema], [`/board?from=${today}&to=${today}&city=indore`, b.adminBoardSchema], ['/board/trends', b.boardTrendsSchema], [`/board/profit?month=${today.slice(0, 7)}`, b.boardProfitSchema], [`/board/profit?year=${today.slice(0, 4)}`, b.boardProfitSchema],
      ['/payments', b.paymentsSchema], ['/payments?payment=given_back&payBy=online&only=delivered', b.paymentsSchema], ['/shops', list(a.adminShopSchema)], ['/tasks/history', a.taskHistorySchema], ['/tasks', list(a.adminTaskSchema)], ['/claims?group=open', list(a.adminClaimSchema)], ['/claims?group=closed', list(a.adminClaimSchema)],
      ['/money', list(a.shopMoneySchema)], [`/money/${shopId}`, p.earningsSchema], ['/subscriptions', list(a.adminSubscriptionSchema)], ['/coupons', list(p.couponSchema)], ['/reviews', list(a.adminReviewSchema)], ['/settings', a.settingsSchema], [`/orders/${id}`, a.adminOrderSchema],
      ...(['all', 'new', 'coming', 'open', 'awaiting', 'working', 'late', 'visits', 'counter', 'done', 'cancelled'].map((group) => [`/orders?group=${group}&search=&page=1`, a.adminOrdersSchema] as const)), [`/orders?group=all&search=Contract&page=1`, a.adminOrdersSchema],
    ] as const
    for (const [path, schema] of ours) await fine(admin, `/admin${path}`, schema)
    const driver = await captain()
    await shop(`/orders/${id}/accept`).expect(200)
    // A captain is asked 45 minutes before, so this pickup begins now.
    await db.laundryTask.updateMany({ where: { orderId: id }, data: { windowAt: new Date() } })
    const offers = (await fine(driver.auth, '/driver/offers', list(laundryTaskSchema))) as { orderId: string; customer: object; address: { line: string } }[]
    // Who has not taken it yet sees the area, not the name, the number or the door.
    expect(offers.find(({ orderId }) => orderId === id)).toMatchObject({ customer: { name: '', phone: null }, address: { line: 'Near the park' } })
    await fine(driver.auth, '/driver/orders?limit=100&status=delivered', list(laundryTaskSchema))
  })
  it('keeps measurements with the customer', async () => {
    const customer = await person('customer')
    const made = (await call('post', '/measurements', customer.auth, { label: 'Me', unit: 'cm', values: { Waist: 80 } }).expect(201)).body.data
    await call('put', `/measurements/${made[0].id}`, (await person('customer')).auth, { label: 'Mine', unit: 'cm', values: { Waist: 1 } }).expect(404)
    await call('delete', `/measurements/${made[0].id}`, customer.auth).expect(200)
    expect((await call('get', '/measurements', customer.auth).expect(200)).body.data).toEqual([])
  })
})

describe('what changes after the booking', () => {
  const near = { ...address, line: '40 New Road', landmark: '', location: { latitude: 22.76, longitude: 75.86 } }
  const change = (who: Person, id: string, leg: 'pickup' | 'return', to: object) => call('post', `/orders/${id}/address`, who.auth, { leg, address: to })

  it('moves a pickup to another door until the rider stands there, and pays the rider for the new way', async () => {
    const customer = await person('customer')
    const { id, can, totalPaise } = await order(customer, [{ rateId: blazer, quantity: 1000 }])
    expect(can).toMatchObject({ pickupAddress: true, returnAddress: true })
    await change(customer, id, 'pickup', { ...near, location: { latitude: 23.2, longitude: 77.4 } }).expect(422)
    await change(await person('customer'), id, 'pickup', near).expect(404)
    await shop(`/orders/${id}/accept`).expect(200)
    const rider = await captain()
    const before = running(await mine(customer, id), 'pickup')
    await call('post', `/driver/orders/${before.id}/accept`, rider.auth).expect(200)
    const paid = (await call('get', `/driver/orders/${before.id}`, rider.auth).expect(200)).body.data
    await change(customer, id, 'pickup', near).expect(200)
    const now = (await call('get', `/driver/orders/${before.id}`, rider.auth).expect(200)).body.data
    expect(now.address.line).toBe('40 New Road')
    expect(now.payPaise).toBeGreaterThan(paid.payPaise)
    // The customer's price stays, and the return still goes to the first door.
    expect(await mine(customer, id)).toMatchObject({ totalPaise, returnAddress: { line: '12 Test Lane' } })
    await call('post', `/driver/orders/${before.id}/move`, rider.auth, { to: 'arrived' }).expect(200)
    await change(customer, id, 'pickup', address).expect(409)
    await change(customer, id, 'return', near).expect(200)
  })

  it('keeps what was in the pockets with the order, and not from someone else', async () => {
    const customer = await person('customer')
    const { id } = await order(customer, [{ rateId: blazer, quantity: 1000 }], { payBy: 'cash' })
    await shop(`/orders/${id}/found`, { name: 'Rs 500' }).expect(409) // the bags are not here yet
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await Promise.all(['Rs 500', 'A silver ring'].map((name) => shop(`/orders/${id}/found`, { name }).expect(201)))
    expect((await mine(customer, id)).found.map(({ name }) => name).sort()).toEqual(['A silver ring', 'Rs 500'])
    await call('post', at(`/orders/${id}/found`), (await person('partner')).auth, { name: 'Nothing' }).expect(404)
  })

  it('looks at a decided case once more, and never gives back more than was paid', async () => {
    const customer = await person('customer')
    const { id, totalPaise } = await order(customer, [{ rateId: blazer, quantity: 1000 }], { payBy: 'cash' })
    const { task } = await collect(customer, id, ['B01'])
    await takeIn(task.id, ['B01']).expect(200)
    await inspect(id, () => ({}))
    await shop(`/orders/${id}/start`).expect(200)
    const { items } = await theirs(id)
    await finish(id, items[0]!.id)
    await shop(`/orders/${id}/pack`, { bags: [{ code: 'R01', items: [{ itemId: items[0]!.id, packed: 1 }] }] }).expect(200)
    const { task: back, done } = await deliver(customer, id, totalPaise)
    await done(running(await mine(customer, id), 'return').code).expect(200)
    expect(back.leg).toBe('return')
    const first = (await call('post', `/orders/${id}/claims`, customer.auth, { problem: 'tear', details: 'The sleeve is torn' }).expect(201)).body.data
    await call('post', `/claims/${first.id}/review`, customer.auth, { reason: 'Please look again' }).expect(409) // not decided yet
    const decide = (claimId: string, refundPaise: number) => call('post', `/admin/claims/${claimId}/decide`, admin, { decision: 'refund', note: 'We give it back', refundPaise })
    await decide(first.id, 10_000).expect(200)
    const answers = await Promise.all([1, 2].map(() => call('post', `/claims/${first.id}/review`, customer.auth, { reason: 'The lining is torn too' })))
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    const second = answers.find(({ status }) => status === 201)!.body.data
    expect(second).toMatchObject({ reviewOf: first.number, canReview: false, status: 'open' })
    const cases = (await call('get', '/admin/claims?group=open', admin).expect(200)).body.data as { id: string; earlier: object | null }[]
    expect(cases.find((one) => one.id === second.id)!.earlier).toMatchObject({ number: first.number, decision: 'refund', refundPaise: 10_000 })
    // What the first case gave back counts.
    await decide(second.id, totalPaise - 9999).expect(422)
    await decide(second.id, 5000).expect(200)
    expect(await balanceOf(customer.id)).toBe(15_000)
    await call('post', `/claims/${second.id}/review`, customer.auth, { reason: 'And once more please' }).expect(409)
  })

  it('does not send one person to two doors at the same time', async () => {
    const book = async () => {
      const { id } = await order(await person('customer'), [{ rateId: sofa, quantity: 2000 }], { kind: 'visit', payBy: 'cash', returnAddress: null })
      await shop(`/orders/${id}/accept`).expect(200)
      return id
    }
    const [first, second] = [await book(), await book()]
    await shop(`/orders/${first}/assign`, { staffId: owner.id }).expect(200)
    await shop(`/orders/${second}/assign`, { staffId: owner.id }).expect(422)
    await shop(`/orders/${first}/assign`, { staffId: null }).expect(200)
    await shop(`/orders/${second}/assign`, { staffId: owner.id }).expect(200)
  })

  it('finds the shops that are ready in a day', async () => {
    const customer = await person('customer')
    const find = async (service: string) => ((await call('get', `/shops?latitude=${location.latitude}&longitude=${location.longitude}&only=fast&service=${service}`, customer.auth).expect(200)).body.data as { id: string }[]).some((one) => one.id === shopId)
    expect(await find('dry_cleaning')).toBe(true)
    expect(await find('wedding_dress')).toBe(false)
  })

  it('shows the price per kg or per piece that was asked for', async () => {
    const customer = await person('customer')
    const from = async (unit: string) => ((await call('get', `/shops?latitude=${location.latitude}&longitude=${location.longitude}&unit=${unit}`, customer.auth).expect(200)).body.data as { id: string; from: object }[]).find((one) => one.id === shopId)?.from
    expect(await from('kg')).toEqual({ pricePaise: 7900, unit: 'kg' })
    expect(await from('piece')).toEqual({ pricePaise: 25_000, unit: 'piece' })
    expect(await from('bag')).toBeUndefined()
  })
})
