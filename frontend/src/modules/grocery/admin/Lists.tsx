import type { DeskList } from '@shared/contracts/grocery/admin-desk'
import { OrdersPage } from './Orders'

/** The order lists that need a word of explanation, and the payment lists. All use the table of Orders.tsx. */
const page = (list: DeskList, file: string, note: string) => () => <OrdersPage list={list} file={file} note={note} />

/* ---------- Order Management ---------- */

export const AssignedOrdersPage = page(
  'with_delivery_partner',
  'orders-with-delivery-partner',
  'Orders a delivery partner has reached the seller for. The delivery app is not connected to Grocery yet, so today a packed order goes straight to “Out for Delivery” and this list stays empty.'
)
export const CancellationRequestsPage = page(
  'cancelled_by_customer',
  'customer-cancellations',
  'A customer can cancel on their own until the seller starts picking, so nothing here waits for an answer. These are the orders customers cancelled, with their reason.'
)
export const CancelledOrdersPage = page(
  'cancelled',
  'cancelled-orders',
  'Orders cancelled by the customer, the seller or an admin. An order no seller accepted in time is cancelled by itself.'
)

/* ---------- Payments & Refunds ---------- */

export const AllPaymentsPage = page(
  'all',
  'payments-all',
  'Every grocery order is cash on delivery today. “Not needed” is a cancelled order: nothing was paid.'
)
export const PendingPaymentsPage = page('payment_due', 'payments-pending', 'Cash still to be collected.')
export const SuccessfulPaymentsPage = page('paid', 'payments-successful', 'Cash that was collected: an order is paid when it is delivered.')
export const OfflinePaymentsPage = page('cash', 'payments-offline', 'Orders paid in cash at the door. Today that is every order.')
export const FailedPaymentsPage = page(
  'payment_failed',
  'payments-failed',
  'A payment cannot fail while every order is cash on delivery. Failed payments appear here once online payment is built.'
)
const noRefunds =
  'Cash is taken only at the door, so a cancelled order was never paid and there is nothing to give back. Refunds appear here once online payment is built.'
export const RefundPendingPage = page('refund_pending', 'payments-refund-pending', noRefunds)
export const RefundedPage = page('refunded', 'payments-refunded', noRefunds)
