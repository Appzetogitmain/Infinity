import type { SaleState } from '@contracts/beauty'

/** Packages, products and courses. Each kind has its own way from the payment to the end. */
export const saleFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['active', 'placed', 'enrolled', 'expired', 'cancelled'],
    active: ['completed', 'cancelled'],
    placed: ['ready', 'cancelled'],
    ready: ['completed', 'cancelled'],
    enrolled: ['completed', 'cancelled'],
    completed: [],
    expired: [],
    cancelled: [],
  },
} as const satisfies { initial: SaleState; transitions: Record<SaleState, readonly SaleState[]> }

/** What a sale becomes once nothing has to be paid first. */
export const paidState = { plan: 'active', product: 'placed', course: 'enrolled' } as const
