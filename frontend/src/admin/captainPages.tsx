import { useState, type ComponentType } from 'react'
import { foodCaptainPages as food } from '../modules/food/admin'
import { groceryCaptainPages as grocery } from '../modules/grocery/admin'
import { PillTabs } from './look'
import { CaptainServices } from './people/CaptainServices'

/** One page where two lists belong to the same job, with a switch between them. */
const tabbed = (tabs: [label: string, Content: ComponentType][]) =>
  function TabbedPage() {
    const [chosen, setChosen] = useState(tabs[0]![0])
    const [, Content] = tabs.find(([label]) => label === chosen)!
    return (
      <>
        <PillTabs value={chosen} onChange={setChosen} tabs={tabs.map(([label]) => ({ value: label, label }))} />
        <Content key={chosen} />
      </>
    )
  }

/**
 * Captain Management: what each page shows, under /admin/. Their names are in the sidebar list in menu.ts.
 * Every job has one page. A captain works for every module, so none of these is in a module's menu.
 */
export const captainPages: [path: string, title: string, Content: ComponentType][] = [
  ['captains', 'All Captains', tabbed([['Captains', food.all], ['Chosen services', CaptainServices]])],
  ['captains/requests', 'Joining Requests', food.requests],
  ['captains/documents', 'Captain Documents', food.documents],
  ['captains/live-map', 'Live Map', food.liveMap],
  ['captains/assignments', 'Order Assignments', food.assignments],
  ['captains/history', 'Delivery History', food.history],
  ['captains/order-help', 'Order Help', tabbed([['Food', food.orderHelp], ['Grocery', grocery.orderHelp]])],
  ['captains/performance', 'Performance & Ratings', food.performance],
  ['captains/cash-collection', 'Cash Collection', tabbed([['Collection', food.cash], ['Cash limit', grocery.cashLimit]])],
  ['captains/settlements', 'Captain Payouts', food.settlements],
]
