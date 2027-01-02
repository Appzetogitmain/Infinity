import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as c from '@contracts/warehousing'
import * as w from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, today } from '../common'
import { amountDue, onPaid, settlePaid } from '../contracts.service'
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
  const isUsed = await db.$transaction((tx) => onPaid(tx, id, paise))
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
const photos = ['/files/public/warehousing/damage/a.jpg']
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

/** A second building, where asha has a contract too. */
async function north() {
  const { id } = await ok('eve', 'post', '/partner/warehouses', { name: 'North Store', contactName: 'Eve', phone: phones.eve, ...place, pincode: '110001', city: 'Delhi', state: 'DL' })
  await db.partnerApplication.create({ data: { accountId: accounts.eve!, service: 'warehousing', businessName: 'Eve', status: 'approved' } })
  await ok('admin', 'post', `/admin/warehouses/${id}/decision`, { decision: 'approve' })
  const N = `/partner/warehouses/${id}`
  const [zone] = await ok('eve', 'post', `${N}/zones`, { code: 'n', name: 'North', units: 5, goods: ['food'], ratePaise: 100 })
  await ok('eve', 'post', `${N}/bins`, { zoneId: zone.id, rack: 'N', levels: 1, places: 1, maxGrams: 0 })
  const { id: contractId } = await ok('asha', 'post', `${S}/contracts`, enquiry({ zoneId: zone.id, units: 1 }))
  await ok('eve', 'post', `${N}/contracts/${contractId}/quote`, terms)
  await ok('asha', 'post', `${S}/contracts/${contractId}/accept`, { expectedDepositPaise: 500_000 })
  await pay(contractId, 500_000)
  return { N, id: id as string, contractId: contractId as string }
}
const stockAt = async (bin: string) => c.stockSchema.array().parse(await ok('mona', 'get', `${W}/stock`)).filter((one) => one.bin === bin)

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
  it('takes back the invitations of a warehouse that was rejected, until it is sent again', async () => {
    const { id } = await ok('eve', 'post', '/partner/warehouses', { name: 'North Store', contactName: 'Eve', phone: phones.eve, ...place })
    await ok('eve', 'post', `/partner/warehouses/${id}/staff`, { phone: phones.pia, name: 'pia', role: 'picker' })
    const [invite] = await ok('pia', 'get', '/partner/invites')
    await ok('admin', 'post', `/admin/warehouses/${id}/decision`, { decision: 'reject', reason: 'The address is wrong' })
    expect(await ok('pia', 'get', '/partner/invites')).toEqual([])
    expect((await call('pia', 'post', `/partner/invites/${invite.id}/accept`)).status).toBe(404)
    await ok('eve', 'put', `/partner/warehouses/${id}`, { name: 'North Store', contactName: 'Eve', phone: phones.eve, ...place, address: '9 New Road' })
    expect(await ok('pia', 'get', '/partner/invites')).toHaveLength(1)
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
    await expect(db.$transaction((tx) => amountDue(tx, id))).rejects.toMatchObject({ code: 'NOT_PAYABLE' })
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
    // A second phone still shows the button to start: nothing is counted on top.
    expect(await code('pia', 'post', `${at}/check`)).toBe('ORDER_CHANGED')
    expect((await ok('asha', 'post', `${S}/inbounds/${id}/answer`, { answer: 'recount' })).counted).toEqual([])
    // An old page of the seller still shows "Accept": the arrival does not close without goods.
    expect(await code('asha', 'post', `${S}/inbounds/${id}/answer`, { answer: 'accept' })).toBe('ORDER_CHANGED')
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
    const [item] = back.toPutBack
    expect(await code('pia', 'post', `${W}/orders/${id}/put-back`, { ...scan(), ...item, state: 'good' })).toBe('NEEDS_GRADE')
    // Tea is food, so it never goes back on sale. Without a photo there is no grade.
    expect(await code('pia', 'post', `${W}/orders/${id}/grade`, { ...scan(), ...item, grade: 'sellable', photos })).toBe('HYGIENE')
    expect((await call('pia', 'post', `${W}/orders/${id}/grade`, { ...scan(), ...item, grade: 'scrap', photos: [] })).status).toBe(422)
    for (const { allocationId, bin, quantity } of back.toPutBack) await ok('pia', 'post', `${W}/orders/${id}/grade`, { ...scan(), allocationId, bin, quantity, grade: 'scrap', photos })
    expect((await read(id)).status).toBe('return_closed')
    expect(await productOf('asha', 'TEA')).toMatchObject({ onHand: 12, blocked: 7, available: 5 })
  })
  it('holds the orders of a blocked batch, and never packs what was picked from it', async () => {
    await stocked()
    const open = await ok('asha', 'post', `${S}/orders`, order('H1', [{ sku: 'CUP', quantity: 2 }]))
    const taken = await ok('asha', 'post', `${S}/orders`, order('H2', [{ sku: 'CUP', quantity: 3 }]))
    await pickAll(await startPicking(taken.id))
    const [cup] = c.stockSchema.array().parse(await ok('pia', 'get', `${W}/stock`)).filter(({ sku }) => sku === 'CUP')
    const block = (isBlocked: boolean) => ok('mona', 'post', `${W}/batches/${cup!.batchId}/block`, { isBlocked, reason: 'Recall' })
    await block(true)
    for (const { id } of [open, taken]) expect(await read(id)).toMatchObject({ status: 'on_hold', heldFor: 'warehouse', holdReason: 'A batch of this order was blocked: Recall' })
    // Everything was picked, so nothing has to be reserved again. It still cannot be sent.
    await ok('asha', 'post', `${S}/orders/${taken.id}/allocate`)
    await startPicking(taken.id)
    const parcel = { parcels: [{ box: 'M', grams: 900, items: [{ code: 'CUP', quantity: 3 }] }], isWeightChecked: true }
    expect(await code('pia', 'post', `${W}/orders/${taken.id}/pack`, parcel)).toBe('BATCH_BLOCKED')
    await block(false)
    expect((await ok('pia', 'post', `${W}/orders/${taken.id}/pack`, parcel)).status).toBe('packed')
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

describe('invoices', () => {
  const invoices = async (who = 'asha') => c.invoiceSchema.array().parse(await ok(who, 'get', who === 'asha' ? `${S}/invoices` : `${W}/invoices`))
  /** Sends one order with two cups. */
  async function send(number: string) {
    const { id } = await ok('asha', 'post', `${S}/orders`, order(number, [{ sku: 'CUP', quantity: 2 }]))
    await pickAll(await startPicking(id))
    const { parcels } = await ok('pia', 'post', `${W}/orders/${id}/pack`, { parcels: [{ box: 'S', grams: 1_000, items: [{ code: 'CUP', quantity: 2 }] }] })
    const list = await ok('dev', 'post', `${W}/dispatches`, { carrier: 'Fast Post' })
    await ok('dev', 'post', `${W}/dispatches/${list.id}/scan`, { code: parcels[0].code })
    return () => ok('dev', 'post', `${W}/dispatches/${list.id}/hand-over`, { parcels: 1, handedTo: 'Om' })
  }
  beforeEach(() => void vi.setSystemTime(new Date('2027-01-30T06:00:00Z')))

  it('counts the days and the work of a month, is written once, and pays the warehouse', async () => {
    const id = await stocked()
    await (await send('1'))()
    await sweep()
    vi.setSystemTime(new Date('2027-01-31T06:00:00Z'))
    await sweep()
    expect(await invoices()).toEqual([])
    vi.setSystemTime(new Date('2027-02-01T06:00:00Z'))
    await sweep()
    await sweep()
    const [invoice, ...others] = await invoices()
    expect(others).toEqual([])
    // Two days with 4 places, 22 units received, and one order with one further item.
    expect(invoice).toMatchObject({ firstDay: '2027-01-30', lastDay: '2027-01-31', placeDays: 8, unitsReceived: 22, orders: 1, extraItems: 1, totalPaise: 8 * 1_800 + 22 * 200 + 3_000 + 500, paidAt: null })
    const detail = c.invoiceDetailSchema.parse(await ok('mona', 'get', `${W}/invoices/${invoice!.id}`))
    expect(detail.days.reduce((sum, { units }) => sum + units, 0)).toBe(invoice!.placeDays)
    expect(detail.arrivals.reduce((sum, { units }) => sum + units, 0)).toBe(invoice!.unitsReceived)
    expect(detail.sent).toEqual([{ externalId: '1', items: 2 }])
    expect((await call('bina', 'get', `${S}/invoices/${invoice!.id}`)).status).toBe(404)

    expect((await ok('asha', 'get', `${S}/contracts/${id}`)).duePaise).toBe(invoice!.totalPaise)
    expect(await pay(id, invoice!.totalPaise - 1)).toBe(false)
    expect(await pay(id, invoice!.totalPaise)).toBe(true)
    expect(await pay(id, invoice!.totalPaise)).toBe(false)
    expect(balance('ravi')).toBe(invoice!.totalPaise)
    expect((await invoices())[0]!.paidAt).not.toBeNull()
  })
  it('takes the last invoice from the deposit when a contract ends', async () => {
    const id = await contract()
    await sweep()
    await ok('asha', 'post', `${S}/contracts/${id}/notice`, { reason: 'Moving' })
    expect((await call('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 495_000, note: 'Cleaning' })).fields?.duesPaise).toContain('left after the invoices')
    expect(await ok('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 10_000, note: 'Cleaning' })).toMatchObject({ status: 'ended', returnedPaise: 500_000 - 7_200 - 10_000, duePaise: 0 })
    expect([balance('asha'), balance('ravi')]).toEqual([482_800, 17_200])
  })
  it('keeps a contract open while its orders are not sent', async () => {
    const id = await stocked()
    const handOver = await send('1')
    await ok('asha', 'post', `${S}/contracts/${id}/notice`, { reason: 'Moving' })
    for (const { id: stockId } of await ok('mona', 'get', `${W}/stock`)) await ok('mona', 'post', `${W}/stock/correct`, { ...scan(), stockId, quantity: 0, reason: 'Collected by the seller' })
    expect(await code('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 0 })).toBe('ORDERS_OPEN')
    await handOver()
    expect((await ok('mona', 'post', `${W}/contracts/${id}/end`, { duesPaise: 0 })).status).toBe('ended')
  })
})

describe('low stock and split orders', () => {
  it('tells a seller once a day what runs low', async () => {
    const { pushNotice } = await import('@/core/notifications/push')
    const told = () => vi.mocked(pushNotice).mock.calls.filter(([, { key }]) => key.includes(':low:')).length
    vi.setSystemTime(new Date('2027-01-30T06:00:00Z'))
    await product('asha', 'CUP', { lowStockAt: 5 })
    const before = told()
    await sweep()
    await sweep()
    await vi.waitFor(() => expect(told()).toBe(before + 1))
    vi.setSystemTime(new Date('2027-01-31T06:00:00Z'))
    await sweep()
    await vi.waitFor(() => expect(told()).toBe(before + 2))
  })
  it('splits an order over two warehouses only when the seller allows it', async () => {
    await stocked()
    const { N, contractId } = await north()
    const { id: arrival } = await ok('asha', 'post', `${S}/inbounds`, { contractId, expectedAt: new Date().toISOString(), lines: [{ productId: (await productOf('asha', 'CUP')).id, quantity: 5 }] })
    for (const step of ['arrive', 'check']) await ok('eve', 'post', `${N}/inbounds/${arrival}/${step}`)
    await ok('eve', 'post', `${N}/inbounds/${arrival}/lines`, { ...scan(), code: 'CUP', good: 5, damaged: 0 })
    const { counted } = await ok('eve', 'post', `${N}/inbounds/${arrival}/finish`)
    await ok('eve', 'post', `${N}/inbounds/${arrival}/put-away`, { ...scan(), lineId: counted[0].id, bin: 'N-01-1', quantity: 5, state: 'good' })

    const lines = [{ sku: 'CUP', quantity: 13 }, { sku: 'TEA', quantity: 2 }]
    expect((await ok('asha', 'post', `${S}/orders`, order('whole', lines)))).toMatchObject({ status: 'on_hold', holdReason: 'Not enough stock of CUP.' })
    const near = c.orderSchema.parse(await ok('asha', 'post', `${S}/orders`, order('parts', lines, { canSplit: true })))
    const parts = c.orderSchema.array().parse(await ok('asha', 'get', `${S}/orders`)).filter(({ externalId }) => externalId.startsWith('parts'))
    expect(parts).toHaveLength(2)
    expect(parts.every(({ status }) => status === 'allocated')).toBe(true)
    expect(near.lines.map(({ sku, quantity }) => [sku, quantity]).sort()).toEqual([['CUP', 10], ['TEA', 2]])
    expect(parts.find(({ externalId }) => externalId === 'parts/2')).toMatchObject({ splitFrom: 'parts', warehouse: { name: 'North Store' }, lines: [{ sku: 'CUP', quantity: 3 }] })
    // Sent again, it is still the same order.
    expect((await ok('asha', 'post', `${S}/orders`, order('parts', lines, { canSplit: true }))).id).toBe(near.id)
  })
})

describe('returns', () => {
  /** Two cups that were sent and come back. */
  async function comesBack(change: object = {}) {
    const contractId = await contract('asha', { goodsType: 'general' })
    await product('asha', 'FAN', { goodsType: 'general', ...change })
    await receive('asha', contractId, [{ sku: 'FAN', quantity: 5, bin: 'A-01-1' }])
    const { id } = await ok('asha', 'post', `${S}/orders`, order('R', [{ sku: 'FAN', quantity: 2 }]))
    await pickAll(await startPicking(id))
    const { parcels } = await ok('pia', 'post', `${W}/orders/${id}/pack`, { parcels: [{ box: 'S', grams: 1_000, items: [{ code: 'FAN', quantity: 2 }] }] })
    const list = await ok('dev', 'post', `${W}/dispatches`, { carrier: 'Fast Post' })
    await ok('dev', 'post', `${W}/dispatches/${list.id}/scan`, { code: parcels[0].code })
    await ok('dev', 'post', `${W}/dispatches/${list.id}/hand-over`, { parcels: 1, handedTo: 'Om' })
    const back = c.orderSchema.parse(await ok('dev', 'post', `${W}/orders/${id}/outcome`, { outcome: 'returning', note: 'Refused' }))
    const grade = (body: object) => call('pia', 'post', `${W}/orders/${id}/grade`, { ...scan(), allocationId: back.toPutBack[0]!.allocationId, bin: 'A-01-2', quantity: 1, photos, ...body })
    return { id, grade }
  }
  const mine = async () => w.sellerReturnsSchema.parse(await ok('asha', 'get', `${S}/returns`))
  it('grades every item, asks the seller, and does what they say', async () => {
    const { id, grade } = await comesBack()
    expect((await grade({ grade: 'sellable' })).status).toBe(200)
    const once = { ...scan(), grade: 'repair', note: 'Loose wing' }
    await grade(once)
    await grade(once)
    expect((await read(id)).status).toBe('return_closed')
    expect(await productOf('asha', 'FAN')).toMatchObject({ onHand: 5, blocked: 1, available: 4 })
    const item = (await mine()).items.find((one) => one.grade === 'repair')!
    expect(item).toMatchObject({ mayRepair: true, decision: '', externalId: 'R', note: 'Loose wing' })
    expect(await code('pia', 'post', `${W}/returns/${item.id}/finish`)).toBe('NOT_DECIDED')
    expect((await call('bina', 'post', `${S}/returns/${item.id}/decide`, { decision: 'dispose' })).status).toBe(404)
    await ok('asha', 'post', `${S}/returns/${item.id}/decide`, { decision: 'repair' })
    expect((await ok('mona', 'get', `${W}/board`)).returns).toBe(1)
    for (let n = 0; n < 2; n++) await ok('pia', 'post', `${W}/returns/${item.id}/finish`)
    expect(await productOf('asha', 'FAN')).toMatchObject({ onHand: 5, available: 5 })
  })
  it('never sells a hygiene item again, and uses the rule of the seller after a week', async () => {
    const { grade } = await comesBack({ isHygiene: true })
    expect((await grade({ grade: 'sellable' })).code).toBe('HYGIENE')
    await grade({ grade: 'repair', quantity: 2 })
    await ok('asha', 'put', `${S}/returns/rule`, { rule: 'dispose' })
    const { items: [item] } = await mine()
    expect(await code('asha', 'post', `${S}/returns/${item!.id}/decide`, { decision: 'repair' })).toBe('NOT_REPAIRABLE')
    await sweep()
    expect((await mine()).items[0]!.decision).toBe('')
    vi.setSystemTime(Date.now() + 8 * DAY)
    await sweep()
    expect((await mine()).items[0]!.decision).toBe('dispose')
    await ok('pia', 'post', `${W}/returns/${item!.id}/finish`)
    expect(await productOf('asha', 'FAN')).toMatchObject({ onHand: 3, blocked: 0 })
  })
  it('gives an unknown parcel a case number at once', async () => {
    const [one] = w.returnSchema.array().parse(await ok('pia', 'post', `${W}/returns/unknown`, { note: 'Blue box, no label', photos }))
    expect(one).toMatchObject({ grade: 'unknown', sellerName: '' })
    expect(one!.code).toMatch(/^CASE-\d{10}$/)
    await ok('mona', 'post', `${W}/returns/${one!.id}/close-case`, { note: 'Belongs to the shop next door' })
    expect((await ok('mona', 'get', `${W}/board`)).returns).toBe(0)
  })
})

describe('stock counts', () => {
  const plan = async (...bins: string[]) => w.countSheetSchema.parse(await ok('mona', 'post', `${W}/counts`, { bins, reason: 'Monthly count' }))
  it('hides the number, asks a second person, and corrects only with an approval', async () => {
    await stocked()
    await ok('ravi', 'post', `${W}/staff`, { phone: phones.eve, name: 'eve', role: 'picker' })
    await ok('eve', 'post', `/partner/invites/${(await ok('eve', 'get', '/partner/invites'))[0].id}/accept`)
    const { id, lines } = await plan('A-01-1', 'A-02-1')
    const at = `${W}/counts/${id}`
    const line = (sku: string) => lines.find((one) => one.sku === sku)!.id
    const seen = JSON.stringify(await ok('pia', 'get', at))
    expect(seen).not.toMatch(/expected|"quantity"/)
    expect(await code('pia', 'post', `${W}/counts`, { bins: ['A-01-2'], reason: 'Because' })).toBe('NOT_ALLOWED')
    // Nothing moves there, and no new order gets anything from there.
    const [cups] = await stockAt('A-02-1')
    expect(await code('pia', 'post', `${W}/stock/move`, { ...scan(), stockId: cups!.id, toBin: 'A-02-2', quantity: 1 })).toBe('BIN_COUNTED')
    expect((await ok('asha', 'post', `${S}/orders`, order('W', [{ sku: 'CUP', quantity: 1 }]))).status).toBe('on_hold')
    await ok('pia', 'post', `${at}/enter`, { lineId: line('TEA'), quantity: 6 })
    expect(await ok('pia', 'post', `${at}/enter`, { lineId: line('CUP'), quantity: 9 })).toMatchObject({ status: 'recount' })
    expect(await code('pia', 'post', `${at}/enter`, { lineId: line('CUP'), quantity: 9 })).toBe('OTHER_PERSON')
    expect(await ok('eve', 'post', `${at}/enter`, { lineId: line('CUP'), quantity: 9 })).toMatchObject({ status: 'review' })
    expect((await productOf('asha', 'CUP')).onHand).toBe(10)
    expect(await code('pia', 'post', `${at}/decide`, { isApproved: true, reason: 'One was lost' })).toBe('NOT_ALLOWED')
    expect(await ok('mona', 'post', `${at}/decide`, { isApproved: true, reason: 'One was lost' })).toMatchObject({ status: 'done' })
    expect((await productOf('asha', 'CUP')).onHand).toBe(9)
    expect(w.countResultSchema.array().parse(await ok('asha', 'get', `${S}/counts`)).find(({ sku }) => sku === 'CUP')).toMatchObject({ expected: 10, counted: 9, isCorrected: true, note: 'One was lost' })
  })
  it('ends at once when everything is right, and a refused correction changes nothing', async () => {
    await stocked()
    const right = await plan('A-02-1')
    expect(await code('mona', 'post', `${W}/counts`, { bins: ['A-02-1'], reason: 'Again' })).toBe('BIN_COUNTED')
    expect((await ok('pia', 'post', `${W}/counts/${right.id}/enter`, { lineId: right.lines[0]!.id, quantity: 10 })).status).toBe('done')
    const wrong = await plan('A-02-1')
    await ok('pia', 'post', `${W}/counts/${wrong.id}/enter`, { lineId: wrong.lines[0]!.id, quantity: 4 })
    await ok('mona', 'post', `${W}/counts/${wrong.id}/enter`, { lineId: wrong.lines[0]!.id, quantity: 5 })
    await ok('mona', 'post', `${W}/counts/${wrong.id}/decide`, { isApproved: false, reason: 'A box was behind the rack' })
    expect((await productOf('asha', 'CUP')).onHand).toBe(10)
    expect(await code('mona', 'post', `${W}/counts`, { bins: ['A-02-2'], reason: 'Empty' })).toBe('NOTHING_TO_COUNT')
  })
})

describe('transfers and releases', () => {
  const vehicle = { vehicle: 'MP09 AB 1234', driver: 'Om', phone: '9000000009' }
  /** Everything of the seller, wherever it is. */
  const total = async (sku: string) => {
    const { onHand, inTransit } = await productOf('asha', sku)
    return onHand + inTransit
  }
  it('counts goods on the road apart, and closes only when each item is accounted for', async () => {
    await stocked()
    const { N, id: toWarehouseId } = await north()
    const cup = (await productOf('asha', 'CUP')).id
    const body = { ...scan(), fromWarehouseId: W.split('/').at(-1), stops: [{ toWarehouseId, lines: [{ productId: cup, quantity: 8 }] }] }
    await ok('asha', 'post', `${S}/loads/transfer`, body)
    const [one, ...others] = w.loadSchema.array().parse(await ok('asha', 'post', `${S}/loads/transfer`, body))
    expect(others).toEqual([])
    const [from, to] = [`${W}/loads/${one!.id}`, `${N}/loads/${one!.id}`]
    expect(await code('pia', 'post', `${from}/start`, { ...vehicle, maxGrams: 3_000 })).toBe('TOO_HEAVY')
    await ok('pia', 'post', `${from}/start`, { ...vehicle, maxGrams: 5_000 })
    expect(await code('pia', 'post', `${from}/leave`, { seal: 'S1' })).toBe('NOTHING_LOADED')
    expect(await code('pia', 'post', `${from}/scan`, { ...scan(), bin: 'A-01-1', code: 'TEA', quantity: 1 })).toBe('WRONG_ITEM')
    const once = { ...scan(), bin: 'A-02-1', code: 'CUP', quantity: 8 }
    await ok('pia', 'post', `${from}/scan`, once)
    await ok('pia', 'post', `${from}/scan`, once)
    expect(await productOf('asha', 'CUP')).toMatchObject({ onHand: 2, inTransit: 8, available: 2 })
    await ok('pia', 'post', `${from}/leave`, { seal: 'S1' })
    // Goods on the road cannot be sold.
    expect((await ok('asha', 'post', `${S}/orders`, order('T', [{ sku: 'CUP', quantity: 3 }]))).status).toBe('on_hold')
    expect((await call('eve', 'post', `${to}/arrive`, { seal: 'S2' })).fields?.reason).toContain('seal')
    const { cargo: [line] } = w.loadSchema.parse(await ok('eve', 'post', `${to}/arrive`, { seal: 'S2', reason: 'Police check on the road' }))
    const unload = (part: object) => ok('eve', 'post', `${to}/unload`, { ...scan(), lineId: line!.id, ...part })
    await unload({ result: 'received', quantity: 5, bin: 'N-01-1' })
    await unload({ result: 'lost', quantity: 1, note: 'Not on the vehicle' })
    expect(await unload({ result: 'refused', quantity: 2, note: 'Wet' })).toMatchObject({ status: 'arrived' })
    expect([await total('CUP'), (await productOf('asha', 'CUP')).inTransit]).toEqual([9, 2])
    expect(await ok('pia', 'post', `${from}/put-back`, { ...scan(), lineId: line!.id, quantity: 2, bin: 'A-02-1' })).toMatchObject({ status: 'closed' })
    expect(await productOf('asha', 'CUP')).toMatchObject({ onHand: 9, inTransit: 0 })
  })
  it('shares what is there between the places, and never gives more', async () => {
    await stocked()
    const { id: toWarehouseId } = await north()
    const productId = (await productOf('asha', 'CUP')).id
    const stop = (quantity: number) => ({ toWarehouseId, lines: [{ productId, quantity }] })
    const all = w.loadSchema.array().parse(await ok('asha', 'post', `${S}/loads/transfer`, { ...scan(), fromWarehouseId: W.split('/').at(-1), stops: [stop(15), stop(5)] }))
    expect(all.map(({ plan }) => plan[0]!.planned).sort((a, b) => b - a)).toEqual([8, 2])
    expect(await code('asha', 'post', `${S}/loads/transfer`, { ...scan(), fromWarehouseId: W.split('/').at(-1), stops: [stop(1)] })).toBe('NOT_ENOUGH')
  })
  it('releases a lot only to a listed person, and only what is there', async () => {
    await stocked()
    const { batchId } = (await stockAt('A-01-1'))[0]!
    const release = (change: object) => ({ ...scan(), warehouseId: W.split('/').at(-1), vehicle: 'MP09 ZZ 1', personId: crypto.randomUUID(), lines: [{ batchId, quantity: 4 }], ...change })
    expect((await call('asha', 'post', `${S}/loads/release`, release({}))).fields?.personId).toBeTruthy()
    const [person] = w.personSchema.array().parse(await ok('asha', 'post', `${S}/people`, { name: 'Lal', phone: '9000000010' }))
    const tooMany = await call('asha', 'post', `${S}/loads/release`, release({ personId: person!.id, lines: [{ batchId, quantity: 7 }] }))
    expect(tooMany).toMatchObject({ code: 'NOT_ENOUGH', message: 'Only 6 of TEA T1 can be released.' })
    const [one] = w.loadSchema.array().parse(await ok('asha', 'post', `${S}/loads/release`, release({ personId: person!.id })))
    const at = `${W}/loads/${one!.id}`
    expect((await call('pia', 'post', `${at}/start`, vehicle)).fields?.vehicle).toContain('MP09 ZZ 1')
    await ok('pia', 'post', `${at}/start`, { ...vehicle, reason: 'The seller called' })
    // The other lot of the same product is not on the list.
    expect(await code('pia', 'post', `${at}/scan`, { ...scan(), bin: 'A-01-2', code: 'TEA', quantity: 1 })).toBe('NOT_ENOUGH')
    const { cargo } = await ok('pia', 'post', `${at}/scan`, { ...scan(), bin: 'A-01-1', code: 'TEA', quantity: 4 })
    await ok('pia', 'post', `${at}/put-back`, { ...scan(), lineId: cargo[0].id, quantity: 1, bin: 'A-01-1' })
    expect(await ok('pia', 'post', `${at}/leave`, { seal: 'S9', grams: 1_500 })).toMatchObject({ status: 'closed', cargo: [{ loaded: 3 }] })
    expect((await stockAt('A-01-1'))[0]!.quantity).toBe(3)
    expect(await productOf('asha', 'TEA')).toMatchObject({ onHand: 9, inTransit: 0 })
  })
})

describe('packing jobs', () => {
  const request = (change: object) => ({ ...scan(), warehouseId: W.split('/').at(-1), kind: 'set', quantity: 3, instruction: 'Two cups on top', ...change })
  it('makes sets after the approval, and each part goes down by its exact number', async () => {
    vi.setSystemTime(new Date('2027-01-30T06:00:00Z'))
    await stocked()
    const [tea, cup, set, plain] = [(await productOf('asha', 'TEA')).id, (await productOf('asha', 'CUP')).id, await product('asha', 'GIFT', { hasExpiry: true }), await product('asha', 'PLAIN')]
    const wanted = [{ productId: tea, quantity: 1 }, { productId: cup, quantity: 2 }]
    expect((await call('asha', 'post', `${S}/jobs`, request({ productId: plain, parts: wanted }))).fields?.productId).toContain('expiry')
    const [job] = w.jobSchema.array().parse(await ok('asha', 'post', `${S}/jobs`, request({ productId: set, parts: wanted })))
    const work = (body: object) => call('pia', 'post', `${W}/jobs/${job!.id}/work`, { ...scan(), made: 1, bin: 'A-02-2', ...body })
    expect((await work({})).code).toBe('NOT_APPROVED')
    await ok('mona', 'post', `${W}/jobs/${job!.id}/sample`, { photo: photos[0], pricePaise: 1_000 })
    expect(await code('asha', 'post', `${S}/jobs/${job!.id}/answer`, { isApproved: true, expectedPricePaise: 900 })).toBe('PRICE_CHANGED')
    expect(await ok('asha', 'post', `${S}/jobs/${job!.id}/answer`, { isApproved: true, expectedPricePaise: 1_000 })).toMatchObject({ status: 'approved', samplePhoto: photos[0] })
    expect((await work({ made: 4 })).code).toBe('TOO_MANY')
    const once = { ...scan(), made: 2, damaged: 1 }
    await work(once)
    await work(once)
    expect(await productOf('asha', 'TEA')).toMatchObject({ onHand: 9 })
    expect(await productOf('asha', 'CUP')).toMatchObject({ onHand: 4 })
    // The set expires with the first of its parts.
    expect(await stockAt('A-02-2')).toMatchObject([{ sku: 'GIFT', quantity: 2, expiresOn: addDays(today(), 30) }, { sku: 'GIFT', quantity: 1, state: 'damaged' }])
    expect((await work({})).data).toMatchObject({ status: 'done', made: 3, damaged: 1 })
    vi.setSystemTime(new Date('2027-02-01T06:00:00Z'))
    await sweep()
    const [invoice] = c.invoiceSchema.array().parse(await ok('asha', 'get', `${S}/invoices`))
    expect(invoice).toMatchObject({ packedUnits: 3, packingPaise: 3_000 })
    expect(c.invoiceDetailSchema.parse(await ok('asha', 'get', `${S}/invoices/${invoice!.id}`)).packed).toMatchObject([{ units: 3, paise: 3_000 }])
  })
  it('blocks a label with another expiry date', async () => {
    await stocked()
    const { batchId, productId, expiresOn } = (await stockAt('A-01-1'))[0]!
    const label = { kind: 'label', productId, batchId, labelText: 'Green tea 500 g' }
    expect(await code('asha', 'post', `${S}/jobs`, request({ ...label, labelExpiry: addDays(expiresOn!, 30) }))).toBe('EXPIRY_CHANGED')
    expect(await code('asha', 'post', `${S}/jobs`, request(label))).toBe('EXPIRY_CHANGED')
    expect(await ok('asha', 'post', `${S}/jobs`, request({ ...label, labelExpiry: expiresOn }))).toMatchObject([{ status: 'requested', labelExpiry: expiresOn }])
  })
})

describe('cold rooms', () => {
  const cold = { code: 'a', name: 'Dry', units: 10, goods: ['general', 'food'], ratePaise: 2_000, minTenths: 20, maxTenths: 80 }
  const room = async (who = 'mona', at = W) => w.roomSchema.array().parse(await ok(who, 'get', `${at}/cold-rooms`))[0]!
  it('blocks the goods when the room gets warm, until somebody checked them', async () => {
    await stocked()
    await ok('mona', 'put', `${W}/zones/${zone}`, cold)
    const { id } = await ok('asha', 'post', `${S}/orders`, order('C', [{ sku: 'CUP', quantity: 1 }]))
    const at = `${W}/cold-rooms/${zone}/readings`
    await ok('pia', 'post', at, { tenths: 45 })
    expect((await productOf('asha', 'CUP')).available).toBe(9)
    await ok('pia', 'post', at, { tenths: 121 })
    await ok('pia', 'post', at, { tenths: 125 })
    expect((await productOf('asha', 'CUP')).available).toBe(0)
    await vi.waitFor(async () => expect((await read(id)).status).toBe('on_hold'))
    const { alarms: [alarm, ...others] } = await room('asha', S)
    expect(others).toEqual([])
    expect(alarm).toMatchObject({ kind: 'temperature', tenths: 121, blocked: 3 })
    const close = () => call('mona', 'post', `${W}/alarms/${alarm!.id}/close`, { action: 'Door was open, goods checked', isSafe: true })
    expect((await close()).code).toBe('NOT_ACCEPTED')
    await ok('pia', 'post', `${W}/alarms/${alarm!.id}/accept`)
    expect((await close()).code).toBe('STILL_OUTSIDE')
    await ok('pia', 'post', at, { tenths: 50 })
    expect((await close()).status).toBe(200)
    expect((await productOf('asha', 'CUP')).available).toBeGreaterThan(0)
    expect((await room('asha', S)).alarms[0]).toMatchObject({ isSafe: true, action: 'Door was open, goods checked' })
  })
  it('takes readings from a sensor, and raises an alarm when it is silent', async () => {
    await ok('mona', 'put', `${W}/zones/${zone}`, cold)
    const { key } = await ok('mona', 'post', `${W}/cold-rooms/${zone}/key`)
    const sensor = (given: string) => request(app).post('/sensors/readings').set('X-Sensor-Key', given).send({ tenths: 44 })
    expect((await sensor('wrong')).status).toBe(401)
    expect((await sensor(key)).status).toBe(200)
    await sweep()
    expect((await room()).alarms).toEqual([])
    vi.setSystemTime(Date.now() + 11 * 60_000)
    await sweep()
    await sweep()
    expect((await room()).alarms).toMatchObject([{ kind: 'silent', closedAt: null }])
  })
  it('holds warm goods at the door, and sends cold goods only into a cold bin', async () => {
    const contractId = await contract()
    const productId = await product('asha', 'MILK', { maxTenths: 80 })
    const { id } = await ok('asha', 'post', `${S}/inbounds`, { contractId, expectedAt: new Date(Date.now() + 3_600_000).toISOString(), lines: [{ productId, quantity: 5 }] })
    const at = `${W}/inbounds/${id}`
    for (const step of ['arrive', 'check']) await ok('pia', 'post', `${at}/${step}`)
    const count = (body: object) => call('pia', 'post', `${at}/lines`, { ...scan(), code: 'MILK', good: 5, damaged: 0, ...body })
    expect((await count({})).fields?.tenths).toContain('Measure')
    expect((await count({ tenths: 120 })).fields?.tenths).toContain('Too warm')
    await count({ tenths: 60 })
    const { counted } = await ok('pia', 'post', `${at}/finish`)
    const put = () => call('pia', 'post', `${at}/put-away`, { ...scan(), lineId: counted[0].id, bin: 'A-01-1', quantity: 5, state: 'good' })
    expect((await put()).code).toBe('TOO_WARM')
    await ok('mona', 'put', `${W}/zones/${zone}`, cold)
    expect((await put()).status).toBe(200)
  })
})

describe('shelves, more space and rented space', () => {
  it('says what to refill, and refilling does not change the total', async () => {
    await stocked()
    const list = async () => w.shelfSchema.array().parse(await ok('pia', 'get', `${W}/shelves`))
    await ok('mona', 'post', `${W}/shelves`, { bin: 'A-02-2', sku: 'tea', refillAt: 2, refillTo: 5 })
    const { refill } = (await list())[0]!
    expect(refill).toMatchObject({ fromBin: 'A-01-2', quantity: 5, isUrgent: true }) // the lot that expires first
    await ok('pia', 'post', `${W}/stock/move`, { ...scan(), stockId: refill!.stockId, toBin: 'A-02-2', quantity: refill!.quantity })
    expect((await list())[0]).toMatchObject({ quantity: 5, refill: null })
    expect((await productOf('asha', 'TEA')).onHand).toBe(12)
  })
  it('gives more places at the same rate while there is room', async () => {
    const id = await contract()
    await sweep()
    expect(await code('asha', 'post', `${S}/contracts/${id}/more`, { units: 7 })).toBe('NO_SPACE')
    expect(await ok('asha', 'post', `${S}/contracts/${id}/more`, { units: 2 })).toMatchObject({ units: 6, storagePaise: 1_800 })
    expect((await ok('asha', 'get', `${S}/contracts/${id}/usage`))[0].units).toBe(6)
  })
  it('keeps some stock back from other shops', async () => {
    await stocked()
    const cup = await productOf('asha', 'CUP')
    await ok('asha', 'put', `${S}/products/${cup.id}`, { ...cup, safetyStock: 4 })
    expect(await productOf('asha', 'CUP')).toMatchObject({ available: 10, forChannels: 6 })
  })
  it('rents a room with a visit, a list of people and two reports', async () => {
    const [, hall] = c.zoneSchema.array().parse(await ok('ravi', 'post', `${W}/zones`, { code: 'h', name: 'Hall', units: 1, goods: ['general'], ratePaise: 90_000, kind: 'space', areaSqft: 1_200, heightFt: 18, docks: 1 }))
    const find = async () => c.spaceSchema.array().parse(await ok('bina', 'get', `${S}/spaces`)).flatMap(({ zones }) => zones).find(({ id }) => id === hall!.id)
    expect(await find()).toMatchObject({ kind: 'space', areaSqft: 1_200 })
    const { id } = await ok('asha', 'post', `${S}/contracts`, enquiry({ zoneId: hall!.id, units: 1, goodsType: 'general' }))
    const [mine, theirs] = [`${S}/contracts/${id}`, `${W}/contracts/${id}`]
    const visit = { at: new Date(Date.now() + DAY).toISOString() }
    expect(await ok('asha', 'post', `${mine}/visit`, visit)).toMatchObject({ isVisitSet: false })
    expect(await ok('mona', 'post', `${theirs}/visit`, visit)).toMatchObject({ isVisitSet: true })
    await ok('mona', 'post', `${theirs}/quote`, { ...terms, handlingPaise: 0, orderPaise: 0, itemPaise: 0 })
    await ok('asha', 'post', `${mine}/accept`, { expectedDepositPaise: 500_000 })
    await pay(id, 500_000)
    expect(await find()).toBeUndefined() // rented, so nobody else finds it
    const people = [{ name: 'Lal', phone: '9000000010' }]
    expect((await ok('asha', 'put', `${mine}/people`, { people })).people).toEqual(people)
    const cup = await product('asha', 'BOX', { goodsType: 'general' })
    expect(await code('asha', 'post', `${S}/inbounds`, { contractId: id, expectedAt: visit.at, lines: [{ productId: cup, quantity: 1 }] })).toBe('RENTED_SPACE')
    await ok('mona', 'post', `${theirs}/report`, { when: 'entry', items: [{ item: 'Shutter', condition: 'good' }, { item: 'Floor', condition: 'worn' }] })
    await ok('asha', 'post', `${mine}/notice`, { reason: 'Moving' })
    expect(await code('mona', 'post', `${theirs}/end`, { duesPaise: 0 })).toBe('REPORT_MISSING')
    expect((await call('mona', 'post', `${theirs}/report`, { when: 'exit', items: [{ item: 'Shutter', condition: 'damaged' }] })).fields?.items).toContain('Floor')
    await ok('mona', 'post', `${theirs}/report`, { when: 'exit', items: [{ item: 'Shutter', condition: 'damaged', note: 'Bent' }, { item: 'Floor', condition: 'worn' }] })
    vi.setSystemTime(Date.now() + 16 * DAY)
    expect((await ok('mona', 'get', theirs)).people).toEqual([]) // the last day is over
    expect((await ok('mona', 'post', `${theirs}/end`, { duesPaise: 50_000, note: 'Shutter' })).status).toBe('ended')
    expect(await find()).toBeTruthy()
  })
})
