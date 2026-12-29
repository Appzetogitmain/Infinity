import type { HealthcareState } from '@contracts/healthcare'

export const healthcareFlow = {
  initial: 'awaiting_payment',
  transitions: {
    awaiting_payment: ['requested', 'confirmed', 'expired', 'cancelled'],
    requested: ['confirmed', 'declined', 'cancelled'],
    confirmed: ['arrived', 'no_show', 'cancelled'],
    arrived: ['completed', 'cancelled'],
    completed: [],
    declined: [],
    expired: [],
    cancelled: [],
    no_show: [],
  },
} as const satisfies { initial: HealthcareState; transitions: Record<HealthcareState, readonly HealthcareState[]> }

/** An appointment that is paid at the clinic has nothing to wait for, so it starts one step further. */
export const flowFrom = (initial: 'awaiting_payment' | 'requested' | 'confirmed') => ({ ...healthcareFlow, initial })

export const customerCanCancel = (status: HealthcareState) => ['awaiting_payment', 'requested', 'confirmed'].includes(status)
