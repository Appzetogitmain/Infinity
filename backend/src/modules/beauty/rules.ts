import type { PlaceKind, ServiceCategory, ServiceInput, StaffLevel } from '@contracts/beauty'
import type { Work } from '@/core/booking/slots'

const HOUR = 3_600_000

type Priced = Pick<
  ServiceInput,
  'options' | 'addons' | 'levelExtraPaise' | 'gapMinutes' | 'finishMinutes' | 'cleanupMinutes' | 'isGapFree'
>

/** The chosen price and extras. Undefined when the salon no longer has one of them. */
export function choiceOf(service: Priced, optionId: string, addonIds: string[]) {
  const option = service.options.find(({ id }) => id === optionId)
  const addons = addonIds.map((id) => service.addons.find((addon) => addon.id === id))
  if (!option || addons.some((addon) => !addon)) return undefined
  return { option, addons: addons.map((addon) => addon!) }
}
export type Choice = NonNullable<ReturnType<typeof choiceOf>>

export const priceOf = ({ option, addons }: Choice, service: Priced, level: StaffLevel) =>
  option.pricePaise +
  addons.reduce((sum, addon) => sum + addon.pricePaise, 0) +
  (level === 'junior' ? 0 : service.levelExtraPaise[level])

export const workOf = ({ option, addons }: Choice, service: Priced): Work => ({
  minutes: option.minutes + addons.reduce((sum, addon) => sum + addon.minutes, 0),
  gapMinutes: service.gapMinutes,
  finishMinutes: service.finishMinutes,
  cleanupMinutes: service.cleanupMinutes,
  isGapFree: service.isGapFree,
})

type Terms = { totalPaise: number; paidPaise: number; startAt: Date; freeCancelHours: number; lateFeeBps: number; advancePaise?: number }

/**
 * What is kept when the customer cancels late or does not come: the fee, or the advance when that is more. Never more
 * than was paid: a customer who pays at the salon owes nothing.
 */
export function lateFee({ totalPaise, paidPaise, startAt, freeCancelHours, lateFeeBps, advancePaise = 0 }: Terms, now: Date) {
  if (startAt.getTime() - now.getTime() >= freeCancelHours * HOUR) return 0
  return Math.min(paidPaise, Math.max(advancePaise, shareOf(totalPaise, lateFeeBps)))
}

export const shareOf = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

/** Splits an amount over things of different value, without losing a paisa. */
export function shareValue(totalPaise: number, weights: number[]) {
  const all = weights.reduce((sum, weight) => sum + weight, 0)
  let weightSoFar = 0
  let paiseSoFar = 0
  return weights.map((weight, i) => {
    weightSoFar += weight
    const until = Math.round(all ? (totalPaise * weightSoFar) / all : (totalPaise * (i + 1)) / weights.length)
    const part = until - paiseSoFar
    paiseSoFar = until
    return part
  })
}

/** What a customer pays for one service: a visit of a package pays the option, and a membership lowers the rest. */
export const priceWithPlan = (pricePaise: number, optionPaise: number, isPaid: boolean, discountBps: number) => {
  const left = pricePaise - (isPaid ? optionPaise : 0)
  return left - shareOf(left, discountBps)
}

/** What must be paid when booking. */
export const advanceOf = (parts: { pricePaise: number; advanceBps: number }[]) =>
  parts.reduce((sum, { pricePaise, advanceBps }) => sum + shareOf(pricePaise, advanceBps), 0)

/** How a finished visit is settled between the customer, the salon and the platform. No commission on the travel charge. */
export function settle(totalPaise: number, paidPaise: number, commissionBps: number, travelPaise = 0, couponPaise = 0) {
  const onlinePaise = Math.min(paidPaise, totalPaise)
  // The platform pays the coupon, so the salon earns, and pays commission on, its own price.
  const commissionPaise = shareOf(totalPaise + couponPaise - travelPaise, commissionBps)
  return {
    collectPaise: totalPaise - onlinePaise,
    refundPaise: paidPaise - onlinePaise,
    commissionPaise,
    /** Below zero: the salon took the money itself and owes the commission. */
    salonPaise: onlinePaise + couponPaise - commissionPaise,
  }
}

/**
 * The same for products. A delivery partner brings the cash to the platform, so the salon gets its whole price,
 * and the delivery charge stays with the platform. A salon that brings the order itself keeps the charge.
 */
export function settleProducts(totalPaise: number, paidPaise: number, commissionBps: number, deliveryPaise: number, byRider: boolean, couponPaise = 0) {
  const bill = settle(totalPaise, paidPaise, commissionBps, deliveryPaise, couponPaise)
  return byRider ? { ...bill, salonPaise: totalPaise + couponPaise - deliveryPaise - bill.commissionPaise } : bill
}

/* ---------- Coupons ---------- */

type Coupon = {
  salonId: string | null; usedFor: string; discountType: string; percentBps: number; flatPaise: number; maxDiscountPaise: number; minOrderPaise: number
  isFirstOrderOnly: boolean; usageLimit: number | null; perUserLimit: number | null; startsAt: Date | null; endsAt: Date | null; isActive: boolean
}
type Use = {
  salonId: string; usedFor: 'visit' | 'product'; amountPaise: number
  /** Visits and orders of this customer that were not cancelled, those of them with this coupon, and those of everybody with it. */
  previousOrders: number; timesUsed: number; everyUse: number
}

/** The discount in whole rupees, or why there is none, in words for the customer. */
export function judgeCoupon(coupon: Coupon | null, use: Use, now = new Date()): { discountPaise: number; message: string } {
  const no = (message: string) => ({ discountPaise: 0, message })
  if (!coupon) return no('This coupon code does not exist.')
  if (coupon.endsAt && coupon.endsAt <= now) return no('This coupon has expired.')
  if (!coupon.isActive || (coupon.startsAt && coupon.startsAt > now)) return no('This coupon is not active now.')
  if (coupon.salonId && coupon.salonId !== use.salonId) return no('This coupon is not valid at this salon.')
  if (coupon.usedFor !== 'all' && coupon.usedFor !== use.usedFor) {
    return no(coupon.usedFor === 'visit' ? 'This coupon is only for services.' : 'This coupon is only for products.')
  }
  if (coupon.isFirstOrderOnly && use.previousOrders > 0) return no('This coupon is only for your first booking.')
  if (use.amountPaise < coupon.minOrderPaise) return no(`This coupon needs at least ₹${coupon.minOrderPaise / 100}.`)
  if (coupon.perUserLimit !== null && use.timesUsed >= coupon.perUserLimit) return no('You have already used this coupon.')
  if (coupon.usageLimit !== null && use.everyUse >= coupon.usageLimit) return no('This coupon has been used up.')
  const off = coupon.discountType === 'percent' ? shareOf(use.amountPaise, coupon.percentBps) : coupon.flatPaise
  const capped = coupon.discountType === 'percent' && coupon.maxDiscountPaise ? Math.min(off, coupon.maxDiscountPaise) : off
  const discountPaise = Math.floor(Math.min(capped, use.amountPaise) / 100) * 100
  return discountPaise ? { discountPaise, message: '' } : no('This coupon gives no discount here.')
}

/* ---------- Payout requests ---------- */

/** What a request must be just before an admin answers it. */
export const withdrawalBefore = (to: 'approved' | 'rejected' | 'paid') =>
  to === 'approved' ? ['requested'] : to === 'paid' ? ['approved'] : ['requested', 'approved']

/** Where a service can be done, best first. A massage is never planned at a haircut chair, nor a haircut in a spa room. */
export const placeKindsFor = (category: ServiceCategory): readonly PlaceKind[] =>
  category === 'spa' || category === 'laser' ? ['room'] : category === 'skin' || category === 'bridal' ? ['room', 'chair'] : ['chair']

/** The places of a salon that suit a service, best first. */
export const placesFor = <T extends { kind: string }>(category: ServiceCategory, places: T[]) =>
  placeKindsFor(category).flatMap((kind) => places.filter((place) => place.kind === kind))

/** A salon for men has no services for women only, and the other way round. */
export const canServe = (serves: string, forWhom: string) => serves === 'all' || forWhom === 'all' || serves === forWhom

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3)
const smallWords = new Set(['and', 'the', 'not', 'any', 'all', 'none', 'from', 'with', 'have', 'allergy', 'allergic', 'products', 'product'])

/** Products that share a word with what the customer is allergic to. */
export function allergyMatches(allergies: string, products: string[]) {
  const wanted = words(allergies).filter((word) => !smallWords.has(word))
  return products.filter((product) => words(product).some((word) => wanted.some((w) => word.startsWith(w) || w.startsWith(word))))
}

/** Cosmetic services must not promise to heal. */
const medical = /\b(cures?|curing|heals?|healing|treats?\s+(acne|eczema|psoriasis|disease|infection)|acne\s+(cure|treatment)|eczema|psoriasis|disease|medical|medicine|doctor|clinical|laser|botox|fillers?|injections?|surgery|surgical|prescription)\b/i
export const medicalWord = (...texts: string[]) => texts.map((text) => medical.exec(text)?.[0]).find(Boolean)
/** Words a clinic with a checked licence may use for its laser services. Promising to heal stays forbidden. */
export const withoutClinicWords = (text: string) => text.replace(/\b(laser|clinical|doctor)\b/gi, '')

/** The cheapest way to have a service. */
export const fromPrice = (options: { pricePaise: number }[]) => Math.min(...options.map((option) => option.pricePaise))

type Offer = { pricePaise: number; discountBps: number; sessions: { serviceId: string; optionId: string; count: number }[] }
/** The most a package or membership saves against its visits one by one, or takes off other services. In whole percent, never rounded up. */
export function bestOffer(plans: Offer[], services: { id: string; options: { id: string; pricePaise: number }[] }[]) {
  const savings = plans.map(({ pricePaise, discountBps, sessions }) => {
    const prices = sessions.map(({ serviceId, optionId, count }) => {
      const option = services.find(({ id }) => id === serviceId)?.options.find(({ id }) => id === optionId)
      return option && option.pricePaise * count
    })
    // Its worth is not known when one of its services is gone.
    const worth = prices.reduce<number>((sum, one) => sum + (one ?? NaN), 0)
    const saved = worth > pricePaise ? ((worth - pricePaise) / worth) * 10_000 : 0
    return Math.max(saved, discountBps)
  })
  return Math.floor(Math.max(0, ...savings) / 100) * 100
}
