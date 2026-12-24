import { describe, expect, it, vi } from 'vitest'
import { INSIGHT_DAYS, storeInsightsQuerySchema, storeInsightsSchema } from '@contracts/grocery/partner'
import { dayInIndia, insightsOf, type CountedOrder } from '../partner.service'

// The sums read no database. The file they are in does, so the client is left out and nothing connects.
vi.mock('@/config/database', () => ({ db: {} }))

const id = (n: number) => `0198c0de-0000-7000-8000-${String(n).padStart(12, '0')}`
const dal = { productId: id(1), name: 'Toor dal', pricePaise: 16_000 }
const rice = { productId: id(2), name: 'Basmati rice', pricePaise: 9_000 }
const salt = { productId: id(3), name: 'Salt', pricePaise: 2_500 }

/** An order with a 10% commission and Rs 30 of delivery and fees on top of the products. */
function order(at: string, status: string, lines: (typeof dal & { quantity: number })[], paymentMethod = 'cash'): CountedOrder {
  const itemsPaise = lines.reduce((sum, line) => sum + line.quantity * line.pricePaise, 0)
  return { createdAt: new Date(at), status, itemsPaise, totalPaise: itemsPaise + 3_000, commissionPaise: itemsPaise / 10, paymentMethod, lines }
}

const week = { from: '2026-12-22', to: '2026-12-24' }
const orders = [
  order('2026-12-22T10:00:00+05:30', 'delivered', [{ ...dal, quantity: 2 }, { ...rice, quantity: 1 }]),
  order('2026-12-23T09:00:00+05:30', 'delivered', [{ ...rice, quantity: 3 }]),
  order('2026-12-23T12:00:00+05:30', 'cancelled_by_customer', [{ ...salt, quantity: 4 }]),
  order('2026-12-24T08:00:00+05:30', 'preparing', [{ ...salt, quantity: 1 }]),
]
const onSale = [
  { id: salt.productId, name: 'Salt' },
  { id: id(4), name: 'Atta' },
  { id: rice.productId, name: 'Basmati rice' },
]

describe('days in India', () => {
  it('puts an order on the day it was placed in India, not in UTC', () => {
    expect(dayInIndia(new Date('2026-12-23T18:29:59.000Z'))).toBe('2026-12-23')
    expect(dayInIndia(new Date('2026-12-23T18:30:00.000Z'))).toBe('2026-12-24')
  })

  it('needs both days, in order, and at most 90 of them', () => {
    expect(storeInsightsQuerySchema.parse(week)).toEqual(week)
    expect(storeInsightsQuerySchema.safeParse({ from: '2026-12-24' }).success).toBe(false)
    expect(storeInsightsQuerySchema.safeParse({}).success).toBe(false)
    expect(storeInsightsQuerySchema.safeParse({ from: '2026-12-24', to: '2026-12-23' }).success).toBe(false)
    expect(storeInsightsQuerySchema.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(false)
    // 26 September to 24 December is 90 days with both counted in.
    expect(storeInsightsQuerySchema.safeParse({ from: '2026-09-26', to: '2026-12-24' }).success).toBe(true)
    expect(storeInsightsQuerySchema.safeParse({ from: '2026-09-25', to: '2026-12-24' }).success).toBe(false)
    expect(INSIGHT_DAYS).toBe(90)
  })
})

describe('insights of a store', () => {
  const all = insightsOf(week, orders, onSale)

  it('counts orders without the cancelled ones, and money from the delivered ones', () => {
    expect(all).toMatchObject({
      orders: 3,
      delivered: 2,
      cancelled: 1,
      // 2 dal + 1 rice = 410, and 3 rice = 270.
      salesPaise: 68_000,
      commissionPaise: 6_800,
      sharePaise: 61_200,
      averageOrderPaise: 34_000,
      isPartial: false,
    })
  })

  it('counts the cash of a delivered order with its delivery and fees', () => {
    expect(all.cashPaise).toBe(68_000 + 2 * 3_000)
    const online = insightsOf(week, [order('2026-12-22T10:00:00+05:30', 'delivered', [{ ...dal, quantity: 1 }], 'online')], [])
    expect(online).toMatchObject({ salesPaise: 16_000, cashPaise: 0 })
  })

  it('has every day of the period, also the empty ones, and the days add up to the total', () => {
    expect(all.days.map(({ day, orders, salesPaise, cancelled }) => [day, orders, salesPaise, cancelled])).toEqual([
      ['2026-12-22', 1, 41_000, 0],
      ['2026-12-23', 1, 27_000, 1],
      ['2026-12-24', 1, 0, 0],
    ])
    for (const key of ['orders', 'delivered', 'cancelled', 'salesPaise', 'commissionPaise', 'sharePaise', 'cashPaise'] as const) {
      expect(all.days.reduce((sum, day) => sum + day[key], 0)).toBe(all[key])
    }
    expect(insightsOf({ from: '2026-12-24', to: '2026-12-24' }, [], []).days).toHaveLength(1)
  })

  it('leaves out orders placed outside the days', () => {
    const late = order('2026-12-25T00:00:00+05:30', 'delivered', [{ ...dal, quantity: 9 }])
    const early = order('2026-12-21T23:59:59+05:30', 'delivered', [{ ...dal, quantity: 9 }])
    expect(insightsOf(week, [...orders, late, early], onSale)).toEqual(all)
  })

  it('ranks products by the packs sold in delivered orders', () => {
    expect(all.topProducts).toEqual([
      { productId: rice.productId, name: 'Basmati rice', quantity: 4, salesPaise: 36_000 },
      { productId: dal.productId, name: 'Toor dal', quantity: 2, salesPaise: 32_000 },
    ])
    const many = Array.from({ length: 12 }, (_, n) => order('2026-12-22T10:00:00+05:30', 'delivered', [{ productId: id(100 + n), name: `P${n}`, pricePaise: 100, quantity: n + 1 }]))
    const top = insightsOf(week, many, []).topProducts
    expect(top).toHaveLength(10)
    expect(top[0]).toMatchObject({ name: 'P11', quantity: 12 })
  })

  it('shows a renamed product under its newest name', () => {
    const renamed = [
      order('2026-12-23T09:00:00+05:30', 'delivered', [{ ...dal, name: 'Toor dal premium', quantity: 1 }]),
      order('2026-12-22T09:00:00+05:30', 'delivered', [{ ...dal, quantity: 1 }]),
    ]
    expect(insightsOf(week, renamed, []).topProducts).toEqual([{ productId: dal.productId, name: 'Toor dal premium', quantity: 2, salesPaise: 32_000 }])
  })

  it('lists products on sale that were in no delivered order, by name', () => {
    // Salt was only in a cancelled order and in one that is still being packed.
    expect(all.unsold).toEqual([
      { id: id(4), name: 'Atta' },
      { id: salt.productId, name: 'Salt' },
    ])
    expect(all.unsoldCount).toBe(2)
    const shelf = Array.from({ length: 60 }, (_, n) => ({ id: id(200 + n), name: `Item ${String(n).padStart(2, '0')}` }))
    const large = insightsOf(week, [], shelf)
    expect(large.unsold).toHaveLength(50)
    expect(large.unsoldCount).toBe(60)
  })

  it('is all zero without orders, says when orders were left out, and fits the contract', () => {
    const none = insightsOf(week, [], [], true)
    expect(none).toMatchObject({ orders: 0, salesPaise: 0, averageOrderPaise: 0, topProducts: [], isPartial: true })
    expect(storeInsightsSchema.safeParse(all).success).toBe(true)
    expect(storeInsightsSchema.safeParse(none).success).toBe(true)
  })

  it('does not change what it was given', () => {
    const before = JSON.stringify([orders, onSale])
    insightsOf(week, orders, onSale)
    expect(JSON.stringify([orders, onSale])).toBe(before)
  })
})
