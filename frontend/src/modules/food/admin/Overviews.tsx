import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { financeSummarySchema, overviewSchema, type Overview } from '@shared/contracts/food/finance'
import { Panel, plainButton, tones, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { Note, rupees } from './parts'
import { Fresh, MonthBars, useAnswer, usePeriod, withQuery } from './reportParts'

/** The summary pages of payments, finance and reports. */

const number = (value: number) => value.toLocaleString('en-IN')
const page = (slug: string) => `/admin/modules/food/${slug}`
/** Adds up some of the counted statuses. */
const some = (counts: Record<string, number>, ...names: string[]) => names.reduce((sum, name) => sum + (counts[name] ?? 0), 0)
const all = (counts: Record<string, number>) => Object.values(counts).reduce((sum, count) => sum + count, 0)

type NumberCard = { label: string; value: string; hint?: string; to?: string; tone?: Tone }

/** Cards with one number each. A card with `to` opens that page. */
const NumberCards = ({ cards }: { cards: NumberCard[] }) => (
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
    {cards.map(({ label, value, hint, to, tone }) => {
      const look = `block rounded-2xl border p-5 text-slate-900 shadow-sm ${tone ? tones[tone] : 'border-slate-200 bg-white'}`
      const body = (
        <>
          <span className="block text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</span>
          <span className="mt-1 block text-2xl font-bold text-slate-900">{value}</span>
          {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
        </>
      )
      return to ? (
        <Link key={label} to={page(to)} className={`${look} hover:shadow-md`}>
          {body}
        </Link>
      ) : (
        <div key={label} className={look}>
          {body}
        </div>
      )
    })}
  </div>
)

const Refresh = ({ isLoading, onClick }: { isLoading: boolean; onClick: () => void }) => (
  <button type="button" disabled={isLoading} onClick={onClick} className={plainButton}>
    <RefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
  </button>
)

/** Loads the numbers of the period and draws the cards of one page. */
function Summary({ about, cards, showMonths, note }: { about: string; cards: (data: Overview) => NumberCard[]; showMonths?: boolean; note?: ReactNode }) {
  const { days, picker } = usePeriod()
  const state = useAnswer(withQuery('/reports/overview', days), overviewSchema)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{about}</p>
        <div className="flex flex-wrap items-center gap-2">
          {picker}
          <Refresh isLoading={state.isLoading} onClick={state.reload} />
        </div>
      </div>
      <LoadState {...state}>
        {(data) => (
          <Fresh isLoading={state.isLoading}>
            <NumberCards cards={cards(data)} />
            {showMonths && (
              <Panel title="This year, month by month" note="Delivered orders, whatever period is chosen above">
                <MonthBars months={data.months} />
              </Panel>
            )}
            {note && <Note>{note}</Note>}
          </Fresh>
        )}
      </LoadState>
    </>
  )
}

const periodNote = 'Orders are counted on the day they were placed. Money and deliveries are counted on the day of delivery.'

export const BusinessOverviewPage = () => (
  <Summary
    about="The whole marketplace at a glance."
    showMonths
    note={`${periodNote} Restaurants, partners, customers and menu items are the numbers of today.`}
    cards={({ byStatus, delivered, customers, now }) => [
      { label: 'Orders', value: number(all(byStatus)), to: 'orders/all', tone: 'blue' },
      { label: 'Revenue', value: rupees(delivered.totalPaise), hint: 'Delivered orders', tone: 'green' },
      { label: 'Admin earnings', value: rupees(delivered.platformPaise), hint: `${rupees(delivered.commissionPaise)} commission` },
      { label: 'Restaurants', value: number(now.restaurants), hint: `${number(now.restaurantRequests)} waiting`, to: 'restaurants' },
      { label: 'Delivery partners', value: number(now.riders), hint: `${number(now.riderRequests)} waiting`, to: 'delivery-partners' },
      { label: 'Customers', value: number(customers.total), to: 'customers' },
      { label: 'Menu items', value: number(now.items), hint: `${number(now.itemRequests)} to approve`, to: 'food-approval' },
      { label: 'Add-ons', value: number(now.addons), to: 'addons' },
    ]}
  />
)

export const RevenuePage = () => (
  <Summary
    about="What orders earned and what the platform kept."
    showMonths
    note="Admin earnings are what is left of delivered orders after the shares of the restaurant and the delivery partner. Coupons and free delivery are already taken off, and the GST collected is still in it."
    cards={({ delivered }) => [
      { label: 'Order revenue', value: rupees(delivered.totalPaise), hint: 'Delivered orders', tone: 'green' },
      { label: 'Restaurant commission', value: rupees(delivered.commissionPaise), to: 'finance/commissions' },
      { label: 'Platform fees', value: rupees(delivered.platformFeePaise) },
      { label: 'Delivery fees', value: rupees(delivered.deliveryPaise) },
      { label: 'GST collected', value: rupees(delivered.taxPaise), to: 'finance/tax' },
      { label: 'Discounts given', value: rupees(delivered.discountPaise + delivered.waivedDeliveryPaise), hint: 'Coupons and free delivery', to: 'expense-report', tone: 'amber' },
      { label: 'Admin earnings', value: rupees(delivered.platformPaise), to: 'transaction-report', tone: 'blue' },
    ]}
  />
)

const average = (minutes: number, orders: number) => (orders ? `${Math.round(minutes / orders)} min` : 'None yet')

export const DeliveryReportPage = () => (
  <Summary
    about="Delivery fees against partner pay, and how long orders took."
    note="Partner pay includes tips, so tips are added to the fees before it is taken off. Below zero, the platform paid the rest. Time runs from the order to its delivery."
    cards={({ delivered, now }) => [
      { label: 'Delivered orders', value: number(delivered.orders), to: 'orders/delivered', tone: 'green' },
      { label: 'Average time', value: average(delivered.minutes, delivered.orders) },
      { label: 'Took over an hour', value: number(delivered.overAnHour), tone: delivered.overAnHour ? 'red' : undefined },
      { label: 'Partners who delivered', value: number(delivered.riders), to: 'delivery-partners/performance' },
      { label: 'Delivery fees collected', value: rupees(delivered.deliveryPaise), hint: `${rupees(delivered.tipPaise)} in tips` },
      { label: 'Partner pay', value: rupees(delivered.riderPaise), to: 'delivery-withdrawal' },
      { label: 'Delivery profit', value: rupees(delivered.deliveryPaise + delivered.tipPaise - delivered.riderPaise), hint: 'Fees and tips minus partner pay', tone: 'blue' },
      { label: 'Partner requests', value: number(now.riderRequests), to: 'delivery-partners/join-request', tone: 'amber' },
    ]}
  />
)

export const CustomerReportPage = () => (
  <Summary
    about="Who is ordering."
    note="Total, active and blocked are the numbers of today. The others are for the chosen period."
    cards={({ customers, byStatus, delivered }) => [
      { label: 'Total customers', value: number(customers.total), to: 'customers', tone: 'blue' },
      { label: 'Active', value: number(customers.active), to: 'customers', tone: 'green' },
      { label: 'Blocked', value: number(customers.blocked), to: 'customers/blocked', tone: 'red' },
      { label: 'New customers', value: number(customers.joined), hint: 'Joined in this period' },
      { label: 'Placed an order', value: number(customers.ordered), hint: `${number(customers.repeat)} of them more than one` },
      { label: 'Orders placed', value: number(all(byStatus)), to: 'orders/all' },
      { label: 'Average order value', value: delivered.orders ? rupees(Math.round(delivered.totalPaise / delivered.orders)) : 'None yet', hint: 'Delivered orders' },
    ]}
  />
)

export const PaymentsOverviewPage = () => (
  <Summary
    about="How orders were paid and what is still open."
    note={`${periodNote} An order that was cancelled before anything was paid counts as an order, but needs no payment.`}
    cards={({ byPayment, offlineOrders, delivered, now }) => [
      { label: 'All payments', value: number(all(byPayment)), to: 'payments/all', tone: 'blue' },
      { label: 'Successful', value: number(some(byPayment, 'paid')), to: 'payments/all?status=paid', tone: 'green' },
      { label: 'Pending', value: number(some(byPayment, 'due')), to: 'payments/all?status=due', tone: 'amber' },
      { label: 'Failed', value: number(some(byPayment, 'failed')), to: 'payments/all?status=failed', tone: 'red' },
      { label: 'Offline (cash)', value: number(offlineOrders), to: 'payments/offline' },
      { label: 'Refunded', value: number(some(byPayment, 'refunded')), to: 'payments/refunded' },
      { label: 'Total collected', value: rupees(delivered.totalPaise), hint: 'Delivered orders' },
      { label: 'Still to collect now', value: rupees(now.toCollectPaise), hint: 'Open cash orders' },
    ]}
  />
)

export function FinanceOverviewPage() {
  const state = useAnswer('/reports/finance', financeSummarySchema)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Who holds and who is owed what, counted from the very first order.</p>
        <Refresh isLoading={state.isLoading} onClick={state.reload} />
      </div>
      <LoadState {...state}>
        {({ restaurants, riders, requests, differencePaise, ...sums }) => (
          <Fresh isLoading={state.isLoading}>
            <NumberCards
              cards={[
                { label: 'Collected from customers', value: rupees(sums.collectedPaise), hint: 'Delivered orders', tone: 'green' },
                { label: 'Platform', value: rupees(sums.platformPaise), hint: `${rupees(sums.commissionPaise)} commission`, to: 'reports/revenue', tone: 'blue' },
                { label: 'GST collected', value: rupees(sums.taxPaise), to: 'finance/tax' },
                { label: 'Cash with partners', value: rupees(riders.holdingPaise), hint: 'Still to be handed in', to: 'cash-limit-settlement', tone: 'amber' },
                { label: 'Due to restaurants', value: rupees(restaurants.duePaise), hint: `${rupees(restaurants.paidPaise)} of ${rupees(restaurants.earnedPaise)} paid`, to: 'restaurant-withdraws' },
                { label: 'Due to partners', value: rupees(riders.duePaise), hint: 'Trip pay their cash did not cover', to: 'delivery-withdrawal' },
                { label: 'Payouts pending', value: rupees(requests.amountPaise), hint: `${number(requests.count)} requests waiting`, to: 'restaurant-withdraw-requests', tone: 'amber' },
              ]}
            />
            <p className={`rounded-xl border p-4 text-sm ${differencePaise === 0 ? tones.green : tones.red}`}>
              {differencePaise === 0
                ? 'Delivered orders add up: what customers paid equals the shares of restaurants, partners and the platform.'
                : `Delivered orders do NOT add up. ${rupees(differencePaise)} is not in any share: look into it before paying out.`}
            </p>
          </Fresh>
        )}
      </LoadState>
    </>
  )
}
