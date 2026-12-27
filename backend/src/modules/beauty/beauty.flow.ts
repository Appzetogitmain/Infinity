import type { BeautyState } from '@contracts/beauty'

/** The Beauty appointment flow of the PRD (approved). `on_the_way` is for home visits of release 2. */
export const beautyFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['requested', 'confirmed', 'expired', 'cancelled'],
    requested: ['confirmed', 'declined', 'cancelled'],
    confirmed: ['checked_in', 'on_the_way', 'rescheduled', 'no_show', 'cancelled'],
    rescheduled: ['confirmed', 'cancelled'],
    on_the_way: ['checked_in', 'cancelled'],
    checked_in: ['in_service', 'cancelled'],
    in_service: ['completed'],
    completed: [],
    no_show: [],
    expired: [],
    declined: [],
    cancelled: [],
  },
} as const satisfies { initial: BeautyState; transitions: Record<BeautyState, readonly BeautyState[]> }

/** A visit paid at the salon has nothing to wait for, so it starts one step further. */
export const flowFrom = (initial: 'awaiting_payment' | 'requested' | 'confirmed') => ({ ...beautyFlow, initial })

/** The customer can still call the visit off. */
export const customerCanCancel = (status: BeautyState) =>
  ['awaiting_payment', 'requested', 'confirmed', 'rescheduled'].includes(status)
