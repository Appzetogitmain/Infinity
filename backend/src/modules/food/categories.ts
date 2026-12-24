import type { DietScope } from '@contracts/food/categories'

/** Rules of menu categories that need no database. */

/** A category whose dishes customers may see. */
export const shownCategory = { isActive: true, approvalStatus: 'approved' }

/** A category and its sub-categories: choosing "Rice" also finds what is in "Biryani" under it. */
export const inCategory = (id: string) => ({ OR: [{ id }, { parentId: id }] })

/** Why a dish does not fit in a category, or undefined when it does. Egg is not vegetarian here. */
export function dietProblem(scope: DietScope, foodType: string) {
  if (scope === 'veg' && foodType !== 'veg') return 'This category is only for vegetarian dishes.'
  if (scope === 'non_veg' && foodType === 'veg') return 'This category is only for non-vegetarian dishes.'
  return undefined
}

type Shown = { name: string; image: string }
/**
 * What an owner's change does. A new name or photo of an approved category waits for an admin, so customers keep
 * seeing the approved one. Anything else, such as hiding it, works at once.
 */
export const needsApproval = (live: Shown & { approvalStatus: string }, next: Shown) =>
  live.approvalStatus === 'approved' && (live.name !== next.name || live.image !== next.image)
