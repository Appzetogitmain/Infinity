import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { amountDue, onPaid } from './bookings.service'
import { homeServicesFlow } from './home-services.flow'
import { homeServicesRoutes } from './home-services.routes'

registerPayable('home-services', { amountDue, onPaid })

export const homeServicesModule: ModuleDefinition = {
  id: 'home-services',
  permissions: [
    'home-services.orders.read',
    'home-services.orders.update',
    'home-services.catalog.manage',
    'home-services.professionals.manage',
    'home-services.settings.manage',
  ],
  flow: defineOrderFlow(homeServicesFlow),
  routes: homeServicesRoutes,
}
