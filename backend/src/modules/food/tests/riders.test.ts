import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { assertTransition } from '@/core/orders/order-flow'
import { claimDriver, isBusy, overStates } from '@/core/dispatch/busy'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { finalStates, releaseFlow, waitingForDriver } from '../food.flow'
import { accept, changeStatus, driverScope, follow, offers, release, resend, restaurantScope } from '../orders.service'
import { askPartners, closePartners } from '../push'

vi.mock('../push', () => ({ askPartners: vi.fn(), closePartners: vi.fn(), closeRestaurant: vi.fn(), tellRestaurant: vi.fn() }))
vi.mock('@/config/logger', () => ({ logger: { info: vi.fn() } }))
vi.mock('@/core/location/route', () => ({ cityMinutes: () => 7, measureRoute: vi.fn(async () => ({ meters: 1, minutes: 9, polyline: '' })) }))
vi.mock('@/core/dispatch/busy', async (original) => ({ ...(await original<object>()), claimDriver: vi.fn(), isBusy: vi.fn() }))
vi.mock('@/core/orders/orders.service', () => ({ changeOrderStatus: vi.fn(), createOrder: vi.fn() }))
vi.mock('@/core/partners-kyc/drivers', () => ({
  readyDriver: async () => ({ vehicleType: 'scooter', latitude: 22.72, longitude: 75.86, locatedAt: new Date() }),
}))
vi.mock('../bulk.service', () => ({ bulkTerms: vi.fn(), refusedOrders: async () => new Set() }))
vi.mock('../quote.service', () => ({ couponHistory: vi.fn(), priceCart: vi.fn() }))
vi.mock('../settings.service', () => ({ getSettings: vi.fn() }))
vi.mock('@/config/database', () => {
  const db = {
    foodOrder: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() },
    order: { findUniqueOrThrow: vi.fn() },
    driver: { findMany: async () => [], findUnique: vi.fn() },
    $executeRaw: vi.fn(),
    $transaction: (run: (tx: unknown) => unknown) => run(db),
  }
  return { db }
})

/** An order accepted an hour ago, as it comes from the database. */
function order(id: string, status: string, driverId: string | null = null) {
  const at = new Date(Date.now() - 3_600_000)
  const events = [{ fromStatus: 'preparing', toStatus: status, reason: null, createdAt: at }]
  return {
    orderId: id,
    driverId,
    number: 'F1234567',
    restaurantId: 'shop',
    restaurant: { name: 'Kitchen', latitude: 22.72, longitude: 75.86 },
    items: [],
    customerName: 'Asha',
    customerPhone: '9000000009',
    order: { status, events },
    acceptedAt: at,
    createdAt: at,
    review: null,
    riderPayPaise: 4_000,
    bill: {},
    address: {},
  }
}
const holds = (row: ReturnType<typeof order> | null) => vi.mocked(db.foodOrder.findFirst).mockResolvedValue(row as never)
const restaurant = restaurantScope('shop', 'owner')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(isBusy).mockResolvedValue(false)
  vi.mocked(claimDriver).mockResolvedValue(true)
  vi.mocked(db.foodOrder.updateMany).mockResolvedValue({ count: 1 })
})

describe('one food order at a time', () => {
  it('is over for core in the same statuses as here', () => {
    expect([...overStates].sort()).toEqual([...finalStates].sort())
  })

  it('offers nothing and accepts nothing while the driver holds one', async () => {
    vi.mocked(isBusy).mockResolvedValue(true)
    vi.mocked(claimDriver).mockResolvedValue(false)
    await expect(offers('busy')).resolves.toEqual([])
    await expect(accept('busy', 'o1')).rejects.toMatchObject({ code: 'HAS_ORDER' })
    expect(db.foodOrder.updateMany).not.toHaveBeenCalled()
  })
})

describe('asking the drivers again', () => {
  it('works while nobody has the order, once every 30 seconds', async () => {
    holds(order('o2', 'preparing'))
    const first = await resend(restaurant, 'o2')
    expect(Date.now() - Date.parse(first.askedAt!)).toBeLessThan(5_000)
    // The partners' phones ring again.
    expect(askPartners).toHaveBeenCalledExactlyOnceWith('o2', expect.objectContaining({ radiusKm: 10 }))
    await expect(resend(restaurant, 'o2')).rejects.toMatchObject({ statusCode: 429, code: 'RESEND_TOO_SOON' })
  })

  it('is refused once a driver has it, before it is accepted and after pickup', async () => {
    for (const row of [order('o3', 'preparing', 'rider'), order('o3', 'created'), order('o3', 'picked_up')]) {
      holds(row)
      await expect(resend(restaurant, 'o3')).rejects.toMatchObject({ statusCode: 409, code: 'NOT_WAITING' })
    }
  })
})

describe('giving an order back', () => {
  it('lets the move from the restaurant go back to where it came from, and nowhere else', () => {
    for (const to of waitingForDriver) expect(() => assertTransition(releaseFlow, 'reached_pickup', to)).not.toThrow()
    expect(() => assertTransition(releaseFlow, 'picked_up', 'preparing')).toThrow()
  })

  it('puts a reached order back and does not offer it to the same driver again', async () => {
    holds(order('o4', 'reached_pickup', 'rider'))
    vi.mocked(changeOrderStatus).mockImplementation(async ({ alsoSave }) => {
      await alsoSave!(db as never, {} as never)
      return {} as never
    })
    await release('rider', 'o4', 'Flat tyre')
    const { skip } = vi.mocked(askPartners).mock.calls[0]![1]
    expect([skip!('rider'), skip!('other')]).toEqual([true, false])
    expect(closePartners).not.toHaveBeenCalled()
    expect(changeOrderStatus).toHaveBeenCalledWith(expect.objectContaining({ flow: releaseFlow, to: 'preparing' }))
    expect(db.foodOrder.updateMany).toHaveBeenCalledWith({ where: { orderId: 'o4', driverId: 'rider' }, data: { driverId: null } })

    vi.mocked(db.foodOrder.findMany).mockResolvedValue([order('o4', 'preparing')] as never)
    await expect(offers('rider')).resolves.toEqual([])
    const [other] = await offers('other')
    expect(other).toMatchObject({ id: 'o4', next: [], customer: { phone: null } })
  })

  it('keeps the status of an order the driver had not reached yet', async () => {
    holds(order('o5', 'confirmed', 'rider'))
    vi.mocked(db.order.findUniqueOrThrow).mockResolvedValue({ status: 'confirmed' } as never)
    await release('rider', 'o5', '')
    expect(changeOrderStatus).not.toHaveBeenCalled()
  })

  it('is refused once the food is picked up', async () => {
    holds(order('o6', 'picked_up', 'rider'))
    vi.mocked(db.order.findUniqueOrThrow).mockResolvedValue({ status: 'picked_up' } as never)
    await expect(release('rider', 'o6', '')).rejects.toMatchObject({ code: 'CANNOT_RELEASE' })
  })

  it('stops a move by a driver who no longer has the order', async () => {
    holds(order('o7', 'ready_for_pickup', 'rider'))
    vi.mocked(db.foodOrder.updateMany).mockResolvedValue({ count: 0 })
    vi.mocked(changeOrderStatus).mockImplementation(async ({ alsoSave }) => {
      await alsoSave!(db as never, { status: 'ready_for_pickup' } as never)
      return {} as never
    })
    await expect(changeStatus(driverScope('rider'), 'o7', { to: 'picked_up' })).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
  })
})

describe('following an order', () => {
  const onItsWay = (status: string, driverId: string | null) => ({
    ...order(`way-${status}`, status, driverId),
    address: { location: { latitude: 22.7, longitude: 75.8 } },
    cancelPolicy: {},
    distanceKm: 5,
    restaurant: { latitude: 22.72, longitude: 75.86, name: 'Kitchen', prepMinutes: 90 },
  })
  const riderAt = (minutesAgo: number) =>
    vi.mocked(db.driver.findUnique).mockResolvedValue({ latitude: 22.71, longitude: 75.85, locatedAt: new Date(Date.now() - minutesAgo * 60_000) } as never)

  it('tells the customer where the rider is and is going', async () => {
    riderAt(1)
    holds(onItsWay('preparing', 'rider'))
    expect((await follow('asha', 'a')).track).toMatchObject({ leg: 'to_restaurant', minutes: 42, rider: { latitude: 22.71 }, road: '' })
    holds(onItsWay('picked_up', 'rider'))
    expect((await follow('asha', 'b')).track).toMatchObject({ leg: 'to_customer', minutes: 7 })
    // Only their own order is looked for.
    expect(db.foodOrder.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: { AND: [{ order: { customerId: 'asha' } }, { orderId: 'b' }] } }))
  })

  it('hides an old position, and says nothing once the order is finished', async () => {
    riderAt(11)
    holds(onItsWay('preparing', 'rider'))
    expect((await follow('asha', 'c')).track).toMatchObject({ leg: 'to_restaurant', rider: null, road: '' })
    holds(onItsWay('delivered', 'rider'))
    expect((await follow('asha', 'd')).track).toBeNull()
  })
})
