import type { ModuleDefinition } from '@/core/module'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { registerPayable } from '@/core/payments/payments'
import { amountDue, onPaid } from './appointments.service'
import { healthcareFlow } from './healthcare.flow'
import { healthcareRoutes } from './healthcare.routes'

registerPayable('healthcare', { amountDue, onPaid })

export const healthcareModule: ModuleDefinition = {
  id: 'healthcare',
  permissions: ['healthcare.places.approve', 'healthcare.doctors.approve', 'healthcare.offers.approve', 'healthcare.ambulances.approve', 'healthcare.appointments.read'],
  flow: defineOrderFlow(healthcareFlow),
  routes: healthcareRoutes,
}
