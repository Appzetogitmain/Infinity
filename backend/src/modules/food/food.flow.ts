import type { CancelPolicy, FoodState } from '@contracts/food'

/** Who is asking. The system cancels orders nobody answered. */
export type Actor = 'customer' | 'restaurant' | 'driver' | 'admin' | 'system'

export const foodFlow = {
  initial: 'created',
  transitions: {
    created: ['confirmed', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    confirmed: [
      'preparing',
      'ready_for_pickup',
      'reached_pickup',
      'cancelled_by_customer',
      'cancelled_by_restaurant',
      'cancelled_by_admin',
    ],
    preparing: [
      'ready_for_pickup',
      'reached_pickup',
      'picked_up',
      'cancelled_by_customer',
      'cancelled_by_restaurant',
      'cancelled_by_admin',
    ],
    ready_for_pickup: ['reached_pickup', 'picked_up', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    reached_pickup: ['picked_up', 'cancelled_by_restaurant', 'cancelled_by_admin'],
    // Nobody cancels once the driver has the food.
    picked_up: ['reached_drop', 'delivered'],
    reached_drop: ['delivered'],
    delivered: [],
    cancelled_by_customer: [],
    cancelled_by_restaurant: [],
    cancelled_by_admin: [],
  },
} as const satisfies { initial: FoodState; transitions: Record<FoodState, readonly FoodState[]> }

const { created, confirmed, preparing } = foodFlow.transitions
/** The customer collects the food. Nobody carries it: the restaurant hands it over, and that ends the order. */
export const takeawayFlow = {
  initial: 'created',
  transitions: {
    created,
    confirmed: confirmed.filter((to) => to !== 'reached_pickup'),
    preparing: preparing.filter((to) => to !== 'reached_pickup' && to !== 'picked_up'),
    ready_for_pickup: ['delivered', 'cancelled_by_restaurant', 'cancelled_by_admin'],
  },
} satisfies { initial: FoodState; transitions: Partial<Record<FoodState, readonly FoodState[]>> }

export const flowOf = (isTakeaway: boolean): { initial: FoodState; transitions: Partial<Record<FoodState, readonly FoodState[]>> } =>
  isTakeaway ? takeawayFlow : foodFlow

/**
 * Only for a driver who reached the restaurant and gives the order back: it returns to what it was before, so
 * the next driver is offered it. Nobody can choose this move.
 */
export const releaseFlow = {
  initial: 'created',
  transitions: { reached_pickup: ['confirmed', 'preparing', 'ready_for_pickup'] },
} as const

/** The changes each person may make. An admin cannot mark a delivery: that needs the customer's code. */
const kitchen: FoodState[] = ['confirmed', 'preparing', 'ready_for_pickup']
const mayChoose: Record<Actor, readonly FoodState[]> = {
  customer: ['cancelled_by_customer'],
  restaurant: [...kitchen, 'cancelled_by_restaurant'],
  driver: ['reached_pickup', 'picked_up', 'reached_drop', 'delivered'],
  admin: [...kitchen, 'cancelled_by_restaurant', 'cancelled_by_admin'],
  system: ['cancelled_by_admin'],
}

/** A takeaway has no driver and no code, so the restaurant marks it as handed over, or an admin when it forgot. */
const handsOver = (actor: Actor) => actor === 'restaurant' || actor === 'admin'

export const mayMove = (actor: Actor, to: FoodState, isTakeaway = false) =>
  isTakeaway && to === 'delivered' ? handsOver(actor) : mayChoose[actor].includes(to)

export const nextStates = (actor: Actor, from: FoodState, isTakeaway = false): FoodState[] =>
  (flowOf(isTakeaway).transitions[from] ?? []).filter((to) => mayMove(actor, to, isTakeaway))

export const cancelledStates: FoodState[] = ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']
export const finalStates: FoodState[] = ['delivered', ...cancelledStates]
export const isCancelled = (state: string) => cancelledStates.includes(state as FoodState)
/** A driver can take the order in these. */
export const waitingForDriver: FoodState[] = ['confirmed', 'preparing', 'ready_for_pickup']

/** Why the customer cannot cancel now. Empty when they can. */
export function cancelProblem(policy: CancelPolicy, from: FoodState, acceptedAt: Date | null, now = new Date()) {
  if (from === 'created') return ''
  if (!nextStates('customer', from).length) return 'This order can no longer be cancelled.'
  if (!policy.allowAfterAccept) return 'The restaurant has accepted your order, so it can no longer be cancelled.'
  if (policy.stopWhenPreparing && from === 'preparing') {
    return 'The kitchen has started preparing your order, so it can no longer be cancelled.'
  }
  const minutes = policy.afterAcceptMinutes
  if (minutes && acceptedAt && now.getTime() > acceptedAt.getTime() + minutes * 60_000) {
    return `The ${minutes}-minute window to cancel after the restaurant accepted has ended.`
  }
  return ''
}
