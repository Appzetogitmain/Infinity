import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { earnings, summary } from '../money.service'
import { addDays, dayIn, lastDay, toDate } from '../rules'

vi.mock('@/config/database', () => ({
  db: {
    $queryRaw: vi.fn(),
    fitnessMembership: { findMany: vi.fn(), count: vi.fn() },
    fitnessPayout: { groupBy: vi.fn(), findMany: vi.fn() },
    fitnessSession: { count: vi.fn() },
    fitnessBooking: { count: vi.fn() },
    fitnessVisit: { count: vi.fn() },
    fitnessPackage: { findMany: vi.fn(async () => []) },
    fitnessCouponUse: { findMany: vi.fn(async () => []) },
  },
}))

const today = dayIn(new Date())
/** Rs 1000 a month without a joining fee, at 10% commission. */
const member = (planName: string, months: number, startedDaysAgo: number, more = {}) => {
  const startDay = addDays(today, -startedDaysAgo)
  return {
    venueId: 'v1', planName, months, joiningFeePaise: 0, commissionBps: 1_000, refundPaise: 0, frozenDays: 0, freezeFrom: null, freezeTo: null,
    startDay: toDate(startDay), endDay: toDate(lastDay(startDay, months)), order: { status: 'active', totalPaise: BigInt(months * 100_000) }, ...more,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(db.$queryRaw).mockResolvedValue([])
  vi.mocked(db.fitnessPayout.groupBy).mockResolvedValue([] as never)
  vi.mocked(db.fitnessPayout.findMany).mockResolvedValue([])
})

describe('earnings', () => {
  it('are split by plan, and the plans add up to the total', async () => {
    vi.mocked(db.fitnessMembership.findMany).mockResolvedValue([
      member('Monthly', 1, 40), member('Quarterly', 3, 40), member('Quarterly', 3, 0),
      member('Quarterly', 3, 40, { order: { status: 'cancelled', totalPaise: 300_000n }, refundPaise: 250_000 }),
    ] as never)
    const found = await earnings('v1')
    expect(found.plans).toEqual([
      { name: 'Quarterly', sold: 3, earnedPaise: 150_000, laterPaise: 500_000 }, { name: 'Monthly', sold: 1, earnedPaise: 100_000, laterPaise: 0 },
    ])
    expect(found.plans.reduce((sum, plan) => sum + plan.earnedPaise, 0)).toBe(found.membershipsPaise)
    expect(found.plans.reduce((sum, plan) => sum + plan.laterPaise, 0)).toBe(found.laterPaise)
    expect(found.duePaise).toBe(225_000)
  })
})

describe('the home page', () => {
  it('counts memberships that end within 7 days, today included', async () => {
    await summary('v1')
    const asked = vi.mocked(db.fitnessMembership.count).mock.calls.map(([query]) => query?.where?.endDay).find(Boolean)
    expect(asked).toEqual({ gte: toDate(today), lte: toDate(addDays(today, 6)) })
  })
})
