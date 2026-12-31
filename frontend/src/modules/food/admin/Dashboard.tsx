import { useCallback, useState } from 'react'
import {
  Activity, ArrowUpRight, CheckCircle, Clock, CreditCard, IndianRupee, Package, Plus, Receipt, RefreshCw, ShoppingBag, Store, Timer,
  Truck, UserCheck, UserCircle,
} from 'lucide-react'
import { z } from 'zod'
import { shopReportSchema } from '@shared/contracts/food/finance'
import { dashboardPeriods, foodTopsSchema, type DashboardPeriod, type FoodDashboard } from '@shared/contracts/food/order-desk'
import { zoneSchema } from '@shared/contracts/food/zones'
import { PillTabs, smallControl, Window } from '../../../admin/look'
import { MetricBox, MetricGrid, type Metric } from '../../../admin/metrics'
import { useThemedPage } from '../../../admin/pageLook'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ink } from '../../../admin/board/charts'
import { Chip, Headline } from '../../../admin/board/tiles'
import { DishesTile, LiveTile, OrdersTile, SalesTile, ShopsTile, StatesTile, total, ZoneTiles } from './boardPanels'
import { CardWindow } from './CardWindow'
import { count, daysOf, home, periodNames, useDashboard, useProfit } from './dashboardData'
import { api, Note, rupees } from './parts'
import { ProfitPanel } from './ProfitPanel'
import { withQuery } from './reportParts'
import { CustomersTile, delivery, DeliveryTile, LateTile, OrderValueTile, SlowTile, useTrends } from './TrendPanels'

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

/** The restaurants that sold the most in the period and zone. */
function useShopSales(period: DashboardPeriod, zoneId: string) {
  const fetchSales = useCallback(() => api(withQuery('/reports/restaurants', { ...daysOf(period), zoneId }), shopReportSchema), [period, zoneId])
  return useLoad(fetchSales)
}

/** The best dishes and zones of the same period and zone, and how the restaurants answered. */
function useTops(period: DashboardPeriod, zoneId: string) {
  const fetchTops = useCallback(() => api(`/dashboard/tops?period=${period}${zoneId && `&zoneId=${zoneId}`}`, foodTopsSchema), [period, zoneId])
  return useLoad(fetchTops)
}

/** How this week compares with the one before, such as "▲ 12% on last week". Nothing when that one had nothing. */
function onLastWeek(now: number, before: number) {
  if (!before) return undefined
  const change = Math.round(((now - before) / before) * 100)
  return `${change < 0 ? '▼' : '▲'} ${Math.abs(change)}% on last week`
}

/** One of the three numbers at the top. */
type Main = {
  title: string
  /** When it counts, such as "Overall". */
  when: string
  value: string
  /** How it moved, and whether that is bad. */
  change?: string
  isBad?: boolean
  icon: Metric['icon']
  ink: string
  colour: Metric['colour']
  onClick: () => void
}

export function DashboardPage() {
  const isDark = useThemedPage()
  const { period, setPeriod, zoneId, setZoneId, state } = useDashboard()
  const zones = useLoad(fetchZones)
  const tops = useTops(period, zoneId)
  const sales = useShopSales(period, zoneId)
  const profit = useProfit(zoneId)
  const trends = useTrends(zoneId)
  /** The number whose window is open, by its title. */
  const [picked, setPicked] = useState<string>()
  /** The + button puts every number on the page. */
  const [showAll, setShowAll] = useState(false)
  const [isDelivery, setDelivery] = useState(false)
  const reload = () => void Promise.all([state.reload(), tops.reload(), sales.reload(), profit.state.reload(), trends.reload()])
  const pick = (box: Metric) => setPicked(box.title)

  const days = trends.data?.days ?? []
  const week = days.slice(-7)
  const weekBefore = days.slice(-14, -7)
  const times = delivery(days)

  return (
    <div className="min-h-full space-y-3 bg-(--page-bg) p-3 lg:p-4">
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
          <button type="button" onClick={reload} className={`${smallControl} inline-flex items-center gap-1.5`}>
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </div>
      </div>

      <LoadState {...state}>
        {(data) => {
          const money = moneyCards(data, periodNames[period])
          const orders = orderCards(data)
          const box = [...money, ...orders].find((one) => one.title === picked)
          const sold = onLastWeek(total(week, (day) => day.salesPaise), total(weekBefore, (day) => day.salesPaise))
          const done = onLastWeek(total(week, (day) => day.orders), total(weekBefore, (day) => day.orders))
          const mains: Main[] = [
            { title: 'Gross revenue', when: periodNames[period], value: rupees(data.money.revenuePaise), change: sold, isBad: sold?.startsWith('▼'), icon: ShoppingBag, ink: ink.red, colour: 'emerald', onClick: () => setPicked('Gross revenue') },
            {
              title: 'On-time delivery',
              when: 'last 30 days',
              value: times.timed ? `${Math.round(((times.timed - times.late) / times.timed) * 100)}%` : '—',
              change: times.timed ? `${times.late.toLocaleString('en-IN')} late` : undefined,
              isBad: times.late > 0,
              icon: Timer,
              ink: ink.amber,
              colour: 'amber',
              onClick: () => setDelivery(true),
            },
            { title: 'Delivered orders', when: periodNames[period], value: count(data, 'delivered').toLocaleString('en-IN'), change: done, isBad: done?.startsWith('▼'), icon: CheckCircle, ink: ink.green, colour: 'blue', onClick: () => setPicked('Completed orders') },
          ]
          return (
            <div aria-busy={state.isUpdating} className={`space-y-3 ${state.isUpdating ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap gap-3">
                {mains.map(({ title, when, value, change, isBad, icon, ink: tint, colour, onClick }) =>
                  isDark ? (
                    <Headline key={title} title={`${title}: ${when}`} value={value} icon={icon} ink={tint} chip={change && <Chip isBad={isBad}>{change}</Chip>} onClick={onClick} />
                  ) : (
                    <div key={title} className="min-w-0 flex-1 basis-60">
                      <MetricBox title={title} value={value} helper={change ? `${when} · ${change}` : when} icon={icon} colour={colour} to="" onPick={onClick} />
                    </div>
                  )
                )}
                <button
                  type="button"
                  aria-label="All numbers"
                  aria-expanded={showAll}
                  title={showAll ? 'Hide the numbers' : 'All numbers'}
                  onClick={() => setShowAll(!showAll)}
                  className="flex min-h-20 w-full shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-900 hover:border-slate-300 sm:w-20"
                >
                  <Plus className={`size-6 transition-transform ${showAll ? 'rotate-45' : ''}`} />
                </button>
              </div>

              {showAll && (
                <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4">
                  <MetricGrid title="Financial Overview" note="Revenue, commissions, fees and total platform earnings" metrics={money} className="lg:grid-cols-3 xl:grid-cols-4" onPick={pick} />
                  <MetricGrid title="Platform & Operations" note="Order pipelines, partners, catalog, and customers" metrics={orders} className="md:grid-cols-3 xl:grid-cols-5" onPick={pick} />
                </div>
              )}

              <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-12">
                <LoadState {...trends}>
                  {(trend) => <SalesTile data={data} days={trend.days} period={period} className="lg:col-span-2 xl:col-span-6" />}
                </LoadState>
                <StatesTile data={data} period={period} className="xl:col-span-3" />
                <LiveTile orders={data.recent} className="xl:col-span-3" />

                <ProfitPanel profit={profit} className="xl:col-span-4" />
                <OrdersTile period={period} isZone={Boolean(zoneId)} className="xl:col-span-5" />
                <LoadState {...tops}>{(best) => <DishesTile dishes={best.dishes} period={period} className="xl:col-span-3" />}</LoadState>

                <LoadState {...sales}>{(report) => <ShopsTile rows={report.rows} period={period} className="xl:col-span-4" />}</LoadState>
                <LoadState {...tops}>{(best) => <ZoneTiles key={zoneId} zones={best.zones} zoneId={zoneId} period={period} className="xl:col-span-4" />}</LoadState>

                <LoadState {...trends}>
                  {(trend) => (
                    <>
                      <DeliveryTile days={trend.days} className="xl:col-span-6" />
                      <LateTile days={trend.days} className="xl:col-span-3" />
                    </>
                  )}
                </LoadState>
                <LoadState {...tops}>{(best) => <SlowTile kitchens={best.kitchens} period={period} className="xl:col-span-3" />}</LoadState>

                <LoadState {...trends}>
                  {(trend) => (
                    <>
                      <OrderValueTile months={trend.months} className="xl:col-span-6" />
                      <CustomersTile months={trend.months} className="lg:col-span-2 xl:col-span-6" />
                    </>
                  )}
                </LoadState>
              </div>

              <Note>The zone narrows orders and money to restaurants that stand in it. Restaurants, partners, foods, add-ons and customers are always counted for all of Food.</Note>

              {isDelivery && trends.data && (
                <Window title="On-time delivery" onClose={() => setDelivery(false)} wide overPage>
                  <LateTile days={trends.data.days} className="" />
                  <DeliveryTile days={trends.data.days} className="" />
                </Window>
              )}
              {box && <CardWindow box={box} data={data} sales={sales} period={period} isZone={Boolean(zoneId)} onClose={() => setPicked(undefined)} />}
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}
const zonesSchema = z.array(zoneSchema)
const fetchZones = () => api('/zones', zonesSchema)
