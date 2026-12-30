import { describe, expect, it } from 'vitest'
import { bulkRulesSchema, orderDeskQuerySchema } from '@contracts/food/order-desk'
import { bulkReason, mayCarry } from '../bulk'
import { dailyTrend, dayEnd, dayStart, lastDays, lastMonths, periodStart, profitRange, rankZones, yearStart } from '../order-desk'

const line = (quantity: number, itemId = 'a', variantName = '') => ({ itemId, variantName, quantity })
const rules = (changes: object) => bulkRulesSchema.parse({ isEnabled: true, minAmountPaise: 300_000, minQuantity: 20, ...changes })

describe('what makes an order bulk', () => {
  it('is never bulk while the rules are off, which they are until an admin saves them', () => {
    expect(bulkReason(bulkRulesSchema.parse({}), { itemsPaise: 9_000_000, lines: [line(500)] })).toBeNull()
    expect(bulkReason(rules({ isEnabled: false }), { itemsPaise: 9_000_000, lines: [line(500)] })).toBeNull()
  })

  it('counts from the exact amount', () => {
    expect(bulkReason(rules({}), { itemsPaise: 299_999, lines: [line(1)] })).toBeNull()
    expect(bulkReason(rules({}), { itemsPaise: 300_000, lines: [line(1)] })).toBe('amount')
  })

  it('counts the quantity of one dish in one size, over all its lines', () => {
    const small = { itemsPaise: 1_000 }
    expect(bulkReason(rules({}), { ...small, lines: [line(19)] })).toBeNull()
    expect(bulkReason(rules({}), { ...small, lines: [line(20)] })).toBe('quantity')
    expect(bulkReason(rules({}), { ...small, lines: [line(12), line(8)] })).toBe('quantity')
    expect(bulkReason(rules({}), { ...small, lines: [line(12), line(12, 'b'), line(12, 'a', 'Large')] })).toBeNull()
  })

  it('does not use a trigger that is left empty', () => {
    expect(bulkReason(rules({ minAmountPaise: null }), { itemsPaise: 9_000_000, lines: [line(1)] })).toBeNull()
    expect(bulkReason(rules({ minQuantity: null }), { itemsPaise: 1_000, lines: [line(500)] })).toBeNull()
  })

  it('refuses rules that are on without a trigger', () => {
    expect(bulkRulesSchema.safeParse({ isEnabled: true }).success).toBe(false)
    expect(bulkRulesSchema.safeParse({ isEnabled: false }).success).toBe(true)
    expect(bulkRulesSchema.safeParse({ isEnabled: true, minQuantity: 1 }).success).toBe(false)
  })
})

describe('who may carry a bulk order', () => {
  it('is everyone without a list, and otherwise only the vehicles on it', () => {
    expect(mayCarry('bicycle', [])).toBe(true)
    expect(mayCarry('bicycle', ['auto', 'car'])).toBe(false)
    expect(mayCarry('car', ['auto', 'car'])).toBe(true)
  })
})

describe('days in India', () => {
  // 01:00 on 1 January in India is still 31 December in UTC.
  const newYear = Date.parse('2026-12-31T19:30:00Z')

  it('starts a day at midnight in India', () => {
    expect(dayStart('2026-12-24').toISOString()).toBe('2026-12-23T18:30:00.000Z')
    expect(dayEnd('2026-12-24').toISOString()).toBe('2026-12-24T18:30:00.000Z')
  })

  it('knows the day and the year in India, not in UTC', () => {
    expect(periodStart('today', newYear)).toEqual(dayStart('2027-01-01'))
    expect(yearStart(newYear)).toEqual(dayStart('2027-01-01'))
    expect(periodStart('year', newYear)).toEqual(dayStart('2027-01-01'))
  })

  it('counts a week and a month back from now, and all time from the beginning', () => {
    expect(periodStart('week', newYear)?.toISOString()).toBe('2026-12-24T19:30:00.000Z')
    expect(periodStart('month', newYear)?.toISOString()).toBe('2026-12-01T19:30:00.000Z')
    expect(periodStart('overall', newYear)).toBeNull()
  })
})

describe('the filters of the order lists', () => {
  it('refuses ranges that end before they start', () => {
    expect(orderDeskQuerySchema.safeParse({ from: '2026-12-24', to: '2026-12-24' }).success).toBe(true)
    expect(orderDeskQuerySchema.safeParse({ from: '2026-12-25', to: '2026-12-24' }).success).toBe(false)
    expect(orderDeskQuerySchema.safeParse({ minPaise: '500', maxPaise: '400' }).success).toBe(false)
  })
})

describe('profit and loss', () => {
  it('has every day of a month, from its first moment in India to the end of its last', () => {
    const { keys, from, to } = profitRange({ month: '2028-02' })
    expect([keys.length, keys[0], keys[28]]).toEqual([29, '2028-02-01', '2028-02-29'])
    expect([from.toISOString(), to.toISOString()]).toEqual(['2028-01-31T18:30:00.000Z', '2028-02-29T18:30:00.000Z'])
  })

  it('has the twelve months of a year', () => {
    const { keys, from } = profitRange({ year: '2026' })
    expect([keys.length, keys[0], keys[11], from.toISOString()]).toEqual([12, '2026-01', '2026-12', '2025-12-31T18:30:00.000Z'])
  })
})

describe('the best zones and areas', () => {
  const corner = (latitude: number, longitude: number) => ({ latitude, longitude })
  const square = (id: string, at: number) => ({ id, name: id, polygon: [corner(at, at), corner(at, at + 1), corner(at + 1, at + 1), corner(at + 1, at)] })
  const sale = (at: number, pincode: string, salesPaise: number) => ({ latitude: at, longitude: at, pincode, orders: 1, salesPaise })

  it('puts each order in its zone and area, the best first', () => {
    const zones = rankZones(
      [square('north', 10), square('south', 20), square('quiet', 30)],
      [sale(10.5, '452001', 100), sale(20.5, '452010', 500), sale(20.6, '452010', 300), sale(20.4, '452016', 900), sale(50, '110001', 50)],
      new Map([['452010', 'Vijay Nagar']])
    )
    expect(zones.map((zone) => [zone.name, zone.orders, zone.salesPaise])).toEqual([
      ['south', 3, 1700],
      ['north', 1, 100],
      ['Outside every zone', 1, 50],
      ['quiet', 0, 0],
    ])
    expect(zones[0]!.areas).toEqual([
      { name: 'Pincode 452016', orders: 1, salesPaise: 900 },
      { name: 'Vijay Nagar · 452010', orders: 2, salesPaise: 800 },
    ])
  })
})

describe('the daily and monthly trend', () => {
  // 01:00 on 1 January in India.
  const now = Date.parse('2026-12-31T19:30:00Z')

  it('counts back days and months in India, the newest last', () => {
    expect(lastDays(3, now)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
    expect(lastMonths(3, now)).toEqual(['2026-11', '2026-12', '2027-01'])
  })

  // 30 minutes of cooking and 5 km, which is 12 minutes of riding: 42 minutes were promised.
  const order = (minutes: number, isTakeaway = false) => ({
    createdAt: new Date('2026-12-24T06:00:00Z'),
    deliveredAt: new Date(Date.parse('2026-12-24T06:00:00Z') + minutes * 60_000),
    salesPaise: 100,
    isTakeaway,
    distanceKm: 5,
    prepMinutes: 30,
  })

  it('averages the delivery time and counts the late ones, without takeaways', () => {
    const [before, day] = dailyTrend(['2026-12-23', '2026-12-24'], [order(42), order(50), order(90, true)])
    expect(before).toEqual({ day: '2026-12-23', orders: 0, salesPaise: 0, timed: 0, minutes: 0, late: 0 })
    expect(day).toEqual({ day: '2026-12-24', orders: 3, salesPaise: 300, timed: 2, minutes: 46, late: 1 })
  })
})
