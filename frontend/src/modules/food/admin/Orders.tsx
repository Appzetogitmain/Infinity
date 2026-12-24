import { OrderDesk } from './OrderDesk'

export const AllOrdersPage = () => <OrderDesk group="all" hasTabs />
/** Orders the restaurant has not answered. */
export const PendingOrdersPage = () => <OrderDesk group="pending" />
export const DeliveredOrdersPage = () => <OrderDesk group="delivered" />
export const AssignmentsPage = () => (
  <OrderDesk group="assigned" note="Orders a delivery partner has taken and not picked up yet. A partner takes an order in their own app." />
)
export const DeliveryHistoryPage = () => <OrderDesk group="delivered" note="Every delivered order, with the partner who delivered it." />
