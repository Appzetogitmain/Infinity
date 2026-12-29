import type { ComponentType } from 'react'
import { foodCaptainPages as food } from '../modules/food/admin'
import { groceryCaptainPages as grocery } from '../modules/grocery/admin'
import { mobilityCaptainPages as rides } from '../modules/mobility/admin'
import { AllCaptains } from './people/AllCaptains'
import { DeliveryCommissionPage, RideCommissionPage } from './people/CaptainPay'
import { tabbed } from './tabbed'

/**
 * Captain Management: what each page shows, under /admin/. Their names are in the sidebar list in menu.ts.
 * Every job has one page. One captain can ride and deliver, so none of these is in a module's menu.
 */
export const captainPages: [path: string, title: string, Content: ComponentType][] = [
  ['captains', 'All Captains', AllCaptains],
  ['captains/requests', 'Joining Requests', food.requests],
  ['captains/documents', 'Captain Documents', tabbed([['Files to check', food.documents], ['Documents we ask for', food.documentTypes]])],
  ['captains/live-map', 'Live Map', tabbed([['Delivery', food.liveMap], ['Rides', rides.fleetMap]])],
  ['captains/assignments', 'Order Assignments', food.assignments],
  ['captains/history', 'Delivery History', food.history],
  ['captains/order-help', 'Order Help', tabbed([['Food', food.orderHelp], ['Grocery', grocery.orderHelp]])],
  ['captains/performance', 'Performance & Ratings', tabbed([['Deliveries', food.performance], ['Ride reviews', rides.ratings]])],
  [
    'captains/cash-collection',
    'Cash Collection',
    tabbed([['Delivery cash', food.cash], ['Owing on rides', rides.owing], ['Ride cash rules', rides.cashSettings], ['Delivery cash limit', grocery.cashLimit]]),
  ],
  ['captains/settlements', 'Captain Payouts', tabbed([['Food delivery', food.settlements], ['Ride withdrawals', rides.withdrawals]])],
  ['captains/ride-commission', 'Ride Commission', RideCommissionPage],
  ['captains/delivery-commission', 'Delivery Commission', DeliveryCommissionPage],
]
