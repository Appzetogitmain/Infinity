import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import type { Prisma } from '@/generated/prisma/client'
import { bookingDue, isBooking, onBookingPaid } from './bookings.service'
import { isPack, onPackPaid, packDue } from './packs.service'
import { bookingFlow, packFlow, stayFlow, walkFlow } from './pet-care.flow'
import { petCareRoutes } from './pet-care.routes'
import { isStay, onStayPaid, stayDue } from './stays.service'
import { onWalkPaid, walkDue } from './walks.service'

// Bookings, walks, stays and packs are all orders of this module.
defineOrderFlow(walkFlow)
defineOrderFlow(stayFlow)
defineOrderFlow(packFlow)

const kinds = [
  { is: isBooking, due: bookingDue, paid: onBookingPaid }, { is: isStay, due: stayDue, paid: onStayPaid }, { is: isPack, due: packDue, paid: onPackPaid },
]
const walk = { due: walkDue, paid: onWalkPaid }
async function kindOf(tx: Prisma.TransactionClient, id: string) {
  for (const kind of kinds) if (await kind.is(tx, id)) return kind
  return walk
}
registerPayable('pet-care', {
  amountDue: async (tx, id) => (await kindOf(tx, id)).due(tx, id),
  onPaid: async (tx, id, paise) => (await kindOf(tx, id)).paid(tx, id, paise),
})

export const petCareModule: ModuleDefinition = {
  id: 'pet-care',
  permissions: ['pet-care.providers.manage', 'pet-care.bookings.manage', 'pet-care.walks.manage', 'pet-care.stays.manage', 'pet-care.incidents.manage', 'pet-care.payouts.manage'],
  flow: defineOrderFlow(bookingFlow),
  routes: petCareRoutes,
}
