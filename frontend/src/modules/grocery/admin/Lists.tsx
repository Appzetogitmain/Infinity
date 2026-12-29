import type { DeskList } from '@shared/contracts/grocery/admin-desk'
import { OrdersPage } from './Orders'

/** The order lists that need a word of explanation, and the payment lists. All use the table of Orders.tsx. */
const page = (list: DeskList, file: string, note: string) => () => <OrdersPage list={list} file={file} note={note} />

/* ---------- Order Management ---------- */

export const AssignedOrdersPage = page(
  'with_delivery_partner',
  'orders-with-delivery-partner',
  'Orders whose delivery partner has reached the store and has not left with them yet.'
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
  'Cash, online and wallet orders. “Not needed” is a cancelled order: nothing was paid.'
)
export const PendingPaymentsPage = page('payment_due', 'payments-pending', 'Cash still to be collected, and online orders the customer has not paid yet.')
export const SuccessfulPaymentsPage = page('paid', 'payments-successful', 'Cash is paid when the order is delivered. Online and wallet orders are paid before the store gets them.')
export const OfflinePaymentsPage = page('cash', 'payments-offline', 'Orders paid in cash at the door.')
export const FailedPaymentsPage = page(
  'payment_failed',
  'payments-failed',
  'An online payment that does not go through leaves the order unpaid until it is cancelled, so this list stays empty.'
)
const noRefunds =
  'A paid order that is cancelled is refunded to the customer’s wallet at once, so nothing waits to be refunded.'
export const RefundPendingPage = page('refund_pending', 'payments-refund-pending', noRefunds)
export const RefundedPage = page('refunded', 'payments-refunded', 'Paid orders that were cancelled. The money went to the customer’s wallet.')
