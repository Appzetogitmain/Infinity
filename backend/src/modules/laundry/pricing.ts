import { covered, isMeasured, linePrice, type Rate, type ServiceId, type Unit } from '@contracts/laundry/catalog'

/** What each line costs, with and without a plan. Used for the cart, for the bill after inspection and at the counter. */

export type PricedLine = { service: ServiceId; rate: Rate; quantity: number; /** A price the shop wrote after looking at it. */ quotePaise?: number | null }
/** What is left of a plan. It pays for washing by weight and for ironing by piece. */
export type PlanLeft = { grams: number; pieces: number; extraKgPaise: number }
export type Priced = { linePaise: number; covered: number }

const paysFor = (service: ServiceId, unit: Unit) => (service === 'wash_fold' && unit === 'kg' ? 'grams' : service === 'steam_ironing' && unit === 'piece' ? 'pieces' : undefined)

export function priceLines(lines: readonly PricedLine[], express: { isOn: boolean; surchargeBps: number }, plan?: PlanLeft) {
  const left = { grams: plan?.grams ?? 0, pieces: (plan?.pieces ?? 0) * 1000 }
  const used = { grams: 0, pieces: 0 }
  let coveredPaise = 0
  const priced = lines.map(({ service, rate, quantity, quotePaise }): Priced => {
    if (quotePaise !== null && quotePaise !== undefined) return { linePaise: quotePaise, covered: 0 }
    const normal = linePrice(rate, quantity, express)
    const kind = plan && paysFor(service, rate.unit)
    if (!kind || !quantity) return { linePaise: normal, covered: 0 }
    const part = covered(quantity, left[kind], kind === 'grams' ? plan.extraKgPaise : rate.pricePaise)
    left[kind] -= part.used
    used[kind] += part.used
    const linePaise = part.extra ? part.extraPaise : 0
    coveredPaise += Math.max(0, normal - linePaise)
    return { linePaise, covered: part.used }
  })
  return { lines: priced, coveredPaise, usedGrams: used.grams, usedPieces: Math.ceil(used.pieces / 1000) }
}

/** Why this much cannot be ordered. Empty when it can. */
export function quantityProblem(unit: Unit, quantity: number) {
  if (quantity <= 0) return 'Enter how much.'
  return isMeasured(unit) || quantity % 1000 === 0 ? '' : 'Enter a whole number.'
}

/** Weight for the calendar of the shop. A piece counts as half a kilo. */
export const gramsOf = (lines: readonly { unit: Unit; quantity: number }[]) =>
  lines.reduce((sum, { unit, quantity }) => sum + (unit === 'kg' ? quantity : unit === 'bag' ? quantity * 5 : unit === 'piece' || unit === 'pair' || unit === 'panel' ? quantity / 2 : 0), 0)
