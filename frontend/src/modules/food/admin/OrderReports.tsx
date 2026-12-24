import { useState } from 'react'
import { BadgePercent, Ban, Bike, ClipboardCheck, Clock, CookingPot, PackageCheck, Receipt, Store, Truck, Undo2, Wallet } from 'lucide-react'
import {
  EXPORT_ROWS, expenseReportSchema, expenseTypes, orderReportSchema, reportStateNames, reportStates,
  type ExpenseType, type OrderReportRow, type ReportState,
} from '@shared/contracts/food/finance'
import { Cell, control, SearchBox, StatCards, TableCard, type Stat } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { api, Badge, dateTime, Note, rupees, words } from './parts'
import {
  ExportMenu, Filters, Fresh, ListTitle, PAGE_ROWS, Pages, ShopChoice, useAnswer, usePage, usePeriod, useSearch, withQuery, ZoneChoice,
} from './reportParts'

const columns = [
  'SI', 'Order ID', 'Date', 'Restaurant', 'Customer Name', 'Total Item Amount', 'Coupon Discount', 'GST', 'Delivery Charge',
  'Platform Fee', 'Order Amount', 'Status',
]
const amounts = (row: Pick<OrderReportRow, 'itemsPaise' | 'discountPaise' | 'taxPaise' | 'deliveryPaise' | 'platformFeePaise' | 'totalPaise'>) => [
  row.itemsPaise, row.discountPaise, row.taxPaise, row.deliveryPaise, row.platformFeePaise, row.totalPaise,
]
const exportCells = (row: OrderReportRow, index: number) => [
  index + 1, row.number, dateTime(row.createdAt), row.restaurantName, row.customerName, ...amounts(row).map((paise) => paise / 100), words(row.status),
]

const stateCards: Record<ReportState, Omit<Stat, 'value'>> = {
  pending: { label: 'Pending Orders', icon: Clock, tone: 'amber' },
  accepted: { label: 'Accepted Orders', icon: ClipboardCheck, tone: 'blue' },
  processing: { label: 'Processing Orders', icon: CookingPot, tone: 'violet' },
  on_the_way: { label: 'Food On The Way', icon: Truck, tone: 'blue' },
  delivered: { label: 'Delivered', icon: PackageCheck, tone: 'green' },
  cancelled: { label: 'Cancelled', icon: Ban, tone: 'red' },
}

/** Orders with their money, under the cards of one of the two reports. */
function OrderMoney({ title, isTransactions = false }: { title: string; isTransactions?: boolean }) {
  const [zoneId, setZone] = useState('')
  const [restaurantId, setShop] = useState('')
  const [status, setStatus] = useState('')
  const { days, picker, reset } = usePeriod()
  const { query, setQuery, settled } = useSearch()
  const filters = { ...days, zoneId, restaurantId, state: status, search: settled }
  const [page, setPage] = usePage(JSON.stringify(filters))
  const state = useAnswer(withQuery('/reports/orders', { ...filters, page, limit: PAGE_ROWS }), orderReportSchema)
  const load = async () => (await api(withQuery('/reports/orders', { ...filters, limit: EXPORT_ROWS }), orderReportSchema)).rows.map(exportCells)

  return (
    <>
      <Filters
        onReset={() => {
          setZone('')
          setShop('')
          setStatus('')
          setQuery('')
          reset()
        }}
      >
        <ZoneChoice value={zoneId} onChange={setZone} />
        <ShopChoice value={restaurantId} onChange={setShop} />
        {picker}
        <select aria-label="Order status" value={status} onChange={(e) => setStatus(e.target.value)} className={control}>
          <option value="">All statuses</option>
          {reportStateNames.map((name) => (
            <option key={name} value={name}>
              {stateCards[name].label}
            </option>
          ))}
        </select>
      </Filters>
      <LoadState {...state}>
        {({ rows, total, totals, earned, byStatus, byPayment }) => (
          <Fresh isLoading={state.isLoading}>
            {isTransactions ? (
              <StatCards
                stats={[
                  { label: 'Completed Transactions', value: earned.orders, note: 'Delivered orders', icon: Receipt, tone: 'green' },
                  { label: 'Refunded Transactions', value: byPayment.refunded ?? 0, icon: Undo2, tone: 'red' },
                  { label: 'Admin Earning', value: rupees(earned.platformPaise), note: `${rupees(earned.commissionPaise)} of it is commission`, icon: Wallet },
                  { label: 'Restaurant Earning', value: rupees(earned.restaurantPaise), icon: Store, tone: 'violet' },
                  { label: 'Delivery Partner Earning', value: rupees(earned.riderPaise), icon: Bike, tone: 'amber' },
                ]}
              />
            ) : (
              <StatCards
                stats={reportStateNames.map((name) => ({
                  ...stateCards[name],
                  value: reportStates[name].reduce((sum, status) => sum + (byStatus[status] ?? 0), 0),
                }))}
              />
            )}
            <ListTitle title={isTransactions ? 'Order Transactions' : 'Orders'} total={total}>
              <SearchBox value={query} onChange={setQuery} label="Order ID, customer or restaurant" />
              <ExportMenu title={title} columns={columns} disabled={!total} load={load} />
            </ListTitle>
            <TableCard
              columns={columns}
              isEmpty={!rows.length}
              empty="No Data Found"
              emptyNote="No order matches these filters."
              footer={<Pages page={page} total={total} onPage={setPage} />}
            >
              {rows.map((row, index) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <Cell>{(page - 1) * PAGE_ROWS + index + 1}</Cell>
                  <Cell className="font-medium">{row.number}</Cell>
                  <Cell className="whitespace-nowrap">{dateTime(row.createdAt)}</Cell>
                  <Cell>{row.restaurantName}</Cell>
                  <Cell>{row.customerName || '—'}</Cell>
                  {amounts(row).map((paise, column) => (
                    <Cell key={columns[column + 5]} className="whitespace-nowrap">
                      {rupees(paise)}
                    </Cell>
                  ))}
                  <Cell>
                    <Badge value={row.status} />
                  </Cell>
                </tr>
              ))}
              {rows.length > 0 && (
                <tr className="bg-slate-50 font-bold">
                  <Cell />
                  <Cell className="whitespace-nowrap text-slate-900">All {total.toLocaleString('en-IN')} orders</Cell>
                  <Cell />
                  <Cell />
                  <Cell />
                  {amounts(totals).map((paise, column) => (
                    <Cell key={columns[column + 5]} className="whitespace-nowrap text-slate-900">
                      {rupees(paise)}
                    </Cell>
                  ))}
                  <Cell />
                </tr>
              )}
            </TableCard>
            <Note>
              Orders are listed by the day they were placed. GST is on food, packaging and the platform fee. The last line counts every
              matching order, on all pages, cancelled ones too. Packaging, tips and rounding are in the order amount but have no column.
            </Note>
          </Fresh>
        )}
      </LoadState>
    </>
  )
}

export const OrderReportPage = () => <OrderMoney title="Order Report" />
export const TransactionHistoryPage = () => <OrderMoney title="Transaction Report" isTransactions />

/* ---------- Expenses ---------- */

const expenseNames: Record<ExpenseType, string> = { coupon_discount: 'Coupon discount', free_delivery: 'Free delivery' }
const expenseColumns = ['SI', 'Order ID', 'Date & Time', 'Expense Type', 'Customer', 'Amount']

/** What the platform gave away on delivered orders. */
export function ExpensesPage() {
  const [type, setType] = useState('')
  const { days, picker, reset } = usePeriod()
  const { query, setQuery, settled } = useSearch()
  const filters = { ...days, type, search: settled }
  const [page, setPage] = usePage(JSON.stringify(filters))
  const state = useAnswer(withQuery('/reports/expenses', { ...filters, page, limit: PAGE_ROWS }), expenseReportSchema)
  const load = async () =>
    (await api(withQuery('/reports/expenses', { ...filters, limit: EXPORT_ROWS }), expenseReportSchema)).rows.map((row, index) => [
      index + 1, row.number, dateTime(row.at), `${expenseNames[row.type]}${row.note && ` (${row.note})`}`, row.customerName, row.amountPaise / 100,
    ])

  return (
    <>
      <Filters
        onReset={() => {
          setType('')
          setQuery('')
          reset()
        }}
      >
        <select aria-label="Expense type" value={type} onChange={(e) => setType(e.target.value)} className={control}>
          <option value="">All types</option>
          {expenseTypes.map((name) => (
            <option key={name} value={name}>
              {expenseNames[name]}
            </option>
          ))}
        </select>
        {picker}
      </Filters>
      <LoadState {...state}>
        {({ rows, total, totalPaise, byType }) => (
          <Fresh isLoading={state.isLoading}>
            <StatCards
              stats={[
                { label: 'Total', value: rupees(totalPaise), icon: Wallet },
                { label: expenseNames.coupon_discount, value: rupees(byType.coupon_discount), icon: BadgePercent, tone: 'violet' },
                { label: expenseNames.free_delivery, value: rupees(byType.free_delivery), icon: Bike, tone: 'amber' },
              ]}
            />
            <ListTitle title="Expense list" total={total}>
              <SearchBox value={query} onChange={setQuery} label="Order ID or customer" />
              <ExportMenu title="Expense Report" columns={expenseColumns} disabled={!total} load={load} />
            </ListTitle>
            <TableCard
              columns={expenseColumns}
              isEmpty={!rows.length}
              empty="No expenses for these filters"
              footer={<Pages page={page} total={total} onPage={setPage} />}
            >
              {rows.map((row, index) => (
                <tr key={`${row.orderId} ${row.type}`} className="hover:bg-slate-50/80">
                  <Cell>{(page - 1) * PAGE_ROWS + index + 1}</Cell>
                  <Cell className="font-medium">{row.number}</Cell>
                  <Cell className="whitespace-nowrap">{dateTime(row.at)}</Cell>
                  <Cell>
                    {expenseNames[row.type]} {row.note && <span className="text-xs text-slate-500">({row.note})</span>}
                  </Cell>
                  <Cell>{row.customerName || '—'}</Cell>
                  <Cell className="font-medium text-slate-900">{rupees(row.amountPaise)}</Cell>
                </tr>
              ))}
            </TableCard>
            <Note>
              Money the platform spent on customers, on delivered orders, by the day of delivery. A coupon does not lower what a
              restaurant earns, also when the restaurant made it, so every coupon is counted here.
            </Note>
          </Fresh>
        )}
      </LoadState>
    </>
  )
}
