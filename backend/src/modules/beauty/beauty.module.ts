import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { beautyFlow } from './beauty.flow'
import { beautyRoutes } from './beauty.routes'
import { amountDue, onPaid } from './visits.service'

registerPayable('beauty', { amountDue, onPaid })

export const beautyModule: ModuleDefinition = {
  id: 'beauty',
  permissions: ['beauty.visits.read', 'beauty.visits.update', 'beauty.salons.approve', 'beauty.settings.manage'],
  flow: defineOrderFlow(beautyFlow),
  routes: beautyRoutes,
}
