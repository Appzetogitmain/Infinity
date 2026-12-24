import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { mobilityFlow } from './mobility.flow'
import { mobilityRoutes } from './mobility.routes'
import { rentalFlow } from './rental'
import { isRental, onRentalPaid, rentalDue } from './rental.service'
import { amountDue, onPaid } from './rides.service'

// Rides and rentals are both orders of this module.
defineOrderFlow(rentalFlow)
registerPayable('mobility', {
  amountDue: async (tx, id) => ((await isRental(tx, id)) ? rentalDue(tx, id) : amountDue(tx, id)),
  onPaid: async (tx, id, paise) => ((await isRental(tx, id)) ? onRentalPaid(tx, id, paise) : onPaid(tx, id, paise)),
})

export const mobilityModule: ModuleDefinition = {
  id: 'mobility',
  permissions: ['mobility.rides.read', 'mobility.rides.cancel', 'mobility.catalog.manage', 'mobility.settings.manage'],
  flow: defineOrderFlow(mobilityFlow),
  routes: mobilityRoutes,
}
