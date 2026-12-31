import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { foodCustomerSchema, foodOrderSchema, foodReportSchema, foodSettingsSchema, menuSchema, quoteSchema } from '@contracts/food'
import { adminDiningSchema, diningPlaceSchema, tableBookingSchema, tableTimeSchema } from '@contracts/food/dining'
import { app } from '@/app'
import { db } from '@/config/database'
import { isBusy } from '@/core/dispatch/busy'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { markPaid } from '@/core/payments/payments'
import { cancelUnanswered } from '../orders.service'
import { indianDay } from '../withdrawals'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

type Auth = { Authorization: string }
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'
const call = (method: Method, path: string, auth?: Auth, body?: object) => {
  const sent = request(app)[method](`/api/v1/food${path}`).set(auth ?? {})
  return body ? sent.send(body) : sent
}
/** The wallet is one for all modules, so it is not under /food. */
const wallets = (path: string, auth: Auth) => request(app).get(`/api/v1${path}`).set(auth)
const expiresAt = new Date(Date.now() + 3_600_000)

async function signIn(role: string): Promise<Auth & { id: string }> {
  const token = newToken()
  const { id } = await db.account.create({
    data: {
      phone: `8${String(randomInt(1e9)).padStart(9, '0')}`,
      role,
      name: `Test ${role}`,
      sessions: { create: { tokenHash: hashToken(token), expiresAt } },
      ...(role === 'driver'
        ? {
            driver: {
              create: {
                vehicleType: 'scooter', vehicleNumber: 'MP09AB1234', status: 'approved', isOnline: true, services: ['food'],
                latitude: 22.72, longitude: 75.86, locatedAt: new Date(),
              },
            },
          }
        : {}),
    },
  })
  return { Authorization: `Bearer ${token}`, id }
}
const only = ({ Authorization }: Auth) => ({ Authorization })

const here = { latitude: 22.72, longitude: 75.86 }
const near = { latitude: 22.725, longitude: 75.865 }
const far = { latitude: 23.26, longitude: 77.41 }
const settings = foodSettingsSchema.parse({
  gstBps: 500,
  platformFeePaise: 1_000,
  delivery: {
    customer: { basePaise: 2_500, includedKm: 3, perKmPaise: 500 },
    rider: { basePaise: 3_000, includedKm: 3, perKmPaise: 600 },
  },
})
const newRestaurant = {
  name: 'Test Kitchen', ownerName: 'Test Owner', phone: '9000000001', addressLine: '1 Test Road', city: 'Indore',
  state: 'Madhya Pradesh', pincode: '452001', location: here, fssaiNumber: '12345678901234',
}

let admin: Auth
let owner: Auth
let customer: Auth
let driver: Auth & { id: string }
let restaurantId: string
let itemId: string
let sizedId: string
let addonId: string
let shop: string

beforeAll(async () => {
  const token = newToken()
  await db.adminUser.create({
    data: {
      email: `food-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { Authorization: `Bearer ${token}` }
  owner = only(await signIn('partner'))
  customer = only(await signIn('customer'))
  driver = await signIn('driver')

  await call('put', '/admin/settings', admin, settings).expect(200)
  const category = await call('post', '/admin/categories', admin, { name: 'Main course' }).expect(201)
  const made = await call('post', '/partner/restaurants', owner, newRestaurant).expect(201)
  restaurantId = made.body.data.id
  shop = `/partner/restaurants/${restaurantId}`
  const addon = await call('post', `${shop}/addons`, owner, { name: 'Extra cheese', pricePaise: 2_000 }).expect(201)
  addonId = addon.body.data.id
  const item = { categoryId: category.body.data.id, name: 'Paneer', pricePaise: 20_000, foodType: 'veg', addonIds: [addonId] }
  itemId = (await call('post', `${shop}/items`, owner, item).expect(201)).body.data.id
  const sized = { ...item, name: 'Pizza', addonIds: [], variants: [{ name: 'Large', pricePaise: 40_000, maxQuantity: 2 }] }
  sizedId = (await call('post', `${shop}/items`, owner, sized).expect(201)).body.data.id
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

const cart = (extra: object = {}) => ({ restaurantId, location: near, lines: [{ itemId, quantity: 1 }], ...extra })
const quote = async (extra: object = {}) =>
  quoteSchema.parse((await call('post', '/quote', customer, cart(extra)).expect(200)).body.data)
const place = async (auth: Auth, extra: object = {}, key: string = randomUUID()) => {
  const total = (await call('post', '/quote', auth, cart(extra))).body.data?.bill.totalPaise ?? 0
  return call('post', '/orders', auth, {
    ...cart(extra),
    address: { line: '5 Home Street', city: 'Indore', pincode: '452001', location: near },
    customerName: 'Asha',
    paymentMethod: 'cash',
    expectedTotalPaise: total,
    ...extra,
  }).set('Idempotency-Key', key)
}
const kitchen = (id: string, to: string, auth = owner) => call('post', `${shop}/orders/${id}/status`, auth, { to })
const ride = (id: string, body: object) => call('post', `/driver/orders/${id}/status`, only(driver), body)

describe('food', () => {
  it('shows nothing until an admin approves the restaurant and its menu', async () => {
    const list = async () =>
      (await call('get', `/restaurants?latitude=${near.latitude}&longitude=${near.longitude}`).expect(200)).body.data as { id: string }[]
    expect((await list()).some((r) => r.id === restaurantId)).toBe(false)
    await call('get', `/restaurants/${restaurantId}`).expect(404)

    await call('post', `/admin/restaurants/${restaurantId}/decision`, admin, { decision: 'approve' }).expect(200)
    expect((await list()).some((r) => r.id === restaurantId)).toBe(true)
    expect((await call('get', `/restaurants/${restaurantId}`).expect(200)).body.data.categories).toEqual([])

    for (const id of [itemId, sizedId]) {
      await call('post', `/admin/items/${id}/decision`, admin, { decision: 'approve' }).expect(200)
    }
    await call('post', `/admin/addons/${addonId}/decision`, admin, { decision: 'approve' }).expect(200)
    await call('patch', `/admin/restaurants/${restaurantId}`, admin, { commissionBps: 1_000 }).expect(200)
    const menu = menuSchema.parse((await call('get', `/restaurants/${restaurantId}`).expect(200)).body.data)
    expect(menu.categories[0]!.items.map((i) => i.name)).toEqual(['Paneer', 'Pizza'])
  })

  it('keeps each person to their own part', async () => {
    const stranger = only(await signIn('partner'))
    await call('get', `${shop}/menu`, stranger).expect(404)
    await call('get', `${shop}/menu`, customer).expect(403)
    await call('get', '/admin/orders', owner).expect(401)
    await call('post', '/quote', undefined, cart()).expect(401)
  })

  it('prices the cart from the menu and explains what is wrong', async () => {
    const priced = await quote({ lines: [{ itemId, quantity: 2, addons: [{ id: addonId }], pricePaise: 1 }] })
    expect(priced.bill).toMatchObject({ itemsPaise: 44_000, gstPaise: 2_200, deliveryPaise: 2_500, platformFeePaise: 1_000 })
    expect(priced.bill.totalPaise).toBe(49_880)
    expect((await quote({ location: far })).problem).toContain('delivers up to')

    const bad = async (lines: object[], code: string) =>
      expect((await call('post', '/quote', customer, cart({ lines }))).body.code).toBe(code)
    await bad([{ itemId: sizedId, quantity: 1 }], 'SIZE_NEEDED')
    await bad([{ itemId: randomUUID(), quantity: 1 }], 'ITEM_UNAVAILABLE')
    const menu = (await call('get', `/restaurants/${restaurantId}`)).body.data
    const variantId = menu.categories[0].items[1].variants[0].id
    await bad([{ itemId: sizedId, variantId, quantity: 3 }], 'MAX_QUANTITY')
    await bad([{ itemId: sizedId, variantId, quantity: 1, addons: [{ id: addonId }] }], 'ITEM_UNAVAILABLE')
  })

  it('sells the approved price while a change waits for the admin', async () => {
    const { body } = await call('get', `${shop}/menu`, owner).expect(200)
    const item = body.data.items.find((i: { id: string }) => i.id === itemId)
    await call('put', `${shop}/items/${itemId}`, owner, { ...item, pricePaise: 30_000 }).expect(200)
    expect((await quote()).lines[0]!.pricePaise).toBe(20_000)
    await call('post', `/admin/items/${itemId}/decision`, admin, { decision: 'approve' }).expect(200)
    expect((await quote()).lines[0]!.pricePaise).toBe(30_000)
    await call('post', `/admin/items/${itemId}/decision`, admin, { decision: 'approve' }).expect(409)
  })

  it('takes the money from the wallet and gives it back when the order is cancelled', async () => {
    const eater = await signIn('customer')
    const balance = async () => (await wallets('/wallet', only(eater)).expect(200)).body.data.balancePaise as number
    const byWallet = () => place(only(eater), { paymentMethod: 'wallet' })
    expect((await byWallet()).body.code).toBe('BALANCE_TOO_LOW')

    await request(app).post(`/api/v1/admin/wallets/${eater.id}/adjustments`).set(admin).set('Idempotency-Key', randomUUID())
      .send({ amountPaise: 100_000, note: 'Test money' }).expect(201)
    const order = foodOrderSchema.parse((await byWallet()).body.data)
    expect(order).toMatchObject({ paymentMethod: 'wallet', paymentStatus: 'paid' })
    expect(await balance()).toBe(100_000 - order.bill.totalPaise)

    const cancelled = await call('post', `/orders/${order.id}/cancel`, only(eater), {}).expect(200)
    expect(cancelled.body.data.paymentStatus).toBe('refunded')
    expect(await balance()).toBe(100_000)

    const { phone } = await db.account.findUniqueOrThrow({ where: { id: eater.id } })
    const listed = await wallets(`/admin/wallets?search=${phone}`, admin).expect(200)
    expect(listed.body.data).toMatchObject({ total: 1, rows: [{ id: eater.id, balancePaise: 100_000 }] })
  })

  it('delivers an order from the cart to the door and splits the money', async () => {
    const key = randomUUID()
    const placed = await place(customer, { tipPaise: 1_000 }, key)
    expect(placed.status).toBe(201)
    const order = foodOrderSchema.parse(placed.body.data)
    // 300 + 15 GST + 25 delivery + 10 fee + 1.80 GST + 10 tip = 361.80
    expect(order).toMatchObject({ status: 'created', bill: { totalPaise: 36_180 }, next: ['cancelled_by_customer'] })
    expect((await place(customer, { tipPaise: 1_000 }, key)).body.data.id).toBe(order.id)

    const seen = (await call('get', `${shop}/orders/${order.id}`, owner).expect(200)).body.data
    expect(seen).toMatchObject({ deliveryOtp: null, customer: { phone: null }, riderPayPaise: null })
    await kitchen(order.id, 'delivered').expect(403)
    await kitchen(order.id, 'confirmed').expect(200)

    const other = only(await signIn('driver'))
    const offered = (await call('get', '/driver/offers', other).expect(200)).body.data as { id: string }[]
    expect(offered.some((o) => o.id === order.id)).toBe(true)
    const taken = await Promise.all([driver, other].map((d) => call('post', `/driver/orders/${order.id}/accept`, only(d))))
    expect(taken.map((r) => r.status).sort()).toEqual([200, 409])
    await db.foodOrder.update({ where: { orderId: order.id }, data: { driverId: driver.id } })
    await call('get', `/driver/orders/${order.id}`, other).expect(404)
    // Taxi and the other deliveries ask this before they give a job.
    expect(await isBusy(driver.id)).toBe(true)

    await kitchen(order.id, 'ready_for_pickup').expect(200)
    await ride(order.id, { to: 'picked_up' }).expect(200)
    await call('post', `/orders/${order.id}/cancel`, customer, {}).expect(409)
    await call('post', `/admin/orders/${order.id}/status`, admin, { to: 'cancelled_by_admin' }).expect(409)

    const wrong = order.deliveryOtp === '0000' ? '1111' : '0000'
    await ride(order.id, { to: 'delivered' }).expect(422)
    await ride(order.id, { to: 'delivered', otp: wrong }).expect(400)
    await ride(order.id, { to: 'delivered', otp: order.deliveryOtp }).expect(200)
    expect(await isBusy(driver.id)).toBe(false)

    const row = await db.foodOrder.findUniqueOrThrow({ where: { orderId: order.id } })
    // Restaurant 300 + 15 GST - 30 commission. Driver 30 + 10 tip. The platform keeps the rest.
    expect(row).toMatchObject({
      paymentStatus: 'paid', restaurantPaise: 28_500, commissionPaise: 3_000, riderPayPaise: 4_000, platformPaise: 3_680,
    })
  })

  it('hands a takeaway over at the restaurant, without a delivery partner', async () => {
    const wanted = { isTakeaway: true, tipPaise: 1_000, address: undefined, location: undefined }
    const { body } = await place(customer, wanted)
    const order = foodOrderSchema.parse(body.data)
    // 300 + 15 GST + 10 fee + 1.80 GST. No delivery fee and no tip.
    expect(order).toMatchObject({ isTakeaway: true, deliveryOtp: null, bill: { deliveryPaise: 0, tipPaise: 0, totalPaise: 32_680 } })
    expect(order.address.line).toBe('1 Test Road')

    await kitchen(order.id, 'confirmed').expect(200)
    const offered = (await call('get', '/driver/offers', only(driver)).expect(200)).body.data as { id: string }[]
    expect(offered.some(({ id }) => id === order.id)).toBe(false)
    await call('post', `/driver/orders/${order.id}/accept`, only(driver)).expect(409)
    await kitchen(order.id, 'delivered').expect(409)
    await kitchen(order.id, 'ready_for_pickup').expect(200)

    const due = async () =>
      ((await call('get', '/admin/payouts/restaurants', admin).expect(200)).body.data.rows as { id: string; earnedPaise: number }[])
        .find(({ id }) => id === restaurantId)?.earnedPaise ?? 0
    const before = await due()
    await kitchen(order.id, 'delivered').expect(200)
    const row = await db.foodOrder.findUniqueOrThrow({ where: { orderId: order.id } })
    expect(row).toMatchObject({ paymentStatus: 'paid', driverId: null, riderPayPaise: 0, restaurantPaise: 28_500, platformPaise: 4_180 })
    // It holds all the cash, so it now owes us what is more than its share.
    expect((await due()) - before).toBe(28_500 - 32_680)
  })

  it('locks the delivery code after five wrong tries', async () => {
    const { body } = await place(customer)
    const { id, deliveryOtp } = body.data
    await kitchen(id, 'ready_for_pickup').expect(409)
    await kitchen(id, 'confirmed').expect(200)
    await kitchen(id, 'ready_for_pickup').expect(200)
    await call('post', `/driver/orders/${id}/accept`, only(driver)).expect(200)
    await ride(id, { to: 'picked_up' }).expect(200)
    const wrong = deliveryOtp === '0000' ? '1111' : '0000'
    for (let i = 0; i < 5; i++) await ride(id, { to: 'delivered', otp: wrong }).expect(400)
    await ride(id, { to: 'delivered', otp: deliveryOtp }).expect(429)
  })

  it('never lets a coupon pass its limit, and gives a cancelled use back', async () => {
    const code = `T${randomInt(1e6)}`
    const coupon = { code, discountType: 'flat', flatPaise: 5_000, usageLimit: 1 }
    await call('post', '/admin/coupons', admin, coupon).expect(201)
    const second = only(await signIn('customer'))
    const both = await Promise.all([customer, second].map((who) => place(who, { couponCode: code })))
    expect(both.map((r) => r.status).sort()).toEqual([201, 409])
    const winner = both.findIndex((r) => r.status === 201)
    expect(await db.foodCoupon.findUnique({ where: { code } })).toMatchObject({ usedCount: 1 })

    await call('post', `/orders/${both[winner]!.body.data.id}/cancel`, [customer, second][winner], {}).expect(200)
    expect(await db.foodCoupon.findUnique({ where: { code } })).toMatchObject({ usedCount: 0 })
    expect((await quote({ couponCode: code })).coupon).toMatchObject({ isApplied: true })
  })

  it('shows a new category at once, also without a dish', async () => {
    const seen = (await call('get', '/changes').expect(200)).body.data as number
    const made = await call('post', '/admin/categories', admin, { name: `New ${randomInt(1e6)}` }).expect(201)
    expect((await call('get', `/changes?seen=${seen}`).expect(200)).body.data).toBeGreaterThan(seen)
    const shown = (await call('get', '/categories').expect(200)).body.data as { id: string }[]
    expect(shown.some(({ id }) => id === made.body.data.id)).toBe(true)
  })

  it('keeps the picture of "All"', async () => {
    const all = async () => (await call('get', '/categories/all').expect(200)).body.data as { image: string }
    const image = '/files/public/food/categories/all.png'
    await call('put', '/admin/categories/all', admin, { image }).expect(200)
    expect(await all()).toEqual({ image })
    await call('put', '/admin/categories/all', customer, { image: '' }).expect(401)
    await call('put', '/admin/categories/all', admin, { image: '' }).expect(200)
    expect(await all()).toEqual({ image: '' })
  })

  it('shows customers the shared categories and only the offers they can use here', async () => {
    const categories = (await call('get', '/categories').expect(200)).body.data as { id: string; name: string }[]
    const category = (await db.foodItem.findUniqueOrThrow({ where: { id: itemId } })).categoryId!
    expect(categories.some(({ id }) => id === category)).toBe(true)
    const found = async (id: string) =>
      ((await call('get', `/restaurants?categoryId=${id}`).expect(200)).body.data as { id: string }[]).some((r) => r.id === restaurantId)
    expect(await found(category)).toBe(true)
    expect(await found(randomUUID())).toBe(false)

    const [open, ended] = [`O${randomInt(1e6)}`, `E${randomInt(1e6)}`]
    const coupon = { discountType: 'flat', flatPaise: 5_000 }
    await call('post', '/admin/coupons', admin, { ...coupon, code: open }).expect(201)
    await call('post', '/admin/coupons', admin, { ...coupon, code: ended, isActive: false }).expect(201)
    const codes = ((await call('get', `/offers?restaurantId=${restaurantId}`).expect(200)).body.data as { code: string }[]).map((o) => o.code)
    expect(codes).toContain(open)
    expect(codes).not.toContain(ended)
  })

  it('adds up the reports from what was delivered', async () => {
    await call('get', '/admin/report', customer).expect(401)
    const report = foodReportSchema.parse((await call('get', '/admin/report?days=1', admin).expect(200)).body.data)
    const rows = await db.foodOrder.findMany({ where: { restaurantId, order: { status: 'delivered' } }, include: { order: true } })
    const add = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0)
    expect(rows.length).toBeGreaterThan(0)
    expect(report.restaurants.find(({ id }) => id === restaurantId)).toMatchObject({
      orders: rows.length,
      totalPaise: add((r) => Number(r.order.totalPaise)),
      gstPaise: add((r) => (r.bill as { gstPaise: number }).gstPaise),
      restaurantPaise: add((r) => r.restaurantPaise!),
      commissionPaise: add((r) => r.commissionPaise!),
    })
    // Nobody drives a takeaway.
    const driven = rows.filter(({ driverId }) => driverId === driver.id)
    const addDriven = (pick: (row: (typeof rows)[number]) => number) => driven.reduce((total, row) => total + pick(row), 0)
    expect(report.riders.find(({ id }) => id === driver.id)).toMatchObject({
      deliveries: driven.length, earnedPaise: addDriven((r) => r.riderPayPaise), cashPaise: addDriven((r) => Number(r.order.totalPaise)),
    })
    expect(report.byStatus.delivered).toBeGreaterThanOrEqual(rows.length)

    const live = (await call('get', '/admin/orders?group=live', admin).expect(200)).body.data as { status: string }[]
    expect(live.some(({ status }) => status === 'delivered' || status.startsWith('cancelled'))).toBe(false)
    await call('get', '/admin/orders?group=discounted', admin).expect(200)
  })

  it('lists customers with their orders, and finds them by phone', async () => {
    const { customerId } = await db.order.findFirstOrThrow({ where: { module: 'food', status: 'delivered' }, orderBy: { createdAt: 'desc' } })
    const { phone } = await db.account.findUniqueOrThrow({ where: { id: customerId } })
    const find = async (query: string) =>
      z.array(foodCustomerSchema).parse((await call('get', `/admin/customers?${query}`, admin).expect(200)).body.data)
    const [found] = await find(`search=${phone}`)
    expect(found).toMatchObject({ id: customerId, isActive: true })
    expect(found!.spentPaise).toBeGreaterThan(0)
    expect(await find(`search=${phone}&blocked=true`)).toEqual([])
    expect(await find('search=%25')).toEqual([])
  })

  it('keeps the texts an admin writes, and lets everyone read them', async () => {
    const page = { title: 'Refunds', content: 'Within 5 days.' }
    await call('put', '/admin/content/refund-policy', owner, page).expect(401)
    await call('put', '/admin/content/refund-policy', admin, page).expect(200)
    expect((await call('get', '/content/refund-policy').expect(200)).body.data).toEqual({ ...page, updatedAt: expect.any(String) })
    await call('get', '/content/default').expect(422)
    await request(app).put('/api/v1/admin/business-setup').set(admin).send({ logoUrl: 'javascript:alert(1)' }).expect(422)
    expect((await request(app).get('/api/v1/brand').expect(200)).body.data).toMatchObject({ logoUrl: expect.any(String), faviconUrl: expect.any(String) })
  })

  it('refuses an old price and a closed restaurant', async () => {
    const stale = await place(customer, { expectedTotalPaise: 1 })
    expect(stale.body.code).toBe('PRICE_CHANGED')
    await call('patch', shop, owner, { isAcceptingOrders: false }).expect(200)
    expect((await place(customer)).body.code).toBe('CANNOT_DELIVER')
    await call('patch', shop, owner, { isAcceptingOrders: true }).expect(200)
  })

  it('cancels an order the restaurant never answered', async () => {
    const { id } = (await place(customer)).body.data
    await db.foodOrder.update({ where: { orderId: id }, data: { createdAt: new Date(Date.now() - 16 * 60_000) } })
    expect(await cancelUnanswered()).toBeGreaterThan(0)
    const order = (await call('get', `/orders/${id}`, customer).expect(200)).body.data
    expect(order).toMatchObject({ status: 'cancelled_by_admin', paymentStatus: 'not_needed' })
    expect((await call('get', '/admin/summary', admin).expect(200)).body.data.delivered).toBeGreaterThan(0)
  })

  describe('a table at the restaurant', () => {
    const date = indianDay(Date.now() + 86_400_000)
    const check = async (guests: number, time: string) =>
      tableTimeSchema.parse((await call('get', `/dining/${restaurantId}/time?date=${date}&time=${time}&guests=${guests}`).expect(200)).body.data)
    const book = (startsAt: string, guests: number, key: string = randomUUID()) =>
      call('post', '/dining/bookings', customer, { restaurantId, startsAt, guests }).set('Idempotency-Key', key)
    const table = (id: string, method: Method, action: string, body?: object) => call(method, `${shop}/dining/bookings/${id}/${action}`, owner, body)

    it('is locked until an admin approves the request with a commission', async () => {
      const answer = (body: object) => call('post', `/admin/dining/${restaurantId}/answer`, admin, body)
      const access = async () => (await call('get', `${shop}/dining`, owner).expect(200)).body.data.access
      expect(await access()).toBe('locked')
      await call('patch', `${shop}/dining`, owner, { seats: 4 }).expect(403)
      await answer({ to: 'approved', commissionBps: 1_000 }).expect(409)
      await call('post', `${shop}/dining/request`, owner).expect(200)
      await answer({ to: 'rejected', reason: 'No seating area' }).expect(200)
      expect((await call('get', `${shop}/dining`, owner)).body.data).toMatchObject({ access: 'rejected', rejectReason: 'No seating area' })
      await call('post', `${shop}/dining/request`, owner).expect(200)
      await call('patch', `/admin/dining/${restaurantId}`, admin, { isAllowed: true }).expect(404)
      expect((await answer({ to: 'approved', commissionBps: 1_000 }).expect(200)).body.data).toMatchObject({ access: 'approved', ownCommissionBps: 1_000 })
      await answer({ to: 'rejected', reason: 'Too late' }).expect(409)
      await call('post', `${shop}/dining/request`, owner).expect(200)
      expect(await access()).toBe('approved')
    })

    it('is offered once the owner has filled in the details, and never booked twice', async () => {
      await call('patch', `${shop}/dining`, owner, { isEnabled: true }).expect(422)
      await call('get', `/dining/${restaurantId}`).expect(404)
      await call('patch', `${shop}/dining`, owner, { openTime: '11:00', closeTime: '23:00', seats: 4, isEnabled: true }).expect(200)
      expect(diningPlaceSchema.parse((await call('get', `/dining/${restaurantId}`).expect(200)).body.data).dining.seats).toBe(4)
      expect((await call('get', `/dining?latitude=${here.latitude}&longitude=${here.longitude}`).expect(200)).body.data.length).toBeGreaterThan(0)

      const first = (await check(3, '12:10')).startsAt!
      expect(await check(5, '12:10')).toMatchObject({ startsAt: null })
      expect((await check(1, '09:00')).problem).toContain('Choose a time from')
      // Two people ask for the last seats in the same moment.
      const answers = await Promise.all([book(first, 3), book(first, 3)])
      expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
      expect((await check(3, '12:10')).startsAt).toBeNull()
      expect((await check(1, '12:10')).startsAt).toBe(first)

      const key = randomUUID()
      const ids = [await book(first, 1, key), await book(first, 1, key)].map(({ body }) => body.data.id)
      expect(ids[0]).toBe(ids[1])
      await call('post', `/dining/bookings/${ids[0]}/cancel`, customer).expect(200)
      // Twelve hours later the restaurant is closed.
      await book(new Date(Date.parse(first) + 12 * 3_600_000).toISOString(), 1).expect(422)
    })

    it('is billed, paid once, and counted for the restaurant', async () => {
      const bill = (...prices: number[]) => ({ items: prices.map((pricePaise, i) => ({ name: `Dish ${i + 1}`, pricePaise })) })
      await call('put', '/admin/dining/settings', admin, { gstBps: 500 }).expect(200)
      expect((await call('get', `${shop}/dining`, owner).expect(200)).body.data.gstBps).toBe(500)
      const late = (await check(1, '22:00')).startsAt!
      const { id } = tableBookingSchema.parse((await book(late, 1).expect(201)).body.data)
      await table(id, 'put', 'bill', bill(20_000)).expect(409)
      expect((await call('get', `/dining/bookings/${id}`, customer).expect(200)).body.data.status).toBe('confirmed')
      await db.foodTableBooking.update({ where: { orderId: id }, data: { startsAt: new Date() } })
      await table(id, 'put', 'bill', bill(10_000)).expect(200)
      const billed = tableBookingSchema.parse((await table(id, 'put', 'bill', bill(15_000, 5_000)).expect(200)).body.data)
      expect(billed).toMatchObject({ status: 'billed', payment: 'due', bill: { ...bill(15_000, 5_000), totalPaise: 21_000 } })
      await call('post', `/dining/bookings/${id}/review`, customer, { rating: 5 }).expect(409)

      const { customerId } = await db.order.findUniqueOrThrow({ where: { id } })
      await db.walletEntry.create({ data: { accountId: customerId, amountPaise: 50_000, kind: 'top_up', reference: randomUUID() } })
      const pay = () => request(app).post('/api/v1/payments/wallet').set(customer).send({ orderId: id })
      // An online payment of a bill that was changed in the meantime goes to the balance, and does not pay the new bill.
      await db.payment.create({ data: { accountId: customerId, orderId: id, amountPaise: 10_500, providerOrderId: `late-${id}` } })
      await markPaid(`late-${id}`, `pay-${id}`)
      await pay().expect(200)
      expect((await call('get', `/dining/bookings/${id}`, customer).expect(200)).body.data).toMatchObject({ payment: 'paid', paymentMethod: 'wallet' })
      expect((await pay()).status).toBeGreaterThanOrEqual(400)
      await table(id, 'post', 'paid').expect(409)
      await table(id, 'put', 'bill', bill(30_000)).expect(409)
      await table(id, 'post', 'status', { to: 'cancelled_by_restaurant', reason: 'Too late' }).expect(409)
      const spent = await db.walletEntry.aggregate({ where: { accountId: customerId }, _sum: { amountPaise: true } })
      expect(spent._sum.amountPaise).toBe(39_500)

      await call('post', `/dining/bookings/${id}/review`, customer, { rating: 5, comment: 'Lovely' }).expect(201)
      await call('post', `/dining/bookings/${id}/review`, customer, { rating: 1 }).expect(409)
      const rows = z.array(adminDiningSchema).parse((await call('get', '/admin/dining', admin).expect(200)).body.data)
      // 10% of the total bill is ours.
      expect(rows.find((row) => row.restaurantId === restaurantId)).toMatchObject({ rating: 5, ratingCount: 1, paidBills: 1, settlementPaise: 18_900 })
      await call('put', `/admin/dining/bookings/${id}/review-hidden`, admin, { isHidden: true }).expect(200)
      expect((await call('get', `/dining/${restaurantId}`)).body.data.dining.ratingCount).toBe(0)
    })

    it('says whether a bill was paid online or at the restaurant', async () => {
      const billed = async () => {
        const { id } = (await book((await check(1, '22:00')).startsAt!, 1).expect(201)).body.data
        await db.foodTableBooking.update({ where: { orderId: id }, data: { startsAt: new Date() } })
        await table(id, 'put', 'bill', { items: [{ name: 'Thali', pricePaise: 20_000 }] }).expect(200)
        return id as string
      }
      const online = await billed()
      const { customerId } = await db.order.findUniqueOrThrow({ where: { id: online } })
      await db.payment.create({ data: { accountId: customerId, orderId: online, amountPaise: 21_000, providerOrderId: `now-${online}` } })
      await markPaid(`now-${online}`, `pay-${online}`)
      expect((await call('get', `/dining/bookings/${online}`, customer)).body.data).toMatchObject({ payment: 'paid', paymentMethod: 'online' })
      const cash = await billed()
      expect((await table(cash, 'post', 'paid').expect(200)).body.data).toMatchObject({ payment: 'paid', paymentMethod: 'cash' })
    })

    it('is seen only by its customer, cancelled by the restaurant, and paused by an admin', async () => {
      const { id } = (await book((await check(1, '22:00')).startsAt!, 1).expect(201)).body.data
      await table(id, 'post', 'status', { to: 'cancelled_by_restaurant', reason: 'All tables are full' }).expect(200)
      expect((await call('get', `/dining/bookings/${id}`, customer).expect(200)).body.data).toMatchObject({ status: 'cancelled_by_restaurant', reason: 'All tables are full' })
      await call('get', `/dining/bookings/${id}`, only(await signIn('customer'))).expect(404)
      await call('patch', `/admin/dining/${restaurantId}`, admin, { isAllowed: false }).expect(200)
      await call('get', `/dining/${restaurantId}`).expect(404)
    })
  })
})
