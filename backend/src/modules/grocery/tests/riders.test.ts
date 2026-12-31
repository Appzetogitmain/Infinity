import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deliveryLimitsSchema } from '@contracts/grocery/delivery'
import { db } from '@/config/database'
import { assertTransition } from '@/core/orders/order-flow'
import { claimDriver, isBusy, overStates } from '@/core/dispatch/busy'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { finalStates, groceryFlow, nextStates, releaseFlow, waitingForDriver } from '../grocery.flow'
import { accept, changeStatus, driverScope, offers, resend } from '../orders.service'
import { insightsOf, storeScope } from '../partner.service'
import { askPartners, closePartners } from '../push'

vi.mock('../push', () => ({ askPartners: vi.fn(), closePartners: vi.fn(), closeStore: vi.fn(), tellStore: vi.fn() }))
vi.mock('@/config/logger', () => ({ logger: { info: vi.fn() } }))
vi.mock('@/core/dispatch/busy', async (original) => ({ ...(await original<object>()), claimDriver: vi.fn(), isBusy: vi.fn() }))
vi.mock('@/core/orders/orders.service', () => ({ changeOrderStatus: vi.fn(), createOrder: vi.fn() }))
vi.mock('@/core/partners-kyc/drivers', () => ({
  readyDriver: async () => ({ latitude: 22.72, longitude: 75.86, locatedAt: new Date() }),
}))
vi.mock('@/config/database', () => {
  const db = {
    groceryOrder: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), update: vi.fn() },
    order: { count: vi.fn() },
    driver: { findMany: async () => [] },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    $transaction: (run: (tx: unknown) => unknown) => run(db),
  }
  return { db }
})

/** An order the store accepted an hour ago, as it comes from the database. */
function order(id: string, status: string, driverId: string | null = null) {
  const at = new Date(Date.now() - 3_600_000)
  return {
    orderId: id,
    driverId,
    number: 'G1234567',
    storeId: 'shop',
    store: { name: 'Mart', latitude: 22.72, longitude: 75.86 },
    items: [],
    customerName: 'Asha',
    customerPhone: '9000000009',
    order: { status, events: [{ toStatus: 'confirmed', reason: null, createdAt: at }] },
    createdAt: at,
    review: null,
    riderPayPaise: 0,
    bill: {},
    address: {},
  }
}
const holds = (row: ReturnType<typeof order>) => vi.mocked(db.groceryOrder.findFirst).mockResolvedValue(row as never)
/** Who the locked row says has the order. */
const taker = (driverId: string | null) => vi.mocked(db.$queryRaw).mockResolvedValue([{ driverId }] as never)
const store = storeScope('shop', 'owner')
const inMove = (status: string) =>
  vi.mocked(changeOrderStatus).mockImplementation(async ({ alsoSave }) => {
    await alsoSave!(db as never, { status } as never)
    return {} as never
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(isBusy).mockResolvedValue(false)
  vi.mocked(claimDriver).mockResolvedValue(true)
  vi.mocked(db.order.count).mockResolvedValue(1)
})

describe('grocery delivery partners in the order flow', () => {
  it('may reach, take and deliver, and nothing else', () => {
    expect(nextStates('driver', 'confirmed')).toEqual(['reached_pickup'])
    expect(nextStates('driver', 'preparing')).toEqual(['reached_pickup'])
    expect(nextStates('driver', 'ready_for_pickup')).toEqual(['reached_pickup', 'picked_up'])
    expect(nextStates('driver', 'reached_pickup')).toEqual(['picked_up'])
    expect(nextStates('driver', 'picked_up')).toEqual(['reached_drop', 'delivered'])
    expect(nextStates('driver', 'created')).toEqual([])
  })

  it('takes handing over and delivering away from the store', () => {
    expect(nextStates('store', 'confirmed', true)).toEqual(['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'])
    expect(nextStates('store', 'ready_for_pickup', true)).toEqual(['cancelled_by_restaurant'])
    expect(nextStates('store', 'reached_pickup', true)).toEqual(['cancelled_by_restaurant'])
    expect(nextStates('store', 'picked_up', true)).toEqual([])
    // Without one the store still delivers, and the admin can always close an order.
    expect(nextStates('store', 'ready_for_pickup')).toContain('picked_up')
    expect(nextStates('admin', 'picked_up', true)).toEqual(['delivered'])
  })

  it('can return an order to what it was before the partner reached the store', () => {
    for (const to of waitingForDriver) expect(() => assertTransition(releaseFlow, 'reached_pickup', to)).not.toThrow()
    for (const from of waitingForDriver) expect(() => assertTransition(groceryFlow, from, 'reached_pickup')).not.toThrow()
  })

  it('pays nothing until an admin saves an amount', () => {
    expect(deliveryLimitsSchema.parse({}).riderPayPaise).toBe(0)
  })
})

describe('taking a grocery order', () => {
  it('is over for core in the same statuses as here', () => {
    expect([...overStates].sort()).toEqual([...finalStates].sort())
  })

  it('is one at a time', async () => {
    vi.mocked(isBusy).mockResolvedValue(true)
    vi.mocked(claimDriver).mockResolvedValue(false)
    await expect(offers('busy')).resolves.toEqual([])
    await expect(accept('busy', 'o1')).rejects.toMatchObject({ code: 'HAS_ORDER' })
    expect(db.groceryOrder.update).not.toHaveBeenCalled()
  })

  it('gives the order to one partner only, and only while it waits', async () => {
    taker('someone')
    await expect(accept('rider', 'o1')).rejects.toMatchObject({ code: 'ORDER_TAKEN' })
    taker(null)
    vi.mocked(db.order.count).mockResolvedValue(0)
    await expect(accept('rider', 'o1')).rejects.toMatchObject({ code: 'ORDER_TAKEN' })
    expect(db.groceryOrder.update).not.toHaveBeenCalled()
    // Nothing was taken, so no card is taken from another phone.
    expect(closePartners).not.toHaveBeenCalled()
  })

  it('shows offers without the phone number of the customer', async () => {
    vi.mocked(db.groceryOrder.findMany).mockResolvedValue([order('o2', 'preparing')] as never)
    const [offer] = await offers('rider')
    expect(offer).toMatchObject({ id: 'o2', next: [], riderPayPaise: 0, customer: { phone: '' } })
    expect(offer!.storeLocation).toEqual({ latitude: 22.72, longitude: 75.86 })
    expect(offer!.askedAt).not.toBeNull()
  })
})

describe('the store once a partner has the order', () => {
  it('cannot mark it picked up, also when the partner took it a moment ago', async () => {
    holds(order('o3', 'ready_for_pickup', 'rider'))
    await expect(changeStatus(store, 'o3', { to: 'picked_up' })).rejects.toMatchObject({ code: 'NOT_ALLOWED' })

    holds(order('o3', 'ready_for_pickup'))
    taker('rider')
    inMove('ready_for_pickup')
    await expect(changeStatus(store, 'o3', { to: 'picked_up' })).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
  })

  it('cannot ask the partners again', async () => {
    holds(order('o4', 'preparing', 'rider'))
    await expect(resend(store, 'o4')).rejects.toMatchObject({ code: 'NOT_WAITING' })
    holds(order('o4', 'preparing'))
    await expect(resend(store, 'o4')).resolves.toMatchObject({ driver: null, riderPayPaise: null })
    expect(askPartners).toHaveBeenCalledExactlyOnceWith('o4', expect.objectContaining({ radiusKm: 10 }))
  })

  it('stops a move by a partner who no longer has it', async () => {
    holds(order('o5', 'ready_for_pickup', 'rider'))
    taker(null)
    inMove('ready_for_pickup')
    await expect(changeStatus(driverScope('rider'), 'o5', { to: 'picked_up' })).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
  })
})

describe('the cash of a delivered order', () => {
  it('is in the hands of the store only when the store delivered it', () => {
    const sold = {
      createdAt: new Date('2026-12-24T08:00:00Z'),
      status: 'delivered',
      itemsPaise: 1_000,
      totalPaise: 1_200,
      commissionPaise: 100,
      paymentMethod: 'cash',
      lines: [],
    }
    const day = { from: '2026-12-24', to: '2026-12-24' }
    expect(insightsOf(day, [sold, { ...sold, driverId: 'rider' }], [])).toMatchObject({ salesPaise: 2_000, cashPaise: 1_200 })
  })
})
