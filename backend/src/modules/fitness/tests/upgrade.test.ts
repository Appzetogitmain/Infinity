import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import { cancelOwn, onMembershipPaid, quote } from '../memberships.service'
import { addDays, dayIn, lastDay, toDate } from '../rules'

vi.mock('@/core/orders/orders.service', () => ({ changeOrderStatus: vi.fn(), createOrder: vi.fn() }))
vi.mock('@/core/payments/wallet', () => ({ postEntry: vi.fn() }))
vi.mock('@/core/audit/audit', () => ({ recordAudit: vi.fn() }))
vi.mock('@/config/database', () => ({
  db: {
    fitnessMembership: { findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), count: vi.fn(async () => 1), update: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
    fitnessUpgrade: { findUnique: vi.fn(), count: vi.fn(async () => 0) },
    fitnessPlan: { findFirst: vi.fn() },
    fitnessVenueClosure: { findMany: vi.fn(async () => []) },
    fitnessBooking: { findMany: vi.fn(async () => []) },
    $queryRaw: vi.fn(),
  },
}))

const today = dayIn(new Date())
/** A membership of Rs 3,000 for 30 days that started ten days ago, so 20 or so days are left. */
function member(status = 'active', more = {}) {
  const startDay = addDays(today, -10)
  const row = {
    orderId: 'old', venueId: 'gym', venue: { closures: [] }, planId: 'p', planName: 'Monthly', months: 1, startDay: toDate(startDay), endDay: toDate(addDays(startDay, 29)),
    frozenDays: 0, freezeDays: 0, freezeFrom: null, freezeTo: null, joiningFeePaise: 0, refundUnused: true, paymentStatus: 'paid', refundPaise: 0, createdAt: new Date(),
    order: { status, customerId: 'asha', totalPaise: 300_000n }, ...more,
  }
  vi.mocked(db.fitnessMembership.findFirst).mockResolvedValue(row as never)
  vi.mocked(db.fitnessMembership.findUniqueOrThrow).mockResolvedValue(row as never)
  vi.mocked(changeOrderStatus).mockImplementation(async ({ alsoSave }) => {
    await alsoSave?.(db as never, row.order as never)
    return {} as never
  })
}
const plan = (pricePaise: number) => vi.mocked(db.fitnessPlan.findFirst).mockResolvedValue({ id: 'q', venueId: 'gym', months: 3, pricePaise, joiningFeePaise: 50_000 } as never)

beforeEach(() => void vi.clearAllMocks())

describe('an upgrade', () => {
  it('takes the unused days off the price, and asks for no joining fee again', async () => {
    member()
    plan(900_000)
    // 30 days, eleven of them used with today: 19 left at Rs 100 each.
    expect(await quote('asha', 'q', today, 'old')).toEqual({
      pricePaise: 900_000, joiningFeePaise: 0, creditPaise: 190_000, totalPaise: 710_000, startDay: today, endDay: lastDay(today, 3),
    })
    expect((await quote('asha', 'q', today)).totalPaise).toBe(900_000)
  })
  it('needs a better plan, today, and a membership that is running', async () => {
    member()
    plan(300_000)
    await expect(quote('asha', 'q', today, 'old')).rejects.toMatchObject({ code: 'NOT_HIGHER' })
    plan(900_000)
    await expect(quote('asha', 'q', addDays(today, 1), 'old')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    for (const wrong of ['frozen', 'expired', 'cancelled']) {
      member(wrong)
      await expect(quote('asha', 'q', today, 'old'), wrong).rejects.toMatchObject({ code: 'NOT_ALLOWED' })
    }
  })
  it('is not paid once the old membership was given back, so its value never counts twice', async () => {
    vi.mocked(db.fitnessUpgrade.findUnique).mockResolvedValue({ toId: 'new', fromId: 'old' } as never)
    member('cancelled')
    expect(await onMembershipPaid(db as never, 'new', 710_000)).toBe(false)
    expect(db.fitnessMembership.updateMany).not.toHaveBeenCalled()
    member('active')
    expect(await onMembershipPaid(db as never, 'new', 710_000)).toBe(true)
  })
  it('keeps the old membership from being given back while it waits for payment', async () => {
    member()
    vi.mocked(db.fitnessUpgrade.count).mockResolvedValueOnce(1)
    await expect(cancelOwn('asha', 'old', '')).rejects.toMatchObject({ code: 'UPGRADE_OPEN' })
    expect(postEntry).not.toHaveBeenCalled()
  })
})
