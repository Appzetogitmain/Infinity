import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { bookingDue, onBookingPaid } from './bookings.service'
import { bookingFlow } from './fitness.flow'
import { fitnessRoutes } from './fitness.routes'
import { isMembership, membershipDue, onMembershipPaid } from './memberships.service'

registerPayable('fitness', {
  amountDue: async (tx, id) => ((await isMembership(tx, id)) ? membershipDue(tx, id) : bookingDue(tx, id)),
  onPaid: async (tx, id, amountPaise) => ((await isMembership(tx, id)) ? onMembershipPaid(tx, id, amountPaise) : onBookingPaid(tx, id, amountPaise)),
})

export const fitnessModule: ModuleDefinition = {
  id: 'fitness',
  permissions: ['fitness.venues.manage', 'fitness.bookings.manage', 'fitness.memberships.manage', 'fitness.payouts.manage'],
  /** Memberships have their own flow, membershipFlow. */
  flow: defineOrderFlow(bookingFlow),
  routes: fitnessRoutes,
}
