import { comboLimits, type ComboLine } from '@contracts/food/combos'

/** Rules of combos that need no database. */

/** A dish as far as a combo needs it. */
export type ComboDish = {
  name: string
  pricePaise: number
  sizes: { name: string; pricePaise: number }[]
  /** Approved, not deleted, and in a category customers see. */
  isOnMenu: boolean
  isAvailable: boolean
}

/** The same dish and size twice is one line with both quantities. */
export function mergeLines(lines: ComboLine[]) {
  const merged = new Map<string, ComboLine>()
  for (const line of lines) {
    const key = `${line.itemId} ${line.sizeName}`
    const known = merged.get(key)
    merged.set(key, known ? { ...known, quantity: known.quantity + line.quantity } : line)
  }
  return [...merged.values()]
}

/** Why these lines are not a combo, or undefined when they are. */
export function linesProblem(lines: ComboLine[]) {
  if (new Set(lines.map((line) => line.itemId)).size < comboLimits.minDishes) return `Pick at least ${comboLimits.minDishes} different dishes.`
  if (lines.length > comboLimits.maxLines) return `A combo can hold at most ${comboLimits.maxLines} dishes.`
  if (lines.reduce((sum, line) => sum + line.quantity, 0) > comboLimits.maxUnits) return `A combo can hold at most ${comboLimits.maxUnits} items in total.`
  return undefined
}

/** What one of this line costs alone, or undefined when the dish or its size is gone. */
export function unitPrice(dish: ComboDish | undefined, sizeName: string) {
  if (!dish) return undefined
  if (sizeName) return dish.sizes.find((size) => size.name === sizeName)?.pricePaise
  return dish.sizes.length ? undefined : dish.pricePaise
}

export const separateTotal = (lines: ComboLine[], dishes: Map<string, ComboDish>) =>
  lines.reduce((sum, line) => sum + (unitPrice(dishes.get(line.itemId), line.sizeName) ?? 0) * line.quantity, 0)

/** Why customers cannot have the combo now. One that costs as much as its dishes is no offer, so it is not shown either. */
export function comboProblems(lines: ComboLine[], pricePaise: number, dishes: Map<string, ComboDish>) {
  const problems = lines.flatMap((line) => {
    const dish = dishes.get(line.itemId)
    if (!dish?.isOnMenu) return [`${dish?.name ?? 'A dish'}: no longer on the menu`]
    if (unitPrice(dish, line.sizeName) === undefined) return [`${dish.name}: ${line.sizeName ? `the size "${line.sizeName}" is gone` : 'it is sold in sizes now'}`]
    return dish.isAvailable ? [] : [`${dish.name}: switched off`]
  })
  if (!problems.length && pricePaise >= separateTotal(lines, dishes)) problems.push('The dishes now cost no more than the combo when bought one by one')
  return problems
}
