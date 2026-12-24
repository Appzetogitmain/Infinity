import { describe, expect, it } from 'vitest'
import { payoutInputSchema, reconciliationQuerySchema, restaurantPayoutSchema } from '@contracts/food'
import { addUp, dayRange, driverBalance, earningDays, limitOf, movementProblem, reconcile, restaurantBalance } from '../payouts'

const id = '0190a0b0-0000-7000-8000-000000000001'

describe('what a restaurant is owed', () => {
  it('is what it earned less what it was paid', () => {
    expect(restaurantBalance(50_000, 0)).toMatchObject({ duePaise: 50_000, overpaidPaise: 0 })
    expect(restaurantBalance(50_000, 20_000)).toMatchObject({ paidPaise: 20_000, duePaise: 30_000 })
    expect(restaurantBalance(50_000, 50_000)).toMatchObject({ duePaise: 0, overpaidPaise: 0 })
  })

  it('shows a forced payout above the earnings as overpaid, never as a due below zero', () => {
    expect(restaurantBalance(50_000, 65_000)).toMatchObject({ duePaise: 0, overpaidPaise: 15_000 })
  })

  it('goes up again when a payout is taken back', () => {
    // The ledger holds +20,000 and the row that takes it back, -20,000.
    expect(restaurantBalance(50_000, 20_000 + -20_000).duePaise).toBe(50_000)
  })
})

describe('how a driver stands', () => {
  const none = { cashPaise: 0, tripPayPaise: 0, handedInPaise: 0, paidPaise: 0 }

  it('owes the cash collected less the trip pay', () => {
    expect(driverBalance({ ...none, cashPaise: 100_000, tripPayPaise: 8_000 })).toMatchObject({ owesPaise: 92_000, duePaise: 0 })
  })

  it('owes less after handing cash in, and nothing when all of it is in', () => {
    const work = { ...none, cashPaise: 100_000, tripPayPaise: 8_000 }
    expect(driverBalance({ ...work, handedInPaise: 50_000 }).owesPaise).toBe(42_000)
    expect(driverBalance({ ...work, handedInPaise: 92_000 })).toMatchObject({ owesPaise: 0, duePaise: 0 })
  })

  it('is owed trip pay when the cash did not cover it', () => {
    // An order paid online: no cash in hand, but the trip is still paid.
    expect(driverBalance({ ...none, tripPayPaise: 6_000 })).toMatchObject({ owesPaise: 0, duePaise: 6_000 })
    // Handing in every rupee, pay included, leaves the pay due.
    expect(driverBalance({ ...none, cashPaise: 100_000, tripPayPaise: 8_000, handedInPaise: 100_000 }).duePaise).toBe(8_000)
  })

  it('is square again after that trip pay is paid out', () => {
    expect(driverBalance({ ...none, tripPayPaise: 6_000, paidPaise: 6_000 })).toMatchObject({ owesPaise: 0, duePaise: 0 })
  })

  it('never owes and is owed at once', () => {
    for (const handedInPaise of [0, 30_000, 92_000, 120_000]) {
      const { owesPaise, duePaise } = driverBalance({ ...none, cashPaise: 100_000, tripPayPaise: 8_000, handedInPaise })
      expect(Math.min(owesPaise, duePaise)).toBe(0)
      expect(owesPaise - duePaise).toBe(92_000 - handedInPaise)
    }
  })

  it('adds drivers up kind by kind', () => {
    const a = driverBalance({ ...none, cashPaise: 100_000, tripPayPaise: 8_000 })
    const b = driverBalance({ ...none, tripPayPaise: 6_000 })
    expect(addUp(driverBalance(none), [a, b])).toMatchObject({ cashPaise: 100_000, tripPayPaise: 14_000, owesPaise: 92_000, duePaise: 6_000 })
    expect(addUp(driverBalance(none), [])).toEqual(driverBalance(none))
  })
})

describe('what may be recorded', () => {
  const pay = { party: 'restaurant', direction: 'pay_out', amountPaise: 30_000, force: false } as const
  const take = { party: 'driver', direction: 'collect', amountPaise: 92_000, force: false } as const

  it('limits a payout to what is due and a collection to what is owed', () => {
    expect(limitOf('pay_out', { duePaise: 30_000, owesPaise: 0 })).toBe(30_000)
    expect(limitOf('collect', { duePaise: 0, owesPaise: 92_000 })).toBe(92_000)
    expect(limitOf('collect', { duePaise: 30_000 })).toBe(0)
  })

  it('takes any amount up to the limit', () => {
    expect(movementProblem(pay, 30_000)).toBeNull()
    expect(movementProblem({ ...pay, amountPaise: 1 }, 30_000)).toBeNull()
    expect(movementProblem(take, 92_000)).toBeNull()
  })

  it('refuses more than the limit unless it is forced', () => {
    expect(movementProblem({ ...pay, amountPaise: 30_001 }, 30_000)).toContain('Rs 300.00 is due')
    expect(movementProblem({ ...take, amountPaise: 92_001 }, 92_000)).toContain('Rs 920.00')
    expect(movementProblem({ ...pay, amountPaise: 30_001, force: true }, 30_000)).toBeNull()
  })

  it('refuses zero, less than zero and parts of a paisa, also when forced', () => {
    for (const amountPaise of [0, -500, 10.5]) {
      expect(movementProblem({ ...pay, amountPaise, force: true }, 30_000)).toBe('Enter an amount above zero.')
    }
  })

  it('never collects from a restaurant', () => {
    expect(movementProblem({ ...pay, direction: 'collect', force: true }, 30_000)).toContain('restaurant')
    const input = { party: 'restaurant', partyId: id, direction: 'collect', amountPaise: 100, method: 'cash' }
    expect(payoutInputSchema.safeParse(input).success).toBe(false)
    expect(payoutInputSchema.safeParse({ ...input, party: 'driver' }).success).toBe(true)
  })

  it('wants a note with a forced amount, and both days of a period or neither', () => {
    const input = { party: 'driver', partyId: id, direction: 'pay_out', amountPaise: 100, method: 'upi' }
    expect(payoutInputSchema.safeParse({ ...input, force: true }).success).toBe(false)
    expect(payoutInputSchema.safeParse({ ...input, force: true, note: 'Advance for fuel' }).success).toBe(true)
    expect(payoutInputSchema.safeParse({ ...input, periodFrom: '2026-12-01' }).success).toBe(false)
    expect(payoutInputSchema.safeParse({ ...input, periodFrom: '2026-12-07', periodTo: '2026-12-01' }).success).toBe(false)
    expect(payoutInputSchema.safeParse({ ...input, periodFrom: '2026-12-01', periodTo: '2026-12-07' }).success).toBe(true)
    expect(payoutInputSchema.safeParse({ ...input, amountPaise: 99.5 }).success).toBe(false)
  })
})

describe("a restaurant's own days", () => {
  const sold = { day: '2026-12-23', orders: 3, foodPaise: 90_000, commissionPaise: 13_500, restaurantPaise: 81_000 }

  it('has a row for every day asked for, the newest first, with zeros where nothing was delivered', () => {
    const { days } = earningDays('2026-12-22', '2026-12-24', [sold])
    expect(days.map(({ day }) => day)).toEqual(['2026-12-24', '2026-12-23', '2026-12-22'])
    expect(days[1]).toEqual(sold)
    expect(days[0]).toEqual({ day: '2026-12-24', orders: 0, foodPaise: 0, commissionPaise: 0, restaurantPaise: 0 })
  })

  it('adds the days up, and one day is one row', () => {
    const other = { ...sold, day: '2026-12-22', orders: 1, foodPaise: 10_000, commissionPaise: 1_500, restaurantPaise: 9_000 }
    const { totals } = earningDays('2026-12-22', '2026-12-24', [sold, other])
    expect(totals).toEqual({ orders: 4, foodPaise: 100_000, commissionPaise: 15_000, restaurantPaise: 90_000 })
    expect(earningDays('2026-12-24', '2026-12-24', []).days).toHaveLength(1)
  })

  it('crosses the end of a month and of a year', () => {
    expect(earningDays('2026-12-30', '2027-01-02', []).days.map(({ day }) => day)).toEqual([
      '2027-01-02', '2027-01-01', '2026-12-31', '2026-12-30',
    ])
    expect(earningDays('2028-02-28', '2028-03-01', []).days).toHaveLength(3)
  })

  it('leaves out a day the database gave that was not asked for', () => {
    const { days, totals } = earningDays('2026-12-24', '2026-12-24', [sold])
    expect(days).toHaveLength(1)
    expect(totals.orders).toBe(0)
  })

  it('tells the owner nothing about who recorded a payout', () => {
    const row = {
      id, party: 'restaurant', partyId: id, direction: 'pay_out', amountPaise: -45_000, method: 'upi', reference: 'UTR1', note: 'Wrong amount',
      periodFrom: null, periodTo: null, reversesId: id, isReversed: false, createdBy: id, createdByName: 'Asha', createdAt: '2026-12-24T10:00:00.000Z',
    }
    const seen = restaurantPayoutSchema.parse(row)
    expect(seen).toMatchObject({ amountPaise: -45_000, method: 'upi', reference: 'UTR1', note: 'Wrong amount', reversesId: id })
    expect(seen).not.toHaveProperty('createdBy')
    expect(seen).not.toHaveProperty('createdByName')
    expect(seen).not.toHaveProperty('partyId')
  })
})

describe('reconciliation', () => {
  it('takes whole days in Indian time', () => {
    const { start, end } = dayRange('2026-12-24', '2026-12-24')
    expect(start.toISOString()).toBe('2026-12-23T18:30:00.000Z')
    expect(end.toISOString()).toBe('2026-12-24T18:30:00.000Z')
    expect(dayRange('2026-12-01', '2026-12-31').end.toISOString()).toBe('2026-12-31T18:30:00.000Z')
  })

  it('refuses a range that runs backwards or is longer than a year', () => {
    expect(reconciliationQuerySchema.safeParse({ from: '2026-12-24', to: '2026-12-23' }).success).toBe(false)
    expect(reconciliationQuerySchema.safeParse({ from: '2025-01-01', to: '2026-12-24' }).success).toBe(false)
    expect(reconciliationQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-24' }).success).toBe(true)
  })

  const order = { orders: 2, cashPaise: 60_000, tripPayPaise: 5_000, restaurantPaise: 45_000, commissionPaise: 6_000, platformPaise: 10_000 }

  it('puts orders and payments of one day in one row, the newest day first', () => {
    const { days } = reconcile(
      [{ day: '2026-12-22', ...order }],
      [
        { day: '2026-12-22', party: 'driver', direction: 'collect', paise: 40_000 },
        { day: '2026-12-23', party: 'driver', direction: 'collect', paise: 15_000 },
        { day: '2026-12-23', party: 'restaurant', direction: 'pay_out', paise: 45_000 },
      ]
    )
    expect(days.map(({ day }) => day)).toEqual(['2026-12-23', '2026-12-22'])
    expect(days[1]).toMatchObject({ orders: 2, cashPaise: 60_000, handedInPaise: 40_000, heldChangePaise: 15_000 })
    expect(days[0]).toMatchObject({ orders: 0, handedInPaise: 15_000, paidToRestaurantsPaise: 45_000, heldChangePaise: -15_000 })
  })

  it('leaves nothing with the drivers once all the cash is in, and the cash splits three ways', () => {
    const { totals } = reconcile(
      [{ day: '2026-12-22', ...order }],
      [{ day: '2026-12-23', party: 'driver', direction: 'collect', paise: 55_000 }]
    )
    expect(totals.heldChangePaise).toBe(0)
    expect(totals.cashPaise).toBe(totals.restaurantPaise + totals.tripPayPaise + totals.platformPaise)
  })

  it('counts a payout to a driver as cash going back to them', () => {
    const { totals } = reconcile([], [{ day: '2026-12-23', party: 'driver', direction: 'pay_out', paise: 6_000 }])
    expect(totals).toMatchObject({ paidToDriversPaise: 6_000, handedInPaise: 0, heldChangePaise: 6_000 })
  })

  it('lets a row that takes a payment back cancel it', () => {
    const { totals, days } = reconcile(
      [],
      [
        { day: '2026-12-22', party: 'restaurant', direction: 'pay_out', paise: 45_000 },
        { day: '2026-12-23', party: 'restaurant', direction: 'pay_out', paise: -45_000 },
      ]
    )
    expect(totals.paidToRestaurantsPaise).toBe(0)
    expect(days).toHaveLength(2)
  })

  it('is empty when nothing happened', () => {
    expect(reconcile([], [])).toMatchObject({ days: [], totals: { orders: 0, cashPaise: 0, heldChangePaise: 0 } })
  })
})
