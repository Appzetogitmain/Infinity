import type { ModuleDefinition } from '@/core/module'
import { registerPayable } from '@/core/payments/payments'
import { amountDue, onPaid } from './contracts.service'
import { orderFlow } from './warehousing.flow'
import { warehousingRoutes } from './warehousing.routes'

/** The deposit and the invoices of a storage contract are paid online. */
registerPayable('warehousing', { amountDue, onPaid })

export const warehousingModule: ModuleDefinition = {
  id: 'warehousing',
  permissions: ['warehousing.warehouses.manage', 'warehousing.contracts.read', 'warehousing.stock.read'],
  /** Contracts and arrivals have their own flows, contractFlow and inboundFlow. */
  flow: orderFlow,
  routes: warehousingRoutes,
}
