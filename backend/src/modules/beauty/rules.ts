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

type Terms = { totalPaise: number; paidPaise: number; startAt: Date; freeCancelHours: number; lateFeeBps: number }

/**
 * What is kept when the customer cancels late or does not come. Never more than was paid: a customer who pays at the
 * salon owes nothing.
 */
export function lateFee({ totalPaise, paidPaise, startAt, freeCancelHours, lateFeeBps }: Terms, now: Date) {
  if (startAt.getTime() - now.getTime() >= freeCancelHours * HOUR) return 0
  return Math.min(paidPaise, Math.round((totalPaise * lateFeeBps) / 10_000))
}

export const shareOf = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

/** How a finished visit is settled between the customer, the salon and the platform. */
export function settle(totalPaise: number, paidPaise: number, commissionBps: number) {
  const onlinePaise = Math.min(paidPaise, totalPaise)
  const commissionPaise = shareOf(totalPaise, commissionBps)
  return {
    collectPaise: totalPaise - onlinePaise,
    refundPaise: paidPaise - onlinePaise,
    commissionPaise,
    /** Below zero: the salon took the money itself and owes the commission. */
    salonPaise: onlinePaise - commissionPaise,
  }
}

/** Where a service can be done, best first. A massage is never planned at a haircut chair, nor a haircut in a spa room. */
export const placeKindsFor = (category: ServiceCategory): readonly PlaceKind[] =>
  category === 'spa' ? ['room'] : category === 'skin' ? ['room', 'chair'] : ['chair']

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

/** The cheapest way to have a service. */
export const fromPrice = (options: { pricePaise: number }[]) => Math.min(...options.map((option) => option.pricePaise))
