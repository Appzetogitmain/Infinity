import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { laundryFlow } from './laundry.flow'
import { laundryRoutes } from './laundry.routes'
import { amountDue, onPaid } from './orders.service'
import { isPlan, onPlanPaid, planDue } from './plans.service'

registerPayable('laundry', {
  amountDue: async (tx, id) => ((await isPlan(tx, id)) ? planDue : amountDue)(tx, id),
  onPaid: async (tx, id, amountPaise) => ((await isPlan(tx, id)) ? onPlanPaid : onPaid)(tx, id, amountPaise),
})

export const laundryModule: ModuleDefinition = {
  id: 'laundry',
  permissions: ['laundry.shops.manage', 'laundry.orders.manage', 'laundry.claims.decide', 'laundry.payouts.manage'],
  /** Plans have their own flow, planFlow. */
  flow: defineOrderFlow(laundryFlow),
  routes: laundryRoutes,
}
