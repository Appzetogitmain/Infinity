import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { appointmentSchema, marketSchema, salonDaySchema, saleSchema, shopItemSchema, shopSchema, slotListSchema } from '@contracts/beauty'
import { adminBeautyWithdrawalSchema, beautyPaymentSchema, beautyReportSchema, ownerMoneySchema, settlementSchema } from '@contracts/beauty/admin'
import { beautyDeliverySchema } from '@contracts/beauty/delivery'
import { weekdays } from '@contracts/booking'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { addDays, dateOf } from '@/core/booking/hours'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

type Auth = Record<string, string>
const call = (method: 'get' | 'post' | 'put' | 'patch', path: string, auth: Auth = {}, body?: object) => {
  const sent = request(app)[method](`/api/v1/beauty${path}`).set(auth)
  return body ? sent.send(body) : sent
}
const expiresAt = new Date(Date.now() + 3_600_000)
const tomorrow = addDays(dateOf(new Date()), 1)
const hours = Object.fromEntries(weekdays.map((day) => [day, [{ open: '10:00', close: '12:00' }]]))

async function login(role: string): Promise<Auth> {
  const token = newToken()
  await db.account.create({
    data: {
      phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role, name: `Test ${role}`,
      sessions: { create: { tokenHash: hashToken(token), expiresAt } },
    },
  })
  return { Authorization: `Bearer ${token}` }
}

let admin: Auth
let owner: Auth
let customer: Auth
let salonId: string
let serviceId: string

beforeAll(async () => {
  const token = newToken()
  await db.adminUser.create({
    data: {
      email: `beauty-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { Authorization: `Bearer ${token}` }
  owner = await login('partner')
  customer = await login('customer')

  const salon = await call('post', '/partner/salons', owner, {
    name: 'Test Salon', ownerName: 'Test Owner', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh',
    pincode: '452001', location: { latitude: 22.72, longitude: 75.86 }, serves: 'all', hours,
  }).expect(201)
  salonId = salon.body.data.id
  const service = await call('post', `/partner/salons/${salonId}/services`, owner, {
    category: 'hair', name: 'Haircut', options: [{ id: 'cut', label: 'Cut', pricePaise: 50_000, minutes: 60 }],
  }).expect(201)
  serviceId = service.body.data.id
  await call('post', `/partner/salons/${salonId}/chairs`, owner, { name: 'Chair 1' }).expect(201)
  await call('post', `/partner/salons/${salonId}/staff`, owner, { name: 'Asha', gender: 'female', serviceIds: [serviceId] }).expect(201)
})

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

const items = () => [{ serviceId, optionId: 'cut' }]
const slots = async () =>
  slotListSchema.parse((await call('post', '/slots/search', {}, { salonId, items: items(), date: tomorrow }).expect(200)).body.data).slots
const book = (auth: Auth, startAt: string, key: string = randomUUID()) =>
  call('post', '/appointments', { ...auth, 'Idempotency-Key': key }, {
    salonId, items: items(), startAt, payBy: 'salon', expectedTotalPaise: 50_000,
  })

describe('Beauty visits', () => {
  it('shows the banners that an admin switched on', async () => {
    const banner = (isActive: boolean) => ({ id: randomUUID(), image: 'https://example.com/a.jpg', title: 'Relax', linkType: 'category', linkValue: 'spa', isActive })
    const list = [banner(true), banner(false)]
    await call('put', '/admin/banners', owner, list).expect(401)
    await call('put', '/admin/banners', admin, list).expect(200)
    const { body } = await call('get', '/banners').expect(200)
    expect(body.data.map(({ id }: { id: string }) => id)).toEqual([list[0]!.id])
    await call('put', '/admin/banners', admin, []).expect(200)
  })
  it('hides a salon until an admin approves it', async () => {
    await call('get', `/salons/${salonId}`).expect(404)
    await call('post', `/admin/salons/${salonId}/decision`, owner, { decision: 'approve' }).expect(401)
    await call('post', `/admin/salons/${salonId}/decision`, admin, { decision: 'approve' }).expect(200)
    await call('get', `/salons/${salonId}`).expect(200)
  })

  it('books a spa service in a room and never at a chair', async () => {
    const base = `/partner/salons/${salonId}`
    const spa = await call('post', `${base}/services`, owner, {
      category: 'spa', name: 'Body massage', options: [{ id: 'full', label: 'Full', pricePaise: 90_000, minutes: 60 }],
    }).expect(201)
    const spaId = spa.body.data.id as string
    await call('post', `${base}/staff`, owner, { name: 'Ravi', gender: 'male', serviceIds: [spaId] }).expect(201)
    const search = { salonId, items: [{ serviceId: spaId, optionId: 'full' }], date: tomorrow }
    await call('post', '/slots/search', {}, search).expect(422)
    await call('post', `${base}/chairs`, owner, { name: 'Room 1', kind: 'room' }).expect(201)
    const [first] = slotListSchema.parse((await call('post', '/slots/search', {}, search).expect(200)).body.data).slots
    const booked = await call('post', '/appointments', { ...customer, 'Idempotency-Key': randomUUID() }, {
      salonId, items: search.items, startAt: first!.startAt, payBy: 'salon', expectedTotalPaise: 90_000,
    }).expect(201)
    expect(appointmentSchema.parse(booked.body.data).items[0]!.chair).toBe('Room 1')
    // The chair and the hairdresser are still free at that time.
    expect((await slots()).map(({ startAt }) => startAt)).toContain(first!.startAt)
    await call('post', `/appointments/${booked.body.data.id}/cancel`, customer, {}).expect(200)
  })

  it('gives one time to only one of two customers', async () => {
    const [first] = await slots()
    const other = await login('customer')
    const answers = await Promise.all([book(customer, first!.startAt), book(other, first!.startAt)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    expect((await slots()).map(({ startAt }) => startAt)).not.toContain(first!.startAt)
    const winner = answers.findIndex(({ status }) => status === 201)
    const auth = [customer, other][winner]!
    const id = answers[winner]!.body.data.id as string
    await call('get', `/appointments/${id}`, [other, customer][winner]!).expect(404)
    const cancelled = await call('post', `/appointments/${id}/cancel`, auth, { reason: 'Test' }).expect(200)
    expect(appointmentSchema.parse(cancelled.body.data).status).toBe('cancelled')
    expect((await slots()).map(({ startAt }) => startAt)).toContain(first!.startAt)
  })

  it('shows the owner a new booking once it is made, and nobody else', async () => {
    const before = new Date(Date.now() - 1000).toISOString()
    const incoming = async (auth: Auth, since = before) =>
      (await call('get', `/partner/incoming?since=${since}`, auth).expect(200)).body.data.map(({ id }: { id: string }) => id)
    const [first] = await slots()
    const { id } = (await book(customer, first!.startAt).expect(201)).body.data
    expect(await incoming(owner)).toEqual([id])
    expect(await incoming(owner, new Date(Date.now() + 60_000).toISOString())).toEqual([])
    expect(await incoming(await login('partner'))).toEqual([])
    await call('get', `/partner/incoming?since=${before}`, customer).expect(403)

    // A salon that answers itself is asked, however old the booking is.
    await call('patch', `/partner/salons/${salonId}`, owner, { autoConfirm: false }).expect(200)
    const asked = (await book(customer, (await slots()).at(-1)!.startAt).expect(201)).body.data
    expect(asked.status).toBe('requested')
    expect(await incoming(owner, new Date(Date.now() + 60_000).toISOString())).toEqual([asked.id])
    await call('post', `/partner/salons/${salonId}/visits/${asked.id}/status`, owner, { to: 'declined', reason: 'Fully booked' }).expect(200)
    await call('post', `/appointments/${id}/cancel`, customer, {}).expect(200)
    await call('patch', `/partner/salons/${salonId}`, owner, { autoConfirm: true }).expect(200)
    expect(await incoming(owner)).toEqual([])
  })

  it('answers a repeated booking with the first visit, and refuses an old price', async () => {
    const [first] = await slots()
    const key = randomUUID()
    const one = await book(customer, first!.startAt, key).expect(201)
    const two = await book(customer, first!.startAt, key).expect(201)
    expect(two.body.data.id).toBe(one.body.data.id)
    await call('post', '/appointments', { ...customer, 'Idempotency-Key': randomUUID() }, {
      salonId, items: items(), startAt: (await slots())[0]!.startAt, payBy: 'salon', expectedTotalPaise: 1,
    }).expect(409)
    await call('post', `/appointments/${one.body.data.id}/cancel`, customer, {}).expect(200)
  })

  it('takes a visit through the salon to a bill and a review', async () => {
    const [first] = await slots()
    const { id } = (await book(customer, first!.startAt).expect(201)).body.data as { id: string }
    const visit = `/partner/salons/${salonId}/visits/${id}`
    const stranger = await login('partner')
    await call('get', visit, stranger).expect(404)
    await call('post', `${visit}/status`, owner, { to: 'checked_in' }).expect(409) // only on the day itself
    await db.beautyAppointment.update({ where: { orderId: id }, data: { startAt: new Date() } })
    const arrived = await call('post', `${visit}/status`, owner, { to: 'checked_in' }).expect(200)
    const itemId = appointmentSchema.parse(arrived.body.data).items[0]!.id
    await call('post', `${visit}/bill`, owner, { paidBy: 'cash' }).expect(409)
    await call('post', `${visit}/items/${itemId}/start`, owner, {}).expect(200)
    await call('post', `${visit}/bill`, owner, { paidBy: 'cash' }).expect(409)
    await call('post', `${visit}/items/${itemId}/finish`, owner, { record: 'Short layers' }).expect(200)
    await call('post', `${visit}/bill`, owner, {}).expect(422)
    const done = await call('post', `${visit}/bill`, owner, { paidBy: 'cash' }).expect(200)
    expect(appointmentSchema.parse(done.body.data)).toMatchObject({ status: 'completed', duePaise: 0, paidPaise: 50_000 })
    await call('post', `/appointments/${id}/review`, customer, { rating: 5 }).expect(201)
    await call('post', `/appointments/${id}/review`, customer, { rating: 1 }).expect(409)
    const day = await call('get', `/partner/salons/${salonId}/day?date=${dateOf(new Date())}`, owner).expect(200)
    expect(salonDaySchema.parse(day.body.data)).toMatchObject({ visits: 1, salesPaise: 50_000, salonPaise: 50_000 })
  })
})

describe('Beauty packages, products, courses, home and laser', () => {
  const base = () => `/partner/salons/${salonId}`
  const buy = (auth: Auth, body: object) => call('post', '/sales', { ...auth, 'Idempotency-Key': randomUUID() }, { salonId, ...body })
  const pay = (auth: Auth, orderId: string) => request(app).post('/api/v1/payments/wallet').set(auth).send({ orderId })
  const accountIdOf = async (auth: Auth) =>
    (await db.accountSession.findFirstOrThrow({ where: { tokenHash: hashToken(auth.Authorization!.slice(7)) } })).accountId
  const giveMoney = async (auth: Auth, amountPaise: number) =>
    db.walletEntry.create({ data: { accountId: await accountIdOf(auth), amountPaise, kind: 'topup', reference: `test:${randomUUID()}` } })
  const balance = async (auth: Auth) =>
    (await db.walletEntry.aggregate({ where: { accountId: await accountIdOf(auth) }, _sum: { amountPaise: true } }))._sum.amountPaise ?? 0

  it('sells a package, pays a visit with it and gives the rest back', async () => {
    const buyer = await login('customer')
    await giveMoney(buyer, 80_000)
    const plan = await call('post', `${base()}/plans`, owner, {
      kind: 'package', name: 'Two haircuts', pricePaise: 80_000, validDays: 30, sessions: [{ serviceId, optionId: 'cut', count: 2 }],
    }).expect(201)
    const planId = plan.body.data.id as string
    await buy(buyer, { kind: 'plan', planId, expectedTotalPaise: 1 }).expect(409)
    const saleId = (await buy(buyer, { kind: 'plan', planId, expectedTotalPaise: 80_000 }).expect(201)).body.data.id as string
    await pay(buyer, saleId).expect(200)
    const sale = saleSchema.parse((await call('get', `/sales/${saleId}`, buyer).expect(200)).body.data)
    expect(sale).toMatchObject({ status: 'active', cancelRefundPaise: 80_000, sessions: [{ left: 2, booked: 0, used: 0 }] })
    await call('get', `/sales/${saleId}`, customer).expect(404)

    const asked = { salonId, items: items(), date: tomorrow, saleId }
    const [slot] = slotListSchema.parse((await call('post', '/appointments/slots', buyer, asked).expect(200)).body.data).slots
    expect(slot!.totalPaise).toBe(0)
    await call('post', '/appointments/slots', customer, asked).expect(409)
    const visit = await call('post', '/appointments', { ...buyer, 'Idempotency-Key': randomUUID() }, {
      salonId, items: items(), saleId, startAt: slot!.startAt, payBy: 'salon', expectedTotalPaise: 0,
    }).expect(201)
    const visitId = visit.body.data.id as string
    await call('post', `/sales/${saleId}/cancel`, buyer, {}).expect(409)

    const path = `${base()}/visits/${visitId}`
    const before = await balance(owner)
    await db.beautyAppointment.update({ where: { orderId: visitId }, data: { startAt: new Date() } })
    const arrived = await call('post', `${path}/status`, owner, { to: 'checked_in' }).expect(200)
    const itemId = appointmentSchema.parse(arrived.body.data).items[0]!.id
    await call('post', `${path}/items/${itemId}/start`, owner, {}).expect(200)
    await call('post', `${path}/items/${itemId}/finish`, owner, {}).expect(200)
    await call('post', `${path}/bill`, owner, {}).expect(200)
    expect((await balance(owner)) - before).toBe(40_000)

    const ended = await call('post', `/sales/${saleId}/cancel`, buyer, {}).expect(200)
    expect(saleSchema.parse(ended.body.data)).toMatchObject({ status: 'cancelled', refundPaise: 40_000 })
    expect(await balance(buyer)).toBe(40_000)
  })

  it('sells the last product once, and puts a cancelled one back', async () => {
    const product = await call('post', `${base()}/products`, owner, { name: 'Shampoo', pricePaise: 30_000, stock: 1 }).expect(201)
    const order = { kind: 'product', payBy: 'salon', expectedTotalPaise: 30_000, lines: [{ productId: product.body.data.id, quantity: 1 }] }
    const other = await login('customer')
    const answers = await Promise.all([buy(customer, order), buy(other, order)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
    const winner = answers.findIndex(({ status }) => status === 201)
    await call('post', `/sales/${answers[winner]!.body.data.id}/cancel`, [customer, other][winner]!, {}).expect(200)
    const again = (await buy(customer, order).expect(201)).body.data.id as string
    await call('post', `${base()}/sales/${again}/ready`, owner).expect(200)
    await call('post', `${base()}/sales/${again}/hand-over`, owner, {}).expect(422)
    const done = await call('post', `${base()}/sales/${again}/hand-over`, owner, { paidBy: 'cash' }).expect(200)
    expect(saleSchema.parse(done.body.data)).toMatchObject({ status: 'completed', paidPaise: 30_000, duePaise: 0 })
  })

  it('brings a product home with a delivery partner, who takes the cash', async () => {
    const before = (await call('get', '/admin/settings', admin).expect(200)).body.data
    const settings = { ...before, deliveryKm: 5, deliveryFeePaise: 4_000, riderPayPaise: 3_000, productBps: 1_000 }
    const product = await call('post', `${base()}/products`, owner, { name: 'Serum', pricePaise: 30_000, stock: 2 }).expect(201)
    const near = { line: '2 Test Road', city: 'Indore', pincode: '452001', location: { latitude: 22.73, longitude: 75.86 } }
    const order = { kind: 'product', payBy: 'salon', expectedTotalPaise: 34_000, address: near, lines: [{ productId: product.body.data.id, quantity: 1 }] }
    await call('put', '/admin/settings', admin, { ...before, deliveryKm: 0 }).expect(200)
    await buy(customer, order).expect(409)
    await call('put', '/admin/settings', admin, settings).expect(200)
    await buy(customer, { ...order, address: { ...near, location: { latitude: 23, longitude: 75.86 } } }).expect(409)

    const captain = async (services: string[]) => {
      const auth = await login('driver')
      const accountId = await accountIdOf(auth)
      await db.driver.create({
        data: {
          accountId, vehicleType: 'scooter', vehicleNumber: 'MP09TEST', status: 'approved', services, isOnline: true,
          latitude: 22.72, longitude: 75.86, locatedAt: new Date(),
        },
      })
      return auth
    }
    const [rider, second, foodOnly] = [await captain(['beauty']), await captain(['beauty']), await captain(['food'])]
    const sale = saleSchema.parse((await buy(customer, order).expect(201)).body.data)
    const code = sale.delivery!.code!
    const offered = async (auth: Auth) =>
      beautyDeliverySchema.array().parse((await call('get', '/driver/offers', auth).expect(200)).body.data).find(({ id }) => id === sale.id)
    expect(await offered(rider)).toBeUndefined()
    const packed = await call('post', `${base()}/sales/${sale.id}/ready`, owner).expect(200)
    expect(saleSchema.parse(packed.body.data).delivery).toMatchObject({ code: null, rider: null })
    expect(await offered(rider)).toMatchObject({ status: 'ready_for_pickup', cashPaise: 34_000, riderPayPaise: 3_000, customer: { phone: null } })
    await call('get', '/driver/offers', foodOnly).expect(403)

    const path = `/driver/orders/${sale.id}`
    const answers = await Promise.all([call('post', `${path}/accept`, rider), call('post', `${path}/accept`, second)])
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    const [winner, loser] = answers[0]!.status === 200 ? [rider, second] : [second, rider]
    await call('get', path, loser).expect(404)
    // Given back at the salon: the other one can take it.
    await call('post', `${path}/status`, winner, { to: 'reached_pickup' }).expect(200)
    await call('post', `${path}/release`, winner, { reason: 'My bike broke down' }).expect(200)
    expect(await offered(winner)).toBeUndefined()
    await call('post', `${path}/accept`, loser).expect(200)

    await call('post', `${base()}/sales/${sale.id}/hand-over`, owner, { paidBy: 'cash', otp: code }).expect(409)
    await call('post', `${path}/status`, loser, { to: 'picked_up' }).expect(409)
    for (const to of ['reached_pickup', 'picked_up']) await call('post', `${path}/status`, loser, { to }).expect(200)
    await call('post', `/sales/${sale.id}/cancel`, customer, {}).expect(409)
    await call('post', `${base()}/sales/${sale.id}/cancel`, owner, { reason: 'Changed my mind' }).expect(409)
    await call('post', `${path}/status`, loser, { to: 'reached_drop' }).expect(200)
    await call('post', `${path}/status`, loser, { to: 'delivered', otp: code === '0000' ? '1111' : '0000' }).expect(400)
    const money = await balance(owner)
    const done = await call('post', `${path}/status`, loser, { to: 'delivered', otp: code }).expect(200)
    expect(beautyDeliverySchema.parse(done.body.data)).toMatchObject({ status: 'delivered', cashPaise: 34_000 })
    // The whole price less 10%. The delivery charge is not the salon's.
    expect((await balance(owner)) - money).toBe(27_000)
    const seen = saleSchema.parse((await call('get', `/sales/${sale.id}`, customer).expect(200)).body.data)
    expect(seen).toMatchObject({ status: 'completed', duePaise: 0, delivery: { code: null } })
    await call('put', '/admin/settings', admin, before).expect(200)
  })

  it('shows what the salons near a customer sell, and nothing that is switched off', async () => {
    const add = async (name: string, isActive: boolean) =>
      (await call('post', `${base()}/products`, owner, { name, pricePaise: 20_000, stock: 3, isActive }).expect(201)).body.data.id as string
    const [shown, hidden] = [await add('Hair oil', true), await add('Old hair oil', false)]
    const read = async (latitude: number) =>
      marketSchema.parse((await call('get', `/market?latitude=${latitude}&longitude=75.86`).expect(200)).body.data)
    const near = await read(22.72)
    const ids = near.products.map(({ id }) => id)
    expect(ids).toContain(shown)
    expect(ids).not.toContain(hidden)
    expect(near.salons.map(({ id }) => id)).toContain(salonId)
    expect((await read(25)).products.map(({ id }) => id)).not.toContain(shown)
  })

  it('lets an admin, and nobody else, write what a product is', async () => {
    const { id } = (await call('post', `${base()}/products`, owner, { name: 'Face wash', pricePaise: 20_000, stock: 3 }).expect(201)).body.data
    const change = { description: 'For oily skin.' }
    await call('patch', `/admin/items/product/${id}`, owner, change).expect(401)
    await call('patch', `/admin/items/course/${id}`, admin, change).expect(404)
    await call('patch', `/admin/items/product/${id}`, admin, change).expect(200)
    const { products } = shopSchema.parse((await call('get', `/salons/${salonId}/shop`).expect(200)).body.data)
    expect(products.find((product) => product.id === id)?.description).toBe('For oily skin.')
    const items = shopItemSchema.array().parse((await call('get', '/admin/items', admin).expect(200)).body.data)
    expect(items.find((item) => item.id === id)).toMatchObject({ kind: 'product', salonName: 'Test Salon' })
  })

  it('gives the last seat of a course to one person', async () => {
    const course = await call('post', `${base()}/courses`, owner, {
      name: 'Makeup basics', startDate: addDays(tomorrow, 5), endDate: addDays(tomorrow, 9), seats: 1, pricePaise: 0,
    }).expect(201)
    const seat = { kind: 'course', courseId: course.body.data.id, expectedTotalPaise: 0 }
    const answers = await Promise.all([buy(customer, seat), buy(await login('customer'), seat)])
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409])
  })

  it('goes to a home nearby with a travel charge, and keeps the way free', async () => {
    const service = await call('post', `${base()}/services`, owner, {
      category: 'bridal', name: 'Bridal makeup', isAtHome: true, advanceBps: 5_000, freeCancelDays: 7,
      options: [{ id: 'one', label: 'Full', pricePaise: 100_000, minutes: 60 }],
    }).expect(201)
    const id = service.body.data.id as string
    const person = await call('post', `${base()}/staff`, owner, { name: 'Mira', gender: 'female', serviceIds: [id] }).expect(201)
    const asked = { salonId, items: [{ serviceId: id, optionId: 'one' }], place: 'home', date: tomorrow }
    await call('post', '/slots/search', {}, asked).expect(409)
    await call('patch', base(), owner, { offersHome: true, travelPaise: 10_000, homeRadiusKm: 5, travelMinutes: 30 }).expect(200)
    const [first] = slotListSchema.parse((await call('post', '/slots/search', {}, asked).expect(200)).body.data).slots
    expect(first).toMatchObject({ totalPaise: 110_000, advancePaise: 50_000 })
    const address = (latitude: number) => ({ line: '2 Test Road', city: 'Indore', pincode: '452001', location: { latitude, longitude: 75.86 } })
    const bride = await login('customer')
    await giveMoney(bride, 50_000)
    const bookHome = (latitude: number) =>
      call('post', '/appointments', { ...bride, 'Idempotency-Key': randomUUID() }, {
        salonId, items: asked.items, place: 'home', address: address(latitude), startAt: first!.startAt, payBy: 'salon', expectedTotalPaise: 110_000,
      })
    await bookHome(23.5).expect(422)
    const booked = appointmentSchema.parse((await bookHome(22.73).expect(201)).body.data)
    expect(booked).toMatchObject({ status: 'awaiting_payment', place: 'home', duePaise: 50_000, travelPaise: 10_000 })
    const [row] = await db.bookedTime.findMany({ where: { orderId: booked.id } })
    expect(row).toMatchObject({ resourceId: person.body.data.id })
    expect(row!.endAt.getTime() - row!.startAt.getTime()).toBe(120 * 60_000)

    await pay(bride, booked.id).expect(200)
    const confirmed = appointmentSchema.parse((await call('get', `/appointments/${booked.id}`, bride).expect(200)).body.data)
    // Tomorrow is inside the seven days, so the advance stays with the salon.
    expect(confirmed).toMatchObject({ status: 'confirmed', duePaise: 60_000, cancelFeePaise: 50_000 })
    const before = await balance(owner)
    await call('post', `/appointments/${booked.id}/cancel`, bride, {}).expect(200)
    expect((await balance(owner)) - before).toBe(50_000)
    expect(await balance(bride)).toBe(0)
  })

  it('offers laser only with a checked licence and a qualified person', async () => {
    const laser = { category: 'laser', name: 'Laser hair removal', options: [{ id: 'arm', label: 'Arms', pricePaise: 90_000, minutes: 30 }] }
    await call('post', `${base()}/services`, owner, laser).expect(422)
    await call('put', `${base()}/clinic`, owner, {
      licenceNumber: 'TEST-1', licenceUntil: addDays(tomorrow, 100), practitioner: 'Dr Test', qualification: 'MD', registrationNumber: 'R-1',
    }).expect(200)
    await call('post', `/admin/salons/${salonId}/clinic`, admin, { decision: 'approve' }).expect(200)
    const service = await call('post', `${base()}/services`, owner, laser).expect(201)
    expect(service.body.data.needsPatchTest).toBe(true)
    const serviceIds = [service.body.data.id as string]
    const search = { salonId, items: [{ serviceId: serviceIds[0], optionId: 'arm' }], date: addDays(tomorrow, 1) }
    await call('post', `${base()}/staff`, owner, { name: 'Nobody', gender: 'other', serviceIds }).expect(201)
    await call('post', '/slots/search', {}, search).expect(422)
    await call('post', `${base()}/staff`, owner, { name: 'Tara', gender: 'female', qualification: 'Laser technician', serviceIds }).expect(201)
    const found = slotListSchema.parse((await call('post', '/slots/search', {}, search).expect(200)).body.data)
    expect(found.slots.length).toBeGreaterThan(0)
  })
})

describe('Beauty money for the admin', () => {
  it('takes a coupon off a booking and refuses its second use', async () => {
    const code = `T${randomInt(1e8)}`
    const coupon = { code, discountType: 'flat', flatPaise: 10_000, perUserLimit: 1 }
    await call('post', '/admin/coupons', owner, coupon).expect(401)
    await call('post', '/admin/coupons', admin, coupon).expect(201)
    await call('post', '/admin/coupons', admin, coupon).expect(422)
    const buyer = await login('customer')
    const check = { code, salonId, usedFor: 'visit', amountPaise: 50_000 }
    expect((await call('post', '/coupons/check', buyer, check).expect(200)).body.data.discountPaise).toBe(10_000)
    const [first, second] = await slots()
    const visit = (startAt: string, expectedTotalPaise: number) =>
      call('post', '/appointments', { ...buyer, 'Idempotency-Key': randomUUID() }, { salonId, items: items(), startAt, payBy: 'salon', couponCode: code, expectedTotalPaise })
    await visit(first!.startAt, 50_000).expect(409)
    const booked = appointmentSchema.parse((await visit(first!.startAt, 40_000).expect(201)).body.data)
    expect(booked).toMatchObject({ totalPaise: 40_000, couponPaise: 10_000 })
    await visit((second ?? first)!.startAt, 40_000).expect(409)
    // A cancelled visit gives the coupon back.
    await call('post', `/appointments/${booked.id}/cancel`, buyer, {}).expect(200)
    expect((await call('post', '/coupons/check', buyer, check).expect(200)).body.data.discountPaise).toBe(10_000)
  })

  it('holds the money of a payout request, and gives it back when it is rejected', async () => {
    const { id: accountId } = await db.beautySalon.findUniqueOrThrow({ where: { id: salonId } }).then(({ ownerId }) => ({ id: ownerId }))
    await db.walletEntry.create({ data: { accountId, amountPaise: 100_000, kind: 'beauty.visit', reference: `test:${randomUUID()}` } })
    const money = async () => ownerMoneySchema.parse((await call('get', '/partner/withdrawals', owner).expect(200)).body.data)
    const before = (await money()).balancePaise
    const body = { amountPaise: 60_000, payTo: { type: 'upi', upiId: 'salon@upi' } }
    await call('post', '/partner/withdrawals', customer, body).expect(401)
    await call('post', '/partner/withdrawals', owner, { ...body, amountPaise: before + 100 }).expect(422)
    // Two at the same moment: one of them waits and is refused.
    const twice = await Promise.all([call('post', '/partner/withdrawals', owner, body), call('post', '/partner/withdrawals', owner, body)])
    expect(twice.map(({ status }) => status).sort()).toEqual([201, 409])
    expect((await money()).balancePaise).toBe(before - 60_000)

    const listed = adminBeautyWithdrawalSchema.array().parse((await call('get', '/admin/withdrawals?status=requested', admin).expect(200)).body.data)
    const { id, payTo } = listed.find(({ salons }) => salons.includes('Test Salon'))!
    expect(payTo).toEqual(body.payTo)
    await call('post', `/admin/withdrawals/${id}/answer`, admin, { to: 'paid', reference: 'UTR1' }).expect(409)
    await call('post', `/admin/withdrawals/${id}/answer`, admin, { to: 'rejected', reason: 'Wrong UPI' }).expect(200)
    await call('post', `/admin/withdrawals/${id}/answer`, admin, { to: 'rejected', reason: 'Wrong UPI' }).expect(409)
    expect((await money()).balancePaise).toBe(before)

    const again = ownerMoneySchema.parse((await call('post', '/partner/withdrawals', owner, body).expect(201)).body.data).requests[0]!
    await call('post', `/admin/withdrawals/${again.id}/answer`, admin, { to: 'approved' }).expect(200)
    await call('post', `/partner/withdrawals/${again.id}/cancel`, owner).expect(409)
    await call('post', `/admin/withdrawals/${again.id}/answer`, admin, { to: 'paid', reference: 'UTR123' }).expect(200)
    const rows = settlementSchema.array().parse((await call('get', '/admin/settlements', admin).expect(200)).body.data)
    expect(rows.find(({ ownerId }) => ownerId === accountId)).toMatchObject({ paidPaise: 60_000, requestedPaise: 0, balancePaise: before - 60_000 })
  })

  it('counts the finished visits, and is only for admins', async () => {
    const today = dateOf(new Date())
    await call('get', `/admin/report?from=${today}&to=${today}`, owner).expect(401)
    await call('get', `/admin/report?from=${tomorrow}&to=${today}`, admin).expect(422)
    beautyReportSchema.parse((await call('get', `/admin/report?from=${today}&to=${today}`, admin).expect(200)).body.data)
    for (const view of ['all', 'online', 'salon', 'refunded']) {
      beautyPaymentSchema.array().parse((await call('get', `/admin/payments?view=${view}`, admin).expect(200)).body.data)
    }
    await call('get', '/admin/reviews', admin).expect(200)
    await call('get', '/admin/deliveries', admin).expect(200)
  })
})
