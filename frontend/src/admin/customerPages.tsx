import type { ComponentType } from 'react'
import { mobilityCustomerPages as rides } from '../modules/mobility/admin'

/**
 * Customers: what each page shows, under /admin/. All Customers and Blocked Customers are routes of their own.
 * One account orders from every module, so none of these is in a module's menu.
 */
export const customerPages: [path: string, title: string, Content: ComponentType][] = [
  ['customers/ride-balances', 'Ride Balances', rides.balances],
]
