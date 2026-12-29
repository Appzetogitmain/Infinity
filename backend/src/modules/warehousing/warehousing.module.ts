import type { ModuleDefinition } from '@/core/module'
import { registerPayable } from '@/core/payments/payments'
import { depositDue, onDepositPaid } from './contracts.service'
import { orderFlow } from './warehousing.flow'
import { warehousingRoutes } from './warehousing.routes'

/** Only the deposit of a storage contract is paid online. */
registerPayable('warehousing', { amountDue: depositDue, onPaid: onDepositPaid })

export const warehousingModule: ModuleDefinition = {
  id: 'warehousing',
  permissions: ['warehousing.warehouses.manage', 'warehousing.contracts.read', 'warehousing.stock.read'],
  /** Contracts and arrivals have their own flows, contractFlow and inboundFlow. */
  flow: orderFlow,
  routes: warehousingRoutes,
}
