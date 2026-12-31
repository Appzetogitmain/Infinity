import { describe, expect, it } from 'vitest'
import { startOfDate } from '@/core/booking/hours'
import { between, isLate, lastDays, lastMonths, moneyOf, paymentOf, profitKeys, profitOf, shopsOf, trendsOf, type BoardRow } from '../board'

const at = (day: string, hour = 12) => new Date(startOfDate(day) + hour * 3_600_000)
/** Order LND10245 of the operating guide: Rs 775.60, of which the captains get Rs 50. */
const row = (more: Partial<BoardRow> & { status?: string; customerId?: string; deliveredAt?: Date } = {}): BoardRow => {
  const { status = 'completed', customerId = 'asha', deliveredAt = at('2026-12-11'), ...rest } = more
  return {
    orderId: 'o', number: 'LND10245', shopId: 's1', origin: 'app', guestPhone: '', createdAt: at('2026-12-10'), firstDueAt: at('2026-12-11', 16), servicePaise: 75_560, discountPaise: 5000, pickupPaise: 3000, returnPaise: 3000, platformPaise: 1000, spentPaise: 0,
    paidPaise: 77_560, refundPaise: 0, offlinePaise: 0, commissionBps: 1200, pickupBy: 'infinity', returnBy: 'infinity', payBy: 'online', couponUse: null, tasks: [{ payPaise: 2500 }, { payPaise: 2500 }], claims: [],
    shop: { id: 's1', name: 'FreshWash', city: 'Indore' }, items: [{ service: 'wash_fold', linePaise: 50_560, unit: 'kg', accepted: 6400, declared: 5000, isAccepted: true }],
    order: { status, customerId, events: [{ toStatus: 'accepted', createdAt: at('2026-12-10', 12.1) }, ...(status === 'completed' ? [{ toStatus: 'delivered', createdAt: deliveredAt }] : [])] }, ...rest,
  } as unknown as BoardRow
}

describe('the numbers of the admin', () => {
  it('splits the money so that nothing is lost, and leaves out what was not delivered', () => {
    const money = moneyOf([row(), row({ status: 'processing' })], [])
    expect(money).toMatchObject({ orders: 1, revenuePaise: 77_560, ridersPaise: 5000, grams: 6400, commissionPaise: Math.round(70_560 * 0.12) })
    expect(money.shopPaise + money.ridersPaise + money.platformPaise).toBe(77_560)
    expect(money.profitPaise).toBe(money.platformPaise)
  })
  it('counts the commission of plans, and only the complaints that Infinity pays', () => {
    const plans = [{ createdAt: at('2026-12-10'), refundPaise: 50_000, commissionBps: 1000, order: { totalPaise: 150_000n } }]
    const money = moneyOf([row({ claims: [{ refundPaise: 1000, paidBy: 'shop' }, { refundPaise: 300, paidBy: 'infinity' }] })], plans)
    expect(money).toMatchObject({ plansPaise: 100_000, planCommissionPaise: 10_000, claimsPaise: 1300, ourClaimsPaise: 300, profitPaise: money.platformPaise + 10_000 - 300 })
  })
  it('says how an order was paid', () => {
    expect(paymentOf(row())).toBe('paid')
    expect(paymentOf(row({ paidPaise: 0 }))).toBe('due')
    const nothing = { servicePaise: 0, discountPaise: 0, pickupPaise: 0, returnPaise: 0, platformPaise: 0 }
    expect(paymentOf(row({ ...nothing, refundPaise: 77_560 }))).toBe('refunded')
    expect(paymentOf(row({ ...nothing, paidPaise: 0 }))).toBe('not_needed')
    // A part that went back does not make it a refunded order.
    expect(paymentOf(row({ paidPaise: 80_000, refundPaise: 2440 }))).toBe('paid')
  })
  it('is late only after the end of the first window', () => {
    expect(isLate(row({ deliveredAt: at('2026-12-11', 18) }))).toBe(false)
    expect(isLate(row({ deliveredAt: at('2026-12-11', 18.1) }))).toBe(true)
    expect(isLate(row({ status: 'processing' }))).toBe(false)
  })
  it('knows new customers from those who come back', () => {
    const rows = [row(), row({ customerId: 'ravi', createdAt: at('2026-11-30') }), row({ customerId: 'ravi', createdAt: at('2026-12-01') }), row({ customerId: 'old' }), row({ customerId: 'shop', guestPhone: '9000000009' })]
    const { months, days } = trendsOf(rows, ['2026-12-09', '2026-12-10'], ['2026-11', '2026-12'], new Set(['old']))
    expect(months.map(({ orders, newCustomers, repeatCustomers }) => [orders, newCustomers, repeatCustomers])).toEqual([[1, 1, 0], [4, 2, 2]])
    expect(days).toMatchObject([{ orders: 0, hours: 0 }, { orders: 3, hours: 24 }])
  })
  it('ranks shops and counts what they missed', () => {
    const other = { shopId: 's2', shop: { id: 's2', name: 'Royal', city: 'Indore' } }
    expect(shopsOf([row({ ...other, status: 'expired' }), row({ ...other, status: 'cancelled' }), row()])).toMatchObject([
      { name: 'FreshWash', orders: 1, delivered: 1, acceptMinutes: 6 }, { name: 'Royal', orders: 2, delivered: 0, missed: 1, cancelled: 2, revenuePaise: 0 },
    ])
  })
  it('counts days and months in India', () => {
    const now = Date.parse('2026-12-31T19:00:00Z') // half past midnight of 1 January in India
    expect(lastDays(2, now)).toEqual(['2026-12-31', '2027-01-01'])
    expect(lastMonths(2, now)).toEqual(['2026-12', '2027-01'])
    expect(profitKeys({ month: '2028-02' }).keys).toHaveLength(29)
    expect(profitKeys({ year: '2026' })).toMatchObject({ from: '2026-01-01', to: '2026-12-31' })
    expect(profitOf(['2026-11', '2026-12'], [row()], []).map(({ orders }) => orders)).toEqual([0, 1])
    expect(between({ from: '2026-12-31', to: '2026-12-31' })).toEqual({ gte: new Date('2026-12-30T18:30:00Z'), lt: new Date('2026-12-31T18:30:00Z') })
    expect(between({})).toBeUndefined()
  })
})
