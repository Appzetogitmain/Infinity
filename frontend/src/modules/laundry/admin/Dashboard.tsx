import { useCallback, useState } from 'react'
import {
  Activity, AlarmClock, ArrowUpRight, Bike, CheckCircle, CircleHelp, Clock, CreditCard, Grid2x2, IndianRupee, Percent, Repeat, Shirt, ShoppingBag, Store, Timer, Truck, UserCheck, UserX, Wallet, XCircle,
} from 'lucide-react'
import { services } from '@shared/contracts/laundry'
import { adminOrdersSchema } from '@shared/contracts/laundry/admin'
import { adminBoardSchema, boardProfitSchema, boardTrendsSchema, type AdminBoard } from '@shared/contracts/laundry/board'
import type { LaundryState } from '@shared/contracts/laundry/states'
import { ink } from '../../../admin/board/charts'
import { withQuery } from '../../../admin/board/lists'
import {
  AverageTile, BoardHead, CustomersTile, DaysTile, LateTile, MainNumbers, NewestTile, onLastWeek, ProfitTile, RankTile, SalesTile, SmallTable, StatesTile, type Newest,
} from '../../../admin/board/panels'
import { periodDays, periodNames, useProfitChoice, type BoardPeriod } from '../../../admin/board/periods'
import { Nothing } from '../../../admin/board/bars'
import { SmallNote } from '../../../admin/board/summary'
import { PillSelect, Tile } from '../../../admin/board/tiles'
import { total, whole } from '../../../admin/board/words'
import { rupees } from '../../../admin/kit'
import { smallControl } from '../../../admin/look'
import { MetricGrid, type Metric } from '../../../admin/metrics'
import { useThemedPage } from '../../../admin/pageLook'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, home, stateNames, useCities, when } from './api'

const words = { many: 'orders', one: 'order' }
const count = ({ byStatus }: AdminBoard, ...states: LaundryState[]) => (states.length ? states : (Object.keys(byStatus) as LaundryState[])).reduce((sum, state) => sum + (byStatus[state] ?? 0), 0)
const lost: LaundryState[] = ['cancelled', 'declined', 'expired', 'returned']
const atShop: LaundryState[] = ['received', 'awaiting_approval', 'confirmed', 'processing', 'quality_check', 'ready', 'return_requested']
const onTheWay: LaundryState[] = ['accepted', 'arrived', 'collected', 'out_for_delivery', 'returning']

const moneyBoxes = ({ money, now }: AdminBoard, period: string): Metric[] => [
  { title: 'Gross revenue', value: rupees(money.revenuePaise), helper: `Delivered orders: ${period}`, icon: ShoppingBag, colour: 'emerald', to: home('reports/revenue') },
  { title: 'Commission earned', value: rupees(money.commissionPaise), helper: `From shops: ${period}`, icon: ArrowUpRight, colour: 'indigo', to: home('reports/commissions') },
  { title: 'Pickup and return fees', value: rupees(money.journeysPaise), helper: `Customers paid: ${period}`, icon: Truck, colour: 'blue', to: home('reports/revenue') },
  { title: 'Platform fee', value: rupees(money.platformFeePaise), helper: `On orders of the app: ${period}`, icon: CreditCard, colour: 'purple', to: home('settings') },
  { title: "Captains' pay", value: rupees(money.ridersPaise), helper: `For finished journeys: ${period}`, icon: Bike, colour: 'orange', to: '/admin/captains/performance?tab=Laundry' },
  { title: 'Plans sold', value: rupees(money.plansPaise), helper: `${rupees(money.planCommissionPaise)} commission: ${period}`, icon: Repeat, colour: 'pink', to: home('subscribers') },
  { title: 'Platform total', value: rupees(money.profitPaise), helper: 'What is left after shops, captains and refunds', icon: IndianRupee, colour: 'emerald', to: home('finance') },
  { title: 'Due to shops', value: rupees(now.duePaise), helper: 'All shops together, now', icon: Wallet, colour: 'yellow', to: home('payouts') },
]
const orderBoxes = (data: AdminBoard): Metric[] => [
  { title: 'All orders', value: count(data), helper: 'Every order in this period', icon: Activity, colour: 'amber', to: home('orders/all') },
  { title: 'New orders', value: count(data, 'pending'), helper: 'Wait for the shop', icon: Clock, colour: 'red', to: home('orders/new') },
  { title: 'Delivered orders', value: count(data, 'delivered', 'completed'), helper: 'Back with the customer', icon: CheckCircle, colour: 'emerald', to: home('orders/delivered') },
  { title: 'Awaiting approval', value: count(data, 'awaiting_approval'), helper: 'Customers with a final price', icon: IndianRupee, colour: 'orange', to: home('orders/all?show=awaiting') },
  { title: 'Late orders', value: data.now.late, helper: 'Past the promised time, now', icon: AlarmClock, colour: 'red', to: home('orders/late') },
  { title: 'No rider yet', value: data.now.withoutRider, helper: 'The time of the journey has begun', icon: UserX, colour: 'red', to: '/admin/captains/assignments?tab=Laundry' },
  { title: 'Complaints', value: data.now.openClaims, helper: 'Not decided', icon: CircleHelp, colour: 'orange', to: home('complaints') },
  { title: 'Active shops', value: data.now.shops, helper: 'Customers can see them', icon: Store, colour: 'blue', to: home('shops') },
  { title: 'Shop requests', value: data.now.waitingShops, helper: 'Awaiting approval', icon: UserCheck, colour: 'orange', to: home('shops/requests') },
  { title: 'New services', value: data.now.waitingServices, helper: 'Shops that wait for them', icon: Grid2x2, colour: 'yellow', to: home('shops/requests?tab=services') },
  { title: 'Laundry captains', value: data.now.captains, helper: 'Approved, with laundry switched on', icon: Truck, colour: 'indigo', to: '/admin/captains' },
  { title: 'Subscribers', value: data.now.subscribers, helper: 'With an active plan', icon: Repeat, colour: 'purple', to: home('subscribers') },
]

const signal = (status: LaundryState): Pick<Newest, 'icon' | 'tone' | 'label'> => {
  const label = stateNames[status]
  if (status === 'delivered' || status === 'completed') return { icon: CheckCircle, tone: 'green', label }
  if (lost.includes(status)) return { icon: XCircle, tone: 'red', label }
  if (status === 'pending' || status === 'awaiting_approval') return { icon: Clock, tone: 'amber', label }
  return onTheWay.includes(status) ? { icon: Truck, tone: 'violet', label } : { icon: Shirt, tone: 'blue', label }
}

const waiting = [{ value: 'new', label: 'New' }, { value: 'late', label: 'Late' }, { value: 'awaiting', label: 'Awaiting approval' }, { value: 'open', label: 'Running' }] as const
/** The orders that need someone now. */
function WaitingTile({ className }: { className: string }) {
  const [group, setGroup] = useState<(typeof waiting)[number]['value']>('new')
  const state = useLoad(useCallback(() => api(`/orders?group=${group}&limit=5`, adminOrdersSchema), [group]))
  return (
    <Tile title={`${waiting.find((one) => one.value === group)!.label} orders`} note="Now, in every city" className={className} action={<PillSelect label="Which orders" value={group} onChange={setGroup} options={[...waiting]} />}>
      <LoadState {...state}>
        {({ rows, total: found }) => rows.length ? (
          <div className={state.isUpdating ? 'opacity-60' : ''}>
            <SmallTable heads={['Order', 'Customer', 'Promised', 'Status']} rows={rows.map((one) => ({ id: one.id, cells: [one.number, one.customer.name, when(one.dueAt), stateNames[one.status]], tone: one.isLate ? 'bad' : undefined }))} />
            <p className="mt-2 text-xs text-slate-500">{whole(rows.length)} of {whole(found)} shown</p>
          </div>
        ) : <Nothing>{group === 'late' ? 'No order is late' : 'No order is waiting'}</Nothing>}
      </LoadState>
    </Tile>
  )
}

export function DashboardPage() {
  const isDark = useThemedPage()
  const [period, setPeriod] = useState<BoardPeriod>('overall')
  const [city, setCity] = useState('')
  const cities = useCities()
  const { from, to } = periodDays(period)
  const board = useLoad(useCallback(() => api(withQuery('/board', { from, to, city }), adminBoardSchema), [from, to, city]))
  const trends = useLoad(useCallback(() => api(withQuery('/board/trends', { city }), boardTrendsSchema), [city]))
  const choice = useProfitChoice()
  const { month, year } = choice.range as { month?: string; year?: string }
  const profit = useLoad(useCallback(() => api(withQuery('/board/profit', { month, year, city }), boardProfitSchema), [month, year, city]))
  const [slowBy, setSlowBy] = useState<'slow' | 'missed'>('slow')
  const inPeriod = periodNames[period]
  const reload = () => void Promise.all([board.reload(), trends.reload(), profit.reload()])

  return (
    <div className="min-h-full space-y-3 bg-(--page-bg) p-3 lg:p-4">
      <BoardHead period={period} onPeriod={setPeriod} onRefresh={reload}>
        <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={smallControl}>
          <option value="">All cities</option>
          {cities.map((one) => <option key={one}>{one}</option>)}
        </select>
      </BoardHead>
      <LoadState {...board}>
        {(data) => {
          const days = trends.data?.days ?? []
          const done = total(days, (day) => day.orders)
          const late = total(days, (day) => day.late)
          const slow = slowBy === 'slow' ? data.shops.filter((one) => one.accepted).sort((a, b) => b.acceptMinutes - a.acceptMinutes) : data.shops.filter((one) => one.missed).sort((a, b) => b.missed / b.orders - a.missed / a.orders)
          return (
            <div aria-busy={board.isUpdating} className={`space-y-3 ${board.isUpdating ? 'opacity-60' : ''}`}>
              <MainNumbers
                isDark={isDark}
                numbers={[
                  { title: 'Gross revenue', when: inPeriod, value: rupees(data.money.revenuePaise), ...onLastWeek(days, (day) => day.salesPaise), icon: ShoppingBag, ink: ink.red, colour: 'emerald', to: home('reports/revenue') },
                  { title: 'On-time delivery', when: 'last 30 days', value: done ? `${Math.round(((done - late) / done) * 100)}%` : '—', change: done ? `${whole(late)} late` : undefined, isBad: late > 0, icon: Timer, ink: ink.amber, colour: 'amber', to: home('orders/late') },
                  { title: 'Delivered orders', when: inPeriod, value: whole(data.money.orders), ...onLastWeek(days, (day) => day.orders), icon: CheckCircle, ink: ink.green, colour: 'blue', to: home('orders/delivered') },
                ]}
              >
                <MetricGrid title="Financial Overview" note="Revenue, commissions, fees and what is left for Infinity" metrics={moneyBoxes(data, inPeriod)} className="lg:grid-cols-3 xl:grid-cols-4" />
                <MetricGrid title="Platform & Operations" note="Orders, shops, captains and complaints" metrics={orderBoxes(data)} className="md:grid-cols-3 xl:grid-cols-4" />
              </MainNumbers>

              <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-12">
                <LoadState {...trends}>
                  {(trend) => <SalesTile days={trend.days} months={trend.months} words={words} note="Sales of delivered orders, by the day they were placed" third={{ label: `Commission: ${inPeriod}`, value: rupees(data.money.commissionPaise), icon: Percent }} className="lg:col-span-2 xl:col-span-6" />}
                </LoadState>
                <StatesTile
                  title="Order states" ring="All orders" period={period} to={home('orders/overview')} className="xl:col-span-3"
                  parts={[{ label: 'Delivered', value: count(data, 'delivered', 'completed'), tone: 'done' }, { label: 'Cancelled', value: count(data, ...lost), tone: 'lost' }, { label: 'In progress', value: count(data, ...atShop, ...onTheWay), tone: 'running' }, { label: 'New', value: count(data, 'pending'), tone: 'waiting' }]}
                />
                <NewestTile title="Live orders" to={home('orders/all')} empty="No orders yet" className="xl:col-span-3" rows={data.recent.map((one) => ({ id: one.id, title: `Order ${one.number}`, note: `${rupees(one.totalPaise)} · ${one.customerName}`, ...signal(one.status) }))} />

                <LoadState {...profit}>
                  {({ rows }) => (
                    <ProfitTile
                      choice={choice} rows={rows} many="orders" isUpdating={profit.isUpdating} note="Delivered orders and plans. Server, staff and payment costs are not counted." className="xl:col-span-4"
                      lines={(row) => [['Customers paid', row.revenuePaise], ["Shops' share", -row.shopPaise], ["Captains' pay", -row.ridersPaise], ['Commission on plans', row.planCommissionPaise], ['Refunds that Infinity pays', -row.ourClaimsPaise]]}
                    />
                  )}
                </LoadState>
                <WaitingTile className="xl:col-span-5" />
                <RankTile title="Top 5 services" note={`By sales: ${inPeriod}`} empty="No delivered orders in this period" className="xl:col-span-3" rows={data.services.map((one) => ({ id: one.service, name: services[one.service].name, value: one.paise, note: `${whole(one.orders)} orders`, figure: rupees(one.paise) }))} />

                <RankTile title="Top 5 shops" note={`By sales: ${inPeriod}`} to={home('reports/shops')} empty="No delivered orders in this period" className="xl:col-span-4" rows={data.shops.filter((one) => one.delivered).map((one) => ({ id: one.id, name: one.name, value: one.revenuePaise, note: `${whole(one.delivered)} orders`, figure: rupees(one.revenuePaise) }))} />
                <RankTile
                  title="Slow shops" note={inPeriod} className="xl:col-span-4" foot="Lost: declined, or not answered in time." empty={slowBy === 'slow' ? 'No order was accepted in this period' : 'No order was turned down in this period'}
                  action={<PillSelect label="Slow shops by" value={slowBy} onChange={setSlowBy} options={[{ value: 'slow', label: 'Slow to accept' }, { value: 'missed', label: 'Declines most' }]} />}
                  rows={slow.map((one) => ({ id: one.id, name: one.name, value: slowBy === 'slow' ? one.acceptMinutes : one.missed / one.orders, note: `${whole(one.missed)} of ${whole(one.orders)} lost`, figure: slowBy === 'slow' ? `${one.acceptMinutes} min` : `${Math.round((one.missed / one.orders) * 100)}%` }))}
                />
                <LateTile title="Late deliveries" ring="Delivered" done={done} late={late} className="xl:col-span-4" />

                <LoadState {...trends}>
                  {(trend) => (
                    <>
                      <DaysTile
                        title="Time until delivery" note="From the order to the return, the last 30 days" days={trend.days.map(({ day }) => day)} empty="No order was delivered in the last 30 days" foot="Late means after the end of the window that was promised first." className="xl:col-span-6"
                        lines={[
                          { id: 'hours', label: 'Hours', name: 'Average time', values: trend.days.map((day) => day.hours), format: (value) => `${value} h`, detail: (i) => `${whole(trend.days[i]!.orders)} orders` },
                          { id: 'late', label: 'Late orders', name: 'Late orders', isBad: true, values: trend.days.map((day) => day.late), format: whole, detail: (i) => `of ${whole(trend.days[i]!.orders)} orders` },
                        ]}
                      />
                      <AverageTile title="Average order value" months={trend.months} words={words} className="xl:col-span-6" />
                      <CustomersTile months={trend.months} note="Returning: had an order delivered in an earlier month." className="lg:col-span-2 xl:col-span-12" />
                    </>
                  )}
                </LoadState>
              </div>
              <SmallNote>An order counts on the day it was placed, and its money once it is delivered. Late orders, riders, complaints, shops, captains and subscribers are those of now. Captains are counted for every city.</SmallNote>
            </div>
          )
        }}
      </LoadState>
    </div>
  )
}
