import { describe, expect, it } from 'vitest'
import { bannerInputSchema, campaignInputSchema, couponInputSchema } from '@contracts/grocery/marketing'
import { dayInIndia, isRunning, judgeCashback, judgeCoupon } from '../marketing'
import { computeBill } from '../pricing'
import { grocerySettingsSchema } from '@contracts/grocery'

const store = '01900000-0000-7000-8000-000000000001'
const now = new Date('2026-12-24T06:30:00Z') // noon in India
const coupon = {
  ...couponInputSchema.parse({ code: 'save10', discountType: 'percent', percentBps: 1000, minOrderPaise: 100_00 }),
  usedCount: 0,
}
const use = { storeId: store, itemsPaise: 255_50, previousOrders: 0, timesUsed: 0 }
const judge = (change: Partial<typeof coupon>, who: Partial<typeof use> = {}) => judgeCoupon({ ...coupon, ...change }, { ...use, ...who }, now)

describe('a coupon', () => {
  it('gives whole rupees, up to its cap and never more than the items cost', () => {
    expect(judge({})).toEqual({ discountPaise: 25_00, message: '' })
    expect(judge({ maxDiscountPaise: 20_00 }).discountPaise).toBe(20_00)
    expect(judge({ discountType: 'flat', flatPaise: 500_00, percentBps: 0 }).discountPaise).toBe(255_00)
  })

  it('works on its first and its last day in India', () => {
    expect(judge({ startDay: '2026-12-24', endDay: '2026-12-24' }).message).toBe('')
    expect(judge({ endDay: '2026-12-23' }).message).toBe('This coupon has expired.')
    expect(judge({ startDay: '2026-12-25' }).message).toBe('This coupon is not active yet.')
    // Late in the evening in UTC it is already the next day in India.
    expect(dayInIndia(new Date('2026-12-24T18:30:00Z'))).toBe('2026-12-25')
  })

  it('says why it cannot be used', () => {
    expect(judgeCoupon(null, use, now).message).toBe('This coupon code does not exist.')
    expect(judge({ isActive: false }).message).toBe('This coupon is not available right now.')
    expect(judge({ storeId: '01900000-0000-7000-8000-000000000002' }).message).toBe('This coupon is not valid for this store.')
    expect(judge({ isFirstOrderOnly: true }, { previousOrders: 1 }).message).toBe('This coupon is only for your first order.')
    expect(judge({}, { itemsPaise: 60_00 }).message).toBe('Add items worth Rs 40 more to use this coupon (minimum order Rs 100).')
    expect(judge({ perUserLimit: 1 }, { timesUsed: 1 }).message).toMatch('maximum number of times')
    expect(judge({ usageLimit: 5, usedCount: 5 }).message).toBe('This coupon has reached its usage limit.')
  })

  it('needs a discount of its own kind and days in the right order', () => {
    const input = { code: 'SAVE10', discountType: 'percent', percentBps: 1000 }
    expect(couponInputSchema.safeParse({ ...input, percentBps: 0, flatPaise: 100 }).success).toBe(false)
    expect(couponInputSchema.safeParse({ ...input, startDay: '2026-12-25', endDay: '2026-12-24' }).success).toBe(false)
  })
})

describe('a campaign', () => {
  const period = { startDay: '2026-12-24', endDay: '2026-12-26', startTime: '09:00', endTime: '12:00' }
  const campaign = { ...period, isActive: true }

  it('runs between its times on each of its days', () => {
    expect(isRunning(campaign, new Date('2026-12-24T03:30:00Z'))).toBe(true) // 09:00
    expect(isRunning(campaign, new Date('2026-12-26T06:29:00Z'))).toBe(true) // 11:59
    expect(isRunning(campaign, now)).toBe(false) // 12:00
    expect(isRunning(campaign, new Date('2026-12-27T04:30:00Z'))).toBe(false)
    expect(isRunning({ ...campaign, isActive: false }, new Date('2026-12-24T03:30:00Z'))).toBe(false)
  })

  it('of a product needs the product and a price', () => {
    expect(campaignInputSchema.safeParse({ kind: 'basic', title: 'New year', ...period }).success).toBe(true)
    expect(campaignInputSchema.safeParse({ kind: 'product', title: 'New year', ...period }).success).toBe(false)
    expect(campaignInputSchema.safeParse({ kind: 'product', title: 'New year', ...period, packId: store, pricePaise: 50_00 }).success).toBe(true)
  })
})

describe('a banner', () => {
  it('needs a picture, and something to open when it opens something', () => {
    const banner = { title: 'Fresh fruit', image: '/files/public/grocery/banners/a.jpg' }
    expect(bannerInputSchema.safeParse(banner).success).toBe(true)
    expect(bannerInputSchema.safeParse({ ...banner, image: '' }).success).toBe(false)
    expect(bannerInputSchema.safeParse({ ...banner, linkType: 'store' }).success).toBe(false)
  })
})

describe('cashback', () => {
  const offer = { ...coupon, discountType: 'flat' as const, flatPaise: 30_00 }

  it('follows the minimum order and the limit for each customer', () => {
    expect(judgeCashback(offer, use, now)).toBe(30_00)
    expect(judgeCashback(offer, { ...use, itemsPaise: 99_00 }, now)).toBe(0)
    expect(judgeCashback({ ...offer, perUserLimit: 1 }, { ...use, timesUsed: 1 }, now)).toBe(0)
  })
})

describe('a bill with a coupon', () => {
  it('takes the discount off the total and leaves the items as they were', () => {
    const extras = { discountPaise: 50_00, couponCode: 'SAVE50', cashbackPaise: 0, cashbackOfferId: '' }
    const bill = computeBill(grocerySettingsSchema.parse({}), 255_00, 0, 1, extras)
    expect(bill).toMatchObject({ itemsPaise: 255_00, discountPaise: 50_00, totalPaise: 205_00 })
  })
})
