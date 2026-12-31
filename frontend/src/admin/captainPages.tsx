import type { ComponentType } from 'react'
import { foodCaptainPages as food } from '../modules/food/admin'
import { groceryCaptainPages as grocery } from '../modules/grocery/admin'
import { laundryCaptainPages as laundry } from '../modules/laundry/admin'
import { mobilityCaptainPages as rides } from '../modules/mobility/admin'
import { AllCaptains } from './people/AllCaptains'
import { DeliveryCommissionPage } from './people/CaptainPay'
import { CaptainWalletRulesPage, CaptainWalletsPage, CaptainWithdrawalsPage } from './people/CaptainWallets'
import { tabbed } from './tabbed'

/**
 * Captain Management: what each page shows, under /admin/. Their names are in the sidebar list in menu.ts.
 * Every job has one page. One captain can ride and deliver, so none of these is in a module's menu.
 */
export const captainPages: [path: string, title: string, Content: ComponentType, eyebrow?: string][] = [
  ['captains', 'All Captains', AllCaptains],
  ['captains/requests', 'Joining Requests', food.requests],
  ['captains/documents', 'Captain Documents', tabbed([['Files to check', food.documents], ['Documents we ask for', food.documentTypes]])],
  ['captains/live-map', 'Live Map', tabbed([['Delivery', food.liveMap], ['Rides', rides.fleetMap]])],
  ['captains/assignments', 'Order Assignments', tabbed([['Food', food.assignments], ['Laundry', laundry.assignments]])],
  ['captains/history', 'Delivery History', tabbed([['Food', food.history], ['Laundry', laundry.history]])],
  ['captains/order-help', 'Order Help', tabbed([['Food', food.orderHelp], ['Grocery', grocery.orderHelp], ['Laundry', laundry.orderHelp]])],
  ['captains/performance', 'Performance & Ratings', tabbed([['Deliveries', food.performance], ['Ride reviews', rides.ratings], ['Laundry', laundry.performance]])],
  ['captains/wallets', 'All Wallets', CaptainWalletsPage, 'Captain Wallet'],
  ['captains/withdrawals', 'Withdrawal Requests', CaptainWithdrawalsPage, 'Captain Wallet'],
  ['captains/wallet-rules', 'Wallet Rules', CaptainWalletRulesPage, 'Captain Wallet'],
  ['captains/delivery-commission', 'Delivery Commission', DeliveryCommissionPage],
]
