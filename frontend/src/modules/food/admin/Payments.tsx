import { useState } from 'react'
import { Eye } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { EXPORT_ROWS, orderReportSchema, type OrderReportRow } from '@shared/contracts/food/finance'
import { Cell, IconButton, Pill, PillTabs, SearchBox, TableCard, Toolbar, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { api, dateTime, Note, rupees, Two, words } from './parts'
import { BillWindow, ExportMenu, Fresh, PAGE_ROWS, Pages, paymentTypes, useAnswer, usePage, usePeriod, useSearch, withQuery } from './reportParts'

/** Payment statuses as this page names them. */
const statusNames: Record<string, string> = {
  paid: 'Paid',
  due: 'Pending',
  not_needed: 'Not needed',
  refunded: 'Refunded',
  failed: 'Failed',
}
const statusTones: Record<string, Tone> = { paid: 'green', due: 'amber', refunded: 'blue', failed: 'red' }
const nameOf = (status: string) => statusNames[status] ?? words(status)

const columns = ['SI', 'Order ID', 'Date', 'Customer', 'Restaurant', 'Amount', 'Payment Type', 'Payment Status']
const exportCells = (row: OrderReportRow, index: number) => [
  index + 1, row.number, dateTime(row.createdAt), `${row.customerName} ${row.customerPhone}`.trim(), row.restaurantName,
  row.totalPaise / 100, paymentTypes(row.paymentMethod), nameOf(row.paymentStatus),
]

/** The payments of orders, with the status tabs, or only one status. */
function PaymentList({ title, channel, only, note }: { title: string; channel?: 'offline'; only?: string; note: string }) {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => params.get('status') ?? '')
  const [openId, setOpenId] = useState<string>()
  const { days, picker } = usePeriod()
  const { query, setQuery, settled } = useSearch()
  const filters = { ...days, channel, paymentStatus: only ?? tab, search: settled }
  const [page, setPage] = usePage(JSON.stringify(filters))
  const state = useAnswer(withQuery('/reports/orders', { ...filters, page, limit: PAGE_ROWS }), orderReportSchema)
  const load = async () => (await api(withQuery('/reports/orders', { ...filters, limit: EXPORT_ROWS }), orderReportSchema)).rows.map(exportCells)

  return (
    <LoadState {...state}>
      {({ rows, total, totals, byPayment }) => {
        // The usual three are always there; another one only when an order has it.
        const statuses = [...new Set(['paid', 'due', 'not_needed', ...Object.keys(byPayment)])]
        const all = Object.values(byPayment).reduce((sum, count) => sum + count, 0)
        return (
          <Fresh isLoading={state.isLoading}>
            <Toolbar note={note}>
              {picker}
              <SearchBox value={query} onChange={setQuery} label="Order ID, customer or restaurant" />
              <ExportMenu title={title} columns={columns} disabled={!total} load={load} />
            </Toolbar>
            {!only && (
              <PillTabs
                value={tab}
                onChange={setTab}
                tabs={[{ value: '', label: 'All', count: all }, ...statuses.map((value) => ({ value, label: nameOf(value), count: byPayment[value] }))]}
              />
            )}
            <TableCard
              columns={[...columns, 'Actions']}
              isEmpty={!rows.length}
              empty={only === 'refunded' ? 'No refunded payments' : 'No payments found'}
              emptyNote={only === 'refunded' ? 'An order is listed here once its payment has been refunded.' : 'No order matches these filters.'}
              footer={
                <>
                  {total > 0 && (
                    <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
                      {total.toLocaleString('en-IN')} orders, <strong className="text-slate-900">{rupees(totals.totalPaise)}</strong> together
                    </p>
                  )}
                  <Pages page={page} total={total} onPage={setPage} />
                </>
              }
            >
              {rows.map((row, index) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <Cell>{(page - 1) * PAGE_ROWS + index + 1}</Cell>
                  <Cell className="font-medium">{row.number}</Cell>
                  <Cell className="whitespace-nowrap">{dateTime(row.createdAt)}</Cell>
                  <Cell>
                    <Two top={row.customerName || '—'} bottom={row.customerPhone} />
                  </Cell>
                  <Cell>{row.restaurantName}</Cell>
                  <Cell className="font-medium text-slate-900">{rupees(row.totalPaise)}</Cell>
                  <Cell className="whitespace-nowrap">{paymentTypes(row.paymentMethod)}</Cell>
                  <Cell>
                    <Pill tone={statusTones[row.paymentStatus]}>{nameOf(row.paymentStatus)}</Pill>
                  </Cell>
                  <Cell>
                    <IconButton icon={Eye} label={`View the payment of order ${row.number}`} onClick={() => setOpenId(row.id)} />
                  </Cell>
                </tr>
              ))}
            </TableCard>
            <Note>“Not needed” is an order that was cancelled before anything was paid. An export holds the newest {EXPORT_ROWS.toLocaleString('en-IN')} orders at most.</Note>
            {openId && <BillWindow key={openId} id={openId} onClose={() => setOpenId(undefined)} />}
          </Fresh>
        )
      }}
    </LoadState>
  )
}

export const PaymentsPage = () => <PaymentList title="All Payments" note="How every order was paid, by the day it was placed." />
export const OfflinePaymentsPage = () => (
  <PaymentList title="Offline Payments" channel="offline" note="Orders paid in cash to the delivery partner, by the day they were placed." />
)
export const RefundedPaymentsPage = () => (
  <PaymentList title="Refunded Payments" only="refunded" note="Orders whose payment was given back to the customer." />
)
