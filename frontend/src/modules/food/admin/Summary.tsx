import { useCallback, useState, type ReactNode } from 'react'
import {
  Activity, ArrowUpRight, CheckCircle, Clock, CreditCard, IndianRupee, Package, Plus, Receipt, RefreshCw, ShoppingBag, Store,
  Truck, UserCheck, UserCircle, XCircle, type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import type { FoodState } from '@shared/contracts/food'
import { dashboardPeriods, foodDashboardSchema, type DashboardPeriod, type FoodDashboard } from '@shared/contracts/food/order-desk'
import { zoneSchema } from '@shared/contracts/food/zones'
import { MetricGrid, OrderStates, type Metric, type OrderState } from '../../../admin/metrics'
import { card, control, Panel, plainButton, smallControl, tones, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { MonthChart, monthName, Ring } from './OrderCharts'
import { api, dateTime, Note, rupees, words } from './parts'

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

const moneyCards = ({ money }: FoodDashboard, period: string): Metric[] => [
  { title: 'Gross revenue', value: rupees(money.revenuePaise), helper: `Delivered orders: ${period}`, icon: ShoppingBag, colour: 'emerald', to: `${home}/transaction-report` },
  { title: 'Commission earned', value: rupees(money.commissionPaise), helper: `From restaurants: ${period}`, icon: ArrowUpRight, colour: 'indigo', to: `${home}/restaurants/commission` },
  { title: 'Delivery fee (from users)', value: rupees(money.deliveryPaise), helper: `Customer paid delivery: ${period}`, icon: Truck, colour: 'blue', to: `${home}/transaction-report` },
  { title: 'Platform fee', value: rupees(money.platformFeePaise), helper: `Platform service fees: ${period}`, icon: CreditCard, colour: 'purple', to: `${home}/fee-settings` },
  { title: 'GST', value: rupees(money.gstPaise), helper: `Total tax collected: ${period}`, icon: Receipt, colour: 'orange', to: `${home}/finance/tax` },
  { title: 'Delivery net', value: rupees(money.deliveryPaise - money.riderPayPaise), helper: `Delivery fee after rider pay: ${period}`, icon: Truck, colour: 'cyan', to: `${home}/transaction-report` },
  { title: 'Platform Total', value: rupees(money.platformPaise), helper: 'What is left after restaurants and riders, GST included', icon: IndianRupee, colour: 'emerald', to: `${home}/transaction-report` },
]

const orderCards = (data: FoodDashboard): Metric[] => [
  { title: 'All orders', value: count(data), helper: 'Every order in this period', icon: Activity, colour: 'amber', to: `${home}/orders/all` },
  { title: 'Pending orders', value: count(data, 'created'), helper: 'Awaiting restaurant acceptance', icon: Clock, colour: 'red', to: `${home}/orders/pending` },
  { title: 'Completed orders', value: count(data, 'delivered'), helper: 'Successfully delivered', icon: CheckCircle, colour: 'emerald', to: `${home}/orders/delivered` },
  { title: 'Total restaurants', value: data.totals.restaurants, helper: 'Approved restaurants', icon: Store, colour: 'blue', to: `${home}/restaurants` },
  { title: 'Restaurant requests', value: data.totals.restaurantRequests, helper: 'Awaiting approval', icon: UserCheck, colour: 'orange', to: `${home}/restaurants/joining-request` },
  { title: 'Total delivery partners', value: data.totals.drivers, helper: 'Approved, for every module', icon: Truck, colour: 'indigo', to: `${home}/delivery-partners` },
  { title: 'Delivery partner requests', value: data.totals.driverRequests, helper: 'Awaiting verification', icon: Clock, colour: 'yellow', to: `${home}/delivery-partners/join-request` },
  { title: 'Total foods', value: data.totals.items, helper: 'Approved menu items', icon: Package, colour: 'purple', to: `${home}/foods` },
  { title: 'Total add-ons', value: data.totals.addons, helper: 'Approved add-on items', icon: Plus, colour: 'pink', to: `${home}/addons` },
  { title: 'Total customers', value: data.totals.customers, helper: 'Registered users', icon: UserCircle, colour: 'cyan', to: `${home}/customers` },
]

const orderMix = (data: FoodDashboard): OrderState[] => [
  { label: 'Delivered', value: count(data, 'delivered'), color: '#0ea5e9', to: `${home}/orders/delivered` },
  { label: 'Cancelled', value: count(data, ...cancelled), color: '#ef4444', to: `${home}/orders/all?show=cancelled` },
  { label: 'Pending', value: count(data, 'created'), color: '#10b981', to: `${home}/orders/pending` },
  { label: 'In progress', value: count(data, ...inKitchen, ...onTheWay), color: '#f59e0b', to: `${home}/orders/all?show=live` },
]

/** ₹1,20,000 as ₹1.2L, to fit beside a chart. */
const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const shortRupees = (paise: number) => short.format(paise / 100)
const whole = (value: number) => value.toLocaleString('en-IN')

const signal = (status: FoodState): [LucideIcon, Tone] => {
  if (status === 'delivered') return [CheckCircle, 'green']
  if (cancelled.includes(status)) return [XCircle, 'red']
  return status === 'created' ? [Clock, 'amber'] : [Truck, 'violet']
}

export function DashboardPage() {
  const { period, setPeriod, zoneId, setZoneId, state } = useDashboard()
  const zones = useLoad(fetchZones)
  const filters = (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} className={smallControl}>
        <option value="">All zones</option>
        {zones.data?.map((zone) => (
          <option key={zone.id} value={zone.id}>
            {zone.name}
          </option>
        ))}
      </select>
      <PeriodSelect value={period} onChange={setPeriod} className={smallControl} />
    </div>
  )
  return (
    <div className="space-y-8">
      {/* Before there are numbers, such as after an error, the filters have no heading to stand beside. */}
      {!state.data && filters}
      <LoadState {...state}>
        {(data) => {
          const mix = orderMix(data)
          return (
            <>
              <MetricGrid title="Financial Overview" note="Revenue, commissions, fees and total platform earnings" metrics={moneyCards(data, periodNames[period])} className="lg:grid-cols-3 xl:grid-cols-4" filters={filters} />
              <MetricGrid title="Platform & Operations" note="Order pipelines, partners, catalog, and customers" metrics={orderCards(data)} className="md:grid-cols-3 xl:grid-cols-5" />
              <Note>The zone narrows orders and money to restaurants that stand in it. Restaurants, partners, foods, add-ons and customers are always counted for all of Food.</Note>

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <Panel title="Revenue trajectory" note="Gross revenue and commission of delivered orders, this year by month">
                    <MonthChart
                      months={data.months}
                      kind="line"
                      format={shortRupees}
                      series={[
                        { key: 'revenuePaise', label: 'Gross revenue', color: '#0ea5e9' },
                        { key: 'commissionPaise', label: 'Commission', color: '#a855f7', isDashed: true },
                      ]}
                    />
                  </Panel>
                </div>
                <Panel title="Order mix" note={`Distribution by state: ${periodNames[period]}`}>
                  <Ring slices={mix} />
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {mix.map(({ label, value, color, to }) => (
                      <Link key={label} to={to} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                        <span className="flex items-center gap-2">
                          <span className="size-2.5 rounded-full" style={{ background: color }} />
                          {label}
                        </span>
                        <span className="font-semibold text-slate-900">{whole(value)}</span>
                      </Link>
                    ))}
                  </div>
                </Panel>
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <Panel title="Momentum snapshot" note="Orders and commission, this year by month">
                  <h3 className="text-xs font-semibold text-slate-600">Orders</h3>
                  <MonthChart months={data.months} kind="bar" format={whole} series={[{ key: 'orders', label: 'Orders', color: '#0ea5e9' }]} />
                  <h3 className="mt-3 text-xs font-semibold text-slate-600">Commission</h3>
                  <MonthChart months={data.months} kind="bar" format={shortRupees} series={[{ key: 'commissionPaise', label: 'Commission', color: '#a855f7' }]} />
                </Panel>
                <Panel title="Live signals" note="The newest orders, whatever the period">
                  <ul className="max-h-80 space-y-3 overflow-y-auto">
                    {data.recent.map((order) => {
                      const [Icon, tone] = signal(order.status)
                      return (
                        <li key={order.id} className={`flex items-start gap-3 rounded-xl border px-3 py-3 ${tones[tone]}`}>
                          <Icon className="mt-0.5 size-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                Order {order.number} {words(order.status).toLowerCase()}
                              </p>
                              <span className="text-[10px] whitespace-nowrap text-slate-500">{dateTime(order.createdAt)}</span>
                            </div>
                            <p className="truncate text-xs text-slate-600">
                              {order.customerName} · {rupees(order.totalPaise)}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                    {!data.recent.length && <li className="py-16 text-center text-sm text-slate-400">No recent signals</li>}
                  </ul>
                </Panel>
                <Panel title="Order states" note="Quick glance by status">
                  <OrderStates states={mix} note={periodNames[period]} />
                </Panel>
              </div>
            </>
          )
        }}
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
