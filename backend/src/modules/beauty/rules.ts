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
export function settle(totalPaise: number, paidPaise: number, commissionBps: number, travelPaise = 0) {
  const onlinePaise = Math.min(paidPaise, totalPaise)
  const commissionPaise = shareOf(totalPaise - travelPaise, commissionBps)
  return {
    collectPaise: totalPaise - onlinePaise,
    refundPaise: paidPaise - onlinePaise,
    commissionPaise,
    /** Below zero: the salon took the money itself and owes the commission. */
    salonPaise: onlinePaise - commissionPaise,
  }
}

/**
 * The same for products. A delivery partner brings the cash to the platform, so the salon gets its whole price,
 * and the delivery charge stays with the platform. A salon that brings the order itself keeps the charge.
 */
export function settleProducts(totalPaise: number, paidPaise: number, commissionBps: number, deliveryPaise: number, byRider: boolean) {
  const bill = settle(totalPaise, paidPaise, commissionBps, deliveryPaise)
  return byRider ? { ...bill, salonPaise: totalPaise - deliveryPaise - bill.commissionPaise } : bill
}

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
