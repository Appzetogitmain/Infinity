import { useCallback, type ReactNode } from 'react'
import { z } from 'zod'
import { shopMoneySchema } from '@shared/contracts/laundry/admin'
import { adminBoardSchema, boardTrendsSchema, type AdminBoard } from '@shared/contracts/laundry/board'
import type { LaundryState } from '@shared/contracts/laundry/states'
import { usePeriod, withQuery } from '../../../admin/board/lists'
import { MonthBars, NumberCards, SmallNote, SummaryHead, type NumberCard } from '../../../admin/board/summary'
import { whole } from '../../../admin/board/words'
import { rupees } from '../../../admin/kit'
import { Panel, tones } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, home } from './api'

/** The pages that sum up orders, payments, finance and reports. */

const fetchTrends = () => api('/board/trends', boardTrendsSchema)
const at = ({ byStatus }: AdminBoard, ...states: LaundryState[]) => states.reduce((sum, state) => sum + (byStatus[state] ?? 0), 0)
const all = (counts: Partial<Record<string, number>>) => Object.values(counts).reduce<number>((sum, count) => sum + (count ?? 0), 0)

function Months() {
  const state = useLoad(fetchTrends)
  return <Panel title="The last 12 months" note="Delivered orders, whatever period is chosen above"><LoadState {...state}>{({ months }) => <MonthBars months={months} many="orders" />}</LoadState></Panel>
}
/** Loads the numbers of the period and draws the cards of one page. */
function Summary({ about, cards, showMonths, note }: { about: string; cards: (data: AdminBoard) => NumberCard[]; showMonths?: boolean; note?: ReactNode }) {
  const { days: { from, to }, picker } = usePeriod()
  const state = useLoad(useCallback(() => api(withQuery('/board', { from, to }), adminBoardSchema), [from, to]))
  return (
    <div className="space-y-6">
      <SummaryHead about={about} isLoading={state.isUpdating} onRefresh={() => void state.reload()}>{picker}</SummaryHead>
      <LoadState {...state}>
        {(data) => <div className={`space-y-6 ${state.isUpdating ? 'opacity-60' : ''}`}><NumberCards cards={cards(data)} />{showMonths && <Months />}{note && <SmallNote>{note}</SmallNote>}</div>}
      </LoadState>
    </div>
  )
}
const byDay = 'An order counts on the day it was placed, and its money once it is delivered.'

export const OrdersOverviewPage = () => (
  <Summary about="Where every order stands right now." showMonths note={byDay} cards={(data) => [
    { label: 'Total orders', value: whole(all(data.byStatus)), to: home('orders/all'), tone: 'blue' },
    { label: 'New', value: whole(at(data, 'pending')), hint: 'Waiting for the shop', to: home('orders/new'), tone: 'amber' },
    { label: 'Delivered', value: whole(at(data, 'delivered', 'completed')), hint: `${whole(at(data, 'delivered'))} in the time for complaints`, to: home('orders/delivered'), tone: 'green' },
    { label: 'Cancelled', value: whole(at(data, 'cancelled', 'declined', 'expired', 'returned')), hint: 'Declined and returned ones too', to: home('orders/cancelled'), tone: 'red' },
    { label: 'Pickup', value: whole(at(data, 'accepted', 'arrived', 'collected')), hint: 'Accepted or on the way', to: home('orders/coming') },
    { label: 'Awaiting approval', value: whole(at(data, 'awaiting_approval')), hint: 'Customers with a final price', to: home('orders/all?show=awaiting') },
    { label: 'In the shops', value: whole(at(data, 'received', 'confirmed', 'processing', 'quality_check')), to: home('orders/working') },
    { label: 'Ready or on the way back', value: whole(at(data, 'ready', 'out_for_delivery', 'return_requested', 'returning')), to: home('orders/all?show=open') },
  ]} />
)
export const PaymentsOverviewPage = () => (
  <Summary about="How orders were paid and what is still open." note={`${byDay} An order that ended before anything was paid needs no payment.`} cards={({ byPayment, cashOrders, refundedPaise, money, now }) => [
    { label: 'All payments', value: whole(all(byPayment)), to: home('payments/all'), tone: 'blue' },
    { label: 'Successful', value: whole(byPayment.paid ?? 0), to: home('payments/all?status=paid'), tone: 'green' },
    { label: 'Pending', value: whole(byPayment.due ?? 0), to: home('payments/all?status=due'), tone: 'amber' },
    { label: 'Cash', value: whole(cashOrders), to: home('payments/cash') },
    { label: 'Refunded in full', value: whole(byPayment.refunded ?? 0), to: home('payments/refunded') },
    { label: 'Given back', value: rupees(refundedPaise), hint: 'Too much paid, cancelled, and complaints', to: home('payments/refunded') },
    { label: 'Total collected', value: rupees(money.revenuePaise), hint: 'Delivered orders' },
    { label: 'Still to collect now', value: rupees(now.toCollectPaise), hint: 'Open cash orders' },
  ]} />
)
export const BusinessOverviewPage = () => (
  <Summary about="All of Laundry at a glance." showMonths note={`${byDay} Shops, captains and subscribers are the numbers of today.`} cards={({ byStatus, money, now, customers }) => [
    { label: 'Orders', value: whole(all(byStatus)), to: home('orders/all'), tone: 'blue' },
    { label: 'Revenue', value: rupees(money.revenuePaise), hint: 'Delivered orders', tone: 'green' },
    { label: 'Admin earnings', value: rupees(money.profitPaise), hint: `${rupees(money.commissionPaise + money.planCommissionPaise)} commission`, to: home('reports/revenue') },
    { label: 'Average order value', value: money.orders ? rupees(Math.round(money.revenuePaise / money.orders)) : 'None yet', hint: 'Delivered orders' },
    { label: 'Shops', value: whole(now.shops), hint: `${whole(now.waitingShops)} waiting`, to: home('shops') },
    { label: 'Laundry captains', value: whole(now.captains), to: '/admin/captains' },
    { label: 'Subscribers', value: whole(now.subscribers), hint: `${rupees(money.plansPaise)} of plans sold`, to: home('subscribers') },
    { label: 'Customers', value: whole(customers.ordered), hint: `${whole(customers.repeat)} of them more than one order` },
    { label: 'Washed', value: `${(money.grams / 1000).toLocaleString('en-IN')} kg` },
  ]} />
)
export const RevenuePage = () => (
  <Summary about="What orders earned and what the platform kept." showMonths note={`${byDay} Admin earnings are what is left after the shares of the shops and the captains, with the commission on plans and less the refunds that Infinity pays. Money that a shop gives back is taken from its payout.`} cards={({ money }) => [
    { label: 'Order revenue', value: rupees(money.revenuePaise), hint: 'Delivered orders', tone: 'green' },
    { label: 'Shop commission', value: rupees(money.commissionPaise), to: home('reports/commissions') },
    { label: 'Commission on plans', value: rupees(money.planCommissionPaise), hint: `${rupees(money.plansPaise)} of plans sold`, to: home('subscribers') },
    { label: 'Platform fees', value: rupees(money.platformFeePaise), to: home('settings') },
    { label: 'Pickup and return fees', value: rupees(money.journeysPaise) },
    { label: "Captains' pay", value: rupees(money.ridersPaise), to: '/admin/captains/performance?tab=Laundry' },
    { label: 'Discounts given', value: rupees(money.discountPaise), hint: 'Coupons of shops and of Infinity', to: home('coupons'), tone: 'amber' },
    { label: 'Given back for complaints', value: rupees(money.claimsPaise), hint: `${rupees(money.ourClaimsPaise)} paid by Infinity`, to: home('complaints'), tone: 'red' },
    { label: 'Admin earnings', value: rupees(money.profitPaise), to: home('reports/transactions'), tone: 'blue' },
  ]} />
)

const fetchFinance = async () => {
  const [board, shops] = await Promise.all([api('/board', adminBoardSchema), api('/money', z.array(shopMoneySchema))])
  return { board, shops }
}
export function FinanceOverviewPage() {
  const state = useLoad(fetchFinance)
  return (
    <div className="space-y-6">
      <SummaryHead about="Who holds and who is owed what, counted from the very first order." isLoading={state.isUpdating} onRefresh={() => void state.reload()} />
      <LoadState {...state}>
        {({ board: { money }, shops }) => {
          const sum = (key: 'earnedPaise' | 'paidPaise' | 'laterPaise') => shops.reduce((total, one) => total + one[key], 0)
          const due = shops.reduce((total, one) => total + Math.max(0, one.duePaise), 0)
          const owed = shops.reduce((total, one) => total + Math.max(0, -one.duePaise), 0)
          const difference = money.revenuePaise - money.shopPaise - money.ridersPaise - money.platformPaise
          return (
            <>
              <NumberCards cards={[
                { label: 'Collected from customers', value: rupees(money.revenuePaise), hint: 'Delivered orders', tone: 'green' },
                { label: 'Platform', value: rupees(money.profitPaise), hint: `${rupees(money.commissionPaise + money.planCommissionPaise)} commission`, to: home('reports/revenue'), tone: 'blue' },
                { label: 'Due to shops', value: rupees(due), hint: `${rupees(sum('paidPaise'))} of ${rupees(sum('earnedPaise'))} paid`, to: home('payouts'), tone: 'amber' },
                { label: 'Waiting', value: rupees(sum('laterPaise')), hint: 'For shops, until the time for complaints is over', to: home('payouts') },
                { label: 'Shops owe Infinity', value: rupees(owed), hint: 'They took more cash than they earned', to: home('payouts') },
                { label: "Captains' pay", value: rupees(money.ridersPaise), to: '/admin/captains/performance?tab=Laundry' },
              ]} />
              <p className={`rounded-xl border p-4 text-sm ${difference === 0 ? tones.green : tones.red}`}>
                {difference === 0 ? 'Delivered orders add up: what customers paid equals the shares of shops, captains and the platform.' : `Delivered orders do NOT add up. ${rupees(difference)} is not in any share: look into it before paying out.`}
              </p>
            </>
          )
        }}
      </LoadState>
    </div>
  )
}
