import { describe, expect, it } from 'vitest'
import { bulkRulesSchema, orderDeskQuerySchema } from '@contracts/food/order-desk'
import { bulkReason, mayCarry } from '../bulk'
import { dayEnd, dayStart, periodStart, yearStart } from '../order-desk'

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
