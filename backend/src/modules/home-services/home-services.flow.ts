import type { HomeServiceState } from '@contracts/home-services'

export const homeServicesFlow = {
  initial: 'created',
  transitions: {
    created: ['confirmed', 'assigned', 'cancelled_by_customer', 'cancelled_by_admin'],
    confirmed: ['assigned', 'cancelled_by_customer', 'cancelled_by_admin'],
    // Back to confirmed when the professional cannot come after all.
    assigned: ['confirmed', 'on_the_way', 'in_progress', 'cancelled_by_customer', 'cancelled_by_admin'],
    on_the_way: ['confirmed', 'in_progress', 'cancelled_by_customer', 'cancelled_by_admin'],
    in_progress: ['work_done', 'completed', 'cancelled_by_admin'],
    work_done: ['completed', 'cancelled_by_admin'],
    completed: [],
    cancelled_by_customer: [],
    cancelled_by_admin: [],
  },
} as const satisfies { initial: HomeServiceState; transitions: Record<HomeServiceState, readonly HomeServiceState[]> }
