import type { CouponDto } from '@contracts/grocery/marketing'
import { clockInIndia, share } from './pricing'

/** The rules of coupons and campaigns. Nothing here reads the database, so it is tested without one. */

/** The day in India, such as "2026-12-24". */
export const dayInIndia = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)

/* ---------- Coupons ---------- */

type CouponUse = {
  storeId: string
  itemsPaise: number
  /** Orders by this customer that were not cancelled. */
  previousOrders: number
  /** Those of them that used this coupon. */
  timesUsed: number
}
type CouponAnswer = { discountPaise: number; message: string }

const rupees = (paise: number) => `Rs ${Math.ceil(paise / 100)}`

/** The discount in whole rupees, or why there is none, in words for the customer. The first failing rule wins. */
export function judgeCoupon(coupon: Omit<CouponDto, 'id' | 'code' | 'showInCart'> | null, use: CouponUse, now = new Date()): CouponAnswer {
  const no = (message: string): CouponAnswer => ({ discountPaise: 0, message })
  const today = dayInIndia(now)
  if (!coupon) return no('This coupon code does not exist.')
  if (coupon.endDay && coupon.endDay < today) return no('This coupon has expired.')
  if (!coupon.isActive) return no('This coupon is not available right now.')
  if (coupon.startDay && coupon.startDay > today) return no('This coupon is not active yet.')
  if (coupon.storeId && coupon.storeId !== use.storeId) return no('This coupon is not valid for this store.')
  if (coupon.isFirstOrderOnly && use.previousOrders > 0) return no('This coupon is only for your first order.')
  const missing = coupon.minOrderPaise - use.itemsPaise
  if (missing > 0) {
    return no(`Add items worth ${rupees(missing)} more to use this coupon (minimum order ${rupees(coupon.minOrderPaise)}).`)
  }
  if (coupon.perUserLimit !== null && use.timesUsed >= coupon.perUserLimit) {
    return no('You have already used this coupon the maximum number of times.')
  }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) return no('This coupon has reached its usage limit.')

  const isPercent = coupon.discountType === 'percent'
  const off = isPercent ? share(use.itemsPaise, coupon.percentBps) : coupon.flatPaise
  const capped = isPercent && coupon.maxDiscountPaise ? Math.min(off, coupon.maxDiscountPaise) : off
  const discountPaise = Math.floor(Math.min(capped, use.itemsPaise) / 100) * 100
  return discountPaise ? { discountPaise, message: '' } : no('This coupon does not give a discount on this order.')
}

/** Cashback follows the same rules as a coupon that has no store and no overall limit. 0 when it does not apply. */
export function judgeCashback(
  offer: Omit<CouponDto, 'id' | 'code' | 'showInCart' | 'storeId' | 'usageLimit' | 'usedCount'>,
  use: CouponUse,
  now = new Date()
) {
  return judgeCoupon({ ...offer, storeId: null, usageLimit: null, usedCount: 0 }, use, now).discountPaise
}

/* ---------- Campaigns ---------- */

type Period = { isActive: boolean; startDay: string; endDay: string; startTime: string; endTime: string }

/** A campaign runs on each of its days from the start time up to the end time, by the clock in India. */
export function isRunning(campaign: Period, now = new Date()) {
  const today = dayInIndia(now)
  const time = clockInIndia(now)
  return (
    campaign.isActive &&
    campaign.startDay <= today &&
    today <= campaign.endDay &&
    campaign.startTime <= time &&
    time < campaign.endTime
  )
}
