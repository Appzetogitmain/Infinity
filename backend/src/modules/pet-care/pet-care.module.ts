import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { bookingDue, isBooking, onBookingPaid } from './bookings.service'
import { bookingFlow, walkFlow } from './pet-care.flow'
import { petCareRoutes } from './pet-care.routes'
import { onWalkPaid, walkDue } from './walks.service'

// Bookings and walks are both orders of this module.
defineOrderFlow(walkFlow)
registerPayable('pet-care', {
  amountDue: async (tx, id) => ((await isBooking(tx, id)) ? bookingDue(tx, id) : walkDue(tx, id)),
  onPaid: async (tx, id, paise) => ((await isBooking(tx, id)) ? onBookingPaid(tx, id, paise) : onWalkPaid(tx, id, paise)),
})

export const petCareModule: ModuleDefinition = {
  id: 'pet-care',
  permissions: ['pet-care.providers.manage', 'pet-care.bookings.manage', 'pet-care.walks.manage', 'pet-care.incidents.manage', 'pet-care.payouts.manage'],
  flow: defineOrderFlow(bookingFlow),
  routes: petCareRoutes,
}
