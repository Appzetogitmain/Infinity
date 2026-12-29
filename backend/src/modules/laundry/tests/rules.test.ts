import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  balanceAfter, billOf, bookableIds, conflictIn, covered, linePrice, nextStage, quantityText, serviceIds, services, stagesOf, type Rate,
} from '@contracts/laundry/catalog'
import { canAskBack, canCancel, isOver, laundryStates } from '@contracts/laundry/states'
import { startOfDate } from '@/core/booking/hours'
import { assertTransition, defineOrderFlow } from '@/core/orders/order-flow'
import { laundryFlow } from '../laundry.flow'
import {
  cancelRefund, compareBags, firstWindow, HOUR, journeyPay, mixedBps, needsApproval, netGrams, roomProblem, settle, slowest, unexplained, windowsOn, windowStart, type QuoteLine,
} from '../rules'

const rate = (unit: Rate['unit'], rupees: number, more: Partial<Rate> = {}): Rate => ({ unit, pricePaise: rupees * 100, expressPaise: 0, minimum: 0, ...more })
const fees = { pickupPaise: 3000, returnPaise: 3000, platformPaise: 1000, discountPaise: 5000 }

describe('the catalogue', () => {
  it('has the 16 services of the SOP, 14 of them in a cart', () => {
    expect(serviceIds).toHaveLength(16)
    expect(bookableIds).toHaveLength(14)
    for (const id of bookableIds) expect(services[id].units.length, id).toBeGreaterThan(0)
  })
  it('skips washing when only ironing is asked for', () => {
    expect(stagesOf('steam_ironing')).toEqual(['waiting', 'ironing', 'quality_check', 'packed'])
    expect(nextStage('wash_fold', 'folding')).toBe('quality_check')
    expect(nextStage('wash_fold', 'packed')).toBeUndefined()
    expect(nextStage('wash_fold', 'ironing')).toBeUndefined()
  })
  it('refuses wishes that cannot both be done', () => {
    expect(conflictIn(['fold', 'hanger'])).toEqual(['fold', 'hanger'])
    expect(conflictIn(['fold', 'cold_wash'])).toBeUndefined()
  })
})

describe('the examples of the SOP', () => {
  const wash = rate('kg', 79)
  const blazer = rate('piece', 250)
  it('estimates Rs 665 and bills Rs 775.60 after the scale', () => {
    const before = billOf([linePrice(wash, 5000), linePrice(blazer, 1000)], fees)
    const after = billOf([linePrice(wash, 6400), linePrice(blazer, 1000)], fees)
    expect(before.totalPaise).toBe(66_500)
    expect(after.totalPaise).toBe(77_560)
    expect(balanceAfter(after.totalPaise, 66_500)).toEqual({ duePaise: 11_060, refundPaise: 0 })
    expect(balanceAfter(66_500, 70_000)).toEqual({ duePaise: 0, refundPaise: 3500 })
  })
  it('adds up seven garments to Rs 640', () => {
    expect([linePrice(rate('piece', 40), 3000), linePrice(rate('piece', 60), 2000), linePrice(blazer, 1000), linePrice(rate('piece', 150), 1000)].reduce((a, b) => a + b)).toBe(64_000)
  })
  it('counts a carpet by area and a sofa by seat', () => {
    expect(linePrice(rate('sqft', 12), 48_000)).toBe(57_600)
    expect(linePrice(rate('seat', 299), 3000)).toBe(89_700)
    expect(linePrice(rate('seat', 299), 4000)).toBe(119_600)
  })
  it('charges 3 kg above the plan at Rs 65', () => {
    expect(covered(5000, 2000, 6500)).toEqual({ used: 2000, extra: 3000, extraPaise: 19_500 })
    expect(covered(5000, 9000, 6500)).toEqual({ used: 5000, extra: 0, extraPaise: 0 })
    expect(covered(1000, -500, 6500)).toMatchObject({ used: 0, extra: 1000 })
  })
  it('splits Rs 570 into Rs 440, Rs 50 and Rs 80', () => {
    const sale = { servicePaise: 50_000, discountPaise: 0, isOurCoupon: true, commissionBps: 1200, pickupPaise: 3000, returnPaise: 3000, platformPaise: 1000, ridersPaise: 5000, ownJourneysPaise: 0 }
    expect(settle(sale)).toEqual({ customerPaise: 57_000, commissionPaise: 6000, shopPaise: 44_000, ridersPaise: 5000, platformPaise: 8000 })
    // The fees of the journeys belong to the shop when its own people drive.
    expect(settle({ ...sale, ridersPaise: 0, ownJourneysPaise: 6000 })).toMatchObject({ shopPaise: 50_000, ridersPaise: 0, platformPaise: 7000 })
    // Or one way each: the shop collects, a captain brings it back.
    expect(settle({ ...sale, ridersPaise: 2500, ownJourneysPaise: 3000 })).toMatchObject({ shopPaise: 47_000, ridersPaise: 2500, platformPaise: 7500 })
    expect(settle({ ...sale, spentPaise: 20_000 })).toMatchObject({ customerPaise: 77_000, commissionPaise: 6000, shopPaise: 64_000, platformPaise: 8000 })
  })
})

describe('prices', () => {
  it('uses the express price or the surcharge, never both', () => {
    const express = { isOn: true, surchargeBps: 5000 }
    expect(linePrice(rate('kg', 79), 1000, express)).toBe(11_850)
    expect(linePrice(rate('kg', 79, { expressPaise: 17_900 }), 1000, express)).toBe(17_900)
  })
  it('charges the minimum, but nothing for nothing', () => {
    const three = rate('kg', 79, { minimum: 3000 })
    expect(linePrice(three, 2999)).toBe(23_700)
    expect(linePrice(three, 3000)).toBe(23_700)
    expect(linePrice(three, 3001)).toBe(23_708)
    expect(linePrice(three, 0)).toBe(0)
  })
  it('has no price before a wedding dress was seen, and never takes a coupon from the fees', () => {
    expect(linePrice(rate('quote', 999), 1000)).toBe(0)
    expect(billOf([2000], fees)).toMatchObject({ discountPaise: 2000, totalPaise: 7000 })
  })
  it('lets the shop or Infinity pay for a coupon, and always adds up', () => {
    for (const isOurCoupon of [true, false]) {
      const sale = settle({ servicePaise: 33_333, discountPaise: 5000, isOurCoupon, commissionBps: 1550, pickupPaise: 3000, returnPaise: 3000, platformPaise: 1000, ridersPaise: 5000, ownJourneysPaise: 0 })
      expect(sale.shopPaise + sale.ridersPaise + sale.platformPaise).toBe(sale.customerPaise)
      expect(sale.shopPaise).toBe(isOurCoupon ? 28_166 : 23_941)
    }
  })
  it('mixes the commission of several services by their price', () => {
    expect(mixedBps([{ paise: 10_000, bps: 1000 }, { paise: 30_000, bps: 2000 }])).toBe(1750)
    expect(mixedBps([])).toBe(0)
  })
  it('writes quantities as people say them', () => {
    expect([quantityText(6400, 'kg'), quantityText(1000, 'piece'), quantityText(3000, 'pair'), quantityText(48_000, 'sqft')]).toEqual(['6.4 kg', '1 piece', '3 pairs', '48 sq. ft.'])
  })
})

describe('windows', () => {
  // 2026-12-28 is a Monday.
  const times = { openTime: '09:00', closeTime: '20:00', daysOff: [0], closedDays: ['2026-12-30'] }
  it('shows only windows in which the shop is open and that have not begun', () => {
    expect(windowsOn(times, '2026-12-28', 0)).toEqual([10, 12, 14, 16, 18])
    expect(windowsOn(times, '2026-12-28', windowStart('2026-12-28', 12) + 1)).toEqual([14, 16, 18])
    expect(windowsOn(times, '2026-12-27', 0)).toEqual([])
    expect(windowsOn(times, '2026-12-30', 0)).toEqual([])
  })
  it('counts the hours of the slowest service and skips closed days', () => {
    const collected = windowStart('2026-12-28', 10)
    expect(slowest([24, 48, 12])).toBe(48)
    expect(firstWindow(times, collected + 24 * HOUR)).toEqual({ day: '2026-12-29', hour: 10 })
    expect(firstWindow(times, collected + 48 * HOUR)).toEqual({ day: '2026-12-31', hour: 10 })
    expect(firstWindow({ ...times, daysOff: [0, 1, 2, 3, 4, 5, 6] }, collected)).toBeNull()
  })
  it('uses the day in India', () => {
    expect(windowStart('2026-12-28', 8)).toBe(startOfDate('2026-12-28') + 8 * HOUR)
    expect(new Date(windowStart('2026-12-28', 8)).toISOString()).toBe('2026-12-28T02:30:00.000Z')
  })
  it('is full by number and by weight', () => {
    const limits = { perWindow: 2, gramsPerDay: 50_000 }
    expect(roomProblem({ orders: 1 }, { orders: 5, grams: 45_000 }, { grams: 5000 }, limits)).toBe('')
    expect(roomProblem({ orders: 2 }, { orders: 5, grams: 0 }, { grams: 5000 }, limits)).toContain('full')
    expect(roomProblem({ orders: 0 }, { orders: 5, grams: 45_001 }, { grams: 5000 }, limits)).toContain('room')
    expect(roomProblem({ orders: 99 }, { orders: 99, grams: 1e9 }, { grams: 5000 }, { perWindow: 0, gramsPerDay: 0 })).toBe('')
  })
})

describe('inspection', () => {
  const line = (more: Partial<QuoteLine> = {}): QuoteLine => ({ itemId: 'a', rateId: 'r', quantity: 5000, pricePaise: 39_500, isAccepted: true, ...more })
  const before = { lines: [line()], totalPaise: 39_500, isFirm: true }
  const after = { lines: [line()], totalPaise: 39_500, isLater: false, hasRisk: false }
  it('asks again for more money, other work, a later day, a risk or a first price', () => {
    expect(needsApproval(before, after)).toBe(false)
    expect(needsApproval(before, { ...after, totalPaise: 30_000 })).toBe(false)
    expect(needsApproval(before, { ...after, totalPaise: 39_501 })).toBe(true)
    expect(needsApproval(before, { ...after, lines: [line({ rateId: 'other' })] })).toBe(true)
    expect(needsApproval(before, { ...after, lines: [line({ isAccepted: false })], totalPaise: 0 })).toBe(true)
    expect(needsApproval(before, { ...after, lines: [line(), line({ itemId: 'b' })] })).toBe(true)
    expect(needsApproval(before, { ...after, isLater: true })).toBe(true)
    expect(needsApproval(before, { ...after, hasRisk: true })).toBe(true)
    expect(needsApproval({ ...before, isFirm: false }, after)).toBe(true)
  })
  it('takes the bag off the weight', () => {
    expect(netGrams(6650, 250)).toBe(6400)
    expect(netGrams(200, 250)).toBeNull()
    expect(netGrams(200, -1)).toBeNull()
  })
  it('finds pieces that nobody explained', () => {
    const piece = { id: 'a', received: 15, packed: 14, returned: 1, missing: 0 }
    expect(unexplained([piece])).toEqual([])
    expect(unexplained([{ ...piece, packed: 13 }])).toHaveLength(1)
  })
  it('compares bags by their labels', () => {
    expect(compareBags(['B01', 'B02'], ['B02', 'B01', 'B01'])).toEqual({ missing: [], unknown: [] })
    expect(compareBags(['B01', 'B02'], ['B01', 'X9'])).toEqual({ missing: ['B02'], unknown: ['X9'] })
  })
})

describe('the way of an order', () => {
  const can = (from: string, to: string) => {
    try {
      assertTransition(laundryFlow, from, to)
      return true
    } catch {
      return false
    }
  }
  it('knows every state and starts no work without an approval', () => {
    expect(Object.keys(defineOrderFlow(laundryFlow).transitions).sort()).toEqual([...laundryStates].sort())
    for (const from of laundryStates) if (from !== 'confirmed' && from !== 'quality_check' && from !== 'out_for_delivery') expect(can(from, 'processing'), from).toBe(false)
  })
  it('never cancels what the shop already has: it has to come back', () => {
    for (const from of ['collected', 'received', 'processing', 'ready', 'out_for_delivery']) expect(can(from, 'cancelled'), from).toBe(false)
    for (const state of laundryStates.filter(canAskBack)) expect(can(state, 'return_requested'), state).toBe(true)
    for (const state of laundryStates.filter(canCancel)) expect(can(state, 'cancelled'), state).toBe(true)
  })
  it('has no way on from an end', () => {
    for (const state of laundryStates.filter(isOver)) expect(laundryFlow.transitions[state], state).toEqual([])
  })
  it('keeps a trip fee only when a rider was on the way', () => {
    expect(cancelRefund(66_500, 'accepted', 3000, true)).toBe(63_500)
    expect(cancelRefund(66_500, 'accepted', 3000, false)).toBe(66_500)
    expect(cancelRefund(0, 'accepted', 3000, true)).toBe(0)
  })
})

describe('pay of a captain', () => {
  const own = { ridePaise: 2500, rideKmPaise: 500 }
  it('is the amount of Laundry until the rule for every service is saved', () => {
    expect([2, 3, 3.2, 5].map((km) => journeyPay(own, null, km))).toEqual([2500, 2500, 3000, 3500])
  })
  it('is that rule afterwards, without the extra for a big order', () => {
    const shared = { basePaise: 4000, includedKm: 4, perKmPaise: 600, incentive: { isEnabled: true, minOrderPaise: 0, bps: 500 } }
    expect([2, 5.5].map((km) => journeyPay(own, shared, km))).toEqual([4000, 4900])
  })
})

describe('the contracts', () => {
  it('name what they pass on, or `npm run dev` cannot start', () => {
    const folder = path.resolve(import.meta.dirname, '../../../../../shared/contracts/laundry')
    const hidden = readdirSync(folder).filter((file) => /^export \*/m.test(readFileSync(path.join(folder, file), 'utf8')))
    expect(hidden).toEqual([])
  })
})
