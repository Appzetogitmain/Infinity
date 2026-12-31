import { useCallback, useState } from 'react'
import { Eye } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { paymentsSchema, paymentStates, type PaymentRow, type Payments } from '@shared/contracts/laundry/board'
import { ExportMenu, Fresh, PAGE_ROWS, Pages, usePage, usePeriod, useSearch, withQuery } from '../../../admin/board/lists'
import { SmallNote } from '../../../admin/board/summary'
import { rupees } from '../../../admin/kit'
import { Cell, IconButton, Pill, PillTabs, SearchBox, TableCard, Toolbar, type Head } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, paymentNames, paymentTones, payNames, stateNames, when } from './api'
import { OrderWindow } from './Orders'

const EXPORT_ROWS = 5000
type Column = { head: string; paise?: (row: PaymentRow) => number; sum?: (totals: Payments['totals']) => number; text?: (row: PaymentRow) => string; isPill?: boolean }
const usual: Column[] = [{ head: 'Order ID', text: (row) => row.number }, { head: 'Date', text: (row) => when(row.createdAt) }, { head: 'Customer', text: (row) => `${row.customer.name} ${row.customer.phone}`.trim() }, { head: 'Shop', text: (row) => row.shopName }]
const type: Column = { head: 'Payment Type', text: (row) => payNames[row.payBy] }
const state: Column = { head: 'Payment Status', text: (row) => paymentNames[row.payment], isPill: true }
const amount: Column = { head: 'Amount', paise: (row) => row.totalPaise, sum: (all) => all.totalPaise }
const back: Column = { head: 'Given Back', paise: (row) => row.backPaise, sum: (all) => all.backPaise }

/** Orders with their money. `fixed` narrows the list for good, and the tabs are only there without a fixed state. */
function MoneyList({ title, note, foot, fixed = {}, columns }: { title: string; note: string; foot?: string; fixed?: { payment?: string; payBy?: string; only?: string }; columns: Column[] }) {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => params.get('status') ?? '')
  const [openId, setOpenId] = useState<string>()
  const { days, picker } = usePeriod()
  const { query, setQuery, settled } = useSearch()
  const hasTabs = !fixed.payment && !fixed.only
  const filters = JSON.stringify({ ...days, ...fixed, payment: fixed.payment ?? (hasTabs ? tab : ''), search: settled })
  const [page, setPage] = usePage(filters)
  const answer = useLoad(useCallback(() => api(withQuery('/payments', { ...(JSON.parse(filters) as Record<string, string>), page, limit: PAGE_ROWS }), paymentsSchema), [filters, page]))
  const cells = (row: PaymentRow) => columns.map(({ paise, text }) => (paise ? paise(row) / 100 : text!(row)))
  const load = async () => (await api(withQuery('/payments', { ...(JSON.parse(filters) as Record<string, string>), limit: EXPORT_ROWS }), paymentsSchema)).rows.map((row, i) => [i + 1, ...cells(row)])
  const heads: Head[] = ['SI', ...columns.map(({ head, paise }) => (paise ? { label: head, className: 'text-right' } : head)), 'Actions']
  return (
    <LoadState {...answer}>
      {({ rows, total, totals, byPayment }) => (
        <Fresh isLoading={answer.isUpdating}>
          <Toolbar note={note}>{picker}<SearchBox value={query} onChange={setQuery} label="Order ID, customer or shop" /><ExportMenu title={title} columns={['SI', ...columns.map(({ head }) => head)]} disabled={!total} load={load} /></Toolbar>
          {hasTabs && <PillTabs value={tab} onChange={setTab} tabs={[{ value: '', label: 'All', count: Object.values(byPayment).reduce<number>((sum, count) => sum + (count ?? 0), 0) }, ...paymentStates.map((value) => ({ value, label: paymentNames[value], count: byPayment[value] ?? 0 }))]} />}
          <TableCard
            columns={heads} isEmpty={!rows.length} empty="No Data Found" emptyNote="No order matches these filters."
            footer={<>
              {total > 0 && <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">{total.toLocaleString('en-IN')} orders. {columns.filter(({ sum }) => sum).map(({ head, sum }, i) => <span key={head}>{i > 0 && ', '}{head}: <strong className="text-slate-900">{rupees(sum!(totals))}</strong></span>)}</p>}
              <Pages page={page} total={total} onPage={setPage} />
            </>}
          >
            {rows.map((row, index) => (
              <tr key={row.id} className="hover:bg-slate-50/80">
                <Cell>{(page - 1) * PAGE_ROWS + index + 1}</Cell>
                {columns.map(({ head, paise, text, isPill }) => (
                  <Cell key={head} className={paise ? 'text-right font-medium whitespace-nowrap text-slate-900' : head === 'Order ID' ? 'font-medium' : ''}>
                    {paise ? rupees(paise(row)) : head === 'Customer' ? <><p className="font-medium">{row.customer.name}</p><p className="text-xs text-slate-500">{row.customer.phone}</p></> : isPill ? <Pill tone={paymentTones[row.payment]}>{text!(row)}</Pill> : text!(row)}
                  </Cell>
                ))}
                <Cell><IconButton icon={Eye} label={`View order ${row.number}`} onClick={() => setOpenId(row.id)} /></Cell>
              </tr>
            ))}
          </TableCard>
          {foot && <SmallNote>{foot}</SmallNote>}
          {openId && <OrderWindow key={openId} id={openId} onClose={() => setOpenId(undefined)} />}
        </Fresh>
      )}
    </LoadState>
  )
}

const needed = '"Not needed" is an order that ended before anything was paid, or that a plan paid for.'
export const PaymentsPage = () => <MoneyList title="All Payments" note="How every order was paid, by the day it was placed." foot={needed} columns={[...usual, amount, type, state]} />
export const CashPaymentsPage = () => <MoneyList title="Cash Payments" note="Orders that are paid in cash to the rider or at the counter." foot={needed} fixed={{ payBy: 'cash' }} columns={[...usual, amount, { head: 'To Collect', paise: (row) => row.duePaise, sum: (all) => all.duePaise }, state]} />
export const RefundedPaymentsPage = () => <MoneyList title="Refunded Payments" note="Orders of which money went back, all of it or a part." foot="The money of cancelled orders, what was paid too much, and what was given back after a complaint." fixed={{ payment: 'given_back' }} columns={[...usual, { head: 'Paid', paise: (row) => row.paidPaise, sum: (all) => all.paidPaise }, back, type, { head: 'Order Status', text: (row) => stateNames[row.status] }]} />
const shares: Column[] = [
  ...usual.map((one) => (one.head === 'Shop' ? { ...one, head: 'Shop Name' } : one)), amount, { head: 'Shop', paise: (row) => row.shopPaise, sum: (all) => all.shopPaise }, { head: 'Captains', paise: (row) => row.ridersPaise, sum: (all) => all.ridersPaise },
  { head: 'Infinity', paise: (row) => row.platformPaise, sum: (all) => all.platformPaise }, { head: 'Commission', paise: (row) => row.commissionPaise, sum: (all) => all.commissionPaise },
]
export const TransactionsPage = () => <MoneyList title="Transaction History" note="Every delivered order and who got what of it." foot="Shop, captains and Infinity add up to the amount. The commission is in the part of Infinity. What was given back after a complaint is not taken off here: see Revenue & Commission." fixed={{ only: 'delivered' }} columns={shares} />
