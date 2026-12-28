import type { ComponentType } from 'react'
import { foodCustomerPages as food } from '../modules/food/admin'
import { groceryCustomerPages as grocery } from '../modules/grocery/admin'
import { mobilityCustomerPages as rides } from '../modules/mobility/admin'
import { EmptyState } from './ui'

const notBuilt = (note: string) => () => <EmptyState title="Not built yet" note={note} />

/**
 * Customers: what each page shows, under /admin/. All Customers and Blocked Customers are routes of their own.
 * One account orders from every module, so none of these is in a module's menu.
 */
export const customerPages: [path: string, title: string, Content: ComponentType][] = [
  ['customers/complaints', 'Customer Complaints', food.complaints],
  ['customers/ride-balances', 'Ride Balances', rides.balances],
  ['customers/support-deposits', 'Application Support Deposit', notBuilt('Support deposits taken with an application will show here.')],
  ['customers/subscribers', 'Subscribed Users', grocery.subscribers],
  ['customers/deletion-requests', 'Account Deletion Requests', notBuilt('Requests to delete an account will show here.')],
  ['customers/bulk-upload', 'Bulk Customer Upload', notBuilt('Uploading many customers from a file will work from here.')],
]
