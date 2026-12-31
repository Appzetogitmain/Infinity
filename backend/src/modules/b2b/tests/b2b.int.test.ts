import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { z } from 'zod'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { b2bAdminOrderSchema, b2bDashboardSchema, b2bEarningsSchema, b2bHomeSchema, b2bOrderSchema, b2bOwnProductSchema, b2bProductPageSchema, b2bPurchaseSchema, b2bRfqSchema, b2bSettingsSchema, b2bStartTexts, b2bSupplierMeSchema, b2bSupplierRfqSchema } from '@contracts/b2b'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { balanceOf } from '@/core/payments/wallet'
import { sweep } from '../orders.service'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

type Person = { id: string; auth: Record<string, string> }
const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, who?: Person, body?: object, key?: string) => {
  const sent = request(app)[method](`/api/v1/b2b${path}`).set({ ...who?.auth, ...(key ? { 'Idempotency-Key': key } : {}) })
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + 3_600_000)
const inTenDays = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)
const address = { line: '1 Test Road', city: 'Indore', stateCode: '23', pincode: '452001' }
const GSTIN = '23AAAAA0000A1Z5'

async function login(role: string): Promise<Person> {
  const token = newToken()
  const { id } = await db.account.create({
    data: { phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role, name: `Test ${role}`, sessions: { create: { tokenHash: hashToken(token), expiresAt } } },
  })
  return { id, auth: { Authorization: `Bearer ${token}` } }
}

async function newSupplier(name: string) {
  const person = await login('partner')
  await call('get', '/partner/me', person).expect(403)
  await db.partnerProfile.create({ data: { accountId: person.id, ownerName: 'Test Owner', email: '', addressLine: address.line, city: address.city, state: 'Madhya Pradesh', pincode: address.pincode } })
  await db.partnerApplication.create({ data: { accountId: person.id, service: 'b2b', businessName: name, offers: [], about: '', status: 'approved' } })
  const { id } = b2bSupplierMeSchema.parse((await call('get', '/partner/me', person).expect(200)).body.data)
  await call('put', '/partner/me', person, { name, gstin: GSTIN, address }).expect(200)
  return { ...person, supplierId: id }
}
type Supplier = Awaited<ReturnType<typeof newSupplier>>

let admin: Person
let buyer: Person
let supplier: Supplier
let other: Supplier
let categoryId: string
let itemId: string
let productId: string
let otherProductId: string

const item = (more: object = {}) => ({
  categoryId, name: 'Test Rice', unit: 'kg', moq: 100, pricePaise: 4000, gstPercent: 5, hsn: '1006', stock: 100_000, ...more,
})
/** 50 kg is the least a buyer can order, though the supplier had to buy 100. */
const listing = (more: object = {}) => ({ moq: 50, pricePaise: 5000, tiers: [{ minQuantity: 500, pricePaise: 4500 }], ...more })

const buy = (who: Supplier, quantity: number, expectedTotalPaise: number, key: string = randomUUID()) =>
  call('post', '/partner/purchases', who, { items: [{ productId: itemId, quantity }], deliverTo: address, expectedTotalPaise }, key)
const step = (id: string, to: string, more: object = {}) => call('post', `/admin/purchases/${id}/status`, admin, { to, ...more })
const payPurchase = async (who: Supplier, id: string) => {
  await call('post', `/partner/purchases/${id}/transfer`, who, { reference: 'UTR123456' }).expect(200)
  await call('post', `/admin/purchases/${id}/transfer`, admin, { received: true }).expect(200)
}
/** The whole way from Infinity to the shelf of a supplier. */
async function stockUp(who: Supplier, quantity: number) {
  const { id } = (await buy(who, quantity, quantity * 4200).expect(201)).body.data
  await step(id, 'accepted').expect(200)
  await payPurchase(who, id)
  await step(id, 'packed').expect(200)
  await step(id, 'dispatched', { transport: 'Test Roadways' }).expect(200)
  await step(id, 'arrived').expect(200)
  await payPurchase(who, id)
  await call('post', `/partner/purchases/${id}/received`, who).expect(200)
  const mine = z.array(b2bOwnProductSchema).parse((await call('get', '/partner/products', who).expect(200)).body.data)
  return mine[0]!.id
}
const itemStock = async () => (await db.b2bStockItem.findUniqueOrThrow({ where: { id: itemId } })).stock

const place = (quantity: number, expectedTotalPaise: number, key: string = randomUUID(), who = buyer) =>
  call('post', '/orders', who, { supplierId: supplier.supplierId, items: [{ productId, quantity }], deliverTo: address, paymentMethod: 'bank_transfer', expectedTotalPaise }, key)
const stock = async () => (await db.b2bProduct.findUniqueOrThrow({ where: { id: productId } })).stock
const pay = async (id: string) => {
  await call('post', `/orders/${id}/transfer`, buyer, { reference: 'UTR123456' }).expect(200)
  await call('post', `/admin/orders/${id}/transfer`, admin, { received: true }).expect(200)
}

beforeAll(async () => {
  const token = newToken()
  const staff = await db.adminUser.create({
    data: { email: `b2b-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x', sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } } },
  })
  admin = { id: staff.id, auth: { Authorization: `Bearer ${token}` } }
  buyer = await login('customer')
  supplier = await newSupplier('Test Mills')
  other = await newSupplier('Other Mills')
  await call('put', '/admin/settings', admin, { ...b2bSettingsSchema.parse({}), bankTransferEnabled: true, bankDetails: 'Test Bank, account 000', texts: { ...b2bStartTexts, searchHint: 'Bulk Market' } }).expect(200)
  categoryId = (await call('post', '/admin/categories', admin, { name: `Grain ${randomUUID().slice(0, 8)}` }).expect(201)).body.data.id
  itemId = (await call('post', '/admin/stock', admin, item()).expect(201)).body.data.id
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

describe('B2B Procurement', () => {
  it('sells to a supplier: advance, steps, rest, and then stock', async () => {
    await buy(supplier, 99, 99 * 4200).expect(409)
    await buy(supplier, 100, 1).expect(409)
    const before = await itemStock()
    const key = randomUUID()
    const first = b2bPurchaseSchema.parse((await buy(supplier, 100, 420_000, key).expect(201)).body.data)
    expect(b2bPurchaseSchema.parse((await buy(supplier, 100, 420_000, key).expect(201)).body.data).id).toBe(first.id)
    expect(await itemStock()).toBe(before - 100)
    expect(first).toMatchObject({ status: 'placed', advancePaise: 126_000, duePaise: 0 })
    const { id } = first
    await call('get', `/partner/purchases/${id}`, other).expect(404)
    await step(id, 'packed').expect(409)
    expect((await step(id, 'accepted').expect(200)).body.data.duePaise).toBe(126_000)
    await step(id, 'packed').expect(409)
    await payPurchase(supplier, id)
    await call('post', `/partner/purchases/${id}/cancel`, supplier, { reason: 'Too late' }).expect(409)
    await step(id, 'packed').expect(200)
    await step(id, 'dispatched').expect(422)
    await step(id, 'dispatched', { transport: 'Test Roadways' }).expect(200)
    await call('post', `/partner/purchases/${id}/received`, supplier).expect(409)
    await step(id, 'arrived').expect(200)
    // Not before the rest is paid.
    await call('post', `/partner/purchases/${id}/received`, supplier).expect(409)
    expect((await call('get', '/partner/products', supplier).expect(200)).body.data).toHaveLength(0)
    await call('post', `/partner/purchases/${id}/problem`, supplier, { reason: 'Not here' }).expect(200)
    await step(id, 'arrived').expect(200)
    await payPurchase(supplier, id)
    await call('post', `/partner/purchases/${id}/received`, supplier).expect(200)
    await call('post', `/partner/purchases/${id}/received`, supplier).expect(409)
    const [mine] = z.array(b2bOwnProductSchema).parse((await call('get', '/partner/products', supplier).expect(200)).body.data)
    expect(mine).toMatchObject({ stock: 100, boughtCount: 100, buyPricePaise: 4000, isActive: false })
    productId = mine!.id
  })

  it('sells on only with a minimum within the stock', async () => {
    await call('get', `/products/${productId}`).expect(404)
    await call('put', `/partner/products/${productId}`, supplier, listing({ moq: 101 })).expect(422)
    await call('put', `/partner/products/${productId}`, other, listing()).expect(404)
    await call('put', `/partner/products/${productId}`, supplier, listing()).expect(200)
    await call('get', `/products/${productId}`).expect(200)
    // More of the same goods goes to the same product, and its price stays.
    expect(await stockUp(supplier, 9900)).toBe(productId)
    expect(await db.b2bProduct.findUnique({ where: { id: productId } })).toMatchObject({ stock: 10_000, moq: 50, pricePaise: 5000 })
    otherProductId = await stockUp(other, 5000)
    // The admin puts the product itself on the first page; the supplier who can deliver it comes with it.
    const settings = b2bSettingsSchema.parse((await call('get', '/admin/settings', admin).expect(200)).body.data)
    await call('put', '/admin/settings', admin, { ...settings, homeItemIds: [itemId] }).expect(200)
    expect(b2bHomeSchema.parse((await call('get', '/home').expect(200)).body.data).featured.map(({ id }) => id)).toEqual([productId])
    await call('put', `/admin/stock/${itemId}`, admin, item({ unit: 'bag' })).expect(422)
    // Someone bought 5 while the admin added 10.
    const now = await itemStock()
    await call('put', `/admin/stock/${itemId}`, admin, item({ stock: now + 15, stockBefore: now + 5 })).expect(200)
    expect(await itemStock()).toBe(now + 10)
    const { body } = await call('get', `/products?q=rice&category=${categoryId}`).expect(200)
    expect(b2bProductPageSchema.parse(body.data).products).toHaveLength(1)
    const home = b2bHomeSchema.parse((await call('get', '/home').expect(200)).body.data)
    expect(home.sections.length).toBeGreaterThan(0)
    expect(home.texts.searchHint).toBe('Bulk Market')
  })

  it('returns goods and money of a cancelled purchase', async () => {
    const [before, balance] = [await itemStock(), await balanceOf(supplier.id)]
    const { id } = (await buy(supplier, 100, 420_000).expect(201)).body.data
    await step(id, 'accepted').expect(200)
    await payPurchase(supplier, id)
    await step(id, 'cancelled', { reason: 'Goods damaged' }).expect(200)
    expect(await itemStock()).toBe(before)
    expect(await balanceOf(supplier.id)).toBe(balance + 126_000)
    // The next advance is paid from it, once.
    const next = (await buy(supplier, 100, 420_000).expect(201)).body.data.id
    await step(next, 'accepted').expect(200)
    await call('post', `/partner/purchases/${next}/pay`, supplier).expect(200)
    await call('post', `/partner/purchases/${next}/pay`, supplier).expect(409)
    expect(await balanceOf(supplier.id)).toBe(balance)
  })

  it('lets only an approved business order', async () => {
    await place(100, 525_000).expect(409)
    await call('put', '/buyer', buyer, { companyName: 'Test Foods', gstin: GSTIN, businessType: 'Retailer', contactName: 'Test Buyer', address }).expect(200)
    await place(100, 525_000).expect(409)
    await call('post', `/admin/buyers/${buyer.id}/decision`, admin, { approve: true }).expect(200)
    await place(49, 257_250).expect(409)
    await place(100, 1).expect(409)
    expect(await stock()).toBe(10_000)
  })

  it('takes an order from purchase to payout, once', async () => {
    const key = randomUUID()
    const first = b2bOrderSchema.parse((await place(500, 2_362_500, key).expect(201)).body.data)
    expect(b2bOrderSchema.parse((await place(500, 2_362_500, key).expect(201)).body.data).id).toBe(first.id)
    expect(await stock()).toBe(9500)
    const { id } = first
    await call('get', `/orders/${id}`, await login('customer')).expect(404)
    await call('get', `/partner/orders/${id}`, other).expect(404)
    await call('post', `/partner/orders/${id}/accept`, supplier).expect(200)
    await call('post', `/partner/orders/${id}/dispatch`, supplier, { transport: 'Test Roadways' }).expect(409)
    await pay(id)
    expect(b2bOrderSchema.parse((await call('get', `/orders/${id}`, buyer).expect(200)).body.data)).toMatchObject({ status: 'paid', isPaid: true })
    await call('post', `/orders/${id}/cancel`, buyer, { reason: 'Too late' }).expect(409)
    await call('post', `/partner/orders/${id}/pack`, supplier).expect(200)
    const sent = await call('post', `/partner/orders/${id}/dispatch`, supplier, { transport: 'Test Roadways' }).expect(200)
    expect(sent.body.data.invoiceNumber).toMatch(/^\d\d-\d\d\/00001$/)
    await call('post', `/partner/orders/${id}/arrived`, supplier).expect(200)
    const before = await balanceOf(supplier.id)
    // A complaint holds the money, also when the time is over.
    await call('post', `/orders/${id}/problem`, buyer, { reason: 'Nothing came' }).expect(200)
    await db.b2bOrder.update({ where: { orderId: id }, data: { arrivedAt: new Date(Date.now() - 4 * 86_400_000) } })
    await sweep()
    expect(await balanceOf(supplier.id)).toBe(before)
    await call('post', `/orders/${id}/received`, buyer).expect(200)
    await call('post', `/orders/${id}/received`, buyer).expect(409)
    // No commission.
    expect(await balanceOf(supplier.id)).toBe(before + 2_362_500)
    await call('post', `/orders/${id}/review`, buyer, { rating: 5 }).expect(200)
    await call('post', `/orders/${id}/review`, buyer, { rating: 1 }).expect(409)
  })

  it('pays out a balance once and returns a refused one', async () => {
    const before = await balanceOf(supplier.id)
    await call('post', '/partner/withdraw', supplier, { amountPaise: before + 1, payTo: 'test@upi' }).expect(409)
    const asked = await call('post', '/partner/withdraw', supplier, { amountPaise: 100_000, payTo: 'test@upi' }).expect(200)
    const { withdrawals, balancePaise } = b2bEarningsSchema.parse(asked.body.data)
    expect(balancePaise).toBe(before - 100_000)
    const { body } = await call('get', '/admin/withdrawals', admin).expect(200)
    expect(body.data.find(({ id }: { id: string }) => id === withdrawals[0]!.id).payTo).toBe('test@upi')
    await call('post', `/admin/withdrawals/${withdrawals[0]!.id}`, admin, { paid: false, note: 'Test' }).expect(200)
    await call('post', `/admin/withdrawals/${withdrawals[0]!.id}`, admin, { paid: true }).expect(409)
    expect(await balanceOf(supplier.id)).toBe(before)
  })

  it('gives stock and money back when an order ends', async () => {
    const before = await stock()
    const placed = await place(100, 525_000).expect(201)
    expect(await stock()).toBe(before - 100)
    await call('post', `/orders/${placed.body.data.id}/cancel`, buyer, { reason: 'Changed my mind' }).expect(200)
    expect(await stock()).toBe(before)

    const { id } = (await place(100, 525_000).expect(201)).body.data
    await call('post', `/partner/orders/${id}/accept`, supplier).expect(200)
    await pay(id)
    const cancelled = await call('post', `/admin/orders/${id}/status`, admin, { to: 'cancelled', reason: 'Goods damaged' }).expect(200)
    expect(b2bAdminOrderSchema.parse(cancelled.body.data)).toMatchObject({ status: 'cancelled', next: [] })
    expect(await stock()).toBe(before)
    expect(await balanceOf(buyer.id)).toBe(525_000)
  })

  it('pays from the balance', async () => {
    const { id } = (await place(100, 525_000).expect(201)).body.data
    const payFromBalance = () => request(app).post('/api/v1/payments/wallet').set(buyer.auth).send({ orderId: id })
    await payFromBalance().expect(409)
    await call('post', `/partner/orders/${id}/accept`, supplier).expect(200)
    await payFromBalance().expect(200)
    await payFromBalance().expect(409)
    expect(await balanceOf(buyer.id)).toBe(0)
    await call('post', `/partner/orders/${id}/refuse`, supplier, { reason: 'Cannot deliver' }).expect(200)
    expect(await balanceOf(buyer.id)).toBe(525_000)
  })

  it('cancels what nobody answers', async () => {
    const before = await stock()
    const { id } = (await place(100, 525_000).expect(201)).body.data
    await db.order.update({ where: { id }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } })
    await sweep()
    expect((await call('get', `/orders/${id}`, buyer).expect(200)).body.data.status).toBe('cancelled')
    expect(await stock()).toBe(before)
  })

  it('completes what nobody confirms, after some days', async () => {
    const { id } = (await place(100, 525_000).expect(201)).body.data
    await call('post', `/partner/orders/${id}/accept`, supplier).expect(200)
    await pay(id)
    await call('post', `/partner/orders/${id}/pack`, supplier).expect(200)
    await call('post', `/partner/orders/${id}/dispatch`, supplier, { transport: 'Test Roadways' }).expect(200)
    await call('post', `/partner/orders/${id}/arrived`, supplier).expect(200)
    const before = await balanceOf(supplier.id)
    await sweep()
    expect(await balanceOf(supplier.id)).toBe(before)
    await db.b2bOrder.update({ where: { orderId: id }, data: { arrivedAt: new Date(Date.now() - 4 * 86_400_000) } })
    await sweep()
    await sweep()
    expect(await balanceOf(supplier.id)).toBe(before + 525_000)
  })

  it('takes the offer of the supplier off before GST', async () => {
    const [today, end] = [new Date().toISOString().slice(0, 10), inTenDays]
    const made = await call('post', '/partner/offers', supplier, { title: 'New year', percent: 10, startsOn: today, endsOn: end }).expect(201)
    await call('delete', `/partner/offers/${made.body.data.id}`, other).expect(404)
    const { body } = await call('post', '/cart', undefined, { supplierId: supplier.supplierId, items: [{ productId, quantity: 100 }] }).expect(200)
    expect(body.data).toMatchObject({ goodsPaise: 500_000, discountPaise: 50_000, gstPaise: 22_500, totalPaise: 472_500 })
    // It is not an offer for suppliers.
    expect((await call('post', '/partner/shop/cart', supplier, { items: [{ productId: itemId, quantity: 100 }] }).expect(200)).body.data.discountPaise).toBe(0)
    await call('delete', `/partner/offers/${made.body.data.id}`, supplier).expect(200)
  })

  it('goes from a request over a negotiation to one order', async () => {
    const asked = await call('post', '/rfqs', buyer, {
      productId, categoryId, title: 'Rice for a month', quantity: 2000, unit: 'kg', deliverTo: address, closesOn: inTenDays, supplierIds: [supplier.supplierId, other.supplierId],
    }).expect(201)
    const { id } = b2bRfqSchema.parse(asked.body.data)
    const quote = (who: Person, pricePaise: number) =>
      call('put', `/partner/rfqs/${id}/quote`, who, { productId: who === supplier ? productId : otherProductId, pricePaise, freightPaise: 100_000, leadDays: 5, validUntil: inTenDays })
    await call('put', `/partner/rfqs/${id}/quote`, supplier, { productId: otherProductId, pricePaise: 4400, leadDays: 5, validUntil: inTenDays }).expect(422)
    await quote(supplier, 4400).expect(200)
    const seen = b2bSupplierRfqSchema.parse((await quote(other, 4300).expect(200)).body.data)
    // Suppliers do not see the street, or each other.
    expect(seen.deliverTo.line).not.toBe(address.line)
    expect(JSON.stringify(seen)).not.toContain('Test Mills')

    const { quotes } = b2bRfqSchema.parse((await call('get', `/rfqs/${id}`, buyer).expect(200)).body.data)
    const mine = quotes.find(({ supplier: { id: one } }) => one === supplier.supplierId)!
    const theirs = quotes.find(({ supplier: { id: one } }) => one === other.supplierId)!
    await call('post', `/quotes/${mine.id}/counter`, buyer, { pricePaise: 4200, message: 'For a year' }).expect(200)
    await quote(supplier, 4200).expect(200)
    const accept = (quoteId: string, expectedTotalPaise: number) =>
      call('post', `/quotes/${quoteId}/accept`, buyer, { paymentMethod: 'online', expectedTotalPaise }, randomUUID())
    await accept(mine.id, mine.totalPaise).expect(409)
    const rows = await db.b2bProduct.findMany({ where: { id: { in: [productId, otherProductId] } } })
    const stocks = new Map(rows.map((row) => [row.supplierId, row.stock]))
    // (2000 x 42 + 1000) and 5% GST. Both are accepted at once: one wins.
    const answers = await Promise.all([accept(mine.id, 8_925_000), accept(theirs.id, theirs.totalPaise)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    const order = b2bOrderSchema.parse(answers.find(({ status }) => status === 201)!.body.data)
    expect(order).toMatchObject({ status: 'accepted', isFromQuote: true })
    expect((await db.b2bProduct.findUniqueOrThrow({ where: { id: order.bill.lines[0]!.productId! } })).stock).toBe(stocks.get(order.supplierId)! - 2000)
    expect(b2bRfqSchema.parse((await call('get', `/rfqs/${id}`, buyer).expect(200)).body.data)).toMatchObject({ status: 'awarded', orderId: order.id })
    await quote(supplier, 4000).expect(409)
  })

  it('counts on the dashboard', async () => {
    await call('get', '/admin/dashboard', supplier).expect(401)
    const numbers = b2bDashboardSchema.parse((await call('get', '/admin/dashboard?days=30', admin).expect(200)).body.data)
    expect(numbers.salesPaise).toBeGreaterThanOrEqual(2_362_500)
    expect(numbers.suppliedPaise).toBeGreaterThan(0)
    expect(numbers.byDay).toHaveLength(30)
  })
})
