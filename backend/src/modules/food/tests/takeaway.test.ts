import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cartSchema, foodSettingsSchema } from '@contracts/food'
import { db } from '@/config/database'
import { assertTransition } from '@/core/orders/order-flow'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { flowOf, nextStates } from '../food.flow'
import { orderWords } from '../notifications.rules'
import { accept, adminScope, changeStatus, customerScope, get, offers, resend, restaurantScope } from '../orders.service'
import { askPartners, closePartners, closeRestaurant } from '../push'
import { priceCart } from '../quote.service'

vi.mock('../push', () => ({ askPartners: vi.fn(), closePartners: vi.fn(), closeRestaurant: vi.fn(), tellRestaurant: vi.fn() }))
vi.mock('@/config/logger', () => ({ logger: { error: vi.fn(), info: vi.fn() } }))
vi.mock('@/core/dispatch/busy', () => ({ claimDriver: async () => true, isBusy: async () => false }))
vi.mock('@/core/orders/orders.service', () => ({ changeOrderStatus: vi.fn(), createOrder: vi.fn() }))
vi.mock('@/core/partners-kyc/drivers', () => ({
  readyDriver: async () => ({ vehicleType: 'scooter', latitude: 22.72, longitude: 75.86, locatedAt: new Date() }),
}))
vi.mock('../bulk.service', () => ({ bulkTerms: vi.fn(), refusedOrders: async () => new Set() }))
// The shared rule for captains is saved, and has a base amount: a takeaway must not pay it.
vi.mock('@/core/settings/captain-pay', () => ({
  getCaptainPay: async () => ({ delivery: { basePaise: 4_500, includedKm: 3, perKmPaise: 600, incentive: { isEnabled: false, minOrderPaise: 0, bps: 0 } } }),
}))
vi.mock('../settings.service', () => ({
  getSettings: async () =>
    foodSettingsSchema.parse({
      gstBps: 500,
      platformFeePaise: 1_000,
      delivery: {
        customer: { basePaise: 2_500, includedKm: 3, perKmPaise: 500 },
        rider: { basePaise: 3_000, includedKm: 3, perKmPaise: 600 },
      },
      riderIncentive: { isEnabled: true, bps: 1_000, minOrderPaise: 0 },
    }),
}))
vi.mock('@/config/database', () => {
  const db = {
    foodOrder: { findFirst: vi.fn(), findMany: vi.fn(async () => []), count: vi.fn(async () => 0), update: vi.fn(async () => ({ driverId: null })), updateMany: vi.fn(async () => ({ count: 0 })) },
    foodRestaurant: { findFirst: vi.fn() },
    foodItem: { findMany: vi.fn() },
    foodZone: { findMany: vi.fn(async () => []) },
    driver: { findMany: async () => [] },
    $executeRaw: vi.fn(),
    $transaction: (run: (tx: unknown) => unknown) => run(db),
  }
  return { db }
})

const itemId = '11111111-1111-4111-8111-111111111111'
const restaurantId = '22222222-2222-4222-8222-222222222222'
const shop = {
  id: restaurantId, name: 'Kitchen', latitude: 22.72, longitude: 75.86, priceIncludesGst: false, serviceRadiusKm: null,
  isAcceptingOrders: true, isActive: true, status: 'approved', pausedUntil: null, openingHours: {}, holidays: [],
}
const dish = {
  id: itemId, name: 'Paneer', pricePaise: 20_000, foodType: 'veg', approvalStatus: 'approved', isDeleted: false, isAvailable: true,
  category: { isActive: true, approvalStatus: 'approved' }, variants: [], addons: [], minQuantity: 1, maxQuantity: 0,
  priceIncludesGst: null, isFreeDelivery: false, packagingPaise: 0, packagingUnits: 1, mealTimes: [], availableDays: [],
}
const row = (status: string, more: object = {}) => ({
  orderId: 'o1', number: 'F1234567', restaurantId, restaurant: shop, items: [], customerName: 'Asha', customerPhone: '9000000009',
  driverId: null, isTakeaway: true, deliveryOtp: '1234', paymentMethod: 'cash', paymentStatus: 'due', cancelPolicy: {},
  order: { status, customerId: 'c1', totalPaise: 22_180n, events: [] }, acceptedAt: null, createdAt: new Date(), review: null,
  riderPayPaise: 0, restaurantPaise: 18_900, bill: {}, address: {}, ...more,
})
const holds = (order: ReturnType<typeof row>) => vi.mocked(db.foodOrder.findFirst).mockResolvedValue(order as never)
const kitchen = restaurantScope(restaurantId, 'owner')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(changeOrderStatus).mockImplementation(async ({ flow, to, alsoSave }) => {
    const { order } = (await db.foodOrder.findFirst()) as unknown as ReturnType<typeof row>
    assertTransition(flow, order.status, to)
    await alsoSave?.(db as never, order as never)
    return {} as never
  })
})

describe('takeaway: the steps', () => {
  it('goes from the kitchen to the customer, and never to a delivery partner', () => {
    expect(nextStates('restaurant', 'created', true)).toEqual(['confirmed', 'cancelled_by_restaurant'])
    expect(nextStates('restaurant', 'confirmed', true)).toEqual(['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'])
    expect(nextStates('restaurant', 'preparing', true)).toEqual(['ready_for_pickup', 'cancelled_by_restaurant'])
    expect(nextStates('restaurant', 'ready_for_pickup', true)).toEqual(['delivered', 'cancelled_by_restaurant'])
    expect(nextStates('restaurant', 'delivered', true)).toEqual([])
    const all = Object.values(flowOf(true).transitions).flat()
    for (const state of ['reached_pickup', 'picked_up', 'reached_drop']) expect(all).not.toContain(state)
    for (const from of ['confirmed', 'preparing', 'ready_for_pickup'] as const) expect(nextStates('driver', from, true)).toEqual([])
  })

  it('lets the customer cancel only until the food is ready', () => {
    expect(nextStates('customer', 'preparing', true)).toEqual(['cancelled_by_customer'])
    expect(nextStates('customer', 'ready_for_pickup', true)).toEqual([])
  })
})

describe('takeaway: the restaurant', () => {
  it('accepts it without asking any delivery partner', async () => {
    holds(row('created'))
    await changeStatus(kitchen, 'o1', { to: 'confirmed' })
    expect(closeRestaurant).toHaveBeenCalled()
    expect(askPartners).not.toHaveBeenCalled()
    expect(closePartners).not.toHaveBeenCalled()
  })

  it('marks it delivered without a code, and it is then paid', async () => {
    holds(row('ready_for_pickup'))
    await changeStatus(kitchen, 'o1', { to: 'delivered' })
    expect(db.foodOrder.update).toHaveBeenCalledExactlyOnceWith({
      where: { orderId: 'o1' }, data: { deliveredAt: expect.any(Date), paymentStatus: 'paid' },
    })
    await expect(changeStatus(adminScope('staff'), 'o1', { to: 'delivered' })).resolves.toBeDefined()
  })

  it('cannot do that before the food is ready, for a delivery, or as the customer', async () => {
    holds(row('preparing'))
    await expect(changeStatus(kitchen, 'o1', { to: 'delivered' })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' })
    holds(row('ready_for_pickup'))
    await expect(changeStatus(customerScope('c1'), 'o1', { to: 'delivered' })).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
    holds(row('ready_for_pickup', { isTakeaway: false }))
    await expect(changeStatus(kitchen, 'o1', { to: 'delivered' })).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
    expect(db.foodOrder.update).not.toHaveBeenCalled()
  })

  it('cannot ask delivery partners for it', async () => {
    holds(row('ready_for_pickup'))
    await expect(resend(kitchen, 'o1')).rejects.toMatchObject({ code: 'NOT_WAITING' })
  })
})

describe('takeaway: everyone else', () => {
  it('is not offered to a delivery partner, who cannot take it either', async () => {
    await offers('rider')
    expect(db.foodOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ isTakeaway: false }) }))
    await expect(accept('rider', 'o1')).rejects.toMatchObject({ code: 'ORDER_TAKEN' })
    expect(db.foodOrder.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ isTakeaway: false }) }))
  })

  it('gives the customer no delivery code', async () => {
    holds(row('confirmed'))
    expect(await get(customerScope('c1'), 'o1')).toMatchObject({ isTakeaway: true, deliveryOtp: null })
    holds(row('confirmed', { isTakeaway: false }))
    expect(await get(customerScope('c1'), 'o1')).toMatchObject({ isTakeaway: false, deliveryOtp: '1234' })
  })

  it('tells the customer to come, also when the admin wrote words about a rider', () => {
    const saved = { ready_for_pickup: { isEnabled: true, title: 'Packed', message: 'The rider is coming.' } }
    const order = { number: 'F1', reason: '' }
    expect(orderWords(saved, 'ready_for_pickup', { ...order, isTakeaway: true }).message).toContain('Collect it from the restaurant')
    expect(orderWords(saved, 'ready_for_pickup', order)).toEqual({ title: 'Packed', message: 'The rider is coming.' })
  })
})

describe('takeaway: the price', () => {
  const cart = (more: object) => cartSchema.parse({ restaurantId, lines: [{ itemId, quantity: 1 }], ...more })
  beforeEach(() => {
    vi.mocked(db.foodRestaurant.findFirst).mockResolvedValue(shop as never)
    vi.mocked(db.foodItem.findMany).mockResolvedValue([dish] as never)
  })

  it('has no delivery fee, no tip and no pay for a rider, and needs no address', async () => {
    const { quote, riderPayPaise } = await priceCart('c1', cart({ isTakeaway: true, tipPaise: 5_000 }))
    // 200 + 10 GST + 10 fee + 1.80 GST
    expect(quote.bill).toMatchObject({ deliveryPaise: 0, waivedDeliveryPaise: 0, tipPaise: 0, totalPaise: 22_180 })
    expect(riderPayPaise).toBe(0)
    expect(quote.problem).toBe('')
  })

  it('can be far away, unlike a delivery, which also needs an address', async () => {
    const location = { latitude: 23.26, longitude: 77.41 }
    expect((await priceCart('c1', cart({ isTakeaway: true, location }))).quote.problem).toBe('')
    expect((await priceCart('c1', cart({ location }))).quote.problem).toContain('delivers up to')
    await expect(priceCart('c1', cart({}))).rejects.toMatchObject({ statusCode: 422 })
  })

  it('refuses a delivery outside the zones of the admin, but not a takeaway', async () => {
    const square = (from: number, to: number) => [[from, 75.8], [to, 75.8], [to, 75.9], [from, 75.9]].map(([latitude, longitude]) => ({ latitude, longitude }))
    const zone = (from: number, to: number) => vi.mocked(db.foodZone.findMany).mockResolvedValueOnce([{ id: 'z1', name: 'Indore', polygon: square(from, to) }] as never)
    const location = { latitude: 22.721, longitude: 75.861 } // beside the restaurant

    zone(22.7, 22.8)
    expect((await priceCart('c1', cart({ location }))).quote.problem).toBe('')
    zone(23.7, 23.8)
    expect((await priceCart('c1', cart({ location }))).quote.problem).toContain('not available at this address')
    zone(23.7, 23.8)
    expect((await priceCart('c1', cart({ isTakeaway: true, location }))).quote.problem).toBe('')
  })
})
