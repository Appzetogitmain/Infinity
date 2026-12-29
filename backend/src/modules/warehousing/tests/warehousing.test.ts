import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as c from '@contracts/warehousing'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, today } from '../common'
import { depositDue, onDepositPaid, settlePaid } from '../contracts.service'
import { sweep } from '../sweep'
import { warehousingRoutes } from '../warehousing.routes'

/** Whole journeys through the real routes, from the enquiry to the delivered parcel, with the acceptance points of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined) }))

const app = express().use(express.json()).use(warehousingRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

async function call(who: string, method: 'get' | 'post' | 'put', at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, message: answer.body.message as string, fields: answer.body.fieldErrors as Record<string, string> | undefined }
}
const ok = async (...args: Parameters<typeof call>) => {
  const answer = await call(...args)
  if (answer.status >= 300) throw new Error(`${args[1]} ${args[2]}: ${answer.status} ${answer.message} ${JSON.stringify(answer.fields ?? {})}`)
  return answer.data
}
const code = async (...args: Parameters<typeof call>) => (await call(...args)).code

const accounts: Record<string, string> = {}
const phones: Record<string, string> = { ravi: '9000000001', mona: '9000000002', pia: '9000000003', dev: '9000000004', asha: '9000000005', bina: '9000000006', eve: '9000000007' }
const place = { addressLine: '1 Ring Road', city: 'Indore', state: 'MP', pincode: '452001' }
const DAY = 86_400_000
let W = '' // the warehouse of ravi
let zone = ''

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  const expiresAt = new Date(Date.now() + 999 * DAY)
  for (const [token, phone] of Object.entries(phones)) {
    accounts[token] = (await db.account.create({ data: { phone, role: 'partner', isActive: true, name: token } })).id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: accounts[token], expiresAt } })
  }
  const admin = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: admin.id, expiresAt } })

  const { id } = await ok('ravi', 'post', '/partner/warehouses', { name: 'Ring Road Store', contactName: 'Ravi', phone: phones.ravi, ...place })
  W = `/partner/warehouses/${id}`
  expect(await code('ravi', 'get', `${W}/board`)).toBe('NOT_APPROVED')
  expect(await code('admin', 'post', `/admin/warehouses/${id}/decision`, { decision: 'approve' })).toBe('PAPERS_NOT_APPROVED')
  await db.partnerApplication.create({ data: { accountId: accounts.ravi!, service: 'warehousing', businessName: 'Ravi Stores', status: 'approved' } })
  await ok('admin', 'post', `/admin/warehouses/${id}/decision`, { decision: 'approve' })
  zone = (await ok('ravi', 'post', `${W}/zones`, { code: 'a', name: 'Dry', units: 10, goods: ['general', 'food'], ratePaise: 2_000 }))[0].id
  await ok('ravi', 'post', `${W}/bins`, { zoneId: zone, rack: 'A', levels: 2, places: 2, maxGrams: 20_000 })
  for (const [who, role] of [['mona', 'manager'], ['pia', 'picker'], ['dev', 'dispatch']] as const) {
    await ok('ravi', 'post', `${W}/staff`, { phone: phones[who], name: who, role })
    expect((await call(who, 'get', `${W}/board`)).status).toBe(404)
    const [invite] = await ok(who, 'get', '/partner/invites')
    await ok(who, 'post', `/partner/invites/${invite.id}/accept`)
  }
  for (const who of ['asha', 'bina']) await ok(who, 'put', '/partner/seller', { businessName: `${who} Traders`, contactName: who, phone: phones[who], ...place })
})
afterEach(() => void vi.useRealTimers())

const S = '/partner/seller'
const enquiry = (change: object = {}) => ({ zoneId: zone, goodsType: 'food', goods: 'Tea and cups', units: 4, startDay: today(), ...change })
const terms = { storagePaise: 1_800, handlingPaise: 200, orderPaise: 3_000, itemPaise: 500, depositPaise: 500_000, noticeDays: 15, terms: 'Goods are insured by the seller.' }
const pay = async (id: string, paise: number) => {
  const isUsed = await db.$transaction((tx) => onDepositPaid(tx, id, paise))
  await settlePaid(id)
  return isUsed
}
async function contract(who = 'asha', change: object = {}) {
  const { id } = await ok(who, 'post', `${S}/contracts`, enquiry(change))
  await ok('mona', 'post', `${W}/contracts/${id}/quote`, terms)
  await ok(who, 'post', `${S}/contracts/${id}/accept`, { expectedDepositPaise: 500_000 })
  expect(await pay(id, 500_000)).toBe(true)
  return id as string
}
const product = async (who: string, sku: string, change: object = {}) =>
  ((await ok(who, 'post', `${S}/products`, { sku, name: `Product ${sku}`, goodsType: 'food', unitGrams: 500, ...change })) as c.ProductDto[]).find((one) => one.sku === sku)!.id
const scan = () => ({ scanId: crypto.randomUUID() })
const productOf = async (who: string, sku: string) => c.productSchema.array().parse(await ok(who, 'get', `${S}/products`)).find((one) => one.sku === sku)!

type Lot = { sku: string; quantity: number; bin: string; batch?: string; expiresOn?: string }
/** A whole arrival, as planned. */
async function receive(who: string, contractId: string, lots: Lot[]) {
  const totals = new Map<string, number>()
  for (const { sku, quantity } of lots) totals.set(sku, (totals.get(sku) ?? 0) + quantity)
  const lines = await Promise.all([...totals].map(async ([sku, quantity]) => ({ productId: (await productOf(who, sku)).id, quantity })))
  const { id } = await ok(who, 'post', `${S}/inbounds`, { contractId, expectedAt: new Date(Date.now() + 3_600_000).toISOString(), lines })
  const at = `${W}/inbounds/${id}`
  await ok('pia', 'post', `${at}/arrive`)
  await ok('pia', 'post', `${at}/check`)
  for (const { sku, quantity, batch, expiresOn } of lots) await ok('pia', 'post', `${at}/lines`, { ...scan(), code: sku, good: quantity, damaged: 0, batch, expiresOn })
  const { counted, status } = c.inboundSchema.parse(await ok('pia', 'post', `${at}/finish`))
  expect(status).toBe('put_away')
  for (const { sku, quantity, bin, batch } of lots) {
    const line = counted.find((one) => one.sku === sku && (!batch || one.batch === batch))!
    await ok('pia', 'post', `${at}/put-away`, { ...scan(), lineId: line.id, bin, quantity, state: 'good' })
  }
  expect((await ok('pia', 'get', at)).status).toBe('closed')
}
const order = (externalId: string, lines: { sku: string; quantity: number }[], change: object = {}) => ({
  externalId, lines, shipTo: { name: 'Kiran', phone: '9000000008', address: '5 Lake View', city: 'Indore', state: 'MP', pincode: '452001' }, ...change,
})
const read = async (id: string) => c.orderSchema.parse(await ok('mona', 'get', `${W}/orders/${id}`))
const startPicking = async (...orderIds: string[]) => c.pickListSchema.parse(await ok('pia', 'post', `${W}/pick-lists`, { orderIds }))
async function pickAll(list: c.PickListDto) {
  for (const { allocationId, bin, sku, quantity, picked } of list.lines) await ok('pia', 'post', `${W}/pick-lists/${list.id}/scan`, { ...scan(), allocationId, bin, code: sku, quantity: quantity - picked })
}
/** PRD F02: "Stock equals the sum of movements at any time". Nothing is promised twice either. */
function stockAddsUp() {
  for (const { id, binId, batchId, state, quantity, reserved } of table('warehouseStock')) {
    const moves = table('warehouseMovement').filter((one) => one.batchId === batchId && one.state === state)
    const sum = (field: string) => moves.filter((one) => one[field] === binId).reduce((total, one) => total + Number(one.quantity), 0)
    expect(sum('toBinId') - sum('fromBinId')).toBe(quantity)
    const open = table('warehouseAllocation').filter((one) => one.stockId === id && one.isOpen).reduce((total, one) => total + Number(one.quantity) - Number(one.picked), 0)
    expect(open).toBe(reserved)
    expect(Number(reserved)).toBeGreaterThanOrEqual(0)
    expect(Number(quantity)).toBeGreaterThanOrEqual(Number(reserved))
  }
}
afterEach(stockAddsUp)
const balance = (who: string) => table('walletEntry').filter(({ accountId }) => accountId === accounts[who]).reduce((sum, { amountPaise }) => sum + Number(amountPaise), 0)
const stocked = async () => {
  const id = await contract()
  await product('asha', 'TEA', { hasExpiry: true, barcode: '8901' })
  await product('asha', 'CUP')
  await receive('asha', id, [{ sku: 'TEA', quantity: 6, bin: 'A-01-1', batch: 'T1', expiresOn: addDays(today(), 90) }, { sku: 'TEA', quantity: 6, bin: 'A-01-2', batch: 'T2', expiresOn: addDays(today(), 30) }, { sku: 'CUP', quantity: 10, bin: 'A-02-1' }])
  return id
}

describe('who sees and does what', () => {
  it('keeps strangers and roles apart', async () => {
    expect((await call('eve', 'get', `${W}/zones`)).status).toBe(404)
    expect(await code('eve', 'get', `${S}/contracts`)).toBe('NO_SELLER')
    expect(await code('pia', 'get', `${W}/contracts`)).toBe('NOT_ALLOWED')
    expect(await code('pia', 'get', `${W}/dispatches`)).toBe('NOT_ALLOWED')
    expect(await code('dev', 'get', `${W}/pick-lists`)).toBe('NOT_ALLOWED')
    expect((await call('asha', 'get', '/admin/warehouses')).status).toBe(401)
    const { staff } = { staff: c.staffSchema.array().parse(await ok('mona', 'get', `${W}/staff`)) }
    await ok('mona', 'post', `${W}/staff/${staff.find(({ name }) => name === 'pia')!.id}/remove`)
    expect((await call('pia', 'get', `${W}/board`)).status).toBe(404)
  })
  it('runs a warehouse of Infinity through its manager', async () => {
    const all = c.adminWarehouseSchema.array().parse(await ok('admin', 'post', '/admin/warehouses', { name: 'Infinity Hub', contactName: 'Hub', phone: phones.eve, ...place, managerName: 'Eve', managerPhone: phones.eve }))
    const ours = all.find(({ isOurs }) => isOurs)!
    expect(ours).toMatchObject({ name: 'Infinity Hub', approvalStatus: 'approved', isActive: true })
    const { invites } = c.meSchema.parse(await ok('eve', 'get', '/partner/me'))
    await ok('eve', 'post', `/partner/invites/${invites[0]!.id}/accept`)
    expect(c.meSchema.parse(await ok('eve', 'get', '/partner/me')).warehouses).toMatchObject([{ id: ours.id, role: 'manager', isOurs: true }])
    await ok('eve', 'post', `/partner/warehouses/${ours.id}/zones`, { code: 'Z', name: 'Hall', units: 5, goods: ['general'], ratePaise: 100 })
  })
})

describe('the storage contract', () => {
  it('goes from the enquiry through the deposit to the end, and gives the deposit back', async () => {
    const { id } = await ok('asha', 'post', `${S}/contracts`, enquiry())
    expect(await code('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 0 })).toBe('INVALID_TRANSITION')
    expect(c.contractSchema.parse(await ok('mona', 'post', `${W}/contracts/${id}/quote`, terms))).toMatchObject({ status: 'quoted', duePaise: 0 })
    await expect(db.$transaction((tx) => depositDue(tx, id))).rejects.toMatchObject({ code: 'NOT_PAYABLE' })
    expect(await code('asha', 'post', `${S}/contracts/${id}/accept`, { expectedDepositPaise: 1 })).toBe('PRICE_CHANGED')
    expect((await call('bina', 'post', `${S}/contracts/${id}/accept`, { expectedDepositPaise: 500_000 })).status).toBe(404)
    expect((await ok('asha', 'post', `${S}/contracts/${id}/accept`, { expectedDepositPaise: 500_000 })).duePaise).toBe(500_000)
    expect(await pay(id, 499_999)).toBe(false)
    expect(await pay(id, 500_000)).toBe(true)
    expect(await pay(id, 500_000)).toBe(false) // a second payment goes to the balance
    expect((await ok('asha', 'get', `${S}/contracts/${id}`)).status).toBe('active')
    const told = await ok('asha', 'post', `${S}/contracts/${id}/notice`, { reason: 'We are moving' })
    expect(told).toMatchObject({ status: 'notice_given', noticeEndsOn: addDays(today(), 15) })
    expect((await call('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 500_001, note: 'Late' })).status).toBe(422)
    expect(await ok('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 120_000, note: 'Last month' })).toMatchObject({ status: 'ended', returnedPaise: 380_000 })
    expect([balance('asha'), balance('ravi')]).toEqual([380_000, 120_000])
  })
  it('never sells reserved space twice', async () => {
    const first = await ok('asha', 'post', `${S}/contracts`, enquiry({ units: 6 }))
    const second = await ok('bina', 'post', `${S}/contracts`, enquiry({ units: 6 }))
    const answers = await Promise.all([first, second].map(({ id }) => call('mona', 'post', `${W}/contracts/${id}/quote`, terms)))
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    expect((await ok('asha', 'get', `${S}/spaces`))[0].zones[0].unitsFree).toBe(4)
    // The zone cannot shrink below what is promised.
    expect((await call('mona', 'put', `${W}/zones/${zone}`, { code: 'A', name: 'Dry', units: 5, goods: ['food'], ratePaise: 1 })).status).toBe(422)
    // An unanswered quote ends, and its space is free again.
    vi.setSystemTime(Date.now() + 8 * DAY)
    await sweep()
    expect((await ok('asha', 'get', `${S}/spaces`))[0].zones[0].unitsFree).toBe(10)
  })
  it('refuses dangerous goods before a quote', async () => {
    expect((await call('asha', 'post', `${S}/contracts`, enquiry({ goodsType: 'dangerous' }))).fields?.goodsType).toContain('dangerous')
  })
  it('measures each day once', async () => {
    const id = await contract()
    await sweep()
    await sweep()
    expect(c.usageSchema.parse(await ok('asha', 'get', `${S}/contracts/${id}/usage`))).toEqual([{ day: today(), units: 4, binsUsed: 0, items: 0 }])
  })
})

describe('arrivals and stock', () => {
  it('finds a difference, asks the seller, and counts again', async () => {
    const contractId = await contract()
    const productId = await product('asha', 'CUP')
    const { id } = await ok('asha', 'post', `${S}/inbounds`, { contractId, expectedAt: new Date(Date.now() + 3_600_000).toISOString(), lines: [{ productId, quantity: 10 }] })
    const at = `${W}/inbounds/${id}`
    await ok('pia', 'post', `${at}/arrive`)
    await ok('pia', 'post', `${at}/check`)
    const line = { ...scan(), code: 'cup', good: 8, damaged: 0 }
    await ok('pia', 'post', `${at}/lines`, line)
    await ok('pia', 'post', `${at}/lines`, line) // the same scan, sent again by a phone that was offline
    expect((await call('pia', 'post', `${at}/lines`, { ...scan(), code: 'CUP', good: 0, damaged: 1 })).status).toBe(422) // no photo
    expect((await ok('pia', 'post', `${at}/finish`))).toMatchObject({ status: 'difference_found', products: [{ good: 8, difference: -2 }] })
    expect(await code('mona', 'post', `${at}/go-on`)).toBe('SELLER_FIRST')
    expect((await ok('asha', 'post', `${S}/inbounds/${id}/answer`, { answer: 'recount' })).counted).toEqual([])
    await ok('pia', 'post', `${at}/lines`, { ...scan(), code: 'CUP', good: 8, damaged: 1, photos: ['/files/public/warehousing/damage/a.jpg'] })
    await ok('pia', 'post', `${at}/finish`)
    const { counted } = await ok('asha', 'post', `${S}/inbounds/${id}/answer`, { answer: 'accept' })
    const put = (body: object) => call('pia', 'post', `${at}/put-away`, { ...scan(), lineId: counted[0].id, bin: 'A-01-1', quantity: 8, state: 'good', ...body })
    expect((await put({ quantity: 9 })).code).toBe('TOO_MANY_PLACED')
    expect((await put({ bin: 'X-1' })).code).toBe('NO_SUCH_BIN')
    const once = scan()
    await put(once)
    await put(once)
    await put({ quantity: 1, state: 'damaged' })
    expect((await ok('asha', 'get', `${S}/inbounds/${id}`)).status).toBe('closed')
    expect(await productOf('asha', 'CUP')).toMatchObject({ onHand: 9, blocked: 1, available: 8 })
  })
  it('keeps weight limits and goods apart, and moves without changing the total', async () => {
    await stocked()
    const [tea] = c.stockSchema.array().parse(await ok('pia', 'get', `${W}/stock`)).filter(({ batch }) => batch === 'T1')
    const heavy = await product('asha', 'ROCK', { unitGrams: 15_000 })
    expect(heavy).toBeTruthy()
    await ok('pia', 'post', `${W}/stock/move`, { ...scan(), stockId: tea!.id, toBin: 'A-02-2', quantity: 4 })
    expect((await productOf('asha', 'TEA')).onHand).toBe(12)
    await ok('pia', 'post', `${W}/stock/damage`, { ...scan(), stockId: tea!.id, quantity: 1, reason: 'Wet box' })
    expect(await productOf('asha', 'TEA')).toMatchObject({ onHand: 12, blocked: 1, available: 11 })
    expect(await code('pia', 'post', `${W}/stock/correct`, { ...scan(), stockId: tea!.id, quantity: 0, reason: 'Lost' })).toBe('NOT_ALLOWED')
    await ok('mona', 'post', `${W}/stock/correct`, { ...scan(), stockId: tea!.id, quantity: 0, reason: 'Lost' })
    expect((await productOf('asha', 'TEA')).onHand).toBe(11)
    // A blocked batch is gone for new orders at once.
    await ok('mona', 'post', `${W}/batches/${tea!.batchId}/block`, { isBlocked: true, reason: 'Recall' })
    expect((await productOf('asha', 'TEA')).available).toBe(6)
  })
  it('shows a seller only their own goods', async () => {
    await stocked()
    expect(await ok('bina', 'get', `${S}/stock`)).toEqual([])
    expect(await ok('bina', 'get', `${S}/movements`)).toEqual([])
    expect((await ok('asha', 'get', `${S}/movements`))[0].person).toBe('')
  })
})

describe('orders', () => {
  it('goes from the order to the delivered parcel', async () => {
    await stocked()
    const { id, status } = await ok('asha', 'post', `${S}/orders`, order('1001', [{ sku: 'TEA', quantity: 7 }, { sku: 'CUP', quantity: 2 }]))
    expect(status).toBe('allocated')
    expect(await productOf('asha', 'TEA')).toMatchObject({ onHand: 12, reserved: 7, available: 5 })
    // Sent again: the first order, and no second one.
    expect((await ok('asha', 'post', `${S}/orders`, order('1001', [{ sku: 'TEA', quantity: 7 }]))).id).toBe(id)

    const list = await startPicking(id)
    // The batch that expires first is used up first.
    expect(list.lines.map(({ bin, quantity }) => [bin, quantity])).toEqual([['A-01-1', 1], ['A-01-2', 6], ['A-02-1', 2]])
    const [first] = list.lines
    const at = `${W}/pick-lists/${list.id}/scan`
    expect(await code('pia', 'post', at, { ...scan(), allocationId: first!.allocationId, bin: 'A-02-1', code: 'TEA', quantity: 1 })).toBe('WRONG_BIN')
    expect(await code('pia', 'post', at, { ...scan(), allocationId: first!.allocationId, bin: 'A-01-1', code: 'CUP', quantity: 1 })).toBe('WRONG_ITEM')
    const once = { ...scan(), allocationId: first!.allocationId, bin: 'A-01-1', code: '8901', quantity: 1 }
    await ok('pia', 'post', at, once)
    const after = c.pickListSchema.parse(await ok('pia', 'post', at, once))
    expect(await code('asha', 'post', `${S}/orders/${id}/cancel`, { reason: 'Too late' })).toBe('INVALID_TRANSITION')
    const parcels = (tea: number, cups = 2, grams = 4_600) => ({ parcels: [{ box: 'M', grams, items: [{ code: '8901', quantity: tea }, { code: 'CUP', quantity: cups }] }] })
    expect(await code('pia', 'post', `${W}/orders/${id}/pack`, parcels(7))).toBe('NOT_PICKED')
    await pickAll({ ...after, lines: after.lines.filter(({ quantity, picked }) => quantity > picked) })
    expect(await code('pia', 'post', `${W}/orders/${id}/pack`, parcels(6))).toBe('ITEM_MISSING')
    expect(await code('pia', 'post', `${W}/orders/${id}/pack`, parcels(7, 3))).toBe('ITEM_EXTRA')
    expect(await code('pia', 'post', `${W}/orders/${id}/pack`, parcels(7, 2, 900))).toBe('CHECK_WEIGHT')
    const packed = c.orderSchema.parse(await ok('pia', 'post', `${W}/orders/${id}/pack`, parcels(7)))
    expect(packed.status).toBe('packed')
    expect(await code('asha', 'put', `${S}/orders/${id}/address`, { name: 'Kiran', phone: '9000000008', address: '6 Lake View', city: 'Indore', state: 'MP', pincode: '452001' })).toBe('ALREADY_PACKED')

    const list2 = await ok('dev', 'post', `${W}/dispatches`, { carrier: 'Fast Post' })
    expect(await code('dev', 'post', `${W}/dispatches/${list2.id}/scan`, { code: 'P-0' })).toBe('NO_SUCH_PARCEL')
    await ok('dev', 'post', `${W}/dispatches/${list2.id}/scan`, { code: packed.parcels[0]!.code })
    expect(await code('dev', 'post', `${W}/dispatches/${list2.id}/hand-over`, { parcels: 2, handedTo: 'Om' })).toBe('COUNT_DIFFERS')
    await ok('dev', 'post', `${W}/dispatches/${list2.id}/hand-over`, { parcels: 1, handedTo: 'Om' })
    expect(await read(id)).toMatchObject({ status: 'dispatched', carrier: 'Fast Post' })
    expect(await code('asha', 'post', `${S}/orders/${id}/cancel`, { reason: 'Too late' })).toBe('INVALID_TRANSITION')
    expect(await ok('dev', 'post', `${W}/orders/${id}/outcome`, { outcome: 'delivered', note: 'Kiran' })).toMatchObject({ status: 'delivered', proof: 'Kiran' })
    expect(await productOf('asha', 'TEA')).toMatchObject({ onHand: 5, reserved: 0 })
    // It comes back: each item goes into a bin by scan, and the last one closes the return.
    const back = c.orderSchema.parse(await ok('dev', 'post', `${W}/orders/${id}/outcome`, { outcome: 'returning', note: 'Refused' }))
    for (const { allocationId, bin, quantity } of back.toPutBack) await ok('pia', 'post', `${W}/orders/${id}/put-back`, { ...scan(), allocationId, bin, quantity, state: 'good' })
    expect((await read(id)).status).toBe('return_closed')
    expect((await productOf('asha', 'TEA')).onHand).toBe(12)
  })
  it('never promises more than there is, when many orders come at once', async () => {
    await stocked()
    const answers = await Promise.all(Array.from({ length: 8 }, (_, n) => ok('asha', 'post', `${S}/orders`, order(`P${n}`, [{ sku: 'CUP', quantity: 3 }]))))
    expect(answers.filter(({ status }) => status === 'allocated')).toHaveLength(3)
    expect(answers.filter(({ status, holdReason, heldFor }) => status === 'on_hold' && holdReason === 'Not enough stock of CUP.' && heldFor === 'seller')).toHaveLength(5)
    expect(await productOf('asha', 'CUP')).toMatchObject({ reserved: 9, available: 1 })
  })
  it('gives the stock back after a cancellation, and tries held orders again', async () => {
    const contractId = await stocked()
    const first = await ok('asha', 'post', `${S}/orders`, order('A', [{ sku: 'CUP', quantity: 8 }]))
    const second = await ok('asha', 'post', `${S}/orders`, order('B', [{ sku: 'CUP', quantity: 5 }]))
    expect(second.status).toBe('on_hold')
    await ok('asha', 'post', `${S}/orders/${first.id}/cancel`, { reason: 'Changed mind' })
    expect((await ok('asha', 'post', `${S}/orders/${second.id}/allocate`)).status).toBe('allocated')
    const third = await ok('asha', 'post', `${S}/orders`, order('C', [{ sku: 'CUP', quantity: 7 }]))
    expect(third.status).toBe('on_hold')
    await receive('asha', contractId, [{ sku: 'CUP', quantity: 4, bin: 'A-02-1' }])
    await vi.waitFor(async () => expect((await read(third.id)).status).toBe('allocated'))
  })
  it('puts a packed and cancelled order back into the bins', async () => {
    await stocked()
    const { id } = await ok('asha', 'post', `${S}/orders`, order('A', [{ sku: 'CUP', quantity: 2 }]))
    await pickAll(await startPicking(id))
    const { parcels } = await ok('pia', 'post', `${W}/orders/${id}/pack`, { parcels: [{ box: 'S', grams: 1_000, items: [{ code: 'CUP', quantity: 2 }] }] })
    const list = await ok('dev', 'post', `${W}/dispatches`, { carrier: 'Fast Post' })
    await ok('dev', 'post', `${W}/dispatches/${list.id}/scan`, { code: parcels[0].code })
    await ok('asha', 'post', `${S}/orders/${id}/cancel`, { reason: 'Not needed' })
    expect(await code('dev', 'post', `${W}/dispatches/${list.id}/scan`, { code: parcels[0].code })).toBe('NOT_LOADABLE')
    expect((await ok('mona', 'get', `${W}/board`)).toPutBack).toBe(1)
    const { toPutBack } = await read(id)
    await ok('pia', 'post', `${W}/orders/${id}/put-back`, { ...scan(), allocationId: toPutBack[0]!.allocationId, bin: 'A-02-1', quantity: 2, state: 'good' })
    expect((await ok('mona', 'get', `${W}/board`)).toPutBack).toBe(0)
    expect(await productOf('asha', 'CUP')).toMatchObject({ onHand: 10, available: 10 })
  })
  it('sends the picker to another bin after a short pick, and asks for a count', async () => {
    await stocked()
    const { id } = await ok('asha', 'post', `${S}/orders`, order('A', [{ sku: 'TEA', quantity: 5 }]))
    const list = await startPicking(id)
    expect(list.lines).toMatchObject([{ bin: 'A-01-2', quantity: 5 }])
    await ok('pia', 'post', `${W}/pick-lists/${list.id}/scan`, { ...scan(), allocationId: list.lines[0]!.allocationId, bin: 'A-01-2', code: 'TEA', quantity: 2 })
    const short = c.pickListSchema.parse(await ok('pia', 'post', `${W}/pick-lists/${list.id}/short`, { ...scan(), allocationId: list.lines[0]!.allocationId }))
    expect(short.lines).toMatchObject([{ bin: 'A-01-1', quantity: 3, picked: 0 }])
    const [task] = c.countTaskSchema.array().parse(await ok('pia', 'get', `${W}/count-tasks`))
    expect(task).toMatchObject({ bin: 'A-01-2', sku: 'TEA' })
    // That one is short too, so the order waits. What was picked stays with it.
    await ok('pia', 'post', `${W}/pick-lists/${list.id}/short`, { ...scan(), allocationId: short.lines[0]!.allocationId })
    expect(await read(id)).toMatchObject({ status: 'on_hold', heldFor: 'warehouse', lines: [{ quantity: 5, picked: 2 }] })
    // After the count the order gets only what is still missing.
    for (const { id: taskId } of await ok('mona', 'get', `${W}/count-tasks`)) await ok('mona', 'post', `${W}/count-tasks/${taskId}/close`)
    await ok('mona', 'post', `${W}/orders/${id}/allocate`)
    const again = await startPicking(id)
    expect(again.lines.reduce((sum, { quantity }) => sum + quantity, 0)).toBe(3)
    await pickAll(again)
    await ok('pia', 'post', `${W}/orders/${id}/pack`, { parcels: [{ box: 'S', grams: 2_500, items: [{ code: 'TEA', quantity: 5 }] }] })
  })
  it('imports a file, and the same file twice makes no second order', async () => {
    await stocked()
    const csv = ['order_id,sku,quantity,name,phone,address,city,state,pincode', '1,CUP,1,Asha,9000000001,12 MG Road,Indore,MP,452001', '2,NOPE,1,Asha,9000000001,12 MG Road,Indore,MP,452001'].join('\n')
    const result = { errors: [{ row: 3, orderId: '2', problem: 'The SKU "NOPE" is not one of your products.' }] }
    expect(await ok('asha', 'post', `${S}/orders/import`, { channel: 'Shop', csv })).toEqual({ created: 1, repeated: 0, ...result })
    expect(await ok('asha', 'post', `${S}/orders/import`, { channel: 'Shop', csv })).toEqual({ created: 0, repeated: 1, ...result })
    await vi.waitFor(async () => expect((await ok('asha', 'get', `${S}/orders`))[0].status).toBe('allocated'))
    expect((await call('bina', 'get', `${S}/orders/${(await ok('asha', 'get', `${S}/orders`))[0].id}`)).status).toBe(404)
  })
})
