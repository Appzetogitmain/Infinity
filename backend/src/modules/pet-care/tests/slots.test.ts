import { describe, expect, it } from 'vitest'
import { momentOf } from '../days'
import { quoteFor } from '../prices'
import { freeSlots, isOpenAt, mostAtOnce } from '../slots'
import { isLost, mayJoin, offered, walkedMeters } from '../walks.rules'
import { petCareSettingsSchema } from '@contracts/pet-care/admin'
import { earningsOf } from '../money'

const day = '2027-01-04' // a Monday
const at = (clock: string) => momentOf(day, clock)
const hours = { week: [{ weekday: 1, kind: 'center' as const, from: '09:00', to: '11:00' }], closedDays: [] as string[] }
const wanted = { hours, day, place: 'center' as const, minutes: 60, capacity: 1, busy: [] as { startsAt: Date; endsAt: Date }[], earliest: at('00:00') }

describe('free times', () => {
  it('end before the place closes', () => {
    expect(freeSlots(wanted)).toEqual([at('09:00'), at('09:30'), at('10:00')])
  })
  it('leave out what is full, and one can follow another', () => {
    const busy = [{ startsAt: at('09:00'), endsAt: at('10:00') }]
    expect(freeSlots({ ...wanted, busy })).toEqual([at('10:00')])
    expect(freeSlots({ ...wanted, busy, capacity: 2 })).toHaveLength(3)
  })
  it('are none on a closed day, another weekday, at another place or too soon', () => {
    expect(freeSlots({ ...wanted, hours: { ...hours, closedDays: [day] } })).toEqual([])
    expect(freeSlots({ ...wanted, day: '2027-01-05' })).toEqual([])
    expect(freeSlots({ ...wanted, place: 'van' })).toEqual([])
    expect(freeSlots({ ...wanted, earliest: at('09:40') })).toEqual([at('10:00')])
  })
  it('go to the end of the day', () => {
    const week = [{ weekday: 1, kind: 'center' as const, from: '23:00', to: '24:00' }]
    expect(freeSlots({ ...wanted, hours: { week, closedDays: [] } })).toEqual([at('23:00')])
  })
  it('count the busiest moment, not all bookings', () => {
    const busy = [{ startsAt: at('09:00'), endsAt: at('09:30') }, { startsAt: at('09:30'), endsAt: at('10:00') }]
    expect(mostAtOnce(busy, at('09:00'), at('10:00'))).toBe(1)
    expect(mostAtOnce([], at('09:00'), at('10:00'))).toBe(0)
  })
  it('know what is open at this moment', () => {
    expect(isOpenAt(hours, ['center'], at('10:59'))).toBe(true)
    expect(isOpenAt(hours, ['center'], at('11:00'))).toBe(false)
    expect(isOpenAt(hours, ['emergency'], at('10:00'))).toBe(false)
  })
})

describe('the price', () => {
  const bath = { name: 'Bath', prices: [{ species: 'dog', size: 'any', pricePaise: 50_000, minutes: 45 }, { species: 'dog', size: 'large', pricePaise: 90_000, minutes: 90 }] as const }
  const nails = { name: 'Nails', prices: [{ species: 'dog', size: 'any', pricePaise: 10_000, minutes: 15 }] as const }
  const ask = { service: bath, addOns: [nails], place: 'home' as const, homeFeePaise: 5_000, visitFeePaise: 20_000, freeCancelHours: 6 }
  it('and the time change with the size', () => {
    expect(quoteFor({ ...ask, pet: { species: 'dog', size: 'small' } })).toMatchObject({ totalPaise: 65_000, minutes: 60 })
    expect(quoteFor({ ...ask, pet: { species: 'dog', size: 'large' } })).toMatchObject({ totalPaise: 105_000, minutes: 105 })
  })
  it('has no fee for coming at the center, and none for an animal that is not served', () => {
    expect(quoteFor({ ...ask, place: 'center', pet: { species: 'dog', size: 'small' } })?.totalPaise).toBe(60_000)
    expect(quoteFor({ ...ask, pet: { species: 'cat', size: 'small' } })).toBeNull()
  })
})

describe('a walk', () => {
  const step = 0.0001 // about 11 metres
  const point = (i: number, seconds: number) => ({ latitude: 22.7 + i * step, longitude: 75.8, at: new Date(seconds * 1000) })
  it('is measured without the jumps of the phone', () => {
    expect(walkedMeters([point(0, 0), point(1, 10), point(2, 20)])).toBe(22)
    expect(walkedMeters([point(0, 0), point(500, 5), point(1, 10)])).toBe(11)
    expect(walkedMeters([])).toBe(0)
  })
  const walk = { startsAt: at('09:00'), minutes: 30, allowsGroup: true, dogs: 1 }
  it('is shared only when both homes said yes', () => {
    expect(mayJoin(walk, [walk])).toBe(true)
    expect(mayJoin({ ...walk, allowsGroup: false }, [walk])).toBe(false)
    expect(mayJoin(walk, [{ ...walk, allowsGroup: false }])).toBe(false)
    expect(mayJoin(walk, [{ ...walk, dogs: 3 }])).toBe(false)
    expect(mayJoin({ ...walk, allowsGroup: false }, [{ ...walk, startsAt: at('09:30') }])).toBe(true)
  })
  it('is lost when the phone is silent', () => {
    expect(isLost(at('09:00'), null, at('09:01'))).toBe(false)
    expect(isLost(at('09:00'), at('09:05'), at('09:08'))).toBe(true)
  })
  it('is not offered without a price', () => {
    expect(offered(petCareSettingsSchema.parse({}))).toEqual([])
    expect(offered(petCareSettingsSchema.parse({ walkPrices: { 30: { pricePaise: 20_000 } } }))).toMatchObject([{ minutes: 30, pricePaise: 20_000 }])
  })
})

it('counts only money that came in, and cash that the partner already has', () => {
  const sold = { paidOnlinePaise: 0, paidCashPaise: 0, refundPaise: 0, commissionBps: 1_000 }
  expect(earningsOf([{ ...sold, paidOnlinePaise: 100_000, refundPaise: 20_000 }, { ...sold, paidCashPaise: 50_000 }, sold], 10_000)).toEqual({
    soldPaise: 130_000, commissionPaise: 13_000, cashPaise: 50_000, paidPaise: 10_000, duePaise: 57_000,
  })
})
