import { useCallback, useState, type ReactNode } from 'react'
import {
  ArrowRight, CheckCircle, Clock, IndianRupee, Package, Percent, Plus, RefreshCw, ShoppingBag, Store, Truck, UserCheck,
  UserCircle, Wallet, XCircle, type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import type { FoodState } from '@shared/contracts/food'
import { shopReportSchema } from '@shared/contracts/food/finance'
import { dashboardPeriods, foodDashboardSchema, type DashboardPeriod, type FoodDashboard } from '@shared/contracts/food/order-desk'
import { zoneSchema } from '@shared/contracts/food/zones'
import { card, control, Panel, PillTabs, plainButton, smallControl, tones, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { monthName, Ring, ShareBar, Sparkline, TimeChart } from './OrderCharts'
import { api, Note, rupees, words } from './parts'
import { indianDay, withQuery } from './reportParts'

const home = '/admin/modules/food'
const periodNames: Record<DashboardPeriod, string> = {
  overall: 'Overall',
  today: 'Today',
  week: 'Last 7 days',
  month: 'Last 30 days',
  year: 'This year',
}

/** The numbers of the chosen period and zone. */
function useDashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('overall')
  const [zoneId, setZoneId] = useState('')
  const fetchDashboard = useCallback(
    () => api(`/dashboard?period=${period}${zoneId && `&zoneId=${zoneId}`}`, foodDashboardSchema),
    [period, zoneId]
  )
  return { period, setPeriod, zoneId, setZoneId, state: useLoad(fetchDashboard) }
}

const PeriodSelect = ({
  value,
  onChange,
  className = control,
}: {
  value: DashboardPeriod
  onChange: (period: DashboardPeriod) => void
  className?: string
}) => (
  <select aria-label="Period" value={value} onChange={(e) => onChange(e.target.value as DashboardPeriod)} className={className}>
    {dashboardPeriods.map((period) => (
      <option key={period} value={period}>
        {periodNames[period]}
      </option>
    ))}
  </select>
)

/** How many orders are in these statuses, or in all of them. */
const count = ({ byStatus }: FoodDashboard, ...states: FoodState[]) =>
  (states.length ? states : (Object.keys(byStatus) as FoodState[])).reduce((sum, state) => sum + (byStatus[state] ?? 0), 0)
const cancelled: FoodState[] = ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']
const inKitchen: FoodState[] = ['confirmed', 'preparing', 'ready_for_pickup']
const onTheWay: FoodState[] = ['reached_pickup', 'picked_up', 'reached_drop']

/* ---------- Dashboard ---------- */

// The chart colours are chosen to stay apart for colour-blind eyes. A colour means the same thing on every chart.
const ink = { sales: '#257de0', platform: '#f47230', restaurants: '#00b894', partners: '#6a4ce2' }

/** ₹28,45,600, without the ".00" of a whole amount. */
const inRupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger' })
const amount = (paise: number) => inRupees.format(paise / 100)
/** ₹1,20,000 as ₹1.2L, to fit beside a chart. */
const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const shortRupees = (paise: number) => short.format(paise / 100)
const whole = (value: number) => value.toLocaleString('en-IN')
const percent = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : '0%')

const orderMix = (data: FoodDashboard) => [
  { label: 'Delivered', value: count(data, 'delivered'), color: '#008a17', to: `${home}/orders/delivered` },
  { label: 'In progress', value: count(data, ...inKitchen, ...onTheWay), color: '#257de0', to: `${home}/orders/all?show=live` },
  { label: 'Cancelled', value: count(data, ...cancelled), color: '#ec4647', to: `${home}/orders/all?show=cancelled` },
  { label: 'Pending', value: count(data, 'created'), color: '#f2a600', to: `${home}/orders/pending` },
]

/** This year's months up to this one. The months to come have no numbers yet, so no line is drawn to them. */
const soFar = (months: FoodDashboard['months']) => months.slice(0, Number(indianDay().slice(5, 7)))

/** The days of a period, for a report that asks for days. */
function daysOf(period: DashboardPeriod) {
  if (period === 'overall') return {}
  const from = { today: indianDay(), week: indianDay(6), month: indianDay(29), year: `${indianDay().slice(0, 4)}-01-01` }[period]
  return { from, to: indianDay() }
}

/** The restaurants that sold the most in the period and zone. */
function useShopSales(period: DashboardPeriod, zoneId: string) {
  const fetchSales = useCallback(() => api(withQuery('/reports/restaurants', { ...daysOf(period), zoneId }), shopReportSchema), [period, zoneId])
  return useLoad(fetchSales)
}

/** One headline number: what it is, how much, and what stands under it. */
function Headline({ label, value, hint, icon: Icon, tone, to, children }: {
  label: string
  value: string
  hint: string
  icon: LucideIcon
  tone: Tone
  to: string
  children: ReactNode
}) {
  return (
    <Link to={to} className={`${card} flex flex-col p-5 transition hover:border-slate-300 hover:shadow-md`}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm text-slate-500">{label}</span>
        <span className={`rounded-lg border p-2 ${tones[tone]}`}>
          <Icon className="size-4" />
        </span>
      </span>
      <span className="mt-1 text-2xl font-semibold text-slate-900">{value}</span>
      <span className="text-xs text-slate-500">{hint}</span>
      <span className="mt-auto block pt-3">{children}</span>
    </Link>
  )
}

const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
    {children} <ArrowRight className="size-3.5" />
  </Link>
)

/** A small mark in the colour of a series, before its name. */
const Dot = ({ color }: { color: string }) => <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />

const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center text-sm text-slate-400">{children}</p>
)

function Headlines({ data, period }: { data: FoodDashboard; period: string }) {
  const { money } = data
  const months = soFar(data.months)
  const delivered = count(data, 'delivered')
  const keep = money.revenuePaise ? Math.max(0, Math.min(1, money.platformPaise / money.revenuePaise)) : 0
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Headline label="Gross revenue" value={amount(money.revenuePaise)} hint={`Delivered orders: ${period}`} icon={IndianRupee} tone="blue" to={`${home}/transaction-report`}>
        <Sparkline values={months.map((month) => month.revenuePaise)} color={ink.sales} />
      </Headline>
      <Headline label="Orders" value={whole(count(data))} hint={`${whole(delivered)} delivered · ${percent(delivered, count(data))}`} icon={ShoppingBag} tone="violet" to={`${home}/orders/all`}>
        <Sparkline values={months.map((month) => month.orders)} color={ink.partners} />
      </Headline>
      <Headline label="Commission earned" value={amount(money.commissionPaise)} hint={`From restaurants: ${period}`} icon={Percent} tone="amber" to={`${home}/restaurants/commission`}>
        <Sparkline values={months.map((month) => month.commissionPaise)} color={ink.platform} />
      </Headline>
      <Headline label="Platform total" value={amount(money.platformPaise)} hint="After restaurants and riders" icon={Wallet} tone="green" to={`${home}/transaction-report`}>
        <span className="block h-2 overflow-hidden rounded-full bg-slate-100">
          <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${keep * 100}%` }} />
        </span>
        <span className="mt-1.5 block text-xs text-slate-500">{percent(money.platformPaise, money.revenuePaise)} of gross revenue, GST included</span>
      </Headline>
    </div>
  )
}

function Trend({ data }: { data: FoodDashboard }) {
  const [asTable, setAsTable] = useState(false)
  const months = soFar(data.months)
  const series = [
    { label: 'Gross revenue', color: ink.sales, values: months.map((month) => month.revenuePaise) },
    { label: 'Commission', color: ink.platform, values: months.map((month) => month.commissionPaise) },
  ]
  return (
    <Panel
      title="Revenue and commission"
      note="Delivered orders, this year by month"
      action={
        <button type="button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)} className="text-xs font-medium text-blue-600 hover:underline">
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      }
    >
      <ul className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
        {series.map(({ label, color, values }) => (
          <li key={label} className="flex items-center gap-2 text-sm text-slate-500">
            <Dot color={color} />
            {label}
            <span className="font-semibold text-slate-900">{amount(values.reduce((sum, value) => sum + value, 0))}</span>
          </li>
        ))}
      </ul>
      {asTable ? (
        <table className="w-full text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1 text-left font-medium">Month</th>
              <th className="py-1 text-right font-medium">Orders</th>
              {series.map(({ label }) => (
                <th key={label} className="py-1 text-right font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {months.map((month) => (
              <tr key={month.month}>
                <td className="py-1.5">{monthName(month.month)}</td>
                <td className="py-1.5 text-right">{whole(month.orders)}</td>
                <td className="py-1.5 text-right">{amount(month.revenuePaise)}</td>
                <td className="py-1.5 text-right">{amount(month.commissionPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : months.some((month) => month.revenuePaise) ? (
        <TimeChart labels={data.months.map((month) => monthName(month.month))} series={series} kind="area" format={shortRupees} height={300} />
      ) : (
        <Nothing>No delivered orders yet this year</Nothing>
      )}
    </Panel>
  )
}

function OrderStatus({ data, period }: { data: FoodDashboard; period: string }) {
  const mix = orderMix(data)
  const total = count(data)
  return (
    <Panel title="Order status" note={period}>
      <Ring slices={mix} />
      <ul className="mt-5 divide-y divide-slate-100">
        {mix.map(({ label, value, color, to }) => (
          <li key={label}>
            <Link to={to} className="flex items-center gap-3 py-2.5 text-sm text-slate-700 hover:text-slate-900">
              <Dot color={color} />
              <span className="flex-1">{label}</span>
              <span className="font-semibold text-slate-900">{whole(value)}</span>
              <span className="w-10 text-right text-xs text-slate-400">{percent(value, total)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** What customers paid, cut into who gets it. */
function MoneySplit({ data, period }: { data: FoodDashboard; period: string }) {
  const { money } = data
  const parts = [
    { label: 'Restaurants', value: money.revenuePaise - money.riderPayPaise - money.platformPaise, color: ink.restaurants },
    { label: 'Delivery partners', value: money.riderPayPaise, color: ink.partners },
    { label: 'Platform', value: money.platformPaise, color: ink.platform },
  ]
  const fees: [string, number, string][] = [
    ['Delivery fee from users', money.deliveryPaise, 'transaction-report'],
    ['Delivery fee after rider pay', money.deliveryPaise - money.riderPayPaise, 'transaction-report'],
    ['Platform fee', money.platformFeePaise, 'fee-settings'],
    ['GST collected', money.gstPaise, 'finance/tax'],
  ]
  return (
    <Panel title="Where the money goes" note={`What customers paid for delivered orders: ${period}`}>
      <ShareBar parts={parts} />
      <ul className="mt-4 space-y-2.5">
        {parts.map(({ label, value, color }) => (
          <li key={label} className="flex items-center gap-3 text-sm text-slate-700">
            <Dot color={color} />
            <span className="flex-1">{label}</span>
            <span className="font-semibold text-slate-900">{amount(value)}</span>
            <span className="w-10 text-right text-xs text-slate-400">{percent(value, money.revenuePaise)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
        {fees.map(([label, value, page]) => (
          <Link key={label} to={`${home}/${page}`} className="rounded-xl bg-slate-50 px-3 py-2.5 hover:bg-slate-100">
            <span className="block text-xs text-slate-500">{label}</span>
            <span className="block text-base font-semibold text-slate-900">{amount(value)}</span>
          </Link>
        ))}
      </div>
    </Panel>
  )
}

function MonthlyOrders({ data }: { data: FoodDashboard }) {
  const orders = soFar(data.months).map((month) => month.orders)
  return (
    <Panel title="Orders by month" note="All orders placed, this year">
      {orders.some(Boolean) ? (
        <TimeChart labels={data.months.map((month) => monthName(month.month))} series={[{ label: 'Orders', color: ink.sales, values: orders }]} kind="column" format={whole} />
      ) : (
        <Nothing>No orders yet this year</Nothing>
      )}
    </Panel>
  )
}

function TopRestaurants({ period, zoneId, label }: { period: DashboardPeriod; zoneId: string; label: string }) {
  const sales = useShopSales(period, zoneId)
  return (
    <Panel title="Top restaurants" note={`Sales of delivered orders: ${label}`} action={<More to={`${home}/restaurant-report`}>All restaurant sales</More>}>
      <LoadState {...sales}>
        {({ rows }) => {
          const best = rows.filter((row) => row.orders).slice(0, 6)
          const highest = Math.max(1, ...best.map((row) => row.totalPaise))
          if (!best.length) return <Nothing>No delivered orders in this period</Nothing>
          return (
            <ol className={`space-y-3.5 ${sales.isUpdating ? 'opacity-60' : ''}`}>
              {best.map((row) => (
                <li key={row.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate text-slate-800">{row.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {whole(row.orders)} orders · <span className="text-sm font-semibold text-slate-900">{amount(row.totalPaise)}</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100">
                    <div className="h-2 rounded-full" style={{ width: `${(row.totalPaise / highest) * 100}%`, background: ink.sales }} />
                  </div>
                </li>
              ))}
            </ol>
          )
        }}
      </LoadState>
    </Panel>
  )
}

const signal = (status: FoodState): [LucideIcon, Tone] => {
  if (status === 'delivered') return [CheckCircle, 'green']
  if (cancelled.includes(status)) return [XCircle, 'red']
  return status === 'created' ? [Clock, 'amber'] : [Truck, 'violet']
}

const shortTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

function LatestOrders({ orders }: { orders: FoodDashboard['recent'] }) {
  return (
    <Panel title="Latest orders" note="Whatever the period" action={<More to={`${home}/orders/all`}>All orders</More>}>
      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {orders.map((order) => {
          const [Icon, tone] = signal(order.status)
          return (
            <li key={order.id} className="flex items-center gap-3 py-2.5">
              <span className={`rounded-lg border p-2 ${tones[tone]}`}>
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{order.customerName}</p>
                <p className="truncate text-xs text-slate-500">
                  {order.number} · {shortTime(order.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-slate-900">{amount(order.totalPaise)}</p>
                <p className="text-[11px] whitespace-nowrap text-slate-400">{cancelled.includes(order.status) ? 'Cancelled' : words(order.status)}</p>
              </div>
            </li>
          )
        })}
        {!orders.length && <li className="py-16 text-center text-sm text-slate-400">No orders yet</li>}
      </ul>
    </Panel>
  )
}

/** How big Food is today, and what waits for an admin. */
function Totals({ totals, pending }: { totals: FoodDashboard['totals']; pending: number }) {
  const tiles: { label: string; value: number; icon: LucideIcon; page: string; waits?: boolean }[] = [
    { label: 'Pending orders', value: pending, icon: ShoppingBag, page: 'orders/pending', waits: true },
    { label: 'Restaurants', value: totals.restaurants, icon: Store, page: 'restaurants' },
    { label: 'Restaurant requests', value: totals.restaurantRequests, icon: UserCheck, page: 'restaurants/joining-request', waits: true },
    { label: 'Delivery partners', value: totals.drivers, icon: Truck, page: 'delivery-partners' },
    { label: 'Partner requests', value: totals.driverRequests, icon: Clock, page: 'delivery-partners/join-request', waits: true },
    { label: 'Foods', value: totals.items, icon: Package, page: 'foods' },
    { label: 'Add-ons', value: totals.addons, icon: Plus, page: 'addons' },
    { label: 'Customers', value: totals.customers, icon: UserCircle, page: 'customers' },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {tiles.map(({ label, value, icon: Icon, page, waits }) => (
        <Link key={label} to={`${home}/${page}`} className={`rounded-xl border p-4 transition hover:shadow-md ${waits && value ? tones.amber : 'border-slate-200 bg-white'}`}>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <Icon className="size-4 shrink-0" />
            <span className="truncate">{label}</span>
          </span>
          <span className="mt-1.5 block text-xl font-semibold text-slate-900">{whole(value)}</span>
        </Link>
      ))}
    </div>
  )
}

export function DashboardPage() {
  const { period, setPeriod, zoneId, setZoneId, state } = useDashboard()
  const zones = useLoad(fetchZones)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs value={period} onChange={setPeriod} tabs={dashboardPeriods.map((value) => ({ value, label: periodNames[value] }))} />
        <div className="flex items-center gap-2">
          <select aria-label="Zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} className={smallControl}>
            <option value="">All zones</option>
            {zones.data?.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void state.reload()} className={`${smallControl} inline-flex items-center gap-1.5`}>
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </div>
      </div>
      <LoadState {...state}>
        {(data) => (
          <div aria-busy={state.isUpdating} className={`space-y-4 ${state.isUpdating ? 'opacity-60' : ''}`}>
            <Headlines data={data} period={periodNames[period]} />
            <div className="grid gap-4 xl:grid-cols-3">
              <div className="min-w-0 xl:col-span-2 [&>section]:h-full">
                <Trend data={data} />
              </div>
              <OrderStatus data={data} period={periodNames[period]} />
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <MoneySplit data={data} period={periodNames[period]} />
              <MonthlyOrders data={data} />
            </div>
            <div className="grid gap-4 xl:grid-cols-3">
              <div className="min-w-0 xl:col-span-2 [&>section]:h-full">
                <TopRestaurants period={period} zoneId={zoneId} label={periodNames[period]} />
              </div>
              <LatestOrders orders={data.recent} />
            </div>
            <Totals totals={data.totals} pending={count(data, 'created')} />
            <Note>The zone narrows orders and money to restaurants that stand in it. Restaurants, partners, foods, add-ons and customers are always counted for all of Food.</Note>
          </div>
        )}
      </LoadState>
    </div>
  )
}
const zonesSchema = z.array(zoneSchema)
const fetchZones = () => api('/zones', zonesSchema)

/* ---------- Orders overview ---------- */

const OverviewCard = ({ label, value, hint, to, tone }: { label: string; value: number; hint?: string; to: string; tone?: Tone }) => (
  <Link to={`${home}${to}`} className={`rounded-xl border p-4 shadow-sm hover:shadow ${tone ? tones[tone] : 'border-slate-200 bg-white'}`}>
    <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
    <p className="mt-1 text-2xl font-bold text-slate-900">{whole(value)}</p>
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
  </Link>
)

function Months({ months }: { months: FoodDashboard['months'] }): ReactNode {
  const highest = Math.max(1, ...months.map((month) => month.revenuePaise))
  return (
    <div className={`${card} p-4`}>
      <h2 className="mb-3 text-sm font-semibold text-slate-800">This year, month by month</h2>
      <ul className="space-y-2 text-xs">
        {months.map((month) => (
          <li key={month.month} className="flex items-center gap-3">
            <span className="w-8 text-slate-500">{monthName(month.month)}</span>
            <span className="h-3 flex-1 rounded bg-slate-100">
              <span className="block h-3 rounded bg-sky-600" style={{ width: `${(month.revenuePaise / highest) * 100}%` }} />
            </span>
            <span className="w-28 text-right font-medium text-slate-700">{rupees(month.revenuePaise)}</span>
            <span className="w-20 text-right text-slate-500">{whole(month.orders)} orders</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function OrdersOverviewPage() {
  const { period, setPeriod, state } = useDashboard()
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Where every order stands right now.</p>
        <div className="flex items-center gap-2">
          <PeriodSelect value={period} onChange={setPeriod} />
          <button type="button" onClick={() => void state.reload()} className={plainButton}>
            <RefreshCw className="size-4" /> Refresh
          </button>
        </div>
      </div>
      <LoadState {...state}>
        {(data) => (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              <OverviewCard label="Total orders" value={count(data)} to="/orders/all" tone="blue" />
              <OverviewCard label="Pending" value={count(data, 'created')} hint="Waiting on the restaurant" to="/orders/pending" tone="amber" />
              <OverviewCard label="Delivered" value={count(data, 'delivered')} to="/orders/delivered" tone="green" />
              <OverviewCard label="Cancelled" value={count(data, ...cancelled)} to="/orders/all?show=cancelled" tone="red" />
              <OverviewCard label="Accepted" value={count(data, 'confirmed')} to="/orders/all?status=confirmed" />
              <OverviewCard label="Preparing" value={count(data, 'preparing')} to="/orders/all?status=preparing" />
              <OverviewCard label="Ready for pickup" value={count(data, 'ready_for_pickup')} to="/orders/all?status=ready_for_pickup" />
              <OverviewCard label="Out for delivery" value={count(data, ...onTheWay)} hint="From the restaurant's door to the customer's" to="/orders/all?show=live" />
            </div>
            {data.months.some((month) => month.orders) && <Months months={data.months} />}
          </>
        )}
      </LoadState>
    </div>
  )
}
