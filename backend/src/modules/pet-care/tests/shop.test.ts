import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alertSchema, goingSchema, partnerItemSchema } from '@contracts/pet-care/features'
import { earningsSchema } from '@contracts/pet-care/partner'
import {
  adminProductSchema, ownedOfferSchema, productCardSchema, productPageSchema, productSchema, returnStatsSchema, safetyReportSchema, shopOrderSchema, shopQuoteSchema, shopTermsSchema,
  vetNoteSchema, type OwnedOffer, type ShopOrderDto,
} from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { hashToken } from '@/core/auth/tokens'
import { errorHandler } from '@/middleware/errorHandler'
import { addDays, plusMinutes, today } from '../days'
import { petCareRoutes } from '../pet-care.routes'
import { onShopPaid, settleShop, shopDue } from '../shop.orders'
import { allergyMatch, fitsPet, isFor, suggestSize, takeFrom, termsOf } from '../shop.rules'
import { keepTimeLimits } from '../time-limits'
import { lastBody, told } from './told'

/** The pet shop through the real routes, from the shared product to the payout, with the acceptance tests of the PRD. */

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: async () => undefined }))
const files = vi.hoisted(() => ({ saved: [] as string[] }))
vi.mock('../files', async (original) => ({
  ...(await original<object>()),
  savePaper: async (id: string, kind: string, file?: { originalname: string }) => {
    files.saved.push(kind)
    return { filePath: `pet-care/pets/${id}/${kind}/${'a'.repeat(32)}.pdf`, fileName: file?.originalname ?? '' }
  },
  sendPaper: (res: express.Response, _next: unknown, filePath: string) => void res.json({ success: true, data: filePath }),
}))

const app = express().use(express.json()).use(petCareRoutes).use(errorHandler)
const rows = (db as unknown as { rows: Record<string, Record<string, unknown>[]> }).rows
const table = (name: string) => rows[name] ?? []

type Method = 'get' | 'post' | 'put'
async function call(who: string, method: Method, at: string, body: object = {}, key: string = crypto.randomUUID()) {
  const answer = await request(app)[method](at).set('Authorization', `Bearer ${who}`).set('Idempotency-Key', key).send(method === 'get' ? undefined : body)
  return { status: answer.status, data: answer.body.data, code: answer.body.code as string, message: answer.body.message as string, fields: Object.keys(answer.body.fieldErrors ?? {}) }
}
const ok = async (...args: Parameters<typeof call>) => {
  const answer = await call(...args)
  expect([answer.status, answer.code, answer.fields]).toEqual([expect.toSatisfy((status: number) => status < 300), undefined, []])
  return answer.data
}

const photo = '/files/public/pet-care/pets/a.jpg'
const address = { label: 'Home', line: '7 Lake Road', landmark: 'Near the park', city: 'Indore', pincode: '452001', location: { latitude: 22.7196, longitude: 75.8577 } }
const food = {
  category: 'dry', name: 'Chicken and Rice', brand: 'Pawfull', species: ['dog'], ingredients: 'Poultry meal, rice, maize', allergens: [], variants: [{ name: '3 kg', netGrams: 3_000, barcode: '89012345' }],
}
const collar = {
  category: 'collar', name: 'City Collar', brand: 'Leash Co', species: ['dog'], sizeGuide: 'Measure around the neck.', material: 'Nylon',
  variants: [
    { name: 'Red, small', colour: 'Red', size: 'S', neckMm: { min: 250, max: 340 } }, { name: 'Red, medium', colour: 'Red', size: 'M', neckMm: { min: 350, max: 450 } },
    { name: 'Blue, medium', colour: 'Blue', size: 'M', neckMm: { min: 350, max: 450 } }, { name: 'Red, large', colour: 'Red', size: 'L', neckMm: { min: 460, max: 600 } },
  ],
}
const toy = { category: 'toy', name: 'Rope Ball', brand: 'Leash Co', species: ['dog', 'cat'], chewStrength: 'light', hasSmallParts: true, variants: [{ name: 'One size' }] }

let shopA: string, shopB: string, dog: string
const admin = (method: Method, at: string, body?: object) => call('admin', method, `/admin/shop${at}`, body)
const seller = (method: Method, at: string, body?: object) => call('meera', method, `/partner/providers/${shopA}/shop${at}`, body)
const rival = (method: Method, at: string, body?: object) => call('kiran', method, `/partner/providers/${shopB}/shop${at}`, body)

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  for (const name of Object.keys(rows)) rows[name] = []
  files.saved = []
  const expiresAt = plusMinutes(new Date(), 999_999)
  const ids: Record<string, string> = {}
  for (const [token, role] of [['asha', 'customer'], ['ravi', 'customer'], ['meera', 'partner'], ['kiran', 'partner']] as const) {
    const { id } = await db.account.create({ data: { phone: token, role, isActive: true, name: token } })
    ids[token] = id
    await db.accountSession.create({ data: { tokenHash: hashToken(token), accountId: id, expiresAt } })
  }
  const user = await db.adminUser.create({ data: { name: 'Admin', email: 'a@example.com', passwordHash: '', isActive: true, isAdmin: true } })
  await db.adminSession.create({ data: { tokenHash: hashToken('admin'), panel: 'admin', userId: user.id, expiresAt } })
  const shop = async (owner: string, name: string) =>
    (await db.petProvider.create({
      data: {
        ownerId: ids[owner]!, works: ['shop'], name, species: ['dog', 'cat'], state: 'MP', pincode: '452001', addressLine: '12 MG Road', city: 'Indore', latitude: 22.72, longitude: 75.86,
        commissionBps: 1_000, phone: '9000000001', ownerName: owner, approvalStatus: 'approved', isActive: true, isAccepting: true,
      },
    })).id
  shopA = await shop('meera', 'Happy Tails')
  shopB = await shop('kiran', 'Pet Corner')
  dog = (await call('asha', 'post', '/pets', { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful' })).data.id
  await ok('meera', 'put', `/partner/providers/${shopA}/shop/terms`, { deliveryPaise: 5_000, freeFromPaise: 0, deliveryDays: 3 })
})
afterEach(() => void vi.useRealTimers())

const add = async (product: object) => adminProductSchema.parse(await ok('admin', 'post', '/admin/shop/products', product))
const later = (days: number) => addDays(today(), days)
/** An offer with one batch. */
async function sell(by: typeof seller, variantId: string, pricePaise: number, stock: number, expiresOn: string | null = null, code = 'L1') {
  const { id } = ownedOfferSchema.parse((await by('put', '/offers', { variantId, pricePaise })).data)
  return ownedOfferSchema.parse((await by('post', `/offers/${id}/batches`, { code, expiresOn, stock })).data)
}
const stockOf = (offer: OwnedOffer) => table('petShopBatch').filter((one) => one.offerId === offer.id).map((one) => one.stock)
const basket = (offer: OwnedOffer, quantity = 1) => ({ petId: dog, items: [{ offerId: offer.id, quantity }] })
const order = (offer: OwnedOffer, expectedTotalPaise: number, quantity = 1, more: object = {}, key?: string) =>
  call('asha', 'post', '/shop/orders', { ...basket(offer, quantity), address, expectedTotalPaise, ...more }, key)
const see = async (id: string): Promise<ShopOrderDto> => shopOrderSchema.parse(await ok('asha', 'get', `/shop/orders/${id}`))
const pay = async (id: string, paise?: number) => {
  const isUsed = await db.$transaction(async (tx) => onShopPaid(tx, id, paise ?? (await shopDue(tx, id))))
  await settleShop(id)
  return isUsed
}
const placed = async (offer: OwnedOffer, total: number, quantity = 1, more?: object) => {
  const answer = await order(offer, total, quantity, more)
  expect([answer.status, answer.code]).toEqual([201, undefined])
  expect(await pay(answer.data.id)).toBe(true)
  return answer.data.id as string
}
const shipped = async (offer: OwnedOffer, total: number, quantity = 1, more?: object) => {
  const id = await placed(offer, total, quantity, more)
  expect((await seller('post', `/orders/${id}/pack`, { isChecked: true, isVetNoteChecked: true })).status).toBe(200)
  expect((await seller('post', `/orders/${id}/ship`, { carrier: 'Fast Post', trackingNumber: 'FP1' })).status).toBe(200)
  return id
}
const arrived = async (offer: OwnedOffer, total: number, quantity = 1, more?: object) => {
  const id = await shipped(offer, total, quantity, more)
  expect((await seller('post', `/orders/${id}/delivered`)).status).toBe(200)
  return id
}
const refunds = () => table('walletEntry').map((one) => one.amountPaise)
const money = async () => earningsSchema.parse(await ok('meera', 'get', `/partner/providers/${shopA}/earnings`))
const pass = (minutes: number) => vi.setSystemTime(plusMinutes(new Date(), minutes))
const DAY = 24 * 60
const allergic = (title: string, note = '') => ok('asha', 'post', `/pets/${dog}/health`, { kind: 'allergy', title, note })
const measure = (values: object) => ok('asha', 'put', `/pets/${dog}`, { name: 'Bruno', species: 'dog', size: 'large', temperament: 'playful', ...values })

describe('the rules of the shop', () => {
  it('knows an allergy by other words, and not by the words around it', () => {
    const match = (allergies: string, ingredients: string, allergens: string[] = []) => allergyMatch(allergies, { ingredients, allergens })
    expect(match('Chicken', 'Poultry meal, rice')).toEqual(['chicken'])
    expect(match('Eggs and milk', 'Whey powder, dried egg')).toEqual(['egg', 'dairy'])
    expect(match('Maize', '', ['corn'])).toEqual(['corn'])
    expect(match('Peas', 'Dried pea, potato')).toEqual(['pea'])
    expect(match('Salmon', 'Fish oil')).toEqual(['fish'])
    expect(match('Skin reaction', 'Lamb meal, minerals', ['lamb'])).toEqual([])
    expect(match('Wheat', 'Corn gluten, rice')).toEqual([])
    expect([...termsOf('Chicken-free, lamb')]).toEqual(['lamb'])
  })
  it('suggests the tightest size that holds the pet', () => {
    const none = { neckMm: null, lengthCm: null, petGrams: null, isThere: true }
    const sizes = [{ ...none, id: 'wide', neckMm: { min: 200, max: 600 } }, { ...none, id: 'm', neckMm: { min: 350, max: 450 } }]
    const pet = { name: 'Bruno', neckMm: 400, lengthCm: null, weightGrams: null }
    expect(suggestSize('collar', sizes, pet).suggestion?.variantId).toBe('m')
    expect(suggestSize('collar', sizes, { ...pet, neckMm: null })).toEqual({ suggestion: null, missing: 'neck' })
    expect(suggestSize('collar', sizes, { ...pet, neckMm: 900 })).toEqual({ suggestion: null, missing: null })
    // A collar also has a weight limit.
    expect(fitsPet({ ...none, neckMm: { min: 350, max: 450 }, petGrams: { min: 1, max: 9_000 } }, { ...pet, weightGrams: 20_000 })).toBe(false)
  })
  it('shows a pet what is for its age and size', () => {
    const pet = { name: 'B', species: 'dog', size: 'small', birthDate: '2018-01-01', allergies: '', neckMm: null, lengthCm: null, weightGrams: null }
    const product = { species: ['dog'], sizes: [] as string[], stages: ['adult'] }
    expect(isFor(product, pet, '2026-05-01')).toBe(true)
    expect(isFor({ ...product, stages: ['young'] }, pet, '2026-05-01')).toBe(false)
    expect(isFor({ ...product, sizes: ['large'] }, pet, '2026-05-01')).toBe(false)
  })
  it('takes pieces from more than one batch, or none', () => {
    expect(takeFrom([{ stock: 2 }, { stock: 5 }], 4)?.map(({ quantity }) => quantity)).toEqual([2, 2])
    expect(takeFrom([{ stock: 2 }], 3)).toBeNull()
  })
})

describe('the shared product', () => {
  it('is public only after our team approved it', async () => {
    const product = productSchema.parse((await seller('post', '/products', food)).data)
    expect(product.status).toBe('pending')
    await sell(seller, product.variants[0]!.id, 90_000, 5, later(200))
    const find = async () => productCardSchema.array().parse(await ok('asha', 'get', `/shop/products?petId=${dog}`))
    expect(await find()).toEqual([])
    expect((await call('asha', 'get', `/shop/products/${product.id}?petId=${dog}`)).status).toBe(404)
    expect((await rival('put', '/offers', { variantId: product.variants[0]!.id, pricePaise: 1_000 })).status).toBe(404)
    expect((await rival('get', '/catalogue')).data).toEqual([])
    expect((await seller('get', '/catalogue')).data).toHaveLength(1)
    const [waiting] = adminProductSchema.array().parse((await admin('get', '/products?status=pending')).data)
    expect(waiting).toMatchObject({ id: product.id, suggestedBy: 'Happy Tails', offers: 1 })
    expect((await admin('post', `/products/${product.id}/decision`, { decision: 'approve' })).data.status).toBe('approved')
    expect((await admin('post', `/products/${product.id}/decision`, { decision: 'approve' })).code).toBe('CHANGED')
    expect(await find()).toMatchObject([{ id: product.id, fromPaise: 90_000, perKgPaise: 30_000, sellers: 1 }])
    expect((await admin('post', `/products/${product.id}/decision`, { decision: 'reject', reason: 'Wrong label' })).data.rejectionReason).toBe('Wrong label')
    expect(await find()).toEqual([])
  })

  it('has each barcode once, and a refused one can be sent again', async () => {
    await add(food)
    const again = await seller('post', '/products', { ...food, name: 'A copy' })
    expect([again.status, again.code]).toEqual([409, 'BARCODE_EXISTS'])
    expect(again.message).toContain('Pawfull Chicken and Rice')
    await admin('post', `/products/${table('petProduct')[0]!.id as string}/decision`, { decision: 'reject', reason: 'Wrong brand' })
    expect((await seller('post', '/products', food)).status).toBe(201)
    const two = { ...food, variants: [{ name: '1 kg', netGrams: 1_000, barcode: '89012346' }, { name: '2 kg', netGrams: 2_000, barcode: '89012346' }] }
    expect((await seller('post', '/products', two)).fields).toEqual(['variants'])
  })

  it('needs a size guide for collars and beds, and ingredients for food', async () => {
    expect((await seller('post', '/products', { ...collar, sizeGuide: '' })).fields).toEqual(['sizeGuide'])
    expect((await seller('post', '/products', { ...toy, category: 'bed' })).fields).toEqual(['sizeGuide'])
    expect((await seller('post', '/products', { ...food, ingredients: '' })).fields).toEqual(['ingredients'])
    expect((await seller('post', '/products', { ...food, category: 'medicine' })).fields).toEqual(['category'])
  })

  it('keeps its sellers when our team changes it', async () => {
    const product = await add(collar)
    const offer = await sell(seller, product.variants[1]!.id, 40_000, 3)
    const kept = { ...collar, name: 'New name', variants: product.variants.slice(1) }
    const changed = adminProductSchema.parse((await admin('put', `/products/${product.id}`, kept)).data)
    expect([changed.name, changed.variants.map(({ id }) => id), changed.offers]).toEqual(['New name', product.variants.slice(1).map(({ id }) => id), 1])
    expect((await admin('put', `/products/${product.id}`, { ...collar, variants: product.variants.slice(2) })).code).toBe('VARIANT_SOLD')
    expect((await admin('put', `/products/${product.id}`, { ...food, variants: [{ ...food.variants[0], id: offer.variant.id }, ...product.variants.slice(2).map((v) => ({ ...v, netGrams: 5 }))] })).code).toBe('KIND_FIXED')
    expect((await call('meera', 'get', '/admin/shop/products')).status).toBe(401)
  })
})

describe('finding a product', () => {
  it('shows everything to someone who has no pet yet, without words about a pet', async () => {
    const product = await add(food)
    await sell(seller, product.variants[0]!.id, 90_000, 5, later(300))
    expect(productCardSchema.array().parse(await ok('ravi', 'get', '/shop/products'))).toMatchObject([{ id: product.id, warnings: [] }])
    const page = productPageSchema.parse(await ok('ravi', 'get', `/shop/products/${product.id}`))
    expect(page).toMatchObject({ warnings: [], suggestion: null, missing: null, vetNote: null })
    expect(page.offers[0]!.offers).toHaveLength(1)
    expect((await call('ravi', 'get', '/shop/vet-notes')).status).toBe(422)
    expect((await call('ravi', 'get', `/shop/products?petId=${dog}`)).status).toBe(404)
  })

  it('warns about a chicken allergy before anything is ordered', async () => {
    const product = await add(food)
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 5, later(300))
    await allergic('Food', 'Itchy after chicken')
    const page = productPageSchema.parse(await ok('asha', 'get', `/shop/products/${product.id}?petId=${dog}`))
    expect(page.warnings).toMatchObject([{ kind: 'allergy', text: expect.stringContaining('chicken') as string }])
    expect(shopQuoteSchema.parse(await ok('asha', 'post', '/shop/quote', basket(offer))).lines[0]!.warnings[0]!.kind).toBe('allergy')
    expect(productCardSchema.array().parse(await ok('asha', 'get', `/shop/products?petId=${dog}`))[0]!.warnings[0]!.kind).toBe('allergy')
    expect((await order(offer, 95_000)).code).toBe('ALLERGY')
    expect(stockOf(offer)).toEqual([5])
    expect((await order(offer, 95_000, 1, { isWarningRead: true })).status).toBe(201)
  })

  it('lists all sellers on one page by their total price', async () => {
    const product = await add(food)
    const a = await sell(seller, product.variants[0]!.id, 90_000, 5, later(300))
    const b = await sell(rival, product.variants[0]!.id, 92_000, 50, later(60))
    const page = productPageSchema.parse(await ok('asha', 'get', `/shop/products/${product.id}?petId=${dog}`))
    expect(page.offers[0]!.offers.map(({ id, totalPaise, deliveryPaise, perKgPaise, available }) => [id, totalPaise, deliveryPaise, perKgPaise, available])).toEqual([
      [b.id, 92_000, 0, 30_667, 10], [a.id, 95_000, 5_000, 30_000, 5],
    ])
    // Only the one that ends in 60 days shows its date.
    expect(page.offers[0]!.offers.map(({ expiresOn }) => expiresOn! < page.soonBefore)).toEqual([true, false])
    await ok('kiran', 'put', `/partner/providers/${shopB}/accepting`, { isAccepting: false })
    expect(productPageSchema.parse(await ok('asha', 'get', `/shop/products/${product.id}?petId=${dog}`)).offers[0]!.offers).toHaveLength(1)
  })

  it('hides food that ends too soon and sends the pack that ends first', async () => {
    const product = await add(food)
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 5, later(29))
    expect(offer).toMatchObject({ available: 0, batches: [{ isExpiring: true }] })
    expect(await ok('asha', 'get', `/shop/products?petId=${dog}`)).toEqual([])
    expect((await seller('post', `/offers/${offer.id}/batches`, { code: 'L2', stock: 3 })).fields).toEqual(['expiresOn'])
    expect((await seller('post', `/offers/${offer.id}/batches`, { code: 'l1', stock: 3, expiresOn: later(99) })).fields).toEqual(['code'])
    await seller('post', `/offers/${offer.id}/batches`, { code: 'L2', stock: 3, expiresOn: later(300) })
    await seller('post', `/offers/${offer.id}/batches`, { code: 'L3', stock: 2, expiresOn: later(30) })
    const id = (await order(offer, 275_000, 3)).data.id
    expect((await see(id)).lines[0]!.batches.map(({ code, quantity }) => [code, quantity])).toEqual([['L3', 2], ['L2', 1]])
    expect(stockOf(offer)).toEqual([5, 2, 0])
  })

  it('suggests a size by the latest neck of the profile', async () => {
    const product = await add(collar)
    for (const { id } of product.variants) await sell(seller, id, 40_000, 3)
    const page = async () => productPageSchema.parse(await ok('asha', 'get', `/shop/products/${product.id}?petId=${dog}`))
    expect(await page()).toMatchObject({ suggestion: null, missing: 'neck' })
    await measure({ neckMm: 300 })
    expect((await page()).suggestion).toEqual({ variantId: product.variants[0]!.id, why: 'The neck of Bruno is 30 cm. This size is for 25 to 34 cm.' })
    await measure({ neckMm: 400 })
    expect((await page()).suggestion!.variantId).toBe(product.variants[1]!.id)
    await measure({ neckMm: 900 })
    expect((await page()).warnings.map(({ kind }) => kind)).toEqual(['size'])
  })

  it('shows a choking warning for a small pet only', async () => {
    const product = await add(toy)
    await sell(seller, product.variants[0]!.id, 20_000, 3)
    const kinds = async () => productPageSchema.parse(await ok('asha', 'get', `/shop/products/${product.id}?petId=${dog}`)).warnings.map(({ kind }) => kind)
    expect(await kinds()).toEqual([])
    await measure({ size: 'small' })
    expect(await kinds()).toEqual(['choking'])
  })
})

describe('buying', () => {
  it('lowers only the variant that was sold', async () => {
    const product = await add(collar)
    const [, red, blue] = await Promise.all(product.variants.map(({ id }) => sell(seller, id, 40_000, 3)))
    const id = (await order(red!, 85_000, 2)).data.id
    expect([stockOf(red!), stockOf(blue!)]).toEqual([[1], [3]])
    expect((await call('asha', 'post', `/shop/orders/${id}/cancel`, {})).data.status).toBe('cancelled')
    expect(stockOf(red!)).toEqual([3])
  })

  it('sells the last piece once, and names another seller to the other buyer', async () => {
    const { variants } = await add(toy)
    const last = await sell(seller, variants[0]!.id, 20_000, 1)
    const other = await sell(rival, variants[0]!.id, 21_000, 4)
    const answers = await Promise.all([order(last, 25_000), order(last, 25_000)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect(answers.find(({ status }) => status === 409)!.code).toBe('NOT_ENOUGH')
    expect([stockOf(last), table('petShopOrder').length]).toEqual([[0], 1])
    const quote = shopQuoteSchema.parse(await ok('asha', 'post', '/shop/quote', basket(last)))
    expect(quote).toMatchObject({ canOrder: false, seller: { id: shopA }, lines: [{ available: 0, other: { id: other.id, totalPaise: 21_000 } }] })
  })

  it('has one seller, the right price, and is made once', async () => {
    const { variants } = await add(toy)
    const [a, b] = [await sell(seller, variants[0]!.id, 20_000, 5), await sell(rival, variants[0]!.id, 21_000, 5)]
    expect((await call('asha', 'post', '/shop/quote', { petId: dog, items: [{ offerId: a.id, quantity: 1 }, { offerId: b.id, quantity: 1 }] })).fields).toEqual(['items'])
    expect((await order(a, 20_000)).code).toBe('PRICE_CHANGED')
    expect((await call('ravi', 'post', '/shop/orders', { ...basket(a), address, expectedTotalPaise: 25_000 })).status).toBe(404)
    const twice = [await order(a, 25_000, 1, {}, 'the-same-key'), await order(a, 25_000, 1, {}, 'the-same-key')]
    expect(twice[0]!.data.id).toBe(twice[1]!.data.id)
    expect(stockOf(a)).toEqual([4])
    await seller('put', '/terms', { deliveryPaise: 5_000, freeFromPaise: 40_000, deliveryDays: 3 })
    expect(shopQuoteSchema.parse(await ok('asha', 'post', '/shop/quote', basket(a, 2)))).toMatchObject({ itemsPaise: 40_000, deliveryPaise: 0, totalPaise: 40_000 })
  })

  it('does not sell a prescription diet without a valid note', async () => {
    const product = await add({ ...food, category: 'prescription', name: 'Kidney Care' })
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 5, later(300))
    expect((await order(offer, 95_000)).code).toBe('VET_NOTE_NEEDED')
    const send = (validUntil: string, who = 'asha') =>
      request(app).post('/shop/vet-notes').set('Authorization', `Bearer ${who}`).field('petId', dog).field('vetName', 'Dr. Rao').field('validUntil', validUntil)
        .attach('file', Buffer.from('%PDF-1.4'), { filename: 'note.pdf', contentType: 'application/pdf' })
    expect((await send(later(-1))).status).toBe(422)
    expect((await send(later(5), 'ravi')).status).toBe(404)
    const note = vetNoteSchema.parse((await send(later(5))).body.data)
    expect(await ok('asha', 'get', `/shop/vet-notes?petId=${dog}`)).toHaveLength(1)
    expect((await order(offer, 95_000, 1, { vetNoteId: crypto.randomUUID() })).code).toBe('VET_NOTE_NEEDED')
    const id = await placed(offer, 95_000, 1, { vetNoteId: note.id })
    // The seller reads the note, and only then packs.
    expect((await seller('post', `/orders/${id}/pack`, { isChecked: true })).fields).toEqual(['isVetNoteChecked'])
    expect((await seller('get', `/orders/${id}/vet-note`)).data).toContain(`/${dog}/vet_note/`)
    expect(table('auditLog').at(-1)).toMatchObject({ action: 'pet-care.vet-note.read', entityId: note.id })
    expect((await rival('get', `/orders/${id}/vet-note`)).status).toBe(404)
    expect((await admin('get', `/orders/${id}/vet-note`)).status).toBe(200)
    expect((await seller('post', `/orders/${id}/pack`, { isChecked: true, isVetNoteChecked: true })).data.status).toBe('packed')
    await seller('post', `/orders/${id}/cancel`, { reason: 'It broke' })
    expect((await seller('get', `/orders/${id}/vet-note`)).status).toBe(404)
    // The note ends.
    pass(6 * DAY)
    expect((await order(offer, 95_000, 1, { vetNoteId: note.id })).code).toBe('VET_NOTE_NEEDED')
  })

  it('gives the stock back when nobody pays, and late money to the balance', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 2)
    const { id } = (await order(offer, 25_000)).data
    expect(await see(id)).toMatchObject({ status: 'awaiting_payment', duePaise: 25_000, canPayOnline: true })
    expect(await pay(id, 24_999)).toBe(false)
    expect((await seller('get', `/orders/${id}`)).status).toBe(404)
    pass(9)
    await keepTimeLimits()
    expect((await see(id)).status).toBe('awaiting_payment')
    pass(2)
    await keepTimeLimits()
    expect(await see(id)).toMatchObject({ status: 'cancelled', cancelReason: 'It was not paid in time.', refundPaise: 0, duePaise: 0, paymentStatus: 'not_needed' })
    expect(stockOf(offer)).toEqual([2])
    expect(await pay(id, 25_000)).toBe(false)
    expect((await call('asha', 'get', `/shop/orders/${id}`)).data.status).toBe('cancelled')
  })
})

describe('from the seller to the owner', () => {
  it('goes the whole way to the payout', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 5)
    const id = await placed(offer, 45_000, 2)
    // The address and the phone come with packing.
    const before = shopOrderSchema.parse((await seller('get', `/orders/${id}`)).data)
    expect([before.customer.phone, before.address.city, before.address.landmark]).toEqual(['', 'Indore', ''])
    expect(JSON.stringify(before)).not.toContain('Lake Road')
    expect(partnerItemSchema.array().parse(await ok('meera', 'get', `/partner/providers/${shopA}/work`))).toMatchObject([{ id, needsAnswer: true, title: 'Rope Ball' }])
    expect((await seller('post', `/orders/${id}/pack`, { isChecked: false })).fields).toEqual(['isChecked'])
    expect((await seller('post', `/orders/${id}/ship`, { carrier: 'Fast Post' })).code).toBe('INVALID_TRANSITION')
    const packed = shopOrderSchema.parse((await seller('post', `/orders/${id}/pack`, { isChecked: true })).data)
    expect([packed.customer.phone, packed.address.line]).toEqual(['asha', '7 Lake Road'])
    await seller('post', `/orders/${id}/ship`, { carrier: 'Fast Post', trackingNumber: 'FP1' })
    expect((await call('asha', 'post', `/shop/orders/${id}/cancel`, {})).status).toBe(409)
    expect((await call('asha', 'post', `/shop/orders/${id}/safety`, { lineId: packed.lines[0]!.id, kind: 'broke', note: 'Broke' })).code).toBe('NOT_DELIVERED')
    await seller('post', `/orders/${id}/delivered`)
    expect(await see(id)).toMatchObject({ status: 'delivered', carrier: 'Fast Post', returnUntil: later(7), returnableLineIds: [packed.lines[0]!.id] })
    const rated = await call('asha', 'post', `/shop/orders/${id}/review`, { rating: 4, comment: 'Good', fit: 'right' })
    expect([rated.status, shopOrderSchema.parse(rated.data).review]).toEqual([201, { rating: 4, comment: 'Good', fit: 'right' }])
    expect((await call('asha', 'post', `/shop/orders/${id}/review`, { rating: 1 })).code).toBe('ALREADY_RATED')
    expect((await money()).soldPaise).toBe(0)
    pass(7 * DAY)
    await keepTimeLimits()
    expect((await see(id)).status).toBe('delivered')
    pass(DAY)
    await keepTimeLimits()
    expect((await see(id)).status).toBe('completed')
    expect(await money()).toMatchObject({ soldPaise: 45_000, commissionPaise: 4_500, duePaise: 40_500 })
    expect(goingSchema.array().parse(await ok('asha', 'get', '/going'))).toMatchObject([{ id, tone: 'done', isCurrent: false, ask: '' }])
  })

  it('gives everything back when it is cancelled, rejected, not packed or not sent', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 9)
    const [own, no, late, slow, desk] = [await placed(offer, 25_000), await placed(offer, 25_000), await placed(offer, 25_000), await placed(offer, 25_000), await placed(offer, 25_000)]
    for (const id of [own, slow]) await seller('post', `/orders/${id}/pack`, { isChecked: true })
    expect((await call('ravi', 'post', `/shop/orders/${own}/cancel`, {})).status).toBe(404)
    expect((await call('asha', 'post', `/shop/orders/${own}/cancel`, { reason: 'Changed my mind' })).data).toMatchObject({ status: 'cancelled', refundPaise: 25_000 })
    expect((await seller('post', `/orders/${no}/reject`, { reason: '' })).status).toBe(422)
    expect((await rival('post', `/orders/${no}/reject`, { reason: 'Sold out' })).status).toBe(404)
    expect((await seller('post', `/orders/${no}/reject`, { reason: 'Sold out' })).data).toMatchObject({ status: 'rejected', refundPaise: 25_000 })
    expect((await admin('post', `/orders/${desk}/cancel`, { note: 'Asked by phone' })).data).toMatchObject({ status: 'cancelled', refundPaise: 25_000 })
    pass(DAY)
    await keepTimeLimits()
    expect(await see(late)).toMatchObject({ status: 'rejected', cancelReason: 'The seller did not pack it in time.' })
    expect((await see(slow)).status).toBe('packed')
    pass(6 * DAY)
    await keepTimeLimits()
    expect((await see(slow)).status).toBe('cancelled')
    expect([refunds(), stockOf(offer)]).toEqual([[25_000, 25_000, 25_000, 25_000, 25_000], [9]])
    expect((await money()).soldPaise).toBe(0)
  })

  it('goes back in full when it could not be delivered', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 1)
    const id = await shipped(offer, 25_000)
    pass(15 * DAY)
    expect(alertSchema.array().parse((await call('admin', 'get', '/admin/summary')).data.alerts).filter(({ value }) => value)).toMatchObject([{ title: 'Late deliveries', value: 1 }])
    expect((await admin('post', `/orders/${id}/cancel`, { note: 'Lost on the way' })).fields).toEqual(['isBack'])
    expect((await admin('post', `/orders/${id}/cancel`, { note: 'Lost on the way', isBack: false })).data).toMatchObject({ status: 'returned', refundPaise: 25_000 })
    // It is lost, so nobody can buy it again.
    expect([refunds(), stockOf(offer), (await money()).soldPaise]).toEqual([[25_000], [0], 0])
    expect((await admin('post', `/orders/${id}/cancel`, { note: 'Once more' })).status).toBe(409)
  })
  it('is for sale again when the parcel is back at the seller, as our team or the seller says', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 2)
    const [desk, own] = [await shipped(offer, 25_000), await shipped(offer, 25_000)]
    expect((await admin('post', `/orders/${desk}/cancel`, { note: 'Nobody at home', isBack: true })).data.status).toBe('returned')
    expect(stockOf(offer)).toEqual([1])
    expect((await rival('post', `/orders/${own}/came-back`, { reason: 'Nobody at home' })).status).toBe(404)
    expect((await seller('post', `/orders/${own}/came-back`, { reason: '' })).status).toBe(422)
    expect((await seller('post', `/orders/${own}/came-back`, { reason: 'Nobody at home' })).data).toMatchObject({ status: 'returned', refundPaise: 25_000, cancelReason: 'Nobody at home' })
    expect((await seller('post', `/orders/${own}/came-back`, { reason: 'Nobody at home' })).status).toBe(409)
    expect([refunds(), stockOf(offer), (await money()).soldPaise]).toEqual([[25_000, 25_000], [2], 0])
    // One that was delivered, or that the owner sends back, is not ended this way.
    const there = await arrived(offer, 25_000)
    expect((await seller('post', `/orders/${there}/came-back`, { reason: 'Nobody at home' })).status).toBe(409)
    await call('asha', 'post', `/shop/orders/${there}/return`, { kind: 'return', lineId: (await see(there)).lines[0]!.id, quantity: 1, reason: 'not_needed', isUnused: true })
    expect((await seller('post', `/orders/${there}/came-back`, { reason: 'Nobody at home' })).code).toBe('INVALID_TRANSITION')
  })
  it('locks the balance before the order when money can go back, as a payment does', async () => {
    const { variants } = await add(toy)
    const id = await placed(await sell(seller, variants[0]!.id, 20_000, 2), 25_000)
    const locks = vi.spyOn(db, '$queryRaw')
    await call('asha', 'post', `/shop/orders/${id}/cancel`, { reason: 'Changed my mind' })
    const tables = locks.mock.calls.map(([sql]) => /FROM (\w+)/.exec((sql as TemplateStringsArray).join(''))![1])
    locks.mockRestore()
    expect(tables.slice(0, 2)).toEqual(['accounts', 'pet_shop_orders'])
  })
  it('only writes it down when a paid order cannot be placed at once', async () => {
    const { variants } = await add(toy)
    const { data } = await order(await sell(seller, variants[0]!.id, 20_000, 2), 25_000)
    const log = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
    await db.$transaction(async (tx) => onShopPaid(tx, data.id, 25_000))
    const read = vi.spyOn(db.petShopOrder, 'findUnique').mockRejectedValueOnce(new Error('No connection'))
    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1), 2_000)
    read.mockRestore()
    log.mockRestore()
    // The job for time limits does it later.
    await keepTimeLimits()
    expect((await see(data.id)).status).toBe('placed')
  })
})

describe('returns', () => {
  const ask = async (id: string, change: object = {}, who = 'asha') =>
    call(who, 'post', `/shop/orders/${id}/return`, { kind: 'return', lineId: (await see(id)).lines[0]!.id, quantity: 1, reason: 'not_needed', isUnused: true, ...change })
  const reply = (id: string, action: string, more: object = {}) => seller('post', `/orders/${id}/answer-return`, { action, ...more })

  it('takes only sealed food back, once, in time, and never sells it again', async () => {
    const product = await add(food)
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 5, later(300))
    const id = await arrived(offer, 185_000, 2)
    expect((await ask(id, { isUnused: false })).fields).toEqual(['isUnused'])
    expect((await ask(id, { reason: 'damaged', isUnused: false })).fields).toEqual(['photos'])
    expect((await ask(id, { quantity: 3 })).fields).toEqual(['quantity'])
    expect((await ask(id, { kind: 'exchange', reason: 'wrong_size', offerId: offer.id })).fields).toEqual(['kind'])
    expect((await call('ravi', 'post', `/shop/orders/${id}/return`, { kind: 'return', lineId: crypto.randomUUID(), quantity: 1, reason: 'damaged', isUnused: true })).status).toBe(404)
    // Two taps at the same moment make one return.
    expect((await Promise.all([ask(id), ask(id)])).map(({ status }) => status).sort()).toEqual([200, 409])
    expect(await see(id)).toMatchObject({ status: 'return_requested', returnableLineIds: [], return: { status: 'requested', refundPaise: 90_000 } })
    expect((await reply(id, 'received')).code).toBe('INVALID_TRANSITION')
    await reply(id, 'approve')
    expect((await reply(id, 'received')).data).toMatchObject({ status: 'returned', refundPaise: 90_000, return: { status: 'received' } })
    expect([refunds(), stockOf(offer)]).toEqual([[90_000], [3]])
    // The seller keeps one bag and the delivery.
    expect(await money()).toMatchObject({ soldPaise: 95_000, commissionPaise: 9_500, duePaise: 85_500 })
    const old = await arrived(offer, 95_000)
    pass(8 * DAY)
    expect((await ask(old)).code).toBe('RETURN_CLOSED')
  })

  it('gives the delivery back for a damaged thing, and never takes a used toy', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 5)
    const id = await arrived(offer, 25_000)
    expect((await ask(id, { isUnused: false, reason: 'pet_refuses' })).fields).toEqual(['isUnused'])
    expect((await ask(id, { isUnused: false, reason: 'damaged', photos: [photo] })).data.return.refundPaise).toBe(25_000)
    await reply(id, 'approve')
    await reply(id, 'received')
    expect([refunds(), stockOf(offer), (await money()).soldPaise]).toEqual([[25_000], [4], 0])
  })

  it('is refused with a reason', async () => {
    const { variants } = await add(toy)
    const id = await arrived(await sell(seller, variants[0]!.id, 20_000, 5), 25_000)
    await ask(id)
    expect((await reply(id, 'reject')).fields).toEqual(['answer'])
    await reply(id, 'approve')
    expect((await reply(id, 'reject', { answer: 'It was chewed' })).data).toMatchObject({ status: 'completed', refundPaise: 0, return: { status: 'rejected', answer: 'It was chewed' } })
    expect([refunds(), (await money()).soldPaise]).toEqual([[], 25_000])
    expect((await ask(id)).code).toBe('RETURNED_BEFORE')
  })

  it('goes on without a silent seller', async () => {
    const { variants } = await add(toy)
    const id = await arrived(await sell(seller, variants[0]!.id, 20_000, 5), 25_000)
    await ask(id)
    pass(3 * DAY - 1)
    await keepTimeLimits()
    expect((await see(id)).return!.status).toBe('requested')
    pass(1)
    await keepTimeLimits()
    expect(await see(id)).toMatchObject({ status: 'return_requested', return: { status: 'approved' } })
    pass(14 * DAY)
    await keepTimeLimits()
    expect(await see(id)).toMatchObject({ status: 'completed', refundPaise: 20_000, return: { status: 'timed_out' } })
    await keepTimeLimits()
    expect([refunds(), (await money()).soldPaise]).toEqual([[20_000], 5_000])
  })

  describe('an exchange', () => {
    let offers: OwnedOffer[]
    beforeEach(async () => {
      const product = await add(collar)
      offers = [await sell(seller, product.variants[0]!.id, 40_000, 3), await sell(seller, product.variants[1]!.id, 38_000, 1), await sell(seller, product.variants[3]!.id, 50_000, 3)]
    })
    const swap = { kind: 'exchange', reason: 'wrong_size' }

    it('sends the other size once and gives back the difference', async () => {
      const id = await arrived(offers[0]!, 45_000)
      expect((await ask(id, swap)).fields).toEqual(['offerId'])
      expect((await ask(id, { ...swap, offerId: offers[2]!.id })).fields).toEqual(['offerId'])
      expect((await ask(id, { ...swap, reason: 'not_needed', offerId: offers[1]!.id })).fields).toEqual(['kind'])
      expect((await ask(id, { ...swap, offerId: offers[1]!.id })).data.return).toMatchObject({ wanted: 'Red, medium', refundPaise: 2_000 })
      expect(stockOf(offers[1]!)).toEqual([1])
      await reply(id, 'approve')
      expect(stockOf(offers[1]!)).toEqual([0])
      expect((await reply(id, 'received')).fields).toEqual(['carrier'])
      expect((await reply(id, 'received', { carrier: 'Fast Post', trackingNumber: 'FP2' })).data).toMatchObject({
        status: 'completed', refundPaise: 2_000, return: { status: 'received', carrier: 'Fast Post', trackingNumber: 'FP2' },
      })
      expect([stockOf(offers[0]!), stockOf(offers[1]!), refunds()]).toEqual([[3], [0], [2_000]])
      expect((await ask(id)).code).toBe('RETURNED_BEFORE')
      await call('asha', 'post', `/shop/orders/${id}/review`, { rating: 3, fit: 'small' })
      expect(returnStatsSchema.parse((await seller('get', '/returns')).data)).toEqual([
        { product: 'City Collar', variant: 'Red, small', sold: 1, returned: 1, reasons: { wrong_size: 1 }, tooSmall: 1, tooLarge: 0 },
      ])
    })

    it('puts the kept size back when it is refused, and pays when the size is gone', async () => {
      const [first, second] = [await arrived(offers[0]!, 45_000), await arrived(offers[0]!, 45_000)]
      for (const id of [first, second]) await ask(id, { ...swap, offerId: offers[1]!.id })
      await reply(first, 'approve')
      expect((await reply(second, 'approve')).code).toBe('NOT_ENOUGH')
      pass(3 * DAY)
      await keepTimeLimits()
      expect((await see(second)).return).toMatchObject({ kind: 'return', status: 'approved', refundPaise: 40_000 })
      expect((await reply(first, 'reject', { answer: 'It never came' })).data.status).toBe('completed')
      expect([stockOf(offers[1]!), refunds()]).toEqual([[1], []])
    })
  })
})

describe('safety', () => {
  it('finds the others of a batch and stops it at every seller', async () => {
    const product = await add(food)
    const variantId = product.variants[0]!.id
    const mine = await sell(seller, variantId, 90_000, 9, later(300), 'B7')
    const other = await sell(rival, variantId, 90_000, 9, later(300), 'b7')
    const [ill, waiting] = [await arrived(mine, 95_000), await placed(mine, 95_000)]
    const sent = await call('asha', 'post', `/shop/orders/${ill}/safety`, { lineId: (await see(ill)).lines[0]!.id, kind: 'ill', note: 'Vomits since the morning' })
    expect(sent.status).toBe(201)
    expect(table('petSafetyReport')[0]!.note).not.toContain('Vomits')
    const list = async () => safetyReportSchema.array().parse((await admin('get', '/safety')).data)
    const [report] = await list()
    expect(report).toMatchObject({ note: 'Vomits since the morning', status: 'open', batches: [{ code: 'B7', isStopped: false, others: 1, reports: 0 }] })
    expect((await admin('post', `/batches/${report!.batches[0]!.id}/stop`, { isStopped: true, reason: 'Pets became ill' })).data).toEqual({ id: report!.batches[0]!.id, isStopped: true })
    expect(await ok('asha', 'get', `/shop/products?petId=${dog}`)).toEqual([])
    const [own, theirs] = await Promise.all([seller('get', '/offers'), rival('get', '/offers')])
    expect([own, theirs].map(({ data }) => ownedOfferSchema.array().parse(data)[0]!.batches[0]!.isStopped)).toEqual([true, true])
    expect((await see(waiting)).lines[0]!.isStopped).toBe(true)
    expect((await seller('post', `/orders/${waiting}/pack`, { isChecked: true })).code).toBe('BATCH_STOPPED')
    // The same code cannot come back under a new row or another date.
    expect((await seller('put', `/batches/${mine.batches[0]!.id}`, { code: 'NEW', stock: 5, seenStock: 7, expiresOn: later(300) })).code).toBe('BATCH_STOPPED')
    expect((await seller('put', `/batches/${other.batches[0]!.id}`, { code: 'B7', stock: 5, seenStock: 9, expiresOn: later(300) })).status).toBe(404)
    expect((await admin('post', `/safety/${report!.id}/close`, { resolution: 'The batch was stopped.' })).data.status).toBe('closed')
    expect((await admin('post', `/safety/${report!.id}/close`, { resolution: 'Again' })).code).toBe('CLOSED')
    expect((await call('asha', 'get', '/admin/shop/safety')).status).toBe(401)
  })

  it('keeps the number and date of a batch that was sold', async () => {
    const product = await add(food)
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 9, later(300))
    const change = (body: object) => seller('put', `/batches/${offer.batches[0]!.id}`, { code: 'L1', stock: 4, seenStock: 9, expiresOn: later(300), ...body })
    expect((await change({ code: 'L9' })).data.batches[0]).toMatchObject({ code: 'L9', stock: 4 })
    await order(offer, 95_000)
    expect((await change({ code: 'L10', seenStock: 3 })).code).toBe('BATCH_SOLD')
    expect((await change({ code: 'L9', stock: 7, seenStock: 3 })).data.available).toBe(7)
  })
  it('never puts pieces back on sale that were sold while the seller was typing', async () => {
    const { variants } = await add(toy)
    const offer = await sell(seller, variants[0]!.id, 20_000, 10)
    const change = (body: object) => seller('put', `/batches/${offer.batches[0]!.id}`, { code: 'L1', stock: 15, seenStock: 10, ...body })
    await placed(offer, 85_000, 4)
    const late = await change({})
    expect([late.status, late.code, stockOf(offer)]).toEqual([409, 'STOCK_CHANGED', [6]])
    expect(late.message).toContain('from 10 to 6')
    expect((await seller('put', `/batches/${offer.batches[0]!.id}`, { code: 'L1', stock: 15 })).status).toBe(422)
    // Without a new number the stock stays as it is.
    expect((await change({ stock: 10 })).data.batches[0].stock).toBe(6)
    expect((await change({ stock: 11, seenStock: 6 })).data.batches[0].stock).toBe(11)
  })
})

describe('the seller', () => {
  it('sees only the own shop', async () => {
    expect(shopTermsSchema.parse((await rival('get', '/terms')).data)).toEqual({ deliveryPaise: 0, freeFromPaise: 0, deliveryDays: 4 })
    expect((await call('kiran', 'get', `/partner/providers/${shopA}/shop/offers`)).status).toBe(404)
    const { variants } = await add(toy)
    await db.petProvider.update({ where: { id: shopB }, data: { works: ['walking'] } })
    expect((await rival('put', '/offers', { variantId: variants[0]!.id, pricePaise: 1_000 })).code).toBe('NOT_A_SHOP')
  })
  it('is found with the problem desk', async () => {
    const { variants } = await add(toy)
    const id = await placed(await sell(seller, variants[0]!.id, 20_000, 1), 25_000)
    expect((await call('asha', 'post', '/incidents', { orderId: id, kind: 'other', note: 'Where is it?' })).status).toBe(201)
    expect((await call('admin', 'get', '/admin/incidents')).data[0].subject).toBe('Shop order')
  })
})

describe('messages to the phone of the buyer', () => {
  it('tell the way of a parcel and of its return', async () => {
    const product = await add(food)
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 5, later(300))
    const id = await arrived(offer, 95_000)
    const lineId = (await see(id)).lines[0]!.id
    await ok('asha', 'post', `/shop/orders/${id}/return`, { kind: 'return', lineId, quantity: 1, reason: 'not_needed', isUnused: true })
    await seller('post', `/orders/${id}/answer-return`, { action: 'approve' })
    await seller('post', `/orders/${id}/answer-return`, { action: 'received' })
    expect(told(id)).toEqual(['Your order is placed', 'Your order is packed', 'Your order is on its way', 'Your order has arrived', 'You can send it back', 'Your return is finished'])
    expect(lastBody()).toContain('Your refund is in your balance.')
  })
  it('warn everybody who got a stopped batch, once, and not who still waits', async () => {
    const product = await add(food)
    const offer = await sell(seller, product.variants[0]!.id, 90_000, 9, later(300), 'B7')
    const [here, onTheWay, waiting] = [await arrived(offer, 95_000), await shipped(offer, 95_000), await placed(offer, 95_000)]
    const stop = () => admin('post', `/batches/${offer.batches[0]!.id}/stop`, { isStopped: true, reason: 'Pets became ill' })
    expect([(await stop()).status, (await stop()).status]).toEqual([200, 200])
    await vi.waitFor(() => expect(told(here)).toContain('Please stop using a product'))
    const warned = [here, onTheWay, waiting].map((id) => told(id).filter((title) => title === 'Please stop using a product').length)
    expect(warned).toEqual([1, 1, 0])
  })
})
