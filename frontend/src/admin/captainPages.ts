import type { ComponentType } from 'react'
import { foodCaptainPages as food } from '../modules/food/admin'
import { groceryCaptainPages as grocery } from '../modules/grocery/admin'

/** What each page of Global > Captains shows, under /admin/. Their names are in the sidebar list in menu.ts. */
export const captainPages: [path: string, title: string, Content: ComponentType][] = [
  ['captains', 'All Captains', food.all],
  ['captains/requests', 'Joining Requests', food.requests],
  ['captains/documents', 'Captain Documents', food.documents],
  ['captains/live-map', 'Live Map', food.liveMap],
  ['captains/food-assignments', 'Food Order Assignments', food.assignments],
  ['captains/food-order-help', 'Food Order Help', food.orderHelp],
  ['captains/food-history', 'Food Delivery History', food.history],
  ['captains/food-performance', 'Food Performance & Ratings', food.performance],
  ['captains/cash-collection', 'Cash Collection', food.cash],
  ['captains/settlements', 'Captain Settlements', food.settlements],
  ['captains/grocery-cash-limit', 'Grocery Cash Limit', grocery.cashLimit],
  ['captains/grocery-cash-settlements', 'Grocery Cash Settlements', grocery.cashSettlements],
  ['captains/grocery-reviews', 'Grocery Captain Reviews', grocery.reviews],
  ['captains/grocery-earnings', 'Grocery Captain Earnings', grocery.earnings],
  ['captains/grocery-withdrawals', 'Grocery Withdrawals', grocery.withdrawals],
]
