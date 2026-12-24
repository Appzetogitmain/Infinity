import type { GroceryState } from '@contracts/grocery'

/** Who is asking. The store is its owner in the Vendor app. The system cancels orders nobody accepted. */
export type Actor = 'customer' | 'store' | 'admin' | 'system'

export const groceryFlow = {
  initial: 'created',
  transitions: {
    created: ['confirmed', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    // The customer may cancel until the store starts packing.
    confirmed: ['preparing', 'ready_for_pickup', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    preparing: ['ready_for_pickup', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    ready_for_pickup: ['reached_pickup', 'picked_up', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    reached_pickup: ['picked_up', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    picked_up: ['reached_drop', 'delivered'],
    reached_drop: ['delivered'],
    delivered: [],
    cancelled_by_customer: [],
    cancelled_by_restaurant: [],
    cancelled_by_admin: [],
  },
} as const satisfies { initial: GroceryState; transitions: Record<GroceryState, readonly GroceryState[]> }

/** The store packs and delivers the order itself: there is no driver yet. The admin can do the same for it. */
const mayChoose: Record<Actor, readonly GroceryState[]> = {
  customer: ['cancelled_by_customer'],
  store: ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'delivered', 'cancelled_by_restaurant'],
  admin: ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'delivered', 'cancelled_by_restaurant', 'cancelled_by_admin'],
  system: ['cancelled_by_admin'],
}

export const nextStates = (actor: Actor, from: GroceryState): GroceryState[] =>
  groceryFlow.transitions[from].filter((to) => mayChoose[actor].includes(to))

export const cancelledStates: GroceryState[] = ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']
export const finalStates: GroceryState[] = ['delivered', ...cancelledStates]
export const isCancelled = (state: string) => cancelledStates.includes(state as GroceryState)
