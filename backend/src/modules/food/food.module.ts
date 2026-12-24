import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { foodFlow } from './food.flow'
import { foodRoutes } from './food.routes'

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
