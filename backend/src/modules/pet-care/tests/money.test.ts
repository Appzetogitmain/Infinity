import { describe, expect, it } from 'vitest'
import { billTotal, cancelRefund, refundWithoutService, settle, walkTotal } from '../money'

const startsAt = new Date('2027-01-05T12:00:00Z')
const cancel = { by: 'customer', paidPaise: 80_000, visitFeePaise: 20_000, startsAt, freeCancelHours: 6 } as const

describe('cancelling', () => {
  it('gives the owner everything back until 6 hours before', () => {
    expect(cancelRefund({ ...cancel, now: new Date('2027-01-05T06:00:00Z') })).toBe(80_000)
  })
  it('keeps the visit fee after that', () => {
    expect(cancelRefund({ ...cancel, now: new Date('2027-01-05T06:00:01Z') })).toBe(60_000)
    expect(cancelRefund({ ...cancel, now: new Date('2027-01-05T13:00:00Z') })).toBe(60_000)
  })
  it('gives everything back when the partner cancels, however late', () => {
    expect(cancelRefund({ ...cancel, by: 'partner', now: startsAt })).toBe(80_000)
  })
  it('lets an admin decide about the fee', () => {
    expect(cancelRefund({ ...cancel, by: 'admin', now: startsAt })).toBe(80_000)
    expect(cancelRefund({ ...cancel, by: 'admin', keepFee: true, now: startsAt })).toBe(60_000)
  })
  it('never gives back more than was paid, or asks for more', () => {
    expect(cancelRefund({ ...cancel, paidPaise: 0, now: startsAt })).toBe(0)
    expect(cancelRefund({ ...cancel, paidPaise: 15_000, now: startsAt })).toBe(0)
  })
})

it('keeps the visit fee when the pet is refused or the owner does not come', () => {
  expect(refundWithoutService(80_000, 20_000)).toBe(60_000)
  expect(refundWithoutService(0, 20_000)).toBe(0)
})

describe('the bill', () => {
  const service = { amountPaise: 80_000, status: 'approved' } as const
  it('counts an extra only after the owner approved it', () => {
    expect(billTotal([service, { amountPaise: 15_000, status: 'proposed' }])).toBe(80_000)
    expect(billTotal([service, { amountPaise: 15_000, status: 'rejected' }])).toBe(80_000)
    expect(billTotal([service, { amountPaise: 15_000, status: 'approved' }])).toBe(95_000)
  })
  it('is never below zero', () => {
    expect(billTotal([service, { amountPaise: -90_000, status: 'approved' }])).toBe(0)
  })
  it('asks for the rest, or gives back what was paid too much', () => {
    expect(settle(95_000, 80_000)).toEqual({ duePaise: 15_000, refundPaise: 0 })
    expect(settle(50_000, 80_000)).toEqual({ duePaise: 0, refundPaise: 30_000 })
    expect(settle(80_000, 80_000)).toEqual({ duePaise: 0, refundPaise: 0 })
  })
})

it('prices a walk by the number of dogs', () => {
  const price = { pricePaise: 20_000, extraPetPaise: 5_000 }
  expect(walkTotal(price, 1)).toBe(20_000)
  expect(walkTotal(price, 3)).toBe(30_000)
})
