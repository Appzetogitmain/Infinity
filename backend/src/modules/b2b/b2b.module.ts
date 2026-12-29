import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { b2bFlow } from './b2b.flow'
import { b2bRoutes } from './b2b.routes'
import { amountDue, onPaid } from './orders.service'

registerPayable('b2b', { amountDue, onPaid })

export const b2bModule: ModuleDefinition = {
  id: 'b2b',
  permissions: ['b2b.orders.read', 'b2b.orders.update', 'b2b.catalog.manage', 'b2b.buyers.manage', 'b2b.suppliers.manage', 'b2b.settings.manage'],
  flow: defineOrderFlow(b2bFlow),
  routes: b2bRoutes,
}
