import { describe, expect, it } from 'vitest'
import { fareRuleSchema, taxiSettingsSchema } from '@contracts/mobility'
import { defineOrderFlow } from '@/core/orders/order-flow'
import {
  atOwnPrice, cancellationFee, discountOn, outstationFare, priceRangeFor, rideFare, splitFare, surgeFor, surgeSlotAt, waitingCharge, type SurgeSlot,
} from '../fare'
import { mobilityFlow } from '../mobility.flow'
import { bookedPrice, cancelRefund, rentalBill, rentalFlow } from '../rental'

const rule = fareRuleSchema.parse({
  basePaise: 5_000,
  includedKm: 2,
  perKmPaise: 1_250,
  perMinutePaise: 100,
  taxBps: 500,
  platformFee: { type: 'flat', paise: 300 },
  commission: { type: 'percent', bps: 2_000 },
  waitingPerMinutePaise: 200,
  cancellation: { isEnabled: true, charge: { type: 'percent', bps: 1_000 }, maxPaise: 1_500 },
  outstation: { basePaise: 100_000, includedKm: 50, perKmPaise: 1_200, minKmPerDay: 250, driverPerDayPaise: 30_000 },
})
const at = (iso: string) => new Date(iso)
const lines = ({ totalPaise, ...rest }: NonNullable<ReturnType<typeof rideFare>>) =>
  [Object.values(rest).reduce((sum, value) => sum + value, 0), totalPaise] as const

describe('ride fare', () => {
  it('charges only the base price within the included distance', () => {
    const fare = rideFare(rule, 2, 30)!
    expect(fare).toMatchObject({ basePaise: 5_000, distancePaise: 0, timePaise: 0, taxPaise: 250, totalPaise: 5_600 })
  })

  it('adds distance, time, tax and platform fee, rounded to a whole rupee', () => {
    // 5000 + 3.5 km x 1250 + 12 min x 100 = 10575; tax 529; fee 300; 11404 rounds to 11400
    const fare = rideFare(rule, 5.5, 12)!
    expect(fare).toMatchObject({ distancePaise: 4_375, timePaise: 1_200, taxPaise: 529, roundOffPaise: -4, totalPaise: 11_400 })
  })

  it('has lines that add up to the total', () => {
    for (const km of [0.4, 3.33, 17.777, 41.9]) {
      const [sum, total] = lines(rideFare(rule, km, km * 3, { surgePaise: 700, goodsPaise: 2_000 })!)
      expect(sum).toBe(total)
    }
  })

  it('refuses a rule that charges nothing', () => {
    expect(rideFare({ ...rule, basePaise: 0 }, 1, 5)).toBeUndefined()
  })
})

describe('outstation fare', () => {
  it('bills one way by distance', () => {
    // 100000 + 150 km x 1200 = 280000; tax 14000; fee 300; 294300
    expect(outstationFare(rule, 200, null)!.totalPaise).toBe(294_300)
  })
  it('bills a round trip for the daily minimum and the driver', () => {
    // 2 x 100 km is less than 3 x 250 km, so 750 km are billed.
    expect(outstationFare(rule, 100, 3)).toMatchObject({ distancePaise: 840_000, driverAllowancePaise: 90_000 })
  })
  it('is not offered without outstation rates', () => {
    expect(outstationFare({ ...rule, outstation: null }, 100, null)).toBeUndefined()
  })
})

describe('surge', () => {
  const slot = (changes: Partial<SurgeSlot> = {}): SurgeSlot => ({
    zoneIds: ['z'], vehicleTypeIds: [], days: [6], startTime: '22:00', endTime: '02:00', bps: 2_000, isActive: true, ...changes,
  })
  it('covers a slot that runs past midnight into the next week, in Indian time', () => {
    expect(surgeSlotAt([slot()], 'z', 'v', at('2026-12-26T17:00:00Z'))).toBeDefined() // Saturday 22:30
    expect(surgeSlotAt([slot()], 'z', 'v', at('2026-12-26T20:00:00Z'))).toBeDefined() // Sunday 01:30
    expect(surgeSlotAt([slot()], 'z', 'v', at('2026-12-26T20:30:00Z'))).toBeUndefined() // Sunday 02:00
  })
  it('uses the higher of two slots, and only for its zone and vehicles', () => {
    const now = at('2026-12-26T17:00:00Z')
    expect(surgeSlotAt([slot(), slot({ bps: 3_000 })], 'z', 'v', now)?.bps).toBe(3_000)
    expect(surgeSlotAt([slot()], 'other', 'v', now)).toBeUndefined()
    expect(surgeSlotAt([slot({ vehicleTypeIds: ['bike'] })], 'z', 'v', now)).toBeUndefined()
  })
  it('replaces the flat surge of the zone', () => {
    const flat = { ...rule, flatSurgePaise: 1_500 }
    expect(surgeFor(11_400, flat, slot(), true)).toBe(2_300)
    expect(surgeFor(11_400, flat, undefined, true)).toBe(1_500)
    expect(surgeFor(11_400, flat, undefined, false)).toBe(0)
  })
})

describe('after booking', () => {
  it('charges each started minute of waiting after the free ones', () => {
    const arrived = at('2026-12-24T10:00:00Z')
    expect(waitingCharge(rule, arrived, at('2026-12-24T10:03:00Z'))).toBe(0)
    expect(waitingCharge(rule, arrived, at('2026-12-24T10:05:10Z'))).toBe(600)
    expect(waitingCharge(rule, null, at('2026-12-24T10:05:10Z'))).toBe(0)
    // Booked for 10:10, and the driver was early.
    expect(waitingCharge(rule, arrived, at('2026-12-24T10:12:00Z'), at('2026-12-24T10:10:00Z'))).toBe(0)
    // A ride for now: the driver comes after the booking.
    expect(waitingCharge(rule, arrived, at('2026-12-24T10:05:10Z'), at('2026-12-24T09:55:00Z'))).toBe(600)
  })

  it('charges for cancelling only after the free minutes, up to the limit', () => {
    const ride = { totalPaise: 11_400, acceptedAt: at('2026-12-24T10:00:00Z'), arrivedAt: null }
    expect(cancellationFee(rule, ride, at('2026-12-24T10:01:59Z'))).toBe(0)
    expect(cancellationFee(rule, ride, at('2026-12-24T10:02:00Z'))).toBe(1_140)
    expect(cancellationFee(rule, { ...ride, totalPaise: 90_000 }, at('2026-12-24T10:09:00Z'))).toBe(1_500)
    expect(cancellationFee(rule, { ...ride, acceptedAt: null }, at('2026-12-24T10:09:00Z'))).toBe(0)
  })

  const bill = { earnedPaise: 12_000, surgePaise: 2_000, tipPaise: 0, platformOnlyPaise: 1_000, discountPaise: 0 }
  it('splits the whole bill and takes no commission on surge or an old fee', () => {
    const split = splitFare(rule, bill)
    expect(split).toEqual({ totalPaise: 13_000, commissionPaise: 2_000, driverPaise: 10_000, platformPaise: 3_000 })
  })
  it('gives the driver the whole tip and lets the platform pay a discount', () => {
    const split = splitFare(rule, { ...bill, tipPaise: 500, discountPaise: 4_000 })
    expect(split).toEqual({ totalPaise: 9_500, commissionPaise: 2_000, driverPaise: 10_500, platformPaise: -1_000 })
  })

  it('rounds a discount down to a rupee, keeps its limit and leaves one rupee to pay', () => {
    const half = { type: 'percent', bps: 5_000 } as const
    expect(discountOn(11_500, half, 0)).toBe(5_700)
    expect(discountOn(11_500, half, 3_000)).toBe(3_000)
    expect(discountOn(5_000, { type: 'flat', paise: 9_000 }, 0)).toBe(4_900)
  })
})

describe('self-drive rental', () => {
  const chosen = { id: 'p', label: 'Day', hours: 24, pricePaise: 200_000, includedKm: 100, extraHourPaise: 10_000, extraKmPaise: 1_000 }
  const handedOverAt = at('2026-12-24T10:00:00Z')
  const back = (returnedAt: string, meterEnd: number) => rentalBill(chosen, { handedOverAt, returnedAt: at(returnedAt), meterStart: 500, meterEnd })

  it('charges only the package when the vehicle is back in time', () => {
    expect(back('2026-12-25T10:15:00Z', 600)).toMatchObject({ extraHours: 0, extraKm: 0, totalPaise: 200_000 })
  })
  it('charges started extra hours and extra kilometres', () => {
    expect(back('2026-12-25T11:16:00Z', 640)).toMatchObject({ extraHours: 2, extraKm: 40, totalPaise: 260_000 })
  })
  it('keeps the fee only for a late cancellation', () => {
    const policy = { freeCancelHours: 24, cancelFeeBps: 2_000 }
    expect(cancelRefund(50_000, at('2026-12-26T10:00:00Z'), policy, handedOverAt)).toBe(50_000)
    expect(cancelRefund(50_000, at('2026-12-25T09:00:00Z'), policy, handedOverAt)).toBe(40_000)
  })
})

it('has valid order flows', () => {
  expect(() => defineOrderFlow(mobilityFlow)).not.toThrow()
  expect(() => defineOrderFlow(rentalFlow)).not.toThrow()
})

describe('own price', () => {
  const { ownPrice } = taxiSettingsSchema.parse({})
  it('reaches from 10% below to 20% above the fare, in whole rupees', () => {
    expect(priceRangeFor(13_400, ownPrice)).toEqual({ minPaise: 12_100, maxPaise: 16_000, stepPaise: 1_000 })
    expect(priceRangeFor(10_000, ownPrice)).toEqual({ minPaise: 9_000, maxPaise: 12_000, stepPaise: 1_000 })
  })
  it('is not offered when it is off or there is no room', () => {
    expect(priceRangeFor(10_000, { ...ownPrice, isEnabled: false })).toBeNull()
    expect(priceRangeFor(10_000, { ...ownPrice, lowerBps: 0, higherBps: 0 })).toBeNull()
  })
  it('changes the total and keeps the lines adding up', () => {
    const fare = atOwnPrice(rideFare(rule, 5.5, 12)!, 10_300, ownPrice)!
    expect(fare).toMatchObject({ offeredPaise: -1_100, totalPaise: 10_300 })
    const [sum, total] = lines(fare)
    expect(sum).toBe(total)
  })
  it('leaves the weight of a parcel out of the choice', () => {
    const fare = rideFare(rule, 5.5, 12, { goodsPaise: 5_000 })!
    expect(atOwnPrice(fare, 11_400, ownPrice)).toBe(fare)
    expect(atOwnPrice(fare, 12_000, ownPrice)!.totalPaise).toBe(17_000)
  })
  it('refuses a price outside the range', () => {
    const fare = rideFare(rule, 5.5, 12)!
    expect(atOwnPrice(fare, 1_000, ownPrice)).toBeUndefined()
    expect(atOwnPrice(fare, 13_800, ownPrice)).toBeUndefined()
  })
})

describe('booked rental price', () => {
  const chosen = { id: 'a', label: 'Day', hours: 24, pricePaise: 200_000, includedKm: 100, extraHourPaise: 10_000, extraKmPaise: 1_000 }
  const pickup = at('2026-01-05T04:00:00Z')
  it('adds every started hour after the package', () => {
    expect(bookedPrice(chosen, pickup, at('2026-01-06T04:00:00Z'))).toBe(200_000)
    expect(bookedPrice(chosen, pickup, at('2026-01-06T06:30:00Z'))).toBe(230_000)
  })
  it('costs the whole package when the vehicle comes back early', () => {
    expect(bookedPrice(chosen, pickup, at('2026-01-05T08:00:00Z'))).toBe(200_000)
  })
})
