import { useCallback, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { foodOrderSchema, type FoodOrderDto, type FoodState } from '@shared/contracts/food'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, DataTable, dateTime, rupees, smallButton, Two, useAction, words } from './parts'

const PAGE = 50
const ordersSchema = z.array(foodOrderSchema)

type Filter = { status?: FoodState; group?: 'live' | 'discounted' }

function useOrders({ status, group }: Filter = {}) {
  const fetchPage = useCallback(
    (before?: string) =>
      api(
        `/orders?${new URLSearchParams({ limit: String(PAGE), ...(status ? { status } : {}), ...(group ? { group } : {}), ...(before ? { before } : {}) })}`,
        ordersSchema
      ),
    [status, group]
  )
  const fetchFirst = useCallback(async () => {
    const orders = await fetchPage()
    return { orders, hasMore: orders.length === PAGE }
  }, [fetchPage])
  const state = useLoad(fetchFirst)
  const loadMore = async () => {
    const next = await fetchPage(state.data?.orders.at(-1)?.createdAt)
    state.setData((now) => ({ orders: [...(now?.orders ?? []), ...next], hasMore: next.length === PAGE }))
  }
  return { ...state, loadMore }
}

const searchText = (order: FoodOrderDto) =>
  [order.number, order.customer.name, order.customer.phone, order.restaurant.name].join(' ')

export function OrdersPage(filter: Filter) {
  const { loadMore, ...state } = useOrders(filter)
  const [openId, setOpenId] = useState<string>()
  const more = useAction()

  return (
    <LoadState {...state}>
      {({ orders, hasMore }) => {
        const open = orders.find((order) => order.id === openId)
        return (
          <>
            <DataTable
              columns={['Order ID', 'Order Date', 'Customer', 'Restaurant', 'Food Items', 'Total Amount', 'Payment', 'Order Status', 'Actions']}
              rows={orders.map((order) => ({
                key: order.id,
                search: searchText(order),
                cells: [
                  order.number,
                  dateTime(order.createdAt),
                  <Two top={order.customer.name} bottom={order.customer.phone} />,
                  order.restaurant.name,
                  order.lines.reduce((sum, line) => sum + line.quantity, 0),
                  rupees(order.bill.totalPaise),
                  <Two top={words(order.paymentMethod)} bottom={words(order.paymentStatus)} />,
                  <Badge value={order.status} />,
                  <button type="button" className={smallButton} onClick={() => setOpenId(order.id)}>
                    View
                  </button>,
                ],
              }))}
              tools={
                <button type="button" className={smallButton} onClick={() => void state.reload()}>
                  Refresh
                </button>
              }
            />
            {hasMore && (
              <button type="button" disabled={more.busy} className={smallButton} onClick={() => void more.run(loadMore)}>
                Load more
              </button>
            )}
            <ActionError error={more.error} />
            {open && (
              <OrderDetail key={open.id} order={open} onClose={() => setOpenId(undefined)} onChanged={state.reload} />
            )}
          </>
        )
      }}
    </LoadState>
  )
}

const Line = ({ label, paise }: { label: string; paise: number }) =>
  paise ? (
    <div className="flex justify-between gap-6">
      <span className="text-neutral-500">{label}</span>
      <span>{rupees(paise)}</span>
    </div>
  ) : null

function OrderDetail({ order, onClose, onChanged }: { order: FoodOrderDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const { bill } = order
  const isCancel = (state: string) => state.startsWith('cancelled')
  const change = (to: FoodState) =>
    run(async () => {
      await api(`/orders/${order.id}/status`, foodOrderSchema, {
        method: 'POST',
        body: { to, ...(isCancel(to) && reason ? { reason } : {}) },
      })
      await onChanged()
    })

  return (
    <div role="dialog" aria-modal="true" aria-label={`Order ${order.number}`} className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="h-full w-full max-w-lg space-y-5 overflow-y-auto bg-white p-6 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Order {order.number} <Badge value={order.status} />
          </h2>
          <button type="button" className={smallButton} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Two top={order.restaurant.name} bottom={order.restaurant.phone} />
          <Two top={order.customer.name} bottom={order.customer.phone} />
          <div className="col-span-2">
            <p>
              {order.address.line}, {order.address.landmark && `${order.address.landmark}, `}
              {order.address.city} {order.address.pincode}
            </p>
            <p className="text-xs text-neutral-500">{order.distanceKm} km from the restaurant</p>
          </div>
          <p className="col-span-2">
            Delivery partner:{' '}
            {order.driver ? `${order.driver.name}, ${order.driver.phone} (${order.driver.vehicleNumber || 'no number'})` : 'not assigned'}
          </p>
          {order.note && <p className="col-span-2">Note: {order.note}</p>}
        </div>

        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 px-4">
          {order.lines.map((line, index) => (
            <li key={index} className="flex justify-between gap-4 py-2">
              <Two
                top={`${line.quantity} × ${line.name}${line.variantName && ` (${line.variantName})`}`}
                bottom={line.addons.map((addon) => `${addon.quantity} × ${addon.name}`).join(', ')}
              />
              <span>
                {rupees(line.quantity * (line.pricePaise + line.addons.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0)))}
              </span>
            </li>
          ))}
        </ul>
        <div className="space-y-1">
          <Line label="Items" paise={bill.itemsPaise} />
          <Line label="Discount" paise={-bill.discountPaise} />
          <Line label="Packaging" paise={bill.packagingPaise} />
          <Line label="GST" paise={bill.gstPaise} />
          <Line label="Delivery" paise={bill.deliveryPaise} />
          <Line label="Platform fee" paise={bill.platformFeePaise} />
          <Line label="GST on platform fee" paise={bill.platformFeeGstPaise} />
          <Line label="Tip" paise={bill.tipPaise} />
          <Line label="Round off" paise={bill.roundOffPaise} />
          <div className="flex justify-between border-t border-neutral-200 pt-2 font-semibold">
            <span>Total</span>
            <span>{rupees(bill.totalPaise)}</span>
          </div>
          <Line label="Restaurant gets" paise={order.restaurantPaise ?? 0} />
          <Line label="Delivery partner gets" paise={order.riderPayPaise ?? 0} />
        </div>

        <ol className="space-y-1 border-l-2 border-neutral-200 pl-4">
          {order.events.map((event) => (
            <li key={event.at + event.status}>
              {words(event.status)} <span className="text-xs text-neutral-500">{dateTime(event.at)}</span>
              {event.reason && <p className="text-xs text-neutral-500">{event.reason}</p>}
            </li>
          ))}
        </ol>

        {order.next.length > 0 && (
          <div className="space-y-2">
            {order.next.some(isCancel) && (
              <input
                aria-label="Reason for cancelling"
                placeholder="Reason, when cancelling"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-10 w-full rounded-lg border border-neutral-300 px-3"
              />
            )}
            <div className="flex flex-wrap gap-2">
              {order.next.map((state) => (
                <button
                  key={state}
                  type="button"
                  disabled={busy || (isCancel(state) && reason.trim().length < 3)}
                  className={smallButton}
                  onClick={() => void change(state)}
                >
                  {words(state)}
                </button>
              ))}
            </div>
          </div>
        )}
        <ActionError error={error} />
      </div>
    </div>
  )
}

export const AllOrdersPage = () => <OrdersPage />
/** Orders the restaurant has not answered. */
export const PendingOrdersPage = () => <OrdersPage status="created" />
export const DeliveredOrdersPage = () => <OrdersPage status="delivered" />

/** A plain table over orders, for reports and lists. */
function OrderTable({ filter, columns, cells }: { filter?: Filter; columns: string[]; cells: (order: FoodOrderDto) => ReactNode[] }) {
  const { loadMore, ...state } = useOrders(filter)
  const more = useAction()
  return (
    <LoadState {...state}>
      {({ orders, hasMore }) => (
        <>
          <DataTable
            columns={columns}
            rows={orders.map((order) => ({
              key: order.id,
              search: `${searchText(order)} ${order.driver?.name ?? ''}`,
              cells: cells(order),
            }))}
          />
          {hasMore && (
            <button type="button" disabled={more.busy} className={smallButton} onClick={() => void more.run(loadMore)}>
              Load more
            </button>
          )}
          <ActionError error={more.error} />
        </>
      )}
    </LoadState>
  )
}

export const OrderReportPage = () => (
  <OrderTable
    columns={['Order ID', 'Restaurant', 'Customer Name', 'Item Amount', 'Coupon Discount', 'GST', 'Delivery Charge', 'Platform Fee', 'Order Amount', 'Status']}
    cells={(order) => [
      order.number,
      order.restaurant.name,
      order.customer.name,
      rupees(order.bill.itemsPaise),
      rupees(order.bill.discountPaise),
      rupees(order.bill.gstPaise + order.bill.platformFeeGstPaise),
      rupees(order.bill.deliveryPaise),
      rupees(order.bill.platformFeePaise),
      rupees(order.bill.totalPaise),
      <Badge value={order.status} />,
    ]}
  />
)

/** Every order is cash on delivery until online payments exist, so both payment lists use it. */
export const PaymentsPage = () => (
  <OrderTable
    columns={['Order ID', 'Date', 'Customer', 'Restaurant', 'Amount', 'Payment Type', 'Payment Status']}
    cells={(order) => [
      order.number,
      dateTime(order.createdAt),
      <Two top={order.customer.name} bottom={order.customer.phone} />,
      order.restaurant.name,
      rupees(order.bill.totalPaise),
      words(order.paymentMethod),
      words(order.paymentStatus),
    ]}
  />
)

const driverOf = (order: FoodOrderDto) =>
  order.driver ? <Two top={order.driver.name} bottom={order.driver.phone} /> : 'Not assigned'

export const AssignmentsPage = () => (
  <OrderTable
    filter={{ group: 'live' }}
    columns={['Order ID', 'Ordered at', 'Restaurant', 'Partner', 'Distance', 'Status']}
    cells={(order) => [
      order.number,
      dateTime(order.createdAt),
      order.restaurant.name,
      driverOf(order),
      `${order.distanceKm} km`,
      <Badge value={order.status} />,
    ]}
  />
)

export const DeliveryHistoryPage = () => (
  <OrderTable
    filter={{ status: 'delivered' }}
    columns={['Order ID', 'Partner', 'Restaurant', 'Distance', 'Earning', 'Delivered at']}
    cells={(order) => [
      order.number,
      driverOf(order),
      order.restaurant.name,
      `${order.distanceKm} km`,
      rupees(order.riderPayPaise ?? 0),
      dateTime(order.events.at(-1)?.at ?? order.createdAt),
    ]}
  />
)

/** What the platform gave away: coupons and free delivery on delivered orders. */
export const ExpensesPage = () => (
  <OrderTable
    filter={{ group: 'discounted' }}
    columns={['Order ID', 'Date & Time', 'Customer', 'Coupon Discount', 'Free Delivery', 'Total Expense']}
    cells={({ number, createdAt, customer, bill }) => [
      number,
      dateTime(createdAt),
      customer.name,
      rupees(bill.discountPaise),
      rupees(bill.waivedDeliveryPaise),
      rupees(bill.discountPaise + bill.waivedDeliveryPaise),
    ]}
  />
)
