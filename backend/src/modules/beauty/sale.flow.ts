import type { SaleState } from '@contracts/beauty'

/** Packages, products and courses. Each kind has its own way from the payment to the end. */
export const saleFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['active', 'placed', 'enrolled', 'expired', 'cancelled'],
    active: ['completed', 'cancelled'],
    placed: ['ready', 'cancelled'],
    ready: ['reached_pickup', 'completed', 'cancelled'],
    // A home delivery, from here in the hands of a delivery partner.
    reached_pickup: ['picked_up', 'cancelled'],
    picked_up: ['reached_drop', 'cancelled'],
    reached_drop: ['completed', 'cancelled'],
    enrolled: ['completed', 'cancelled'],
    completed: [],
    expired: [],
    cancelled: [],
  },
} as const satisfies { initial: SaleState; transitions: Record<SaleState, readonly SaleState[]> }

/** Only for a delivery partner at the salon who gives the order back, so the next one is offered it. */
export const releaseFlow = { initial: 'ready', transitions: { reached_pickup: ['ready'] } } as const

/** The products have left the salon. Only an admin can still cancel. */
export const outStates: readonly string[] = ['picked_up', 'reached_drop']
export const deliveryStates: readonly string[] = ['reached_pickup', ...outStates]

/** What a sale becomes once nothing has to be paid first. */
export const paidState = { plan: 'active', product: 'placed', course: 'enrolled' } as const
