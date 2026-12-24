import { useCallback, useState, type ReactNode } from 'react'
import {
  Activity, ArrowUpRight, CheckCircle, Clock, CreditCard, IndianRupee, Package, PackageX, Receipt, ShoppingBag, Store, Truck, UserCheck,
  UserCircle, XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { deskSummarySchema, type DeskSummary } from '@shared/contracts/grocery/admin-desk'
import { MetricGrid, OrderStates, type Metric } from '../../../admin/metrics'
import { LoadState } from '../../../shell/Page'
import { MonthBars, Ring, SalesChart, type Slice } from './Charts'
import { isCancelled, pageOf, statusLabel, useNewest } from './desk'
import { OrderById } from './OrderDetail'
import { api, dateTime, rupees } from './parts'
import { usePeriod } from './period'

const Panel = ({ title, note, className = '', children }: { title: string; note: string; className?: string; children: ReactNode }) => (
  <section className={`min-w-0 rounded-xl border border-neutral-200 bg-white ${className}`}>
    <div className="border-b border-neutral-200 px-5 py-4">
      <h2 className="text-lg font-semibold text-neutral-900">{title}</h2>
      <p className="text-sm text-neutral-500">{note}</p>
    </div>
    <div className="p-5">{children}</div>
  </section>
)

/** Until it leaves the seller. */
const waiting = ['created', 'confirmed', 'preparing', 'ready_for_pickup', 'reached_pickup']

function orderMix(byStatus: DeskSummary['byStatus']): (Slice & { to: string })[] {
  const count = (test: (status: string) => boolean) =>
    Object.entries(byStatus).reduce((sum, [status, orders]) => sum + (test(status) ? orders : 0), 0)
  return [
    { label: 'Delivered', value: count((status) => status === 'delivered'), colour: '#0ea5e9', to: 'orders/delivered' },
    { label: 'Out for delivery', value: count((status) => status === 'picked_up' || status === 'reached_drop'), colour: '#f59e0b', to: 'orders/out-for-delivery' },
    { label: 'Pending', value: count((status) => waiting.includes(status)), colour: '#a855f7', to: 'status-monitor' },
    { label: 'Cancelled', value: count(isCancelled), colour: '#ef4444', to: 'orders/canceled' },
  ]
}

const inShort = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

export function DashboardPage() {
  const { smallSelect, picker, query, label } = usePeriod()
  const fetchSummary = useCallback(() => api(`/dashboard?${query}`, deskSummarySchema), [query])
  const state = useNewest(fetchSummary)
  const [open, setOpen] = useState<string>()
  const filters = (
    <div className="flex flex-wrap items-end gap-2">
      {picker}
      {smallSelect}
    </div>
  )
  return (
    <>
      {/* Before there are numbers, such as after an error, the filters have no heading to stand beside. */}
      {!state.data && filters}
      <LoadState {...state}>{(data) => <Summary data={data} period={label} filters={filters} onOpen={setOpen} />}</LoadState>
      {open && <OrderById id={open} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
    </>
  )
}

function Summary({
  data,
  period,
  filters,
  onOpen,
}: {
  data: DeskSummary
  period: string
  filters: ReactNode
  onOpen: (id: string) => void
}) {
  const { totals, now, months, recent } = data
  const mix = orderMix(data.byStatus)
  const all = mix.reduce((sum, slice) => sum + slice.value, 0)
  const valueOf = (name: string) => mix.find((slice) => slice.label === name)?.value ?? 0
  const gstPaise = totals.gstPaise + totals.platformFeeGstPaise
  const earnings = [
    ['Delivery', totals.deliveryPaise],
    ['Comm', totals.commissionPaise],
    ['Platform', totals.platformFeePaise],
    ['GST', gstPaise],
  ] as const
  const money: Metric[] = [
    { title: 'Gross revenue', value: rupees(totals.totalPaise), helper: `Delivered orders · ${period}`, icon: ShoppingBag, colour: 'emerald', to: pageOf('transaction-report') },
    { title: 'Commission earned', value: rupees(totals.commissionPaise), helper: `From sellers · ${period}`, icon: ArrowUpRight, colour: 'indigo', to: pageOf('stores/commission') },
    { title: 'Delivery fee (from customers)', value: rupees(totals.deliveryPaise), helper: `Customer paid delivery · ${period}`, icon: Truck, colour: 'blue', to: pageOf('transaction-report') },
    { title: 'Platform fee', value: rupees(totals.platformFeePaise), helper: `Platform service fees · ${period}`, icon: CreditCard, colour: 'purple', to: pageOf('fee-settings') },
    { title: 'GST', value: rupees(gstPaise), helper: `Total tax collected · ${period}`, icon: Receipt, colour: 'orange', to: pageOf('tax-report') },
    {
      title: 'Platform Total',
      value: rupees(earnings.reduce((sum, [, paise]) => sum + paise, 0)),
      helper: earnings.map(([name, paise]) => `${name}: ${rupees(paise)}`).join(' + '),
      icon: IndianRupee,
      colour: 'emerald',
      to: pageOf('transaction-report'),
    },
  ]
  const work: Metric[] = [
    { title: 'All orders', value: all, helper: `Every order · ${period}`, icon: Activity, colour: 'amber', to: pageOf('orders/all') },
    { title: 'Pending orders', value: valueOf('Pending'), helper: 'Not on the way yet', icon: Clock, colour: 'red', to: pageOf('orders/pending') },
    { title: 'Completed orders', value: valueOf('Delivered'), helper: 'Successfully delivered', icon: CheckCircle, colour: 'emerald', to: pageOf('orders/delivered') },
    { title: 'Total sellers', value: now.stores, helper: 'Approved sellers', icon: Store, colour: 'blue', to: pageOf('stores') },
    { title: 'Seller request pending', value: now.storeRequests, helper: 'Awaiting approval', icon: UserCheck, colour: 'orange', to: pageOf('stores/joining-request') },
    { title: 'Total delivery partners', value: now.drivers, helper: 'Approved, for every module', icon: Truck, colour: 'indigo', to: pageOf('delivery-partners') },
    { title: 'Delivery request pending', value: now.driverRequests, helper: 'Awaiting verification', icon: Clock, colour: 'yellow', to: pageOf('delivery-partners/join-request') },
    { title: 'Total products', value: now.products, helper: 'Approved products', icon: Package, colour: 'purple', to: pageOf('products') },
    { title: 'Out of stock', value: now.outOfStock, helper: 'Pack sizes with none left', icon: PackageX, colour: 'pink', to: pageOf('stock/out') },
    { title: 'Total customers', value: now.customers, helper: 'Customers who ordered groceries', icon: UserCircle, colour: 'cyan', to: pageOf('customers') },
  ]

  return (
    <div className="space-y-8">
      <MetricGrid title="Financial Overview" note="Revenue, commissions, fees and total platform earnings" metrics={money} className="lg:grid-cols-3" filters={filters} />
      <MetricGrid title="Platform & Operations" note="Order pipelines, partners, catalog, and customers" metrics={work} className="md:grid-cols-3 xl:grid-cols-5" />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Revenue trajectory" note="Gross revenue and commission in the last 12 months" className="lg:col-span-2">
          <SalesChart months={months} />
        </Panel>
        <Panel title="Order mix" note={`Distribution by state · ${period}`}>
          <Ring slices={mix} />
          <div className="mt-4 grid grid-cols-2 gap-3">
            {mix.map((slice) => (
              <Link key={slice.label} to={pageOf(slice.to)} className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2 text-sm hover:bg-neutral-50">
                <span className="flex items-center gap-2 text-neutral-800">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: slice.colour }} />
                  {slice.label}
                </span>
                <span className="font-semibold text-neutral-900">{slice.value}</span>
              </Link>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Momentum snapshot" note="The last six months">
          <div className="space-y-5">
            <MonthBars months={months.slice(-6)} label="Orders" of={(month) => month.orders} format={(value) => value.toLocaleString('en-IN')} />
            <MonthBars months={months.slice(-6)} label="Commission" of={(month) => month.commissionPaise / 100} format={(value) => `₹${inShort.format(value)}`} />
          </div>
        </Panel>
        <Panel title="Live signals" note="The newest orders">
          <ul className="max-h-80 space-y-3 overflow-y-auto">
            {recent.map((order) => {
              const [Icon, tone] = isCancelled(order.status)
                ? [XCircle, 'bg-red-50 text-red-600']
                : order.status === 'delivered'
                  ? [CheckCircle, 'bg-emerald-50 text-emerald-600']
                  : [Clock, 'bg-amber-50 text-amber-600']
              return (
                <li key={order.id}>
                  <button type="button" onClick={() => onOpen(order.id)} className={`flex w-full items-start gap-3 rounded-xl border border-neutral-200 px-3 py-3 text-left hover:border-neutral-300 ${tone}`}>
                    <Icon className="mt-0.5 size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-neutral-900">
                        Order {order.number} {statusLabel(order.status).toLowerCase()}
                      </span>
                      <span className="block truncate text-xs text-neutral-600">
                        {order.customerName} · {rupees(order.totalPaise)}
                      </span>
                      <span className="block text-[10px] text-neutral-500">{dateTime(order.createdAt)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
            {!recent.length && <li className="py-10 text-center text-sm text-neutral-500">No orders yet</li>}
          </ul>
        </Panel>
        <Panel title="Order states" note={`Quick glance by status · ${period}`}>
          <OrderStates states={mix.map(({ colour, to, ...slice }) => ({ ...slice, color: colour, to: pageOf(to) }))} note={period} />
        </Panel>
      </div>
    </div>
  )
}
