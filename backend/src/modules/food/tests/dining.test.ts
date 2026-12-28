import { describe, expect, it } from 'vitest'
import { answerDiningSchema, bookTableSchema, diningChangesSchema, tableBillSchema, tableStatusSchema } from '@contracts/food/dining'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { billOf, isBookableDate, isShut, numberOf, seatsLeft, splitOf, tableAt, tableFlow } from '../dining'

const at = (text: string) => Date.parse(`${text}+05:30`)
const clock = (time: number) => new Date(time + 5.5 * 3_600_000).toISOString().slice(0, 16)

describe('the time of a table', () => {
  const restaurant = { openingHours: {}, holidays: [] }
  const now = at('2026-12-28T12:10')
  const start = (date: string, time: string, openTime = '11:00', closeTime = '23:00') => {
    const answer = tableAt(date, time, { openTime, closeTime, restaurant }, now)
    return 'at' in answer ? clock(answer.at) : answer.problem
  }
  it('is any minute from the opening up to the closing', () => {
    expect(['11:00', '19:47', '23:00'].map((time) => start('2026-12-29', time))).toEqual(['2026-12-29T11:00', '2026-12-29T19:47', '2026-12-29T23:00'])
    expect(['10:59', '23:01', '00:00'].map((time) => start('2026-12-29', time))).toEqual(Array(3).fill('Choose a time from 11:00 AM to 11:00 PM.'))
  })
  it('goes on after midnight when it closes late', () => {
    expect(start('2026-12-31', '01:00', '18:10', '01:00')).toBe('2027-01-01T01:00')
    expect(start('2026-12-31', '01:01', '18:10', '01:00')).toContain('6:10 PM to 1:00 AM')
  })
  it('names noon and midnight', () => {
    expect(start('2026-12-29', '19:30', '05:00', '12:00')).toBe('Choose a time from 5:00 AM to 12:00 PM (noon).')
    expect(start('2026-12-29', '04:00', '05:00', '00:00')).toBe('Choose a time from 5:00 AM to 12:00 AM (midnight).')
    expect(start('2026-12-29', '19:30', '05:00', '00:00')).toBe('2026-12-29T19:30')
  })
  it('is at least half an hour away, on a day that is open', () => {
    expect([start('2026-12-28', '12:39'), start('2026-12-28', '12:40')]).toEqual(['Choose a time at least 30 minutes from now.', '2026-12-28T12:40'])
    expect(start('2026-12-27', '12:40')).toContain('Choose a day')
    expect(start('2026-12-29', '12:40', '', '')).toContain('closed')
  })
})

describe('the days', () => {
  it('are today and six more, by the Indian calendar', () => {
    const now = at('2026-12-28T00:30') // still the 27th in UTC
    expect(['2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04'].map((date) => isBookableDate(date, now))).toEqual([false, true, true, false])
  })
  it('follow the week and the holidays of the restaurant', () => {
    const openingHours = { Monday: [{ open: '10:00', close: '22:00' }] }
    expect(isShut('2026-12-28', { openingHours, holidays: [] })).toBe(false)
    expect(isShut('2026-12-29', { openingHours, holidays: [] })).toBe(true)
    expect(isShut('2026-12-29', { openingHours: {}, holidays: [] })).toBe(false)
    expect(isShut('2026-12-28', { openingHours, holidays: [{ date: '2026-12-28', slots: [] }] })).toBe(true)
  })
})

describe('the seats', () => {
  it('are held for two hours', () => {
    const taken = [{ startsAt: new Date(at('2026-12-28T19:00')), guests: 6 }]
    expect(seatsLeft(10, taken, at('2026-12-28T19:00'))).toBe(4)
    expect(seatsLeft(10, taken, at('2026-12-28T20:30'))).toBe(4)
    expect(seatsLeft(10, taken, at('2026-12-28T17:30'))).toBe(4)
    expect(seatsLeft(10, taken, at('2026-12-28T21:00'))).toBe(10)
  })
})

describe('the bill', () => {
  it('adds the tax, and takes the commission from the total', () => {
    const bill = billOf(20_000, 500)
    expect(bill).toEqual({ foodPaise: 20_000, gstBps: 500, gstPaise: 1_000, totalPaise: 21_000 })
    expect(splitOf(bill.totalPaise, 1_000)).toEqual({ commissionPaise: 2_100, restaurantPaise: 18_900 })
    expect(splitOf(bill.totalPaise, 0)).toEqual({ commissionPaise: 0, restaurantPaise: 21_000 })
  })
  it('needs a name and a price for every dish, and never takes the tax from the owner', () => {
    const isRight = (items: unknown) => tableBillSchema.safeParse({ items }).success
    expect(isRight([{ name: 'Paneer Tikka', pricePaise: 24_000 }, { name: 'Naan', pricePaise: 4_000 }])).toBe(true)
    expect([[], [{ name: ' ', pricePaise: 100 }], [{ name: 'Naan', pricePaise: 0 }], [{ name: 'Naan', pricePaise: 50 }]].map(isRight)).toEqual([false, false, false, false])
    expect(isRight(Array(2).fill({ name: 'Buffet', pricePaise: 60_000_000 }))).toBe(false)
    expect(tableBillSchema.parse({ items: [{ name: 'Naan', pricePaise: 4_000 }], gstBps: 0 })).not.toHaveProperty('gstBps')
  })
})

describe('what can be sent', () => {
  it('is a table for as many guests as there are seats', () => {
    const booking = { restaurantId: '0b0e7a52-6f0e-4a7e-8f5a-2f4f0d1c9a11', startsAt: '2026-12-28T14:00:00.000Z' }
    expect(bookTableSchema.safeParse({ ...booking, guests: 40 }).success).toBe(true)
    expect(bookTableSchema.safeParse({ ...booking, guests: 0 }).success).toBe(false)
  })
  it('has a correct flow, and needs a reason to cancel', () => {
    expect(() => defineOrderFlow(tableFlow)).not.toThrow()
    expect(tableStatusSchema.safeParse({ to: 'cancelled_by_restaurant', reason: ' ' }).success).toBe(false)
    expect(tableStatusSchema.safeParse({ to: 'billed' }).success).toBe(false)
    expect(tableFlow.initial).toBe('confirmed')
  })
  it('keeps the switch and the commission of the admin away from the owner', () => {
    expect(diningChangesSchema.safeParse({ seats: 60 }).success).toBe(true)
    expect(diningChangesSchema.safeParse({ isAllowed: true }).success).toBe(false)
    expect(diningChangesSchema.safeParse({ commissionBps: 0 }).success).toBe(false)
    expect(diningChangesSchema.safeParse({ access: 'approved' }).success).toBe(false)
  })
  it('needs a commission to approve dining, and a reason to refuse it', () => {
    const isOk = (body: unknown) => answerDiningSchema.safeParse(body).success
    expect([{ to: 'approved', commissionBps: 1_250 }, { to: 'rejected', reason: 'No seating area' }].map(isOk)).toEqual([true, true])
    expect([{ to: 'approved' }, { to: 'approved', commissionBps: 10_001 }, { to: 'rejected', reason: ' ' }, { to: 'locked' }].map(isOk)).toEqual([false, false, false, false])
  })
  it('shows a number people can read out', () => {
    expect([numberOf(47), numberOf(12345)]).toEqual(['DIN-0047', 'DIN-12345'])
  })
})
