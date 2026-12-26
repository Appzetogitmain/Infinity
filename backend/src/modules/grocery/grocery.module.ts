import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { groceryFlow } from './grocery.flow'
import { groceryRoutes } from './grocery.routes'
import { amountDue, onPaid } from './orders.service'

registerPayable('grocery', { amountDue, onPaid })

export const groceryModule: ModuleDefinition = {
  id: 'grocery',
  permissions: ['grocery.orders.update', 'grocery.stores.manage', 'grocery.catalog.manage', 'grocery.settings.manage'],
  flow: defineOrderFlow(groceryFlow),
  routes: groceryRoutes,
}
