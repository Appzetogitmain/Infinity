import type { GroceryState } from '@contracts/grocery'

/**
 * Who is asking. The store is its owner in the Vendor app, the driver a delivery partner. The system cancels
 * orders nobody accepted.
 */
export type Actor = 'customer' | 'store' | 'driver' | 'admin' | 'system'

export const groceryFlow = {
  initial: 'created',
  transitions: {
    created: ['confirmed', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    // The customer may cancel until the store starts packing.
    confirmed: [
      'preparing',
      'ready_for_pickup',
      'reached_pickup',
      'cancelled_by_customer',
      'cancelled_by_restaurant',
      'cancelled_by_admin',
    ],
    preparing: ['ready_for_pickup', 'reached_pickup', 'cancelled_by_restaurant', 'cancelled_by_admin'],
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

/**
 * Only for a delivery partner who reached the store and gives the order back: it returns to what it was before,
 * so the next partner is offered it. Nobody can choose this move.
 */
export const releaseFlow = {
  initial: 'created',
  transitions: { reached_pickup: ['confirmed', 'preparing', 'ready_for_pickup'] },
} as const

/** The store packs the order, and delivers it itself unless a delivery partner takes it. The admin can act for it. */
const mayChoose: Record<Actor, readonly GroceryState[]> = {
  customer: ['cancelled_by_customer'],
  store: ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'delivered', 'cancelled_by_restaurant'],
  driver: ['reached_pickup', 'picked_up', 'reached_drop', 'delivered'],
  admin: ['confirmed', 'preparing', 'ready_for_pickup', 'picked_up', 'delivered', 'cancelled_by_restaurant', 'cancelled_by_admin'],
  system: ['cancelled_by_admin'],
}

/** Once a delivery partner has the order, the store no longer hands it over or delivers it. */
const takenByDriver: GroceryState[] = ['picked_up', 'delivered']

export const nextStates = (actor: Actor, from: GroceryState, hasDriver = false): GroceryState[] =>
  groceryFlow.transitions[from].filter(
    (to) => mayChoose[actor].includes(to) && !(hasDriver && actor === 'store' && takenByDriver.includes(to))
  )

export const cancelledStates: GroceryState[] = ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']
export const finalStates: GroceryState[] = ['delivered', ...cancelledStates]
export const isCancelled = (state: string) => cancelledStates.includes(state as GroceryState)
/** A delivery partner can take the order in these. */
export const waitingForDriver: GroceryState[] = ['confirmed', 'preparing', 'ready_for_pickup']
