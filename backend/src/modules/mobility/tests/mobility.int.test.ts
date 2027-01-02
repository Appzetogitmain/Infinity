import { createHmac, randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  rentalSchema, rideOfferSchema, rideQuoteSchema, rideSchema, sharedRideSchema, taxiDriverSchema, taxiReportSchema, taxiSettingsSchema, type RideDto,
} from '@contracts/mobility'
import { walletSchema } from '@contracts/payments'
import { app } from '@/app'
import { db } from '@/config/database'
import { claimDriver, isBusy } from '@/core/dispatch/busy'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '@/core/auth/tokens'
import { balanceOf, postEntry } from '@/core/payments/wallet'
import { sweep } from '../dispatch.service'
import { releaseUnpaidRentals } from '../rental.service'

const SECRET = 'test-secret'
const WEBHOOK_SECRET = 'test-webhook-secret'
vi.mock('@/core/settings/app-settings', () => ({
  getAppSettings: async () => ({
    keys: {
      RAZORPAY_MODE: { value: 'test' }, RAZORPAY_TEST_KEY_ID: { value: 'rzp_test_1' }, RAZORPAY_TEST_KEY_SECRET: { value: SECRET },
      RAZORPAY_WEBHOOK_SECRET: { value: WEBHOOK_SECRET },
      GOOGLE_MAPS_API_KEY: { value: 'for-browsers' }, GOOGLE_MAPS_SERVER_API_KEY: { value: 'for-the-server' },
    },
  }),
  // Nothing saved: every way to pay is on.
  getAppSetting: async () => undefined,
}))
/** These tests send more requests in a minute than one phone may. */
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})
/** Razorpay itself is never called. */
vi.stubGlobal('fetch', async (_url: string, { body }: { body: string }) =>
  Response.json({ id: `order_${randomUUID()}`, amount: JSON.parse(body).amount })
)
const hmac = (text: string, secret: string) => createHmac('sha256', secret).update(text).digest('hex')

type Person = { id: string; token: string }
const expiresAt = new Date(Date.now() + 3_600_000)
const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, who?: Person, body?: object) => api(method, `/mobility${path}`, who, body)
function api(method: 'get' | 'post' | 'put' | 'delete', path: string, who?: Person, body?: object) {
  const sent = request(app)[method](`/api/v1${path}`)
  if (who) sent.set('Authorization', `Bearer ${who.token}`)
  return body ? sent.send(body) : sent
}

const pickup = { latitude: 22.72, longitude: 75.86, address: 'Rajwada, Indore' }
const drop = { latitude: 22.75, longitude: 75.89, address: 'Vijay Nagar, Indore' }
const farAway = { latitude: 23.26, longitude: 77.41, address: 'Bhopal' }

/** The drivers of this file. Other test files use the same database at the same time. */
const ownDrivers: string[] = []

async function signIn(role: 'customer' | 'driver', services: string[] = ['ride', 'parcel'], vehicleType = 'car'): Promise<Person> {
  const token = newToken()
  const { id } = await db.account.create({
    data: {
      phone: `8${String(randomInt(1e9)).padStart(9, '0')}`, role, name: `Test ${role}`,
      sessions: { create: { tokenHash: hashToken(token), expiresAt } },
      ...(role === 'driver'
        ? {
            driver: {
              create: {
                vehicleType, vehicleNumber: 'MP09AB1234', status: 'approved', isOnline: true, services,
                latitude: pickup.latitude, longitude: pickup.longitude, locatedAt: new Date(),
              },
            },
          }
        : {}),
    },
  })
  if (role === 'driver') ownDrivers.push(id)
  return { id, token }
}

let admin: Person
let cab: string
let auto: string
let goodsTypeId: string
let weightSlotId: string
const trip = (extra: object = {}) => ({ pickup, drop, ...extra })

const price = async (who: Person, extra: object = {}) =>
  rideQuoteSchema.parse((await call('post', '/quote', who, trip(extra)).expect(200)).body.data).vehicles[0]!.fare.totalPaise
const send = (who: Person, body: object, key: string = randomUUID()) =>
  call('post', '/rides', who, body).set('Idempotency-Key', key)
async function book(who: Person, extra: object = {}): Promise<RideDto> {
  const expectedTotalPaise = await price(who, extra)
  const sent = await send(who, { vehicleTypeId: cab, expectedTotalPaise, ...trip(extra) }).expect(201)
  return rideSchema.parse(sent.body.data)
}
const step = (who: Person, id: string, body: object) => call('post', `/driver/rides/${id}/step`, who, body)
const accept = (who: Person, id: string) => call('post', `/driver/offers/${id}/accept`, who)
const seenBy = async (who: Person, id: string) =>
  rideSchema.parse((await call('get', `/rides/${id}`, who).expect(200)).body.data)

beforeAll(async () => {
  const token = newToken()
  const staff = await db.adminUser.create({
    data: {
      email: `taxi-${randomUUID()}@example.com`, name: 'Admin', passwordHash: 'x',
      sessions: { create: { tokenHash: hashToken(token), panel: 'admin', expiresAt } },
    },
  })
  admin = { id: staff.id, token }
  const add = async (path: string, body: object) => (await call('post', `/admin${path}`, admin, body).expect(201)).body.data.id as string
  await db.taxiZone.updateMany({ data: { isActive: false } })
  const cityId = await add('/cities', { name: `Indore ${randomUUID()}`, latitude: 22.72, longitude: 75.86 })
  await add('/zones', {
    cityId, name: 'Centre',
    polygon: [[22.6, 75.7], [22.6, 76], [22.9, 76], [22.9, 75.7]].map(([latitude, longitude]) => ({ latitude, longitude })),
  })
  cab = await add('/vehicle-types', {
    name: `Mini Cab ${randomUUID().slice(0, 8)}`, services: ['ride', 'parcel'], driverVehicles: ['car'], seats: 4, sortOrder: 0, bidStepPaise: 1_000, bidMaxPaise: 3_000,
  })
  const rule = {
    basePaise: 5_000, includedKm: 1, perKmPaise: 1_200, perMinutePaise: 100,
    commission: { type: 'percent', bps: 2_000 },
    paymentMethods: ['cash', 'online'],
    cancellation: { isEnabled: true, freeMinutes: 0, charge: { type: 'flat', paise: 2_000 } },
    outstation: { basePaise: 100_000, includedKm: 50, perKmPaise: 1_200 },
  }
  await add('/fares', { vehicleTypeId: cab, cityId, service: 'ride', rule })
  await add('/fares', { vehicleTypeId: cab, cityId, service: 'parcel', rule })
  auto = await add('/vehicle-types', {
    name: `Auto ${randomUUID().slice(0, 8)}`, services: ['ride'], driverVehicles: ['auto'], seats: 3, sortOrder: 1,
  })
  await add('/fares', { vehicleTypeId: auto, cityId, service: 'ride', rule: { ...rule, basePaise: 3_000 } })
  weightSlotId = randomUUID()
  goodsTypeId = await add('/goods-types', {
    name: `Documents ${randomUUID()}`, weightSlots: [{ id: weightSlotId, label: 'Up to 5 kg', pricePaise: 1_500 }],
  })
})
const sendDriversHome = () =>
  db.driver.updateMany({ where: { accountId: { in: ownDrivers } }, data: { isOnline: false } })
beforeEach(sendDriversHome)
afterAll(async () => {
  // Otherwise the next run on this database offers its rides to them.
  await sendDriversHome()
  await db.$disconnect()
  redis.disconnect()
})

describe('mobility', () => {
  it('drives a passenger from booking to payment and books the commission', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const ride = await book(customer)
    expect(ride).toMatchObject({ status: 'searching', driver: null })
    expect(ride.startOtp).toMatch(/^\d{4}$/)

    const offers = rideOfferSchema.array().parse((await call('get', '/driver/offers', driver).expect(200)).body.data)
    expect(offers).toHaveLength(1)
    const mine = rideSchema.parse((await accept(driver, ride.id).expect(200)).body.data)
    expect(mine).toMatchObject({ status: 'accepted', startOtp: null, dropOtp: null })
    expect((await seenBy(customer, ride.id)).driver?.vehicleNumber).toBe('MP09AB1234')

    await step(driver, ride.id, { to: 'arriving' }).expect(200)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp === '1111' ? '2222' : '1111' }).expect(422)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(200) // A repeated tap changes nothing.

    const done = await seenBy(customer, ride.id)
    expect(done).toMatchObject({ status: 'completed', paymentStatus: 'paid', startOtp: null })
    expect(await balanceOf(driver.id)).toBe(-Math.round(done.totalPaise * 0.2))
    const order = await db.order.findUniqueOrThrow({ where: { id: ride.id }, include: { events: true } })
    expect(Number(order.totalPaise)).toBe(done.totalPaise)
    expect(order.events).toHaveLength(6)

    await call('post', `/rides/${ride.id}/rating`, customer, { rating: 5 }).expect(200)
    await call('post', `/rides/${ride.id}/rating`, customer, { rating: 1 }).expect(409)
  })

  it('gives a ride to one driver when several accept at once', async () => {
    const drivers = await Promise.all([signIn('driver'), signIn('driver'), signIn('driver')])
    const ride = await book(await signIn('customer'))
    const answers = await Promise.all(drivers.map((driver) => accept(driver, ride.id)))
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409, 409])
  })

  it('never gives one driver two rides', async () => {
    const driver = await signIn('driver')
    const rides = [await book(await signIn('customer')), await book(await signIn('customer'))]
    const answers = await Promise.all(rides.map((ride) => accept(driver, ride.id)))
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409])
  })

  it('asks the next driver at once when a driver takes another ride', async () => {
    const busy = await signIn('driver')
    const first = await book(await signIn('customer'))
    const second = await book(await signIn('customer'))
    const next = await signIn('driver') // was not there when both rides were offered
    const offered = async (who: Person) =>
      rideOfferSchema.array().parse((await call('get', '/driver/offers', who).expect(200)).body.data).map((offer) => offer.rideId)
    expect((await offered(busy)).sort()).toEqual([first.id, second.id].sort())
    expect(await offered(next)).toEqual([])

    await accept(busy, first.id).expect(200)
    expect(await offered(next)).toEqual([second.id])
    await accept(next, second.id).expect(200)
  })

  it('gives no ride to a driver with a job of another module, and the other way round', async () => {
    const driver = await signIn('driver')
    const ride = await book(await signIn('customer'))
    const task = randomUUID()
    expect(await db.$transaction((tx) => claimDriver(tx, driver.id, task))).toBe(true)
    await accept(driver, ride.id).expect(200)
    // What Food, Grocery, Beauty and Laundry ask before they give a job.
    expect(await isBusy(driver.id)).toBe(true)
    expect(await db.$transaction((tx) => claimDriver(tx, driver.id, task))).toBe(false)
    expect(await db.$transaction((tx) => claimDriver(tx, driver.id, ride.id))).toBe(true)
    await step(driver, ride.id, { to: 'arriving' }).expect(200)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(200)
    expect(await isBusy(driver.id)).toBe(false)
  })

  it('lets two drivers take two rides at the same moment', async () => {
    const drivers = [await signIn('driver'), await signIn('driver')]
    const rides = [await book(await signIn('customer')), await book(await signIn('customer'))]
    const answers = await Promise.all(rides.map((ride, i) => accept(drivers[i]!, ride.id)))
    expect(answers.map((answer) => answer.status)).toEqual([200, 200])
  })

  it('books once for a repeated request and refuses a second live ride', async () => {
    const customer = await signIn('customer')
    const body = { ...trip(), vehicleTypeId: cab, expectedTotalPaise: await price(customer) }
    const key = randomUUID()
    const answers = await Promise.all([send(customer, body, key), send(customer, body, key)])
    expect(new Set(answers.map((answer) => answer.body.data?.id)).size).toBe(1)
    await send(customer, body).expect(409)
    expect(await db.order.count({ where: { customerId: customer.id } })).toBe(1)
  })

  it('refuses a price the customer did not see', async () => {
    const customer = await signIn('customer')
    const sent = await send(customer, { ...trip(), vehicleTypeId: cab, expectedTotalPaise: 100 }).expect(409)
    expect(sent.body.code ?? sent.body.error?.code).toBe('PRICE_CHANGED')
  })

  it('hides a ride from everyone else', async () => {
    const ride = await book(await signIn('customer'))
    await call('get', `/rides/${ride.id}`, await signIn('customer')).expect(404)
    await call('get', `/driver/rides/${ride.id}`, await signIn('driver')).expect(404)
    await call('get', '/admin/rides', await signIn('customer')).expect(401)
  })

  it('asks only drivers approved for the service', async () => {
    const driver = await signIn('driver', [])
    const ride = await book(await signIn('customer'))
    expect((await call('get', '/driver/offers', driver).expect(200)).body.data).toEqual([])
    await accept(driver, ride.id).expect(403)
  })

  it('locks the start after five wrong codes', async () => {
    const driver = await signIn('driver')
    const ride = await book(await signIn('customer'))
    await accept(driver, ride.id).expect(200)
    const wrong = ride.startOtp === '1111' ? '2222' : '1111'
    await Promise.all(Array.from({ length: 5 }, () => step(driver, ride.id, { to: 'started', code: wrong }).expect(422)))
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(429)
  })

  it('refuses "at the pickup" from far away', async () => {
    const driver = await signIn('driver')
    const ride = await book(await signIn('customer'))
    await accept(driver, ride.id).expect(200)
    await db.driver.update({ where: { accountId: driver.id }, data: { latitude: 22.8 } })
    await step(driver, ride.id, { to: 'arriving' }).expect(409)
  })

  it('looks for another driver when one gives the ride back', async () => {
    const [first, second] = [await signIn('driver'), await signIn('driver')]
    const ride = await book(await signIn('customer'))
    await accept(first, ride.id).expect(200)
    await call('post', `/driver/rides/${ride.id}/give-back`, first, { reason: 'Flat tyre' }).expect(200)
    await accept(first, ride.id).expect(409)
    await accept(second, ride.id).expect(200)
  })

  it('collects a cancellation fee with the next ride, for the platform', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const cancelled = await book(customer)
    await accept(driver, cancelled.id).expect(200)
    const answer = await call('post', `/rides/${cancelled.id}/cancel`, customer, { reason: 'Late' }).expect(200)
    expect(answer.body.data).toMatchObject({ status: 'cancelled', cancelFeePaise: 2_000 })

    const next = await book(customer)
    await accept(driver, next.id).expect(200)
    await step(driver, next.id, { to: 'started', code: next.startOtp }).expect(200)
    await call('post', `/rides/${next.id}/cancel`, customer).expect(409)
    await step(driver, next.id, { to: 'completed' }).expect(200)
    const done = await seenBy(customer, next.id)
    expect(done).toMatchObject({ duePaise: 2_000, totalPaise: next.totalPaise + 2_000 })
    expect(await balanceOf(driver.id)).toBe(-Math.round(next.totalPaise * 0.2) - 2_000)
  })

  const parcelOf = (payer: 'sender' | 'receiver') => ({
    senderName: 'Asha', senderPhone: '9000000001', receiverName: 'Ravi', receiverPhone: '9000000002',
    goodsTypeId, weightSlotId, payer,
  })

  it('delivers a parcel only with the code of the receiver', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const extra = { service: 'parcel' }
    const parcel = parcelOf('receiver')
    const expectedTotalPaise = (await price(customer, extra)) + 1_500
    const body = { ...trip(extra), vehicleTypeId: cab, expectedTotalPaise, parcel }
    const ride = rideSchema.parse((await send(customer, body).expect(201)).body.data)
    await accept(driver, ride.id).expect(200)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(422)
    await step(driver, ride.id, { to: 'completed', code: ride.dropOtp }).expect(200)
  })

  it('gives a promo code on the fare of a parcel but not on its weight', async () => {
    const code = `P${randomInt(1e8)}`
    await call('post', '/admin/promos', admin, { code, discount: { type: 'percent', bps: 5_000 } }).expect(201)
    const customer = await signIn('customer')
    const extra = { service: 'parcel', promoCode: code }
    const quoted = rideQuoteSchema.parse((await call('post', '/quote', customer, trip(extra)).expect(200)).body.data).vehicles[0]!
    expect(quoted.discountPaise).toBe(Math.floor(quoted.fare.totalPaise / 200) * 100)

    const expectedTotalPaise = quoted.fare.totalPaise + 1_500 - quoted.discountPaise
    const body = { ...trip(extra), vehicleTypeId: cab, parcel: parcelOf('sender'), expectedTotalPaise }
    const ride = rideSchema.parse((await send(customer, body).expect(201)).body.data)
    expect(ride).toMatchObject({ totalPaise: expectedTotalPaise, discountPaise: quoted.discountPaise, fare: { goodsPaise: 1_500 } })
  })

  it('keeps city rides in the city and outstation trips out of it', async () => {
    const customer = await signIn('customer')
    const outstation = { tripType: 'one_way' }
    await call('post', '/quote', customer, trip({ drop: farAway })).expect(409)
    await call('post', '/quote', customer, trip({ service: 'outstation', outstation })).expect(409)
    await call('post', '/quote', customer, trip({ service: 'outstation', outstation, drop: farAway })).expect(200)
  })

  it('starts a scheduled ride near its time and gives up a search without drivers', async () => {
    const customer = await signIn('customer')
    const later = await book(customer, { scheduledFor: new Date(Date.now() + 3_600_000).toISOString() })
    expect(later.status).toBe('scheduled')
    await sweep()
    expect((await seenBy(customer, later.id)).status).toBe('scheduled')

    await db.taxiRide.update({ where: { orderId: later.id }, data: { scheduledFor: new Date(Date.now() + 300_000) } })
    await sweep()
    expect((await seenBy(customer, later.id)).status).toBe('searching')

    // It looks ahead of its time, so a long search alone does not end it.
    await db.taxiRide.update({ where: { orderId: later.id }, data: { searchStartedAt: new Date(Date.now() - 3_600_000) } })
    await sweep()
    expect((await seenBy(customer, later.id)).status).toBe('searching')

    await db.taxiRide.update({ where: { orderId: later.id }, data: { scheduledFor: new Date(Date.now() - 3_600_000) } })
    await sweep()
    expect(await seenBy(customer, later.id)).toMatchObject({ status: 'cancelled', cancelledBy: 'system' })
    expect((await call('get', '/rides/current', customer).expect(200)).body.data).toBeNull()
  })

  /** Books, accepts and finishes a ride. */
  async function finish(customer: Person, driver: Person, extra: object = {}) {
    const ride = await book(customer, extra)
    await accept(driver, ride.id).expect(200)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(200)
    return seenBy(customer, ride.id)
  }
  const pay = async (who: Person, orderId: string) =>
    (await api('post', '/payments', who, { orderId }).expect(201)).body.data as { providerOrderId: string; amountPaise: number }
  const confirm = (who: Person, providerOrderId: string, signature?: string) => {
    const providerPaymentId = `pay_${randomUUID()}`
    return api('post', '/payments/confirm', who, {
      providerOrderId, providerPaymentId, signature: signature ?? hmac(`${providerOrderId}|${providerPaymentId}`, SECRET),
    })
  }
  const settings = (body: object) => call('put', '/admin/settings', admin, taxiSettingsSchema.parse(body)).expect(200)

  it('gives the browser key of the map to admins only, and never the server key', async () => {
    expect((await call('get', '/admin/map', admin).expect(200)).body.data).toEqual({ googleKey: 'for-browsers' })
    await call('get', '/admin/map', await signIn('customer')).expect(401)
  })

  it('settles an online ride only after a checked payment, and gives the tip to the driver', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const ride = await finish(customer, driver, { paymentMethod: 'online' })
    expect(ride).toMatchObject({ status: 'completed', paymentStatus: 'pending' })
    expect(await balanceOf(driver.id)).toBe(0)
    expect((await call('get', '/rides/current', customer).expect(200)).body.data.id).toBe(ride.id)
    const again = { ...trip(), vehicleTypeId: cab, expectedTotalPaise: ride.totalPaise }
    expect((await send(customer, again).expect(409)).body.code).toBe('UNPAID_RIDE')

    const old = await pay(customer, ride.id) // Started before the tip.
    await call('post', `/rides/${ride.id}/tip`, customer, { tipPaise: 1_000 }).expect(200)
    const started = await pay(customer, ride.id)
    expect(started.amountPaise).toBe(ride.totalPaise + 1_000)
    await confirm(customer, started.providerOrderId, 'a'.repeat(64)).expect(400)
    await confirm(await signIn('customer'), started.providerOrderId).expect(404)
    expect(await balanceOf(driver.id)).toBe(0)

    await Promise.all([confirm(customer, started.providerOrderId).expect(200), confirm(customer, started.providerOrderId).expect(200)])
    const earned = ride.totalPaise - Math.round(ride.totalPaise * 0.2) + 1_000
    expect(await balanceOf(driver.id)).toBe(earned)
    expect((await seenBy(customer, ride.id)).paymentStatus).toBe('paid')

    // The older payment arrives as well. The money is not lost: it is the customer's balance.
    await confirm(customer, old.providerOrderId).expect(200)
    expect(await balanceOf(customer.id)).toBe(old.amountPaise)
    expect(await balanceOf(driver.id)).toBe(earned)
  })

  it('believes a webhook only with the right signature', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const ride = await finish(customer, driver, { paymentMethod: 'online' })
    const { providerOrderId } = await pay(customer, ride.id)
    const body = JSON.stringify({
      event: 'payment.captured', payload: { payment: { entity: { id: `pay_${randomUUID()}`, order_id: providerOrderId } } },
    })
    const hook = (signature: string) =>
      request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signature).send(body)
    await hook(hmac(body, 'wrong')).expect(400)
    await hook('').expect(400)
    expect((await seenBy(customer, ride.id)).paymentStatus).toBe('pending')
    await hook(hmac(body, WEBHOOK_SECRET)).expect(200)
    await hook(hmac(body, WEBHOOK_SECRET)).expect(200)
    expect((await seenBy(customer, ride.id)).paymentStatus).toBe('paid')
  })

  it('pays from the balance once, or lets the driver take cash', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const first = await finish(customer, driver, { paymentMethod: 'online' })
    await api('post', '/payments/wallet', customer, { orderId: first.id }).expect(409)
    await postEntry(db, { accountId: customer.id, amountPaise: first.totalPaise * 2, kind: 'topup', reference: `test:${randomUUID()}` })
    const answers = await Promise.all([1, 2, 3].map(() => api('post', '/payments/wallet', customer, { orderId: first.id })))
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409, 409])
    expect(await balanceOf(customer.id)).toBe(first.totalPaise)

    const before = await balanceOf(driver.id)
    const second = await finish(customer, driver, { paymentMethod: 'online' })
    await call('post', `/driver/rides/${second.id}/cash`, driver).expect(200)
    await call('post', `/driver/rides/${second.id}/cash`, driver).expect(409)
    expect(await seenBy(customer, second.id)).toMatchObject({ paymentMethod: 'cash', paymentStatus: 'paid' })
    expect(await balanceOf(driver.id)).toBe(before - Math.round(second.totalPaise * 0.2))
  })

  it('pays out a balance once and returns a refused withdrawal', async () => {
    const driver = await signIn('driver')
    await postEntry(db, { accountId: driver.id, amountPaise: 50_000, kind: 'adjustment', reference: `test:${randomUUID()}` })
    const ask = () => api('post', '/wallet/withdrawals', driver, { amountPaise: 30_000, payTo: { type: 'upi', upiId: 'driver@upi' } })
    const answers = await Promise.all([ask(), ask()])
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 422])
    const wallet = walletSchema.parse((await api('get', '/wallet', driver).expect(200)).body.data)
    expect(wallet.balancePaise).toBe(20_000)
    const { payTo } = await db.withdrawal.findFirstOrThrow({ where: { accountId: driver.id } })
    expect(payTo).not.toContain('driver@upi')
    const path = `/admin/withdrawals/${wallet.withdrawals[0]!.id}/decision`
    await api('post', path, admin, { decision: 'reject', reason: 'Wrong UPI ID' }).expect(200)
    await api('post', path, admin, { decision: 'approve' }).expect(409)
    expect(await balanceOf(driver.id)).toBe(50_000)
  })

  it('takes a promo code off the bill but not off the driver, and only as often as allowed', async () => {
    const code = `T${randomInt(1e8)}`
    const promo = { code, discount: { type: 'flat', paise: 2_000 }, usageLimit: 1 }
    await call('post', '/admin/promos', admin, promo).expect(201)
    const [customer, driver, other] = [await signIn('customer'), await signIn('driver'), await signIn('customer')]
    const full = await price(customer)
    const body = { ...trip(), vehicleTypeId: cab, promoCode: code, expectedTotalPaise: full - 2_000 }
    const both = await Promise.all([send(customer, body), send(other, body)])
    expect(both.map((answer) => answer.status).sort()).toEqual([201, 422])
    const winner = both[0]!.status === 201 ? customer : other
    const ride = rideSchema.parse(both.find((answer) => answer.status === 201)!.body.data)
    await accept(driver, ride.id).expect(200)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(200)
    expect((await seenBy(winner, ride.id)).totalPaise).toBe(full - 2_000)
    // The driver took the lower amount in cash and still earns the full share.
    expect(await balanceOf(driver.id)).toBe(full - Math.round(full * 0.2) - (full - 2_000))
    await call('post', '/quote', await signIn('customer'), trip({ promoCode: code })).expect(422)
  })

  it('lets a driver ask for more and the customer decide', async () => {
    const [customer, driver, other] = [await signIn('customer'), await signIn('driver'), await signIn('driver')]
    const ride = await book(customer)
    const bid = (extraPaise: number) => call('post', `/driver/offers/${ride.id}/bid`, driver, { extraPaise })
    await bid(1_500).expect(422)
    await bid(4_000).expect(422)
    await bid(2_000).expect(200)
    await accept(driver, ride.id).expect(409)
    const { bids } = await seenBy(customer, ride.id)
    expect(bids).toMatchObject([{ driverId: driver.id, totalPaise: ride.totalPaise + 2_000 }])
    await call('post', `/rides/${ride.id}/bids/${driver.id}/accept`, await signIn('customer')).expect(404)
    await call('post', `/rides/${ride.id}/bids/${other.id}/accept`, customer).expect(409)
    const agreed = await call('post', `/rides/${ride.id}/bids/${driver.id}/accept`, customer).expect(200)
    expect(agreed.body.data).toMatchObject({ status: 'accepted', totalPaise: ride.totalPaise + 2_000, bids: [] })

    // The higher price was only for this driver.
    await call('post', `/driver/rides/${ride.id}/give-back`, driver).expect(200)
    expect((await seenBy(customer, ride.id)).totalPaise).toBe(ride.totalPaise)
  })

  it('raises the price or changes the vehicle while searching', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver', ['ride'], 'auto')]
    const ride = await book(customer)
    const boost = (boostPaise: number) => call('post', `/rides/${ride.id}/boost`, customer, { boostPaise })
    expect((await boost(1_000).expect(200)).body.data.totalPaise).toBe(ride.totalPaise + 1_000)
    await boost(1_000).expect(422)
    await boost(1_000_000).expect(422)

    const [choice] = (await call('get', `/rides/${ride.id}/alternatives`, customer).expect(200)).body.data
    expect(choice).toMatchObject({ vehicleTypeId: auto, metersAway: 0 })
    const { vehicleTypeId, totalPaise } = choice
    await call('post', `/rides/${ride.id}/switch`, customer, { vehicleTypeId, expectedTotalPaise: totalPaise - 100 }).expect(409)
    await call('post', `/rides/${ride.id}/switch`, customer, { vehicleTypeId, expectedTotalPaise: totalPaise }).expect(200)
    await accept(driver, ride.id).expect(200)
    expect(await seenBy(customer, ride.id)).toMatchObject({ totalPaise, boostPaise: 0 })
    await boost(2_000).expect(409)
  })

  it('takes a price the customer chose, within its range', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const { vehicles } = rideQuoteSchema.parse((await call('post', '/quote', customer, trip()).expect(200)).body.data)
    const { fare, priceRange, etaMinutes } = vehicles[0]!
    expect(priceRange!.minPaise).toBeLessThan(fare.totalPaise)
    expect(etaMinutes).toBe(1)
    const at = (offeredFarePaise: number) => ({ ...trip(), vehicleTypeId: cab, offeredFarePaise, expectedTotalPaise: offeredFarePaise })
    await send(customer, at(priceRange!.minPaise - 100)).expect(409)
    await send(customer, at(priceRange!.maxPaise + 100)).expect(409)
    const ride = rideSchema.parse((await send(customer, at(priceRange!.minPaise)).expect(201)).body.data)
    expect(ride).toMatchObject({ totalPaise: priceRange!.minPaise, fare: { offeredPaise: priceRange!.minPaise - fare.totalPaise } })
    await accept(driver, ride.id).expect(200)
    await step(driver, ride.id, { to: 'started', code: ride.startOtp }).expect(200)
    await step(driver, ride.id, { to: 'completed' }).expect(200)
    expect(await balanceOf(driver.id)).toBe(-Math.round(priceRange!.minPaise * 0.2))
  })

  it('does not ask a driver again after the customer declined the price', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const ride = await book(customer)
    await call('post', `/driver/offers/${ride.id}/bid`, driver, { extraPaise: 1_000 }).expect(200)
    const reject = (who: Person) => call('post', `/rides/${ride.id}/bids/${driver.id}/reject`, who)
    await reject(await signIn('customer')).expect(404)
    expect((await seenBy(customer, ride.id)).bids).toHaveLength(1)
    expect((await reject(customer).expect(200)).body.data).toMatchObject({ status: 'searching', bids: [] })
    expect((await call('get', '/driver/offers', driver).expect(200)).body.data).toEqual([])
  })

  it('shows vehicles before the drop is known, and free vehicles without their drivers', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const here = `latitude=${pickup.latitude}&longitude=${pickup.longitude}`
    const at = async (query: string) => (await call('get', `/vehicles?${query}`, customer).expect(200)).body.data as { vehicleTypeId: string }[]
    expect((await at(here)).map((one) => one.vehicleTypeId)).toEqual([cab, auto])
    expect((await at(`${here}&service=parcel`)).map((one) => one.vehicleTypeId)).toEqual([cab])
    expect(await at(`latitude=${farAway.latitude}&longitude=${farAway.longitude}`)).toEqual([])
    const near = (await call('get', `/nearby?${here}&vehicleTypeId=${cab}`, customer).expect(200)).body.data as { id: string }[]
    expect(near.length).toBeGreaterThan(0)
    expect(JSON.stringify(near)).not.toContain(driver.id)
  })

  it('lets anyone with the link follow a ride until sharing stops', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const ride = await book(customer)
    await call('post', `/rides/${ride.id}/share`, customer).expect(409)
    await accept(driver, ride.id).expect(200)
    await call('post', `/rides/${ride.id}/share`, await signIn('customer')).expect(404)
    const share = async () => (await call('post', `/rides/${ride.id}/share`, customer).expect(200)).body.data.url as string
    const url = await share()
    expect(await share()).toBe(url)
    const token = url.split('/').pop()!
    await call('get', `/track/${token}`).expect(200).expect('Content-Type', /html/)
    const seen = await call('get', `/shared/${token}`).expect(200)
    expect(sharedRideSchema.parse(seen.body.data)).toMatchObject({ status: 'accepted', isLive: true, driver: 'Test' })
    for (const secret of [ride.startOtp!, 'phone', customer.id, driver.id]) expect(JSON.stringify(seen.body)).not.toContain(secret)
    await call('get', `/shared/${'a'.repeat(32)}`).expect(404)
    await call('delete', `/rides/${ride.id}/share`, customer).expect(200)
    await call('get', `/shared/${token}`).expect(404)
  })

  it('stops new rides for a driver who owes too much', async () => {
    await settings({ maxDriverDebtPaise: 10_000 })
    const driver = await signIn('driver')
    await postEntry(db, { accountId: driver.id, amountPaise: -10_100, kind: 'ride.cash', reference: `test:${randomUUID()}` })
    await book(await signIn('customer'))
    expect((await call('get', '/driver/offers', driver).expect(200)).body.data).toEqual([])
    const add = () => api('post', `/admin/wallets/${driver.id}/adjustments`, admin, { amountPaise: 5_000, note: 'Cash handed in' }).set('Idempotency-Key', 'same-key-1')
    await add().expect(201)
    await add().expect(201)
    expect(await balanceOf(driver.id)).toBe(-5_100)
    await settings({})
  })

  it('rewards an invitation once', async () => {
    await settings({ referral: { isEnabled: true, rides: 1, referrerPaise: 5_000, invitedPaise: 2_500 } })
    const [friend, customer, driver] = [await signIn('customer'), await signIn('customer'), await signIn('driver')]
    const { code } = (await call('get', '/referral', friend).expect(200)).body.data
    await call('post', '/referral', friend, { code }).expect(422)
    await call('post', '/driver/referral', driver, { code }).expect(422)
    await call('post', '/referral', customer, { code }).expect(200)
    await call('post', '/referral', customer, { code }).expect(409)
    await finish(customer, driver)
    await finish(customer, driver)
    expect(await balanceOf(friend.id)).toBe(5_000)
    expect(await balanceOf(customer.id)).toBe(2_500)
    await settings({})
  })

  it('keeps chat between the two people of a live ride', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const ride = await book(customer)
    const say = (who: Person, base: string) => call('post', `${base}/rides/${ride.id}/messages`, who, { text: 'Hello' })
    await say(customer, '').expect(409)
    await accept(driver, ride.id).expect(200)
    await say(customer, '').expect(201)
    expect((await say(driver, '/driver').expect(201)).body.data.map((one: { isMine: boolean }) => one.isMine)).toEqual([false, true])
    await call('get', `/rides/${ride.id}/messages`, await signIn('customer')).expect(404)

    // The number on the chat button, the ticks, and a message sent again after a lost answer.
    const id = randomUUID()
    const again = () => call('post', `/driver/rides/${ride.id}/messages`, driver, { id, text: 'At the gate' }).expect(201)
    await again()
    await again()
    expect((await seenBy(customer, ride.id)).unread).toBe(2)
    expect((await call('get', `/rides/${ride.id}/messages`, customer).expect(200)).body.data).toHaveLength(3)
    expect((await seenBy(customer, ride.id)).unread).toBe(0)
    const ticks = (await call('get', `/driver/rides/${ride.id}/messages`, driver).expect(200)).body.data as { isSeen: boolean }[]
    expect(ticks.map((one) => one.isSeen)).toEqual([true, true, true])
    await call('post', `/rides/${ride.id}/cancel`, customer, { reason: 'x' }).expect(200)
    await say(driver, '/driver').expect(409)
  })

  it('shows one alert per person to our team, and answers tickets', async () => {
    const customer = await signIn('customer')
    await call('post', '/contacts', customer, { name: 'Asha', phone: '9000000001' }).expect(201)
    const press = () => call('post', '/sos', customer, { location: { latitude: 22.7, longitude: 75.8 } }).expect(201)
    const ids = [(await press()).body.data.id, (await press()).body.data.id]
    expect(ids[0]).toBe(ids[1])
    const list = (await call('get', '/admin/sos', admin).expect(200)).body.data as { id: string; contacts: object[] }[]
    expect(list.find((one) => one.id === ids[0])?.contacts).toHaveLength(1)
    await call('post', `/admin/sos/${ids[0]}`, admin, { status: 'resolved' }).expect(200)
    expect((await press()).body.data.id).not.toBe(ids[0])

    const ticket = (await call('post', '/tickets', customer, { category: 'Lost item', text: 'I left my bag.' }).expect(201)).body.data
    await call('post', `/tickets/${ticket.id}/messages`, await signIn('customer'), { text: 'Hi' }).expect(404)
    await call('post', `/admin/tickets/${ticket.id}/messages`, admin, { text: 'We found it.', status: 'closed' }).expect(201)
    expect((await call('get', '/tickets', customer).expect(200)).body.data[0]).toMatchObject({ status: 'closed', messages: [{}, { isStaff: true }] })
  })

  it('rents out the last vehicle once and bills the return', async () => {
    const save = async (path: string, body: object) => (await call('post', `/admin${path}`, admin, body).expect(201)).body.data.id as string
    const storeId = await save('/rental-stores', {
      name: `Store ${randomUUID()}`, address: 'MG Road, Indore', phone: '9000000003', latitude: 22.7, longitude: 75.8,
    })
    const packageId = randomUUID()
    const vehicleId = await save('/rental-vehicles', {
      name: `Swift ${randomUUID()}`, seats: 5, storeIds: [storeId], unitsPerStore: 1, advanceBps: 2_500,
      packages: [{ id: packageId, label: '24 hours', hours: 24, pricePaise: 200_000, includedKm: 100, extraHourPaise: 10_000, extraKmPaise: 1_000 }],
    })
    const pickupAt = new Date(Date.now() + 3 * 3_600_000).toISOString()
    const rent = (who: Person) =>
      call('post', '/rentals', who, { vehicleId, storeId, packageId, pickupAt, expectedTotalPaise: 200_000 }).set('Idempotency-Key', randomUUID())
    // Keeping it two hours longer costs two hours more.
    const returnAt = new Date(new Date(pickupAt).getTime() + 26 * 3_600_000).toISOString()
    const long = { vehicleId, storeId, packageId, pickupAt, returnAt, expectedTotalPaise: 200_000 }
    await call('post', '/rentals', await signIn('customer'), long).set('Idempotency-Key', randomUUID()).expect(409)
    const people = [await signIn('customer'), await signIn('customer')]
    const answers = await Promise.all(people.map(rent))
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409])
    const at = answers.findIndex((answer) => answer.status === 201)
    const customer = people[at]!
    const rental = rentalSchema.parse(answers[at]!.body.data)
    expect(rental).toMatchObject({ status: 'pending', duePaise: 50_000 })

    const move = (body: object) => call('post', `/admin/rentals/${rental.id}/step`, admin, body)
    await move({ to: 'confirmed' }).expect(200)
    const handover = { to: 'handed_over', registrationNumber: 'MP09CD1234', meterStart: 1_000, isLicenceChecked: true }
    await move(handover).expect(409)
    await confirm(customer, (await pay(customer, rental.id)).providerOrderId).expect(200)
    await move({ ...handover, isLicenceChecked: false }).expect(422)
    await move(handover).expect(200)
    await call('post', `/rentals/${rental.id}/cancel`, customer).expect(409)
    await call('post', `/rentals/${rental.id}/end`, customer).expect(200)
    await move({ to: 'completed', meterEnd: 900 }).expect(422)
    const done = rentalSchema.parse((await move({ to: 'completed', meterEnd: 1_120 }).expect(200)).body.data)
    expect(done).toMatchObject({ duePaise: 170_000, bill: { extraKm: 20, totalPaise: 220_000 } })
    await call('post', `/admin/rentals/${rental.id}/cash`, admin).expect(200)
    await call('post', `/admin/rentals/${rental.id}/cash`, admin).expect(409)

    // A late cancellation keeps the fee; an unpaid booking frees the vehicle.
    const next = rentalSchema.parse((await rent(customer).expect(201)).body.data)
    await confirm(customer, (await pay(customer, next.id)).providerOrderId).expect(200)
    await call('post', `/rentals/${next.id}/cancel`, customer, { reason: 'Changed' }).expect(200)
    expect(await balanceOf(customer.id)).toBe(40_000)
    const unpaid = rentalSchema.parse((await rent(customer).expect(201)).body.data)
    await db.taxiRental.update({ where: { orderId: unpaid.id }, data: { createdAt: new Date(Date.now() - 3_600_000) } })
    await releaseUnpaidRentals()
    expect((await call('get', `/rentals/${unpaid.id}`, customer).expect(200)).body.data.status).toBe('cancelled')
  })

  it('reports rides and drivers to the admin', async () => {
    const [customer, driver] = [await signIn('customer'), await signIn('driver')]
    const report = async () => taxiReportSchema.parse((await call('get', '/admin/report', admin).expect(200)).body.data).total
    const before = await report()
    const ride = await finish(customer, driver)
    const after = await report()
    expect(after.completed - before.completed).toBe(1)
    expect(after.billedPaise - before.billedPaise).toBe(ride.totalPaise)
    expect(after.platformPaise - before.platformPaise).toBe(Math.round(ride.totalPaise * 0.2))
    const drivers = taxiDriverSchema.array().parse((await call('get', '/admin/drivers', admin).expect(200)).body.data)
    expect(drivers.find((one) => one.id === driver.id)).toMatchObject({ completed: 1, balancePaise: -Math.round(ride.totalPaise * 0.2) })
    for (const path of ['/passengers', '/reviews', '/tickets', '/rentals', '/rental-quotes', '/promos']) {
      await call('get', `/admin${path}`, admin).expect(200)
      await call('get', `/admin${path}`, customer).expect(401)
    }
    await call('get', '/config', customer).expect(200)
    await call('get', '/nearby?latitude=22.72&longitude=75.86', customer).expect(200)
  })

  // Last, because the other tests expect exactly the two vehicles above.
  it('shows a driver on a motorcycle as a bike, also before a vehicle is chosen', async () => {
    const customer = await signIn('customer')
    await signIn('driver', ['ride'], 'motorcycle')
    const near = (await call('get', '/nearby?latitude=22.72&longitude=75.86', customer).expect(200)).body.data as { vehicle: string }[]
    expect(near.map((one) => one.vehicle)).toContain('motorcycle')

    const type = { name: `Bike ${randomUUID().slice(0, 8)}`, services: ['ride'], driverVehicles: ['motorcycle', 'scooter'], sortOrder: 9 }
    const { id: vehicleTypeId } = (await call('post', '/admin/vehicle-types', admin, type).expect(201)).body.data as { id: string }
    const { cityId } = await db.taxiFare.findFirstOrThrow({ where: { vehicleTypeId: cab } })
    await call('post', '/admin/fares', admin, { vehicleTypeId, cityId, service: 'ride', rule: { basePaise: 2_500 } }).expect(201)
    const vehicles = (await call('get', '/vehicles?latitude=22.72&longitude=75.86', customer).expect(200)).body.data as object[]
    expect(vehicles).toContainEqual(expect.objectContaining({ vehicleTypeId, kind: 'bike', etaMinutes: 1 }))
  })
})
