import type { Router } from 'express'
import type { OrderFlow } from './orders/order-flow'

/** What every business module gives to the platform. */
export type ModuleDefinition = {
  /** Same name as the module folder. */
  id: string
  /** Permissions used by login and roles, e.g. "food.orders.accept". */
  permissions: readonly string[]
  flow: OrderFlow
  routes: Router
}
