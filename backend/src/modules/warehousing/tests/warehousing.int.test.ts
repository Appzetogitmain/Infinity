import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, today } from '../common'
import { onDepositPaid } from '../contracts.service'
import { sweep } from '../sweep'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

/** What only a real database shows: locks, the checks of the tables, and many requests at once. Only GitHub runs it. */
type Person = { auth: { Authorization: string }; id: string; phone: string }
const DAY = 86_400_000
const expiresAt = new Date(Date.now() + DAY)
const place = { addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001' }

async function call(who: Person, method: 'get' | 'post' | 'put', path: string, body?: object, key: string = randomUUID()) {
  const sent = request(app)[method](`/api/v1/warehousing/partner${path}`).set(who.auth).set('Idempotency-Key', key)
  const { status, body: answer } = await (body ? sent.send(body) : sent)
  return { status, code: answer.code as string | undefined, data: answer.data, message: answer.message as string | undefined }
}
async function ok(...args: Parameters<typeof call>) {
  const { status, data, message } = await call(...args)
  expect(`${status < 300 ? 'ok' : `${status} ${message}`} ${args[2]}`).toBe(`ok ${args[2]}`)
  return data
}
async function person(): Promise<Person> {
  const token = newToken()
  const phone = `8${String(randomInt(1e9)).padStart(9, '0')}`
  const { id } = await db.account.create({ data: { phone, role: 'partner', name: 'Test person', sessions: { create: { tokenHash: hashToken(token), expiresAt } } } })
  return { id, phone, auth: { Authorization: `Bearer ${token}` } }
}

let owner: Person
let seller: Person
let W: string
let zoneId: string
let contractId: string

const S = '/seller'
const enquiry = (units: number) => ({ zoneId, goodsType: 'general', goods: 'Test goods', units, startDay: today(), endDay: addDays(today(), 90) })
const quote = { storagePaise: 1_000, handlingPaise: 100, orderPaise: 2_000, itemPaise: 300, depositPaise: 50_000, noticeDays: 0, terms: 'Terms of the test contract.' }
const scan = () => ({ scanId: randomUUID() })
const order = (externalId: string, quantity: number) => ({ externalId, lines: [{ sku: 'CUP', quantity }], shipTo: { name: 'Test Buyer', phone: '9000000008', address: '5 Test Street', city: 'Indore', state: 'Madhya Pradesh', pincode: '452001' } })
const cups = async () => (await ok(seller, 'get', `${S}/products`))[0]

beforeAll(async () => {
  owner = await person()
  seller = await person()
  const { id } = await ok(owner, 'post', '/warehouses', { name: 'Test Store', contactName: 'Test', phone: owner.phone, ...place })
  await db.warehouse.update({ where: { id }, data: { approvalStatus: 'approved', isActive: true } })
  W = `/warehouses/${id}`
  zoneId = (await ok(owner, 'post', `${W}/zones`, { code: 'A', name: 'Main', units: 10, goods: ['general'], ratePaise: 1_000 }))[0].id
  await ok(owner, 'post', `${W}/bins`, { zoneId, rack: 'A', levels: 2, places: 2, maxGrams: 0 })
  await ok(seller, 'put', '/seller', { businessName: 'Test Traders', contactName: 'Test', phone: seller.phone, ...place })
  await ok(seller, 'post', `${S}/products`, { sku: 'CUP', name: 'Cup', goodsType: 'general', unitGrams: 100 })
})
afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

describe('warehousing on a real database', () => {
  it('sells the same space once when two quotes are sent together, and starts a paid contract', async () => {
    const asked = await Promise.all([6, 6].map((units) => ok(seller, 'post', `${S}/contracts`, enquiry(units))))
    const answers = await Promise.all(asked.map(({ id }) => call(owner, 'post', `${W}/contracts/${id}/quote`, quote)))
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    contractId = answers.find(({ status }) => status === 200)!.data.id
    await ok(seller, 'post', `${S}/contracts/${contractId}/accept`, { expectedDepositPaise: 50_000 })
    // The app and the payment service can both report the same payment.
    const used = await Promise.all([1, 2].map(() => db.$transaction((tx) => onDepositPaid(tx, contractId, 50_000))))
    expect(used.sort()).toEqual([false, true])
    expect((await ok(seller, 'get', `${S}/contracts/${contractId}`)).status).toBe('active')
    expect(await sweep()).toEqual({ failed: 0 })
    expect(await ok(seller, 'get', `${S}/contracts/${contractId}/usage`)).toMatchObject([{ units: 6 }])
  })

  it('counts and places each scan once, also when it is sent twice at the same moment', async () => {
    const { id: productId } = await cups()
    const { id } = await ok(seller, 'post', `${S}/inbounds`, { contractId, expectedAt: new Date(Date.now() + DAY).toISOString(), lines: [{ productId, quantity: 20 }] })
    const at = `${W}/inbounds/${id}`
    await ok(owner, 'post', `${at}/arrive`, {})
    await ok(owner, 'post', `${at}/check`, {})
    const line = { ...scan(), code: 'CUP', good: 20, damaged: 0 }
    await Promise.all([ok(owner, 'post', `${at}/lines`, line), ok(owner, 'post', `${at}/lines`, line)])
    const { counted, status } = await ok(owner, 'post', `${at}/finish`, {})
    expect([status, counted[0].good]).toEqual(['put_away', 20])
    const put = { ...scan(), lineId: counted[0].id, bin: 'A-01-1', quantity: 20, state: 'good' }
    await Promise.all([ok(owner, 'post', `${at}/put-away`, put), ok(owner, 'post', `${at}/put-away`, put)])
    expect(await cups()).toMatchObject({ onHand: 20, available: 20 })
  })

  it('never promises an item twice, with ten orders at once', async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, (_, n) => ok(seller, 'post', `${S}/orders`, order(`T${n}`, 3))))
    expect(answers.filter(({ status }) => status === 'allocated')).toHaveLength(6)
    expect(answers.filter(({ status }) => status === 'on_hold')).toHaveLength(4)
    expect(await cups()).toMatchObject({ onHand: 20, reserved: 18, available: 2 })
    // The same order twice at the same moment is one order.
    const twice = await Promise.all([1, 2].map(() => call(seller, 'post', `${S}/orders`, order('SAME', 1))))
    const ids = twice.filter(({ status }) => status < 300).map(({ data }) => data.id)
    expect(new Set(ids).size).toBe(1)
    expect((await ok(seller, 'get', `${S}/orders`)).filter(({ externalId }: { externalId: string }) => externalId === 'SAME')).toHaveLength(1)
  })

  it('picks, packs and hands over, and the movements add up to the stock', async () => {
    const [first] = await ok(owner, 'get', `${W}/orders?status=allocated`)
    const list = await ok(owner, 'post', `${W}/pick-lists`, { orderIds: [first.id] })
    for (const { allocationId, bin, sku, quantity } of list.lines) await ok(owner, 'post', `${W}/pick-lists/${list.id}/scan`, { ...scan(), allocationId, bin, code: sku, quantity })
    const items = first.lines.map(({ sku, quantity }: { sku: string; quantity: number }) => ({ code: sku, quantity }))
    const { parcels } = await ok(owner, 'post', `${W}/orders/${first.id}/pack`, { parcels: [{ box: 'S', grams: 100 * items[0].quantity, items }] })
    const { id } = await ok(owner, 'post', `${W}/dispatches`, { carrier: 'Test Carrier' })
    await ok(owner, 'post', `${W}/dispatches/${id}/scan`, { code: parcels[0].code })
    // Handing over and cancelling at the same moment: only one of them happens.
    const [gone, cancelled] = await Promise.all([call(owner, 'post', `${W}/dispatches/${id}/hand-over`, { parcels: 1, handedTo: 'Test' }), call(owner, 'post', `${W}/orders/${first.id}/cancel`, { reason: 'Test' })])
    const { status } = await ok(owner, 'get', `${W}/orders/${first.id}`)
    expect([gone, cancelled].filter((one) => one.status < 300)).toHaveLength(1)
    expect(status).toBe(gone.status < 300 ? 'dispatched' : 'cancelled')

    const stock = await db.warehouseStock.findMany({ where: { warehouseId: W.split('/')[2]! } })
    for (const { binId, batchId, state, quantity } of stock) {
      const sum = async (where: object) => (await db.warehouseMovement.aggregate({ where: { batchId, state, ...where }, _sum: { quantity: true } }))._sum.quantity ?? 0
      expect((await sum({ toBinId: binId })) - (await sum({ fromBinId: binId }))).toBe(quantity)
    }
    // The table itself refuses more promises than goods.
    await expect(db.warehouseStock.update({ where: { id: stock[0]!.id }, data: { reserved: 1_000 } })).rejects.toThrow()
  })
})
