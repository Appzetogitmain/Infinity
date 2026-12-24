import { describe, expect, it } from 'vitest'
import { gatewayStatusSchema, minimumWithdrawalSchema, orderReportQuerySchema, reportStates } from '@contracts/food/finance'
import { foodStates } from '@contracts/food'
import { contains, gatewayState, monthsOfYear, periodRange } from '../finance'
import { requestProblem } from '../withdrawals'

describe('the days of a report', () => {
  it('start and end at midnight in India, both days included', () => {
    const { start, end } = periodRange({ from: '2026-12-01', to: '2026-12-02' })
    expect(start?.toISOString()).toBe('2026-11-30T18:30:00.000Z')
    expect(end?.toISOString()).toBe('2026-12-02T18:30:00.000Z')
  })

  it('have no limit on a side that is left out', () => {
    expect(periodRange({})).toEqual({ start: undefined, end: undefined })
    expect(periodRange({ to: '2026-12-02' }).start).toBeUndefined()
  })

  it('cannot end before they start', () => {
    expect(orderReportQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success).toBe(false)
    expect(orderReportQuerySchema.parse({ from: '2026-12-01' })).toMatchObject({ by: 'placed', page: 1, limit: 25 })
  })
})

describe('the year month by month', () => {
  it('stops at this month and fills the months without an order', () => {
    const months = monthsOfYear('2026-03-09', [{ month: '2026-02', orders: 2, totalPaise: 50_000 }])
    expect(months.map(({ month }) => month)).toEqual(['2026-01', '2026-02', '2026-03'])
    expect(months.map(({ totalPaise }) => totalPaise)).toEqual([0, 50_000, 0])
  })
})

describe('the statuses of the order report', () => {
  it('hold every order status exactly once', () => {
    expect(Object.values(reportStates).flat().sort()).toEqual([...foodStates].sort())
  })
})

describe('the payment gateway page', () => {
  const saved = (keys: Record<string, string>) => Object.fromEntries(Object.entries(keys).map(([name, value]) => [name, { value }]))

  it('counts the keys of the chosen mode only', () => {
    const live = saved({ RAZORPAY_LIVE_KEY_ID: 'a', RAZORPAY_LIVE_KEY_SECRET: 'b' })
    expect(gatewayState(live)).toMatchObject({ mode: 'test', hasKeyId: false, hasKeySecret: false })
    expect(gatewayState({ ...live, ...saved({ RAZORPAY_MODE: 'live' }) })).toMatchObject({ mode: 'live', hasKeyId: true, hasKeySecret: true })
  })

  it('counts the override pair when it is of the same mode', () => {
    const pair = saved({ RAZORPAY_KEY_ID: 'rzp_test_sample', RAZORPAY_KEY_SECRET: 'b' })
    expect(gatewayState(pair)).toMatchObject({ hasKeyId: true, hasKeySecret: true })
    expect(gatewayState({ ...pair, ...saved({ RAZORPAY_MODE: 'live' }) })).toMatchObject({ hasKeyId: false, hasKeySecret: false })
  })

  it('never answers with a key', () => {
    const answer = { canRead: true, onlineOrders: 0, ...gatewayState(saved({ RAZORPAY_TEST_KEY_ID: 'sample-id', RAZORPAY_WEBHOOK_SECRET: 'sample-hook' })) }
    expect(gatewayStatusSchema.parse(answer)).toEqual(answer)
    expect(JSON.stringify(answer)).not.toContain('sample')
  })
})

describe('the smallest payout request', () => {
  const balance = { duePaise: 50_000, openPaise: 0, open: 0 }

  it('refuses less than the minimum and allows the minimum itself', () => {
    expect(requestProblem(9_999, balance, 10_000)).toMatchObject({ field: 'amountPaise', message: 'The smallest payout you can ask for is Rs 100.00.' })
    expect(requestProblem(10_000, balance, 10_000)).toBeNull()
  })

  it('is no limit until an admin sets one', () => {
    expect(minimumWithdrawalSchema.parse({})).toEqual({ minimumPaise: 0 })
    expect(requestProblem(1, balance)).toBeNull()
  })
})

describe('words in a search box', () => {
  it('look for % and _ as they are', () => {
    expect(contains('50%_a')).toBe('%50\\%\\_a%')
  })
})
