import { describe, expect, it } from 'vitest'
import { bannerInputSchema, bannerSchema, foodSettingsSchema, itemFlagsSchema } from '@contracts/food'
import type { FoodCoupon } from '@/generated/prisma/client'
import { computeBill } from '../bill'
import { cancelProblem, mayMove, nextStates } from '../food.flow'
import { closedReason, isServedNow } from '../hours'
import { distanceKm, judgeCoupon, pricePackaging, priceTrip } from '../pricing'

const plain = {
  itemsPaise: 20_000,
  inclusivePaise: 0,
  packagingPaise: 1_500,
  packagingIncludesGst: false,
  couponPaise: 0,
  deliveryPaise: 3_500,
  waivedDeliveryPaise: 0,
  platformFeePaise: 1_000,
  tipPaise: 0,
  gstBps: 500,
  platformFeeGstBps: 1800,
}
/** India is 5:30 ahead of UTC. 24 December 2026 is a Thursday. */
const at = (time: string, date = '2026-12-24') => new Date(`${date}T${time}:00+05:30`)

describe('bill', () => {
  it('adds up line by line, to the paisa', () => {
    const { bill } = computeBill(plain)
    expect(bill).toMatchObject({ gstPaise: 1_075, platformFeeGstPaise: 180, roundOffPaise: 0, totalPaise: 27_255 })
  })

  it('takes GST out of an inclusive price instead of adding it', () => {
    const { bill, commissionBasePaise } = computeBill({ ...plain, inclusivePaise: 20_000, packagingPaise: 0 })
    expect(bill).toMatchObject({ itemsPaise: 19_048, gstPaise: 952 })
    expect(commissionBasePaise).toBe(19_048)
  })

  it('never takes more than the food costs with a coupon', () => {
    const { bill } = computeBill({ ...plain, gstBps: 0, couponPaise: 99_999 })
    expect(bill.discountPaise).toBe(21_500)
    expect(bill.totalPaise).toBe(4_680)
  })
})

describe('trip and packaging', () => {
  const settings = foodSettingsSchema.parse({
    delivery: {
      customer: { basePaise: 2_000, includedKm: 2, perKmPaise: 500 },
      rider: { basePaise: 2_500, includedKm: 2, perKmPaise: 600 },
      maxFeePaise: 4_000,
    },
  })

  it('charges per kilometre after the included ones, up to the maximum', () => {
    expect(priceTrip(settings.delivery, 1)).toEqual({ feePaise: 2_000, riderPaise: 2_500 })
    expect(priceTrip(settings.delivery, 4)).toEqual({ feePaise: 3_000, riderPaise: 3_700 })
    expect(priceTrip(settings.delivery, 12)).toEqual({ feePaise: 4_000, riderPaise: 8_500 })
  })

  it('counts sizes of one item together for packaging', () => {
    const line = { itemId: 'a', packagingPaise: 500, packagingUnits: 3 }
    const config = { isEnabled: true, mode: 'restaurant', chargePaise: 0, itemsPerCharge: 0 } as const
    expect(pricePackaging(config, [{ ...line, quantity: 2 }, { ...line, quantity: 1 }])).toBe(500)
    expect(pricePackaging(config, [{ ...line, quantity: 4 }])).toBe(1_000)
  })

  it('estimates road distance', () => {
    const km = distanceKm({ latitude: 22.7196, longitude: 75.8577 }, { latitude: 22.7533, longitude: 75.8937 })
    expect(km).toBeGreaterThan(7)
    expect(km).toBeLessThan(8)
  })
})

describe('hours', () => {
  const restaurant = {
    status: 'approved',
    isActive: true,
    isAcceptingOrders: true,
    pausedUntil: null as Date | null,
    openingHours: { Thursday: [{ open: '18:00', close: '02:00' }], Saturday: [{ open: '09:00', close: '22:00' }] },
    holidays: [] as unknown[],
  }

  it('stays open past midnight and says when it opens again', () => {
    expect(closedReason(restaurant, at('19:00'))).toBe('')
    expect(closedReason(restaurant, at('01:30', '2026-12-25'))).toBe('')
    expect(closedReason(restaurant, at('02:00', '2026-12-25'))).toContain('tomorrow at 09:00')
    expect(closedReason(restaurant, at('10:00'))).toContain('opens at 18:00')
  })

  it('follows holidays, breaks and the owner switch', () => {
    expect(closedReason({ ...restaurant, holidays: [{ date: '2026-12-24', slots: [] }] }, at('19:00'))).not.toBe('')
    expect(closedReason({ ...restaurant, pausedUntil: at('19:30') }, at('19:00'))).toContain('19:30')
    expect(closedReason({ ...restaurant, isAcceptingOrders: false }, at('19:00'))).not.toBe('')
    expect(closedReason({ ...restaurant, openingHours: {} }, at('04:00'))).toBe('')
  })

  it('keeps a late-night item with the day it started on', () => {
    const item = { availableDays: ['Thursday'], mealTimes: ['late_night'] }
    expect(isServedNow(item, at('02:00', '2026-12-25'))).toBe(true)
    expect(isServedNow(item, at('02:00'))).toBe(false)
    expect(isServedNow({ availableDays: [], mealTimes: ['lunch'] }, at('19:00'))).toBe(false)
  })
})

describe('coupons', () => {
  const coupon = {
    restaurantId: null, discountType: 'percent', percentBps: 1_000, flatPaise: 0, maxDiscountPaise: 5_000, minOrderPaise: 20_000,
    isFirstOrderOnly: false, usageLimit: null, perUserLimit: 1, usedCount: 0, startsAt: null, endsAt: null, isActive: true,
  } as unknown as FoodCoupon
  const use = { restaurantId: 'r', itemsPaise: 25_550, previousOrders: 0, timesUsed: 0 }

  it('gives whole rupees up to its cap, or a reason', () => {
    expect(judgeCoupon(coupon, use)).toEqual({ discountPaise: 2_500, message: '' })
    expect(judgeCoupon(coupon, { ...use, itemsPaise: 90_000 }).discountPaise).toBe(5_000)
    expect(judgeCoupon(coupon, { ...use, itemsPaise: 15_000 }).message).toContain('Rs 50 more')
    expect(judgeCoupon(coupon, { ...use, timesUsed: 1 }).discountPaise).toBe(0)
    expect(judgeCoupon({ ...coupon, isFirstOrderOnly: true }, { ...use, previousOrders: 1 }).discountPaise).toBe(0)
    expect(judgeCoupon(null, use).message).toContain('does not exist')
  })
})

describe('banners and dish marks', () => {
  const banner = { title: 'Dum biryani', image: '/files/public/food/banners/a1.jpg' }
  const id = '019b5f6e-0000-7000-8000-000000000001'

  it('needs a picture and a link that can be opened', () => {
    expect(bannerInputSchema.parse(banner)).toMatchObject({ textPosition: 'center-left', linkType: 'none', isActive: true })
    expect(bannerInputSchema.safeParse({ ...banner, image: '' }).success).toBe(false)
    expect(bannerInputSchema.safeParse({ ...banner, linkType: 'restaurant', linkValue: 'Biryani' }).success).toBe(false)
    expect(bannerInputSchema.safeParse({ ...banner, linkType: 'restaurant', linkValue: id }).success).toBe(true)
    expect(bannerInputSchema.safeParse({ ...banner, linkType: 'search' }).success).toBe(false)
    expect(bannerInputSchema.safeParse({ ...banner, accentColor: 'red' }).success).toBe(false)
    expect(bannerInputSchema.safeParse({ ...banner, accentColor: '#E23744', textPosition: 'bottom-right' }).success).toBe(true)
  })

  it('still reads a banner from a server without the words', () => {
    expect(bannerSchema.parse({ id, ...banner, linkType: 'none', linkValue: '' })).toMatchObject({ badge: '', ctaText: '', textPosition: 'center-left' })
  })

  it('changes only the marks that are sent', () => {
    expect(itemFlagsSchema.parse({ inStore99: true })).toEqual({ inStore99: true })
    expect(itemFlagsSchema.safeParse({}).success).toBe(false)
    expect(itemFlagsSchema.safeParse({ isFreeDelivery: true }).success).toBe(false)
  })
})

describe('who may do what', () => {
  it('stops cancelling once the driver has the food', () => {
    expect(nextStates('customer', 'created')).toEqual(['cancelled_by_customer'])
    for (const actor of ['customer', 'restaurant', 'admin', 'system'] as const) {
      expect(nextStates(actor, 'picked_up')).toEqual([])
    }
    expect(nextStates('driver', 'reached_drop')).toEqual(['delivered'])
    // Only a takeaway is ended by the restaurant.
    expect(nextStates('restaurant', 'ready_for_pickup')).toEqual(['cancelled_by_restaurant'])
    expect(mayMove('restaurant', 'delivered')).toBe(false)
  })

  it('applies the cancellation rules saved on the order', () => {
    const policy = { allowAfterAccept: true, afterAcceptMinutes: 5, stopWhenPreparing: true }
    expect(cancelProblem(policy, 'confirmed', at('10:00'), at('10:05'))).toBe('')
    expect(cancelProblem(policy, 'confirmed', at('10:00'), at('10:06'))).toContain('5-minute')
    expect(cancelProblem(policy, 'preparing', at('10:00'), at('10:01'))).not.toBe('')
    expect(cancelProblem({ ...policy, allowAfterAccept: false }, 'created', null)).toBe('')
  })
})
