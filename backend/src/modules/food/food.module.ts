import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { tableFlow } from './dining'
import { amountDue, DINING_MODULE, onPaid } from './dining.service'
import { foodFlow } from './food.flow'
import { foodRoutes } from './food.routes'

// A booked table is an order too, with its own steps. Its bill can be paid online.
defineOrderFlow(tableFlow)
registerPayable(DINING_MODULE, { amountDue, onPaid })

export const foodModule: ModuleDefinition = {
  id: 'food',
  permissions: [
    'food.orders.read',
    'food.orders.update',
    'food.restaurants.approve',
    'food.menu.approve',
    'food.coupons.manage',
    'food.settings.manage',
  ],
  flow: defineOrderFlow(foodFlow),
  routes: foodRoutes,
}
