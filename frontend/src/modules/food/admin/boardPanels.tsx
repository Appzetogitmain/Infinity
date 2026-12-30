import { useCallback, useState } from 'react'
import { CheckCircle, Clock, IndianRupee, Percent, ShoppingBag, Truck, XCircle, type LucideIcon } from 'lucide-react'
import type { FoodState } from '@shared/contracts/food'
import type { ShopReport } from '@shared/contracts/food/finance'
import { orderDeskSchema, type DashboardPeriod, type FoodDashboard, type FoodTops, type FoodTrends } from '@shared/contracts/food/order-desk'
import { Thumb, tones, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Donut, ink, TrackBars } from './boardCharts'
import { Mini, More, pill, PillSelect, Tile } from './boardParts'
import { cancelled, count, daysOf, home, inKitchen, onTheWay, periodNames, soFar } from './dashboardData'
import { BarList, Nothing } from './dashboardParts'
import { monthName } from './OrderCharts'
import { api, dateTime, rupees, words } from './parts'
import { withQuery } from './reportParts'

/** What stands on the first two rows of the dashboard, and the best of it. */

const whole = (value: number) => value.toLocaleString('en-IN')
const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
export const shortRupees = (paise: number) => short.format(paise / 100)
export const total = <T,>(list: T[], value: (one: T) => number) => list.reduce((sum, one) => sum + value(one), 0)

/** "2026-12-24" → "24 Dec" */
export const dayName = (day: string) => `${Number(day.slice(8))} ${monthName(Number(day.slice(5, 7)))}`
const weekday = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })

/* ---------- Sales ---------- */

/** The big chart: this week against last week, or this year month by month, with three numbers above it. */
export function SalesTile({ data, days, period, className }: { data: FoodDashboard; days: FoodTrends['days']; period: DashboardPeriod; className: string }) {
  const [by, setBy] = useState<'week' | 'month'>('week')
  const now = days.slice(-7)
  const before = days.slice(-14, -7)
  const months = soFar(data.months)
  const sold = total(now, (day) => day.salesPaise)
  const soldBefore = total(before, (day) => day.salesPaise)
  const orders = total(now, (day) => day.orders)
  const any = by === 'week' ? sold || soldBefore : months.some((month) => month.revenuePaise)

  return (
    <Tile
      title={by === 'week' ? 'This week vs last week' : 'Sales by month'}
      note="Sales of delivered orders"
      className={className}
      action={
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {by === 'week' && (
            <>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-(--chart-bar)" /> This week
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-(--chart-mark)" /> Last week
              </span>
            </>
          )}
          <PillSelect label="Sales by" value={by} onChange={setBy} options={[{ value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} />
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap gap-3">
        <Mini label="Sales this week" value={rupees(sold)} icon={ShoppingBag} ink={ink.red} />
        <Mini label="Average order this week" value={orders ? rupees(Math.round(sold / orders)) : '—'} icon={IndianRupee} ink={ink.amber} />
        <Mini label={`Commission: ${periodNames[period]}`} value={rupees(data.money.commissionPaise)} icon={Percent} ink={ink.green} />
      </div>
      {any ? (
        by === 'week' ? (
          <TrackBars
            labels={now.map(({ day }) => `${weekday(day)} ${Number(day.slice(8))}`)}
            name="This week"
            values={now.map((day) => day.salesPaise)}
            behind={{ name: 'Last week', values: before.map((day) => day.salesPaise) }}
            detail={(i) => `Last week is ${dayName(before[i]!.day)}`}
            format={shortRupees}
            height={230}
          />
        ) : (
          <TrackBars
            labels={data.months.map((month) => monthName(month.month))}
            name="Sales"
            values={data.months.map((month, i) => (i < months.length ? month.revenuePaise : 0))}
            detail={(i) => `${whole(data.months[i]!.orders)} orders`}
            format={shortRupees}
            height={230}
          />
        )
      ) : (
        <Nothing>No delivered orders to show</Nothing>
      )}
    </Tile>
  )
}

/* ---------- Order states ---------- */

export const StatesTile = ({ data, period, className }: { data: FoodDashboard; period: DashboardPeriod; className: string }) => (
  <Tile title="Order states" note={periodNames[period]} className={className} action={<More to={`${home}/orders/all`}>All</More>}>
    <Donut
      title="All orders"
      parts={[
        { label: 'Delivered', value: count(data, 'delivered'), color: 'var(--chart-soft)' },
        { label: 'Cancelled', value: count(data, ...cancelled), color: ink.red },
        { label: 'In progress', value: count(data, ...inKitchen, ...onTheWay), color: ink.blue },
        { label: 'Pending', value: count(data, 'created'), color: ink.amber },
      ]}
    />
  </Tile>
)

/* ---------- The newest orders ---------- */

const signal = (status: FoodState): [LucideIcon, Tone, string] => {
  if (status === 'delivered') return [CheckCircle, 'green', 'Delivered']
  if (cancelled.includes(status)) return [XCircle, 'red', 'Cancelled']
  if (status === 'created') return [Clock, 'amber', 'Waiting']
  return [Truck, 'violet', words(status)]
}

export const LiveTile = ({ orders, className }: { orders: FoodDashboard['recent']; className: string }) => (
  <Tile title="Live orders" note="The newest, whatever the period" className={className} action={<More to={`${home}/status-monitor`}>Live</More>}>
    {orders.length ? (
      <div className="relative min-h-80 flex-1">
      <ul className="absolute inset-0 space-y-2 overflow-y-auto">
        {orders.map((order) => {
          const [Icon, tone, label] = signal(order.status)
          return (
            <li key={order.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-lg border ${tones[tone]}`}>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0">
                <span className={`inline-block max-w-full truncate rounded-md border px-1.5 text-[10px] font-medium ${tones[tone]}`}>{label}</span>
                <p className="truncate text-xs font-semibold text-slate-900">Order {order.number}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {rupees(order.totalPaise)} · {order.customerName}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
      </div>
    ) : (
      <Nothing>No orders yet</Nothing>
    )}
  </Tile>
)

/* ---------- Pending orders ---------- */

type Group = 'pending' | 'live' | 'all'
const groupNames: Record<Group, string> = { pending: 'Pending orders', live: 'Running orders', all: 'Newest orders' }

export function OrdersTile({ period, isZone, className }: { period: DashboardPeriod; isZone: boolean; className: string }) {
  const [group, setGroup] = useState<Group>('pending')
  const fetchOrders = useCallback(() => api(withQuery('/order-desk', { group, limit: 5, ...daysOf(period) }), orderDeskSchema), [group, period])
  const state = useLoad(fetchOrders)
  return (
    <Tile
      title={groupNames[group]}
      note={`${periodNames[period]}${isZone ? ', every zone' : ''}`}
      className={className}
      action={
        <PillSelect
          label="Which orders"
          value={group}
          onChange={setGroup}
          options={[{ value: 'pending', label: 'Pending' }, { value: 'live', label: 'Running' }, { value: 'all', label: 'All' }]}
        />
      }
    >
      <LoadState {...state}>
        {({ orders, total: found }) =>
          orders.length ? (
            <div className={`overflow-x-auto ${state.isUpdating ? 'opacity-60' : ''}`}>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-700">
                    {['Order', 'Customer', 'Date', 'Status'].map((head) => (
                      <th key={head} className="border-y border-rose-200 px-2 py-2.5 font-medium first:rounded-l-lg first:border-l last:rounded-r-lg last:border-r">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-2 py-3 font-medium text-slate-900">{order.number}</td>
                      <td className="max-w-28 truncate px-2 py-3">{order.customer.name}</td>
                      <td className="px-2 py-3 text-slate-500">{dateTime(order.createdAt)}</td>
                      <td className={`px-2 py-3 ${order.status === 'delivered' ? 'text-emerald-600' : cancelled.includes(order.status) ? 'text-rose-600' : ''}`}>
                        {order.status === 'created' ? 'Waiting' : words(order.status)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">
                {whole(orders.length)} of {whole(found)} shown
              </p>
            </div>
          ) : (
            <Nothing>{group === 'pending' ? 'No order is waiting' : 'No orders in this period'}</Nothing>
          )
        }
      </LoadState>
    </Tile>
  )
}

/* ---------- The best ---------- */

export const DishesTile = ({ dishes, period, className }: { dishes: FoodTops['dishes']; period: DashboardPeriod; className: string }) => (
  <Tile title="Top 5 dishes" note={`Most sold: ${periodNames[period]}`} className={className}>
    {dishes.length ? (
      <ul className="space-y-2">
        {dishes.map((dish) => (
          <li key={dish.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
            <Thumb src={dish.image} name={dish.name} className="size-12 rounded-lg!" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">{dish.name}</p>
              <p className="truncate text-[11px] text-slate-500">
                {whole(dish.quantity)} sold · {rupees(dish.salesPaise)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    ) : (
      <Nothing>No delivered orders in this period</Nothing>
    )}
  </Tile>
)

export const ShopsTile = ({ rows, period, className }: { rows: ShopReport['rows']; period: DashboardPeriod; className: string }) => {
  const best = rows.filter((row) => row.orders).slice(0, 5)
  return (
    <Tile title="Top 5 restaurants" note={`By sales: ${periodNames[period]}`} className={className} action={<More to={`${home}/restaurant-report`}>All</More>}>
      {best.length ? (
        <BarList
          color="var(--chart-bar)"
          lead={ink.red}
          rows={best.map((row) => ({ id: row.id, name: row.name, value: row.totalPaise, note: `${whole(row.orders)} orders`, figure: rupees(row.totalPaise) }))}
        />
      ) : (
        <Nothing>No delivered orders in this period</Nothing>
      )}
    </Tile>
  )
}

/** The zones by sales, and the best areas of the one that is chosen. */
export function ZoneTiles({ zones, zoneId, period, className }: { zones: FoodTops['zones']; zoneId: string; period: DashboardPeriod; className: string }) {
  /** Undefined until one is chosen. The orders outside every zone have the id "". */
  const [picked, setPicked] = useState(zoneId || undefined)
  const chosen = zones.find((zone) => zone.id === picked) ?? zones[0]
  const rows = (list: { name: string; orders: number; salesPaise: number; id?: string }[]) =>
    list.map((one) => ({ id: one.id ?? one.name, name: one.name, value: one.salesPaise, note: `${whole(one.orders)} orders`, figure: rupees(one.salesPaise) }))
  return (
    <>
      <Tile title="Top zones" note={`By where the orders went: ${periodNames[period]}`} className={className} action={<More to={`${home}/zone-setup`}>Zones</More>}>
        {zones.length ? <BarList color="var(--chart-bar)" lead={ink.red} picked={chosen?.id} onPick={setPicked} rows={rows(zones)} /> : <Nothing>No zone is drawn yet</Nothing>}
      </Tile>
      <Tile
        title="Top areas of the zone"
        note="Areas by the pincode of the address"
        className={className}
        action={
          zones.length > 1 && (
            <select aria-label="Zone of the areas" value={chosen?.id} onChange={(e) => setPicked(e.target.value)} className={pill}>
              {zones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name}
                </option>
              ))}
            </select>
          )
        }
      >
        {chosen?.areas.length ? (
          <BarList color="var(--chart-bar)" lead={ink.red} rows={rows(chosen.areas)} />
        ) : (
          <Nothing>No delivered orders {chosen ? `in ${chosen.name}` : ''} in this period</Nothing>
        )}
      </Tile>
    </>
  )
}
