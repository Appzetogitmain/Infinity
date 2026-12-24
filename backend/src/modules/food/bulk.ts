import type { BulkRules } from '@contracts/food/order-desk'

/** The rules of bulk orders. Nothing here reads the database. */

type Line = { itemId: string; variantName: string; quantity: number }

/**
 * Why this cart is a bulk order, or nothing when it is an ordinary one.
 * The quantity counts one dish in one size: twenty different dishes of one each are not bulk. The same
 * dish can be in the cart twice, with other add-ons, so its lines are added together.
 */
export function bulkReason(rules: BulkRules, cart: { itemsPaise: number; lines: Line[] }): 'amount' | 'quantity' | null {
  if (!rules.isEnabled) return null
  if (rules.minAmountPaise !== null && cart.itemsPaise >= rules.minAmountPaise) return 'amount'
  if (rules.minQuantity === null) return null
  const quantities = new Map<string, number>()
  for (const { itemId, variantName, quantity } of cart.lines) {
    const key = `${itemId}/${variantName}`
    quantities.set(key, (quantities.get(key) ?? 0) + quantity)
  }
  return Math.max(0, ...quantities.values()) >= rules.minQuantity ? 'quantity' : null
}

/** Whether a driver with this vehicle may take an order that is limited to these. No limit means everyone may. */
export const mayCarry = (vehicleType: string, allowed: string[]) => !allowed.length || allowed.includes(vehicleType)
