import { useCallback, type ReactNode } from 'react'
import type { Bill } from '@shared/contracts/grocery'
import { groceryReportSchema, type GroceryReport, type StoreSales, type TaxLine } from '@shared/contracts/grocery/reports'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { col, OrderTable, type OrderColumn } from './Lists'
import { amount, api, Cards, dateTime, Note, rupees, Table, useDays, type Column } from './parts'

/**
 * Loads the sums for the days the admin picks. Money is counted from delivered orders placed in those days.
 * The sums are of all those orders, also when a table under them shows only the newest.
 */
function Report({ note, children }: { note: string; children: (report: GroceryReport, days: string) => ReactNode }) {
  const { picker, query } = useDays()
  const fetchReport = useCallback(() => api(`/report${query && `?${query}`}`, groceryReportSchema), [query])
  const state = useLoad(fetchReport)
  return (
    <>
      {picker}
      <Note>{note}</Note>
      <LoadState {...state}>{(report) => <>{children(report, query)}</>}</LoadState>
    </>
  )
}

const customerName: OrderColumn = { label: 'Customer Name', show: (o) => o.customer.name }
/** A money column from a line of the order's bill. */
const bill = (label: string, paise: (bill: Bill) => number): OrderColumn => amount(label, (o) => paise(o.bill))

export const TransactionReportPage = () => (
  <Report note="Delivered orders: the money that was really paid. The cards count every delivered order of these days.">
    {({ totals }, days) => (
      <>
        <Cards
          cards={[
            ['Delivered orders', totals.orders],
            ['Item amount', rupees(totals.itemsPaise)],
            ['GST', rupees(totals.gstPaise + totals.platformFeeGstPaise)],
            ['Delivery charge', rupees(totals.deliveryPaise)],
            ['Platform fee', rupees(totals.platformFeePaise)],
            ['Order amount', rupees(totals.totalPaise)],
            ['Commission earned', rupees(totals.commissionPaise)],
          ]}
        />
        <OrderTable
          list="delivered"
          days={days}
          file="grocery-transaction-report"
          columns={[
            col.number,
            col.date,
            col.store,
            customerName,
            bill('Total Item Amount', (b) => b.itemsPaise),
            bill('GST', (b) => b.gstPaise + b.platformFeeGstPaise),
            bill('Delivery Charge', (b) => b.deliveryPaise),
            bill('Platform Fee', (b) => b.platformFeePaise),
            bill('Round Off', (b) => b.roundOffPaise),
            bill('Order Amount', (b) => b.totalPaise),
          ]}
        />
      </>
    )}
  </Report>
)

const cancelled = ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']

export const OrderReportPage = () => (
  <Report note="Every order placed in these days, whatever happened to it.">
    {({ byStatus }, days) => {
      const count = (states: string[]) => states.reduce((sum, state) => sum + (byStatus[state] ?? 0), 0)
      const all = count(Object.keys(byStatus))
      const done = count(['delivered'])
      const stopped = count(cancelled)
      return (
        <>
          <Cards
            cards={[
              ['All orders', all],
              ['Delivered', done],
              ['Cancelled', stopped],
              ['Not finished yet', all - done - stopped],
            ]}
          />
          <OrderTable
            list="all"
            days={days}
            file="grocery-order-report"
            columns={[
              col.number,
              col.date,
              col.store,
              customerName,
              bill('Total Item Amount', (b) => b.itemsPaise),
              bill('Delivery Charge', (b) => b.deliveryPaise),
              bill('Order Amount', (b) => b.totalPaise),
              col.status,
            ]}
          />
        </>
      )
    }}
  </Report>
)

const storeColumns: Column<StoreSales>[] = [
  { label: 'Seller Name', show: (s) => s.name },
  { label: 'Products Sold', show: (s) => s.units },
  { label: 'Total Order', show: (s) => s.orders },
  amount('Total Item Amount', (s) => s.itemsPaise),
  amount('Total Order Amount', (s) => s.totalPaise),
  amount('Total Admin Commission', (s) => s.commissionPaise),
  { label: 'Average Rating', show: (s) => (s.ratingCount ? `${s.rating} (${s.ratingCount} reviews)` : 'Not rated yet') },
]

export const SellerSalesPage = () => (
  <Report note="Stores with a delivered order in these days, the largest sales first. The commission is taken on the item amount. The rating is of all the store's reviews.">
    {({ stores }) => <Table rows={stores} columns={storeColumns} id={(store) => store.id} file="grocery-seller-sales-report" />}
  </Report>
)

const sources: Record<TaxLine['source'], string> = { products: 'Products', delivery: 'Delivery fee', platform_fee: 'Platform fee' }
const taxColumns: Column<TaxLine>[] = [
  { label: 'Income Source', show: (line) => sources[line.source] },
  amount('Total Income', (line) => line.incomePaise),
  amount('Total Tax', (line) => line.taxPaise),
]

export const TaxReportPage = () => (
  <Report note="GST collected from customers on delivered orders. No GST is charged on the delivery fee. While the GST in “Fees & Order Limits” is 0%, product prices already include it and it is not shown apart here. GST on the commission is not worked out yet.">
    {({ tax }) => (
      <>
        <Cards
          cards={[
            ['Total income', rupees(tax.reduce((sum, line) => sum + line.incomePaise, 0))],
            ['Total tax', rupees(tax.reduce((sum, line) => sum + line.taxPaise, 0))],
          ]}
        />
        <Table rows={tax} columns={taxColumns} id={(line) => line.source} file="grocery-tax-report" />
      </>
    )}
  </Report>
)

export const ExpenseReportPage = () => (
  <Report note="What the platform paid for: the delivery fee of delivered orders that were large enough for free delivery.">
    {({ totals }, days) => (
      <>
        <Cards
          cards={[
            ['Delivery fees waived', rupees(totals.waivedDeliveryPaise)],
            ['Delivered orders', totals.orders],
          ]}
        />
        <OrderTable
          list="free_delivery"
          days={days}
          file="grocery-expense-report"
          columns={[
            col.number,
            { label: 'Date & Time', show: (o) => dateTime(o.createdAt) },
            { label: 'Expense Type', show: () => 'Free delivery' },
            bill('Amount', (b) => b.waivedDeliveryPaise),
            col.customer,
          ]}
        />
      </>
    )}
  </Report>
)
