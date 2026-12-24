import { useCallback, useState } from 'react'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import { groceryOrderListSchema, LIST_CAP, type OrderList } from '@shared/contracts/grocery/reports'
import { EmptyState } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { OrderDetail } from './Orders'
import { amount, api, Badge, dateTime, Note, smallButton, Table, Two, useDays, words, type Column } from './parts'

type Order = GroceryOrderDto
export type OrderColumn = Column<Order>

/** The last thing that happened to an order. For a cancelled one that is the cancelling, with its reason. */
const end = (order: Order) => order.events.at(-1)
const cancelledBy: Record<string, string> = {
  cancelled_by_customer: 'Customer',
  cancelled_by_restaurant: 'Store',
  cancelled_by_admin: 'Admin',
}

export const col = {
  number: { label: 'Order ID', show: (o) => o.number },
  date: { label: 'Order Date', show: (o) => dateTime(o.createdAt) },
  customer: {
    label: 'Customer',
    show: (o) => <Two top={o.customer.name} bottom={o.customer.phone} />,
    text: (o) => `${o.customer.name} ${o.customer.phone}`,
  },
  store: { label: 'Seller', show: (o) => o.store.name },
  items: { label: 'Items', show: (o) => o.lines.reduce((sum, line) => sum + line.quantity, 0) },
  total: amount('Total Amount', (o) => o.bill.totalPaise),
  paymentType: { label: 'Payment Type', show: (o) => words(o.paymentMethod) },
  paymentStatus: { label: 'Payment Status', show: (o) => words(o.paymentStatus) },
  status: { label: 'Order Status', show: (o) => <Badge value={o.status} />, text: (o) => words(o.status) },
  cancelledBy: { label: 'Cancelled By', show: (o) => cancelledBy[o.status] ?? '' },
  reason: { label: 'Reason', show: (o) => end(o)?.reason || 'No reason given' },
  cancelledAt: { label: 'Cancelled At', show: (o) => dateTime(end(o)?.at ?? o.createdAt) },
} satisfies Record<string, OrderColumn>

/** The newest orders of one list, placed in the days chosen. "View" opens the order. */
export function OrderTable({ list, days, columns, file }: { list: OrderList; days: string; columns: OrderColumn[]; file: string }) {
  const fetchOrders = useCallback(
    () => api(`/lists/orders?list=${list}${days && `&${days}`}`, groceryOrderListSchema),
    [list, days]
  )
  const state = useLoad(fetchOrders)
  const [open, setOpen] = useState<Order>()
  const view: OrderColumn = {
    label: 'Actions',
    text: false,
    show: (order) => (
      <button type="button" className={smallButton} onClick={() => setOpen(order)}>
        View
      </button>
    ),
  }
  return (
    <LoadState {...state}>
      {({ orders, hasMore }) => (
        <>
          <Table
            rows={orders}
            columns={[...columns, view]}
            id={(order) => order.id}
            file={file}
            tools={
              <button type="button" className={smallButton} onClick={() => void state.reload()}>
                Refresh
              </button>
            }
          />
          {hasMore && <Note>Only the newest {LIST_CAP} are shown. Choose dates to see the others.</Note>}
          {open && (
            <OrderDetail
              order={open}
              onClose={() => setOpen(undefined)}
              onChanged={async (order) => {
                setOpen(order)
                await state.reload()
              }}
            />
          )}
        </>
      )}
    </LoadState>
  )
}

function ListPage({ list, note, columns, file }: { list: OrderList; note: string; columns: OrderColumn[]; file: string }) {
  const days = useDays()
  return (
    <>
      {days.picker}
      <Note>{note}</Note>
      <OrderTable list={list} days={days.query} columns={columns} file={file} />
    </>
  )
}

/* ---------- Order Management ---------- */

export const AssignedOrdersPage = () => (
  <ListPage
    list="with_delivery_partner"
    file="grocery-orders-with-delivery-partner"
    note="Orders a delivery partner has reached the store for. The delivery app is not connected to Grocery yet, so today a packed order goes straight to “Out for delivery” and this list stays empty."
    columns={[col.number, col.date, col.customer, col.store, col.items, col.total, col.paymentStatus, col.status]}
  />
)

export const CancellationRequestsPage = () => (
  <ListPage
    list="cancelled_by_customer"
    file="grocery-customer-cancellations"
    note="A customer can cancel on their own until the store starts packing, so nothing here waits for an answer. These are the orders customers cancelled, with the reason they gave."
    columns={[col.number, col.date, col.customer, col.store, col.items, col.total, col.reason, col.cancelledAt]}
  />
)

export const CancelledOrdersPage = () => (
  <ListPage
    list="cancelled"
    file="grocery-cancelled-orders"
    note="Orders cancelled by the customer, the store or the admin. An order no store accepted in time is cancelled by itself and shows as Admin."
    columns={[col.number, col.date, col.customer, col.store, col.items, col.total, col.cancelledBy, col.reason, col.cancelledAt]}
  />
)

/* ---------- Payments & Refunds ---------- */

const paymentColumns = [col.number, col.date, col.customer, col.store, col.total, col.paymentType, col.paymentStatus, col.status]
const payments = (list: OrderList, file: string, note: string) => () => (
  <ListPage list={list} file={`grocery-payments-${file}`} note={note} columns={paymentColumns} />
)

export const AllPaymentsPage = payments(
  'all',
  'all',
  'Every grocery order is cash on delivery today. “Due” is still to be collected, “Paid” was collected at the door, and “Not needed” is a cancelled order.'
)
export const PendingPaymentsPage = payments(
  'payment_due',
  'pending',
  'Cash still to be collected: orders that are not delivered or cancelled yet.'
)
export const SuccessfulPaymentsPage = payments('paid', 'successful', 'Cash that was collected: an order is marked paid when it is delivered.')
export const OfflinePaymentsPage = payments('cash', 'offline', 'Orders paid in cash at the door. Today that is every order.')

/** A list that online payment will fill. Nothing is asked from the server, because nothing can be in it. */
const nothingYet = (title: string, note: string) => () => <EmptyState title={title} note={note} />

export const FailedPaymentsPage = nothingYet(
  'No failed payments',
  'A payment cannot fail today: every grocery order is cash on delivery. Failed payments appear here once online payment is built.'
)
const noRefunds =
  'Cash is taken only at the door, so a cancelled order was never paid for and there is nothing to give back. Refunds appear here once online payment is built.'
export const RefundPendingPage = nothingYet('No refunds waiting', noRefunds)
export const RefundedPage = nothingYet('No refunds made', noRefunds)
