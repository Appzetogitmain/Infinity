import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  favoritesSchema,
  groceryOrderSchema,
  grocerySettingsSchema,
  grocerySummarySchema,
  quoteSchema,
  reviewSchema,
  shelfSchema,
} from '@contracts/grocery'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { cancelUnanswered } from '../orders.service'

type Auth = { Authorization: string }
const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, auth?: Auth, body?: object) => {
  const sent = request(app)[method](`/api/v1/grocery${path}`).set(auth ?? {})
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + 3_600_000)
const here = { latitude: 22.72, longitude: 75.86 }
const near = { latitude: 22.725, longitude: 75.865 }

let admin: Auth
let customer: Auth
let storeId: string
let productId: string
let packId: string

beforeAll(async () => {
  const token = newToken()
  await db.adminUser.create({
    data: {
      email: `grocery-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { Authorization: `Bearer ${token}` }
  const session = newToken()
  await db.account.create({
    data: {
      phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role: 'customer', name: 'Test customer',
      sessions: { create: { tokenHash: hashToken(session), expiresAt } },
    },
  })
  customer = { Authorization: `Bearer ${session}` }

  const settings = grocerySettingsSchema.parse({ platformFeePaise: 500, delivery: { basePaise: 2_000, includedKm: 3, perKmPaise: 500 } })
  await call('put', '/admin/settings', admin, settings).expect(200)
  const store = await call('post', '/admin/stores', admin, {
    name: 'Test Mart', ownerName: 'Test Owner', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore',
    state: 'Madhya Pradesh', pincode: '452001', location: here, minOrderPaise: 5_000, commissionBps: 1_000,
  }).expect(201)
  storeId = store.body.data.id
  const main = await call('post', '/admin/categories', admin, { name: 'Dairy' }).expect(201)
  const sub = await call('post', '/admin/categories', admin, { name: 'Milk', parentId: main.body.data.id }).expect(201)
  await call('post', '/admin/categories', admin, { name: 'Too deep', parentId: sub.body.data.id }).expect(422)
  const product = await call('post', '/admin/products', admin, {
    storeId, categoryId: sub.body.data.id, name: 'Toned milk', packs: [{ label: '500 ml', pricePaise: 3_000, mrpPaise: 3_300, stock: 5 }],
  }).expect(201)
  productId = product.body.data.id
  packId = product.body.data.packs[0].id
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

const cart = (quantity: number) => ({ storeId, location: near, lines: [{ packId, quantity }] })
const stock = async () => (await db.groceryPack.findUniqueOrThrow({ where: { id: packId } })).stock

async function order(quantity: number) {
  const quote = quoteSchema.parse((await call('post', '/quote', customer, cart(quantity)).expect(200)).body.data)
  const key = randomUUID()
  const body = {
    storeId, lines: cart(quantity).lines, customerName: 'Test', paymentMethod: 'cash',
    expectedTotalPaise: quote.bill.totalPaise,
    address: { line: '2 Test Road', city: 'Indore', pincode: '452001', location: near },
  }
  const send = () => request(app).post('/api/v1/grocery/orders').set(customer).set('Idempotency-Key', key).send(body)
  const first = groceryOrderSchema.parse((await send().expect(201)).body.data)
  expect((await send().expect(201)).body.data.id).toBe(first.id)
  return first
}

describe('grocery', () => {
  it('shows the store and its shelf with parent categories', async () => {
    const list = await call('get', `/stores?latitude=${near.latitude}&longitude=${near.longitude}&search=toned`).expect(200)
    expect(list.body.data.map((s: { id: string }) => s.id)).toContain(storeId)
    const shelf = shelfSchema.parse((await call('get', `/stores/${storeId}`).expect(200)).body.data)
    expect(shelf.categories.map((c) => c.name)).toEqual(expect.arrayContaining(['Dairy', 'Milk']))
    expect(shelf.products).toHaveLength(1)
  })

  it('prices a cart, with the minimum order and the stock', async () => {
    const small = await call('post', '/quote', customer, cart(1)).expect(200)
    expect(small.body.data.problem).toContain('minimum order')
    const quote = quoteSchema.parse((await call('post', '/quote', customer, cart(2)).expect(200)).body.data)
    expect(quote.problem).toBe('')
    expect(quote.bill).toMatchObject({ itemsPaise: 6_000, savedPaise: 600, deliveryPaise: 2_000 })
    await call('post', '/quote', customer, cart(6)).expect(409)
  })

  it('takes stock once, and gives it back when the customer cancels', async () => {
    const placed = await order(2)
    expect(await stock()).toBe(3)
    await call('post', `/orders/${placed.id}/cancel`, customer, {}).expect(200)
    expect(await stock()).toBe(5)
  })

  it('is delivered by the admin only with the code', async () => {
    const placed = await order(2)
    const path = `/admin/orders/${placed.id}/status`
    for (const to of ['confirmed', 'preparing']) await call('post', path, admin, { to }).expect(200)
    await call('post', `/orders/${placed.id}/cancel`, customer, {}).expect(409)
    for (const to of ['ready_for_pickup', 'picked_up']) await call('post', path, admin, { to }).expect(200)
    const wrong = placed.deliveryOtp === '0000' ? '1111' : '0000'
    await call('post', path, admin, { to: 'delivered', otp: wrong }).expect(400)
    const done = await call('post', path, admin, { to: 'delivered', otp: placed.deliveryOtp }).expect(200)
    expect(done.body.data).toMatchObject({ status: 'delivered', paymentStatus: 'paid' })
    const summary = grocerySummarySchema.parse((await call('get', '/admin/summary', admin).expect(200)).body.data)
    expect(summary.commissionPaise).toBeGreaterThanOrEqual(600)
  })

  it('cancels an order nobody accepts', async () => {
    const placed = await order(2)
    await db.groceryOrder.update({ where: { orderId: placed.id }, data: { createdAt: new Date(Date.now() - 3_600_000) } })
    expect(await cancelUnanswered()).toBeGreaterThanOrEqual(1)
    const now = await call('get', `/orders/${placed.id}`, customer).expect(200)
    expect(z.string().parse(now.body.data.status)).toBe('cancelled_by_admin')
  })

  it('saves a store and a product with the heart, and removes them', async () => {
    await call('get', '/favorites').expect(401)
    await call('put', '/favorites', customer, { kind: 'store', id: randomUUID() }).expect(404)
    await call('put', '/favorites', customer, { kind: 'store', id: storeId }).expect(200)
    await call('put', '/favorites', customer, { kind: 'product', id: productId }).expect(200)
    await call('put', '/favorites', customer, { kind: 'product', id: productId }).expect(200) // twice is once
    const saved = favoritesSchema.parse((await call('get', '/favorites', customer).expect(200)).body.data)
    expect(saved.ids).toHaveLength(2)
    expect(saved.stores.map((s) => s.id)).toEqual([storeId])
    expect(saved.products.map((p) => [p.product.id, p.store.id])).toEqual([[productId, storeId]])
    await call('delete', `/favorites/product/${productId}`, customer).expect(200)
    const left = favoritesSchema.parse((await call('get', '/favorites', customer).expect(200)).body.data)
    expect(left.ids).toEqual([{ kind: 'store', id: storeId }])
    expect(left.products).toEqual([])
  })

  it('takes one review for a delivered order, and counts it in the rating of the store', async () => {
    const placed = await order(2)
    const review = `/orders/${placed.id}/review`
    await call('post', review, customer, { rating: 4 }).expect(409) // not delivered yet
    const path = `/admin/orders/${placed.id}/status`
    for (const to of ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up']) await call('post', path, admin, { to }).expect(200)
    await call('post', path, admin, { to: 'delivered', otp: placed.deliveryOtp }).expect(200)
    await call('post', review, customer, { rating: 6 }).expect(422)
    const said = reviewSchema.parse((await call('post', review, customer, { rating: 4, comment: ' Fresh ' }).expect(201)).body.data)
    expect(said).toMatchObject({ rating: 4, comment: 'Fresh' })
    await call('post', review, customer, { rating: 1 }).expect(409)
    const now = groceryOrderSchema.parse((await call('get', `/orders/${placed.id}`, customer).expect(200)).body.data)
    expect(now.review).toEqual({ rating: 4, comment: 'Fresh' })
    const shelf = shelfSchema.parse((await call('get', `/stores/${storeId}`).expect(200)).body.data)
    expect(shelf.store).toMatchObject({ rating: 4, ratingCount: 1 })
    const list = z.array(reviewSchema).parse((await call('get', `/stores/${storeId}/reviews`).expect(200)).body.data)
    expect(list.map((r) => r.id)).toEqual([said.id])
  })
})
