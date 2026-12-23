import { defineOrderFlow } from '@/core/orders/order-flow'
import type { ModuleDefinition } from '@/core/module'
import { templateRoutes } from './template.routes'
import { templateFlow } from './template.flow'

export const templateModule: ModuleDefinition = {
  id: '_template',
  permissions: ['_template.orders.read', '_template.orders.update'],
  flow: defineOrderFlow(templateFlow),
  routes: templateRoutes,
}
