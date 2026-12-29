import { useCallback, useState } from 'react'
import { AlarmClock, Bike, CircleHelp, ClipboardCheck, IndianRupee, PackageCheck, Repeat, Shirt, Store, Truck, UserX, Wallet } from 'lucide-react'
import { z } from 'zod'
import { adminShopSchema, summarySchema, type Summary } from '@shared/contracts/laundry/admin'
import { services } from '@shared/contracts/laundry'
import { downloadCsv } from '../../../admin/exports'
import { rupees } from '../../../admin/kit'
import { Cell, control, ExportButton, Panel, StatCards, TableCard, Toolbar } from '../../../admin/look'
import { MetricGrid, type Metric } from '../../../admin/metrics'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dayOf, showDay } from './api'

const DAY = 86_400_000
const shopsSchema = z.array(adminShopSchema)
const fetchShops = () => api('/shops', shopsSchema)
const page = (path: string) => `/admin/modules/laundry${path}`

/** What needs someone now, and how the business does. A number opens the list behind it. */
export function DashboardPage() {
  const [now] = useState(() => Date.now())
  const [from, setFrom] = useState(dayOf(now - 29 * DAY))
  const [to, setTo] = useState(dayOf(now))
  const [city, setCity] = useState('')
  const shops = useLoad(fetchShops)
  const path = `/summary?${new URLSearchParams({ city, from, to }).toString()}`
  const state = useLoad(useCallback(() => api(path, summarySchema), [path]))
  const cities = [...new Set((shops.data ?? []).map((shop) => shop.city))].sort()
  return (
    <div className="space-y-6">
      <Toolbar note="The boxes show the state of now. Amounts, days and services are of the chosen dates, by the day of the order.">
        <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={control}><option value="">All cities</option>{cities.map((one) => <option key={one}>{one}</option>)}</select>
        <input type="date" aria-label="First day" max={to} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={control} />
        <input type="date" aria-label="Last day" min={from} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={control} />
        {state.data && <ExportButton disabled={!state.data.days.length} onClick={() => exportAll(state.data!, `laundry-${from}-${to}`)} />}
      </Toolbar>
      <LoadState {...state}>{(summary) => <Boxes summary={summary} />}</LoadState>
    </div>
  )
}

function exportAll({ days, services: list, topShops }: Summary, name: string) {
  downloadCsv(name, ['Kind', 'Name', 'Orders', 'Amount'], [
    ...days.map((one): (string | number)[] => ['Day', one.day, one.orders, one.grossPaise / 100]), ...list.map((one): (string | number)[] => ['Service', services[one.service].name, one.orders, one.paise / 100]), ...topShops.map((one): (string | number)[] => ['Shop', one.name, one.orders, one.grossPaise / 100]),
  ])
}

function Boxes({ summary }: { summary: Summary }) {
  const now: Metric[] = [
    { title: 'Late orders', value: summary.late, helper: 'Past the promised time', icon: AlarmClock, colour: 'red', to: page('/orders?group=late') }, { title: 'No rider yet', value: summary.withoutRider, helper: 'The time of the journey has begun', icon: UserX, colour: 'red', to: page('/journeys') },
    { title: 'Complaints', value: summary.openClaims, helper: 'Not decided', icon: CircleHelp, colour: 'orange', to: page('/complaints') }, { title: 'Awaiting approval', value: summary.awaiting, helper: 'Customers with a final price', icon: ClipboardCheck, colour: 'amber', to: page('/orders?group=awaiting') },
    { title: 'Join requests', value: summary.waitingShops, helper: `${summary.waitingServices} shops with new services`, icon: Store, colour: 'purple', to: page('/shops/requests') }, { title: 'Pickups', value: summary.pickups, helper: 'Accepted or on the way to the shop', icon: Bike, colour: 'blue', to: page('/journeys') },
    { title: 'Processing', value: summary.processing, helper: 'In the shops', icon: Shirt, colour: 'cyan', to: page('/orders?group=open') }, { title: 'Ready', value: summary.ready, helper: 'Packed, or to give back', icon: PackageCheck, colour: 'emerald', to: page('/orders?group=open') },
    { title: 'Out for delivery', value: summary.out, helper: 'With a rider', icon: Truck, colour: 'indigo', to: page('/journeys') }, { title: 'Active shops', value: summary.shops, helper: `${summary.ordersToday} orders today`, icon: Store, colour: 'emerald', to: page('/shops') },
    { title: 'Subscribers', value: summary.subscribers, helper: 'With an active plan', icon: Repeat, colour: 'pink', to: page('/subscribers') }, { title: 'To pay to shops', value: rupees(summary.duePaise), helper: 'All shops together', icon: Wallet, colour: 'yellow', to: page('/payouts') },
  ]
  return (
    <div className="space-y-6">
      <MetricGrid className="lg:grid-cols-4" metrics={now} note="Click a box to open its list" title="Now" />
      <StatCards
        stats={[
          { icon: IndianRupee, label: 'Order value', note: 'Without cancelled orders', value: rupees(summary.grossPaise) }, { icon: IndianRupee, label: 'Kept by Infinity', note: 'Before other costs', tone: 'green', value: rupees(summary.platformPaise) }, { label: 'Average order', note: 'Of the chosen dates', value: rupees(summary.averagePaise) },
          { label: 'Washed', note: 'Kilograms', value: `${(summary.grams / 1000).toLocaleString('en-IN')} kg` }, { label: 'Done again free of charge', note: 'After complaints', tone: 'amber', value: summary.rewashes }, { label: 'Cancelled or returned', note: 'Of the chosen dates', tone: 'red', value: summary.cancelled },
        ]}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="By service"><Bars rows={summary.services.map((one) => ({ label: services[one.service].name, note: `${one.orders} ${one.orders === 1 ? 'order' : 'orders'}`, paise: one.paise }))} /></Panel>
        <Panel title="By day"><Bars rows={summary.days.slice(-14).map((one) => ({ label: showDay(one.day), note: `${one.orders} ${one.orders === 1 ? 'order' : 'orders'}`, paise: one.grossPaise }))} /></Panel>
      </div>
      <TableCard columns={['Shop', 'Orders', 'Order value', 'Later than promised']} empty="No orders in these dates" isEmpty={!summary.topShops.length}>
        {summary.topShops.map((shop) => <tr key={shop.id}><Cell className="font-semibold text-slate-900">{shop.name}</Cell><Cell>{shop.orders}</Cell><Cell>{rupees(shop.grossPaise)}</Cell><Cell>{shop.late ? `${shop.late} (${Math.round((shop.late / shop.orders) * 100)}%)` : 'None'}</Cell></tr>)}
      </TableCard>
    </div>
  )
}

/** One bar for each line, with its amount written beside it. */
function Bars({ rows }: { rows: { label: string; note: string; paise: number }[] }) {
  const most = Math.max(1, ...rows.map(({ paise }) => paise))
  if (!rows.length) return <p className="text-sm text-slate-500">No orders in these dates.</p>
  return (
    <ul className="space-y-3">
      {rows.map(({ label, note, paise }) => (
        <li key={label}>
          <div className="flex justify-between gap-3 text-sm"><span className="font-medium text-slate-900">{label} <span className="font-normal text-slate-500">{note}</span></span><span className="font-semibold">{rupees(paise)}</span></div>
          <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-sky-600" style={{ width: `${Math.max(1, (paise / most) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}
