import { describe, expect, it } from 'vitest'
import { bookClassSchema, buyMembershipSchema, freezeSchema, venueInputSchema } from '@contracts/fitness'
import { assertTransition, defineOrderFlow } from '@/core/orders/order-flow'
import { bookingFlow, holdsPlace, membershipFlow } from '../fitness.flow'
import { nextStatus } from '../memberships.service'
import * as r from '../rules'

const id = '0190a0b0-0000-7000-8000-000000000001'
const term = { startDay: '2027-01-05', endDay: '2027-02-04', frozenDays: 0, freezeFrom: null, freezeTo: null }

describe('days', () => {
  it('are days in India, not in UTC', () => {
    expect(r.dayIn(new Date('2026-12-24T18:29:59Z'))).toBe('2026-12-24')
    expect(r.dayIn(new Date('2026-12-24T18:30:00Z'))).toBe('2026-12-25')
    expect(r.startOfDay('2026-12-25').toISOString()).toBe('2026-12-24T18:30:00.000Z')
  })
  it('end a membership the day before the same date', () => {
    expect(r.lastDay('2027-01-05', 1)).toBe('2027-02-04')
    expect(r.lastDay('2027-01-05', 12)).toBe('2028-01-04')
    expect(r.addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(r.addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(r.addMonths('2026-11-30', 3)).toBe('2027-02-28')
  })
  it('count both ends', () => {
    expect(r.daysFrom('2027-01-01', '2027-01-10')).toBe(10)
    expect(r.daysFrom('2027-01-02', '2027-01-01')).toBe(0)
  })
})

describe('money', () => {
  it('lets a membership pay for its owner and not for guests', () => {
    expect(r.bookingTotal(30_000, 1, false)).toBe(30_000)
    expect(r.bookingTotal(30_000, 1, true)).toBe(0)
    expect(r.bookingTotal(30_000, 3, true)).toBe(60_000)
  })
  it('gives a class back until exactly 4 hours before', () => {
    const start = new Date('2027-01-05T10:00:00Z')
    expect(r.bookingRefund(30_000, start, new Date('2027-01-05T06:00:00Z'))).toBe(30_000)
    expect(r.bookingRefund(30_000, start, new Date('2027-01-05T06:00:01Z'))).toBe(0)
  })

  const sold = { ...term, totalPaise: 350_000, joiningFeePaise: 40_000, months: 1 }
  it('gives a membership back in full before it starts, and its unused days after', () => {
    expect(r.membershipRefund(sold, '2027-01-04', false)).toBe(350_000)
    expect(r.membershipRefund(sold, '2027-01-05', false)).toBe(0)
    // 31 days, the first one used, and never the joining fee.
    expect(r.membershipRefund(sold, '2027-01-05', true)).toBe(300_000)
    expect(r.membershipRefund(sold, '2027-02-04', true)).toBe(0)
  })
  it('does not count frozen days as unused ones', () => {
    const frozen = { ...sold, endDay: '2027-02-14', frozenDays: 10, freezeFrom: '2027-01-06', freezeTo: '2027-01-15' }
    for (const day of ['2027-01-05', '2027-01-06', '2027-01-15']) expect(r.membershipRefund(frozen, day, true), day).toBe(300_000)
    expect(r.membershipRefund(frozen, '2027-01-16', true)).toBe(290_000)
  })
  it('pays the venue month by month and never more than was sold', () => {
    const quarter = { ...sold, totalPaise: 1_000_000, joiningFeePaise: 100_000, months: 3, endDay: '2027-04-04' }
    expect(r.membershipEarned(quarter, '2027-01-04')).toBe(0)
    expect(r.membershipEarned(quarter, '2027-01-05')).toBe(100_000)
    expect(r.membershipEarned(quarter, '2027-02-04')).toBe(100_000)
    expect(r.membershipEarned(quarter, '2027-02-05')).toBe(400_000)
    expect(r.membershipEarned({ ...quarter, frozenDays: 10 }, '2027-02-05')).toBe(100_000)
    expect(r.membershipEarned(quarter, '2030-01-01')).toBe(1_000_000)
  })
})

describe('the door', () => {
  const at = (time: string) => new Date(`2027-01-05T${time}Z`)
  const yoga = { kind: 'class', startsAt: at('10:00:00'), endsAt: at('11:00:00') }
  it('is open from 30 minutes before a class to 10 minutes after its start', () => {
    expect(r.entryProblem(yoga, at('09:29:59'))).toContain('30 minutes')
    expect(r.entryProblem(yoga, at('09:30:00'))).toBe('')
    expect(r.entryProblem(yoga, at('10:10:00'))).toBe('')
    expect(r.entryProblem(yoga, at('10:10:01'))).toContain('closed')
  })
  it('takes a day pass on its own day only', () => {
    const pass = { kind: 'day_pass', startsAt: r.startOfDay('2027-01-05'), endsAt: r.startOfDay('2027-01-06') }
    expect(r.entryProblem(pass, r.startOfDay('2027-01-05'))).toBe('')
    expect(r.entryProblem(pass, new Date(r.startOfDay('2027-01-05').getTime() - 1))).not.toBe('')
    expect(r.entryProblem(pass, r.startOfDay('2027-01-06'))).not.toBe('')
  })
  it('refuses a membership that is frozen, over or not started', () => {
    const frozen = { ...term, freezeFrom: '2027-01-10', freezeTo: '2027-01-12' }
    expect(['2027-01-04', '2027-01-05', '2027-01-10', '2027-01-12', '2027-01-13', '2027-02-04', '2027-02-05'].map((day) => r.membershipProblem(frozen, day) === ''))
      .toEqual([false, true, false, false, true, true, false])
  })
})

describe('statuses', () => {
  it('follow the approved moves', () => {
    const bookings = defineOrderFlow(bookingFlow)
    expect(() => assertTransition(bookings, 'waitlisted', 'confirmed')).not.toThrow()
    for (const [from, to] of [['completed', 'cancelled'], ['checked_in', 'cancelled'], ['expired', 'confirmed'], ['waitlisted', 'checked_in']]) {
      expect(() => assertTransition(bookings, from!, to!), `${from} to ${to}`).toThrow('cannot move')
    }
    expect(() => assertTransition(defineOrderFlow(membershipFlow), 'expired', 'active')).toThrow('cannot move')
  })
  it('say who takes a place in the class', () => {
    expect(holdsPlace('waitlisted', null)).toBe(false)
    expect(holdsPlace('waitlisted', new Date())).toBe(true)
    expect(holdsPlace('confirmed', null)).toBe(true)
    expect(holdsPlace('cancelled', null)).toBe(false)
  })
  it('of a membership follow the calendar', () => {
    const row = { ...term, status: 'active', paymentStatus: 'paid', freezeFrom: '2027-01-10', freezeTo: '2027-01-12' }
    expect(nextStatus({ ...row, status: 'awaiting_payment' }, '2027-01-05')).toBe('active')
    expect(nextStatus({ ...row, status: 'awaiting_payment', paymentStatus: 'due' }, '2027-01-05')).toBeUndefined()
    expect(nextStatus(row, '2027-01-09')).toBeUndefined()
    expect(nextStatus(row, '2027-01-10')).toBe('frozen')
    expect(nextStatus({ ...row, status: 'frozen' }, '2027-01-12')).toBeUndefined()
    expect(nextStatus({ ...row, status: 'frozen' }, '2027-01-13')).toBe('active')
    expect(nextStatus(row, '2027-02-04')).toBeUndefined()
    expect(nextStatus(row, '2027-02-05')).toBe('expired')
  })
})

describe('what may be sent', () => {
  it('needs the health note to be read, and at most 3 named guests', () => {
    const booking = { sessionId: id, expectedTotalPaise: 0, cautionRead: true }
    expect(bookClassSchema.safeParse(booking).success).toBe(true)
    expect(bookClassSchema.safeParse({ ...booking, cautionRead: false }).success).toBe(false)
    expect(bookClassSchema.safeParse({ ...booking, guests: ['Asha', 'Ravi', 'Meera', 'Kabir'] }).success).toBe(false)
    expect(bookClassSchema.safeParse({ ...booking, guests: [''] }).success).toBe(false)
    expect(buyMembershipSchema.safeParse({ planId: id, startDay: '2027-02-30', expectedTotalPaise: 1, cautionRead: true }).success).toBe(false)
  })
  it('refuses a freeze that ends before it starts and one opening time without the other', () => {
    expect(freezeSchema.safeParse({ from: '2027-01-02', to: '2027-01-01' }).success).toBe(false)
    const venue = {
      name: 'Iron House', ownerName: 'Asha Rao', phone: '9000000002', addressLine: '1 Test Road', city: 'Indore', state: 'Madhya Pradesh',
      pincode: '452001', location: { latitude: 22.7, longitude: 75.8 },
    }
    expect(venueInputSchema.safeParse(venue).success).toBe(true)
    expect(venueInputSchema.safeParse({ ...venue, openTime: '06:00' }).success).toBe(false)
  })
})

describe('closed days', () => {
  const term = { startDay: '2027-01-01', endDay: '2027-01-31', frozenDays: 0, closedDays: 0, freezeFrom: null, freezeTo: null }
  const repairs = [{ from: '2027-01-10', to: '2027-01-14' }]

  it('makes a membership last exactly that much longer, and gives it back when the venue opens early', () => {
    const closed = r.replan(term, repairs)
    expect(closed).toEqual({ startDay: '2027-01-01', endDay: '2027-02-05', frozenDays: 0, closedDays: 5 })
    // Saving the same closures again changes nothing.
    expect(r.replan({ ...term, ...closed, closed: repairs }, repairs)).toEqual(closed)
    const early = [{ from: '2027-01-10', to: '2027-01-11' }]
    expect(r.replan({ ...term, ...closed, closed: repairs }, early)).toMatchObject({ endDay: '2027-02-02', closedDays: 2 })
    expect(r.replan({ ...term, ...closed, closed: repairs }, [])).toMatchObject({ endDay: term.endDay, closedDays: 0 })
  })

  it('counts only days inside the membership, also those that were added', () => {
    expect(r.replan(term, [{ from: '2026-12-01', to: '2027-01-02' }])).toMatchObject({ endDay: '2027-02-02', closedDays: 2 })
    expect(r.replan(term, [{ from: '2027-01-31', to: '2027-02-04' }])).toMatchObject({ endDay: '2027-02-05', closedDays: 5 })
    expect(r.replan(term, [{ from: '2027-02-01', to: '2027-02-04' }])).toMatchObject({ endDay: term.endDay, closedDays: 0 })
  })

  it('does not use up freeze days while the venue is closed', () => {
    const frozen = { ...term, endDay: '2027-02-10', frozenDays: 10, freezeFrom: '2027-01-08', freezeTo: '2027-01-17' }
    expect(r.replan(frozen, repairs)).toMatchObject({ endDay: '2027-02-10', frozenDays: 5, closedDays: 5 })
  })

  it('moves a renewal by the days before it and adds its own', () => {
    const renewal = { ...term, startDay: '2027-02-01', endDay: '2027-02-28' }
    expect(r.replan(renewal, [{ from: '2027-02-10', to: '2027-02-11' }], { shift: 3 })).toEqual({
      startDay: '2027-02-04', endDay: '2027-03-05', frozenDays: 0, closedDays: 2,
    })
  })

  it('refuses entry on a closed day, and gives back no more than the days that were paid', () => {
    const closed = { ...term, ...r.replan(term, repairs), closed: repairs }
    expect(r.membershipProblem(closed, '2027-01-12')).toContain('closed')
    expect(r.membershipProblem(closed, '2027-01-15')).toBe('')
    const sold = { ...closed, totalPaise: 310_000, joiningFeePaise: 0, months: 1 }
    // 9 of 31 days were used. The closed days ahead are not money.
    expect(r.membershipRefund(sold, '2027-01-09', true)).toBe(220_000)
    expect(r.membershipEarned(sold, '2027-02-05')).toBe(0)
    expect(r.membershipEarned(sold, '2027-02-06')).toBe(310_000)
  })
})

it('gives everything back until the start when the trainer changed', () => {
  const startsAt = new Date('2027-01-05T10:00:00Z')
  const late = new Date('2027-01-05T09:59:00Z')
  expect(r.bookingRefund(20_000, startsAt, late)).toBe(0)
  expect(r.bookingRefund(20_000, startsAt, late, true)).toBe(20_000)
})
