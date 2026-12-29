import { beforeEach, describe, expect, it, vi } from 'vitest'
import { placeGroceryOrderSchema } from '@contracts/grocery'
import { db } from '@/config/database'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import { adminScope, amountDue, cancelUnanswered, changeStatus, customerScope, get, onPaid } from '../orders.service'
import { storeScope } from '../partner.service'
import { tellStore } from '../push'

vi.mock('../push', () => ({ askPartners: vi.fn(), closePartners: vi.fn(), closeStore: vi.fn(), tellStore: vi.fn() }))
vi.mock('../settings.service', () => ({ getSettings: async () => ({ unansweredMinutes: 15 }) }))
vi.mock('@/config/logger', () => ({ logger: { info: vi.fn() } }))
vi.mock('@/core/orders/orders.service', () => ({ changeOrderStatus: vi.fn(), createOrder: vi.fn() }))
vi.mock('@/core/payments/wallet', () => ({ postEntry: vi.fn() }))
vi.mock('@/config/database', () => ({
  db: {
    groceryOrder: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    driver: { findMany: async () => [] },
    $queryRaw: vi.fn(),
  },
}))

/** A new online order of Rs 250, as it comes from the database. */
function holds(paymentStatus: string, paymentMethod = 'online') {
  const at = new Date()
  const order = { status: 'created', customerId: 'asha', totalPaise: 25_000n, events: [] }
  const row = { orderId: 'o1', driverId: null, store: { name: 'Mart' }, items: [], bill: {}, order, createdAt: at, paymentMethod, paymentStatus }
  vi.mocked(db.groceryOrder.findFirst).mockResolvedValue(row as never)
  vi.mocked(db.groceryOrder.findUnique).mockResolvedValue(row as never)
  vi.mocked(db.$queryRaw).mockResolvedValue([{ driverId: null, paymentMethod, paymentStatus }] as never)
  vi.mocked(changeOrderStatus).mockImplementation(async ({ alsoSave }) => {
    await alsoSave!(db as never, order as never)
    return {} as never
  })
}
const savedStatus = () => vi.mocked(db.groceryOrder.update).mock.calls.at(-1)?.[0].data.paymentStatus

beforeEach(() => void vi.clearAllMocks())

describe('a grocery order that is paid online', () => {
  it('can be chosen when ordering, and nothing else but cash', () => {
    const way = placeGroceryOrderSchema.shape.paymentMethod
    expect(['cash', 'online', 'wallet'].map((name) => way.safeParse(name).success)).toEqual([true, true, false])
  })

  it('asks for its total once, and not for a cash order', async () => {
    holds('due')
    expect(await amountDue(db as never, 'o1')).toBe(25_000)
    for (const [status, method] of [['paid', 'online'], ['not_needed', 'online'], ['due', 'cash']] as const) {
      holds(status, method)
      await expect(amountDue(db as never, 'o1')).rejects.toMatchObject({ code: 'NOTHING_TO_PAY' })
    }
  })

  it('goes to the store when it is paid, and only the first time', async () => {
    vi.useFakeTimers()
    vi.mocked(db.groceryOrder.updateMany).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
    expect(await onPaid(db as never, 'o1', 25_000)).toBe(true)
    expect(await onPaid(db as never, 'o1', 25_000)).toBe(false)
    expect(vi.mocked(db.groceryOrder.updateMany).mock.calls[0]![0].where).toEqual({
      orderId: 'o1', paymentMethod: 'online', paymentStatus: 'due', order: { totalPaise: 25_000 },
    })
    vi.runAllTimers()
    vi.useRealTimers()
    expect(tellStore).toHaveBeenCalledTimes(1)
  })

  it('can only be cancelled until it is paid', async () => {
    holds('due')
    expect((await get(adminScope('boss'), 'o1')).next).toEqual(['cancelled_by_restaurant', 'cancelled_by_admin'])
    await expect(changeStatus(adminScope('boss'), 'o1', { to: 'confirmed' })).rejects.toMatchObject({ code: 'NOT_PAID' })
    expect(JSON.stringify(storeScope('shop', 'owner').where)).toContain('"paymentStatus":{"in":["due","not_needed"]}')
    holds('paid')
    expect((await get(adminScope('boss'), 'o1')).next).toContain('confirmed')
  })

  it('gives the money back to the balance when a paid one is cancelled, and nothing when it was not paid', async () => {
    holds('paid')
    await changeStatus(customerScope('asha'), 'o1', { to: 'cancelled_by_customer' })
    expect(savedStatus()).toBe('refunded')
    expect(postEntry).toHaveBeenCalledWith(db, { accountId: 'asha', amountPaise: 25_000, kind: 'refund', reference: 'grocery-refund:o1' })

    vi.mocked(postEntry).mockClear()
    for (const method of ['online', 'cash']) {
      holds('due', method)
      await changeStatus(customerScope('asha'), 'o1', { to: 'cancelled_by_customer' })
      expect(savedStatus()).toBe('not_needed')
    }
    expect(postEntry).not.toHaveBeenCalled()
  })

  it('is cancelled with its own reason when nobody pays', async () => {
    holds('due')
    vi.mocked(db.groceryOrder.findMany).mockResolvedValue([{ orderId: 'o1', paymentMethod: 'online', paymentStatus: 'due' }] as never)
    expect(await cancelUnanswered()).toBe(1)
    expect(vi.mocked(changeOrderStatus).mock.calls[0]![0].reason).toBe('It was not paid in time.')
  })
})
