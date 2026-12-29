import type { ComponentType } from 'react'
import { mobilityCustomerPages as rides } from '../modules/mobility/admin'
import { Wallets } from './people/Wallets'

/**
 * Customers: what each page shows, under /admin/. All Customers and Blocked Customers are routes of their own.
 * One account orders from every module, so none of these is in a module's menu.
 */
export const customerPages: [path: string, title: string, Content: ComponentType][] = [
  ['customers/wallets', 'Customer Wallets', Wallets],
  ['customers/ride-balances', 'Ride Passengers', rides.balances],
]
