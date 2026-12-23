import type { FoodSettings } from '@contracts/food'
import type { FoodCoupon } from '@/generated/prisma/client'
import { share } from './bill'

type Point = { latitude: number; longitude: number }
const radians = (degrees: number) => (degrees * Math.PI) / 180
/** Roads are longer than a straight line. Used until core/location measures real road distance. */
const ROAD_FACTOR = 1.4

/** Estimated road distance, to 10 metres. */
export function distanceKm(a: Point, b: Point) {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * ROAD_FACTOR * 100) / 100
}

/** What the trip costs the customer and pays the driver. Both sides are set by the admin. */
export function priceTrip({ customer, rider, minFeePaise, maxFeePaise }: FoodSettings['delivery'], km: number) {
  const cost = (side: typeof customer) =>
    Math.round(side.basePaise + side.perKmPaise * Math.max(0, km - side.includedKm))
  const fee = Math.min(Math.max(cost(customer), minFeePaise ?? 0), maxFeePaise ?? Infinity)
  return { feePaise: fee, riderPaise: cost(rider) }
}

type PackedLine = { itemId: string; quantity: number; packagingPaise: number; packagingUnits: number }

/** "One charge per 3" means 1-3 units pay once and 4-6 pay twice. Sizes of one item are counted together. */
export function pricePackaging(config: FoodSettings['packaging'], lines: PackedLine[]) {
  if (!config.isEnabled) return 0
  if (config.mode === 'platform') {
    const units = lines.reduce((sum, line) => sum + line.quantity, 0)
    return config.chargePaise * (config.itemsPerCharge ? Math.ceil(units / config.itemsPerCharge) : 1)
  }
  const items = new Map<string, PackedLine>()
  for (const line of lines) {
    items.set(line.itemId, { ...line, quantity: line.quantity + (items.get(line.itemId)?.quantity ?? 0) })
  }
  return [...items.values()].reduce(
    (sum, line) => sum + line.packagingPaise * Math.ceil(line.quantity / line.packagingUnits),
    0
  )
}

type CouponUse = {
  restaurantId: string
  itemsPaise: number
  /** Orders by this customer that were not cancelled. */
  previousOrders: number
  /** Those of them that used this coupon. */
  timesUsed: number
}
type CouponAnswer = { discountPaise: number; message: string }

const rupees = (paise: number) => `Rs ${Math.ceil(paise / 100)}`

/** The discount, or why there is none, in words for the customer. The first failing rule wins. */
export function judgeCoupon(coupon: FoodCoupon | null, use: CouponUse, now = new Date()): CouponAnswer {
  const no = (message: string): CouponAnswer => ({ discountPaise: 0, message })
  if (!coupon) return no('This coupon code does not exist.')
  if (coupon.endsAt && coupon.endsAt <= now) return no('This coupon has expired.')
  if (!coupon.isActive) return no('This coupon is not available right now.')
  if (coupon.startsAt && coupon.startsAt > now) return no('This coupon is not active yet.')
  if (coupon.restaurantId && coupon.restaurantId !== use.restaurantId) {
    return no('This coupon is not valid for this restaurant.')
  }
  if (coupon.isFirstOrderOnly && use.previousOrders > 0) return no('This coupon is only for your first order.')
  const missing = coupon.minOrderPaise - use.itemsPaise
  if (missing > 0) {
    return no(`Add items worth ${rupees(missing)} more to use this coupon (minimum order ${rupees(coupon.minOrderPaise)}).`)
  }
  if (coupon.perUserLimit !== null && use.timesUsed >= coupon.perUserLimit) {
    return no('You have already used this coupon the maximum number of times.')
  }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    return no('This coupon has reached its usage limit.')
  }

  const off = coupon.discountType === 'percent' ? share(use.itemsPaise, coupon.percentBps) : coupon.flatPaise
  const capped = coupon.discountType === 'percent' && coupon.maxDiscountPaise ? Math.min(off, coupon.maxDiscountPaise) : off
  const discountPaise = Math.floor(Math.min(capped, use.itemsPaise) / 100) * 100 // whole rupees
  return discountPaise ? { discountPaise, message: '' } : no('This coupon does not give a discount on this order.')
}
