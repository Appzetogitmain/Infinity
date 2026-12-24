import { useCallback, useState } from 'react'
import { z } from 'zod'
import { groceryOrderSchema, grocerySummarySchema, type GroceryOrderDto, type GroceryState } from '@shared/contracts/grocery'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, Cards, control, DataTable, dateTime, Drawer, rupees, smallButton, Two, useAction, words } from './parts'

const ordersSchema = z.array(groceryOrderSchema)
const fetchSummary = () => api('/summary', grocerySummarySchema)

export function DashboardPage() {
  return (
    <LoadState {...useLoad(fetchSummary)}>
      {(data) => (
        <Cards
          cards={[
            ['Sales (delivered)', rupees(data.revenuePaise)],
            ['Commission earned', rupees(data.commissionPaise)],
            ['All orders', data.orders],
            ['Live orders', data.live],
            ['Delivered', data.delivered],
            ['Cancelled', data.cancelled],
            ['Stores', data.stores],
            ['Products', data.products],
            ['Out of stock', data.outOfStock],
            ['Customers who ordered', data.customers],
          ]}
        />
      )}
    </LoadState>
  )
}

/** The latest 100 orders. */
function OrdersPage({ status, group }: { status?: GroceryState; group?: 'live' }) {
  const fetchOrders = useCallback(
    () => api(`/orders?${new URLSearchParams({ limit: '100', ...(status ? { status } : {}), ...(group ? { group } : {}) })}`, ordersSchema),
    [status, group]
  )
  const state = useLoad(fetchOrders)
  const [open, setOpen] = useState<GroceryOrderDto>()
  return (
    <LoadState {...state}>
      {(orders) => (
        <>
          <DataTable
            columns={['Order ID', 'Order Date', 'Customer', 'Store', 'Items', 'Total Amount', 'Payment', 'Order Status', 'Actions']}
            tools={
              <button type="button" className={smallButton} onClick={() => void state.reload()}>
                Refresh
              </button>
            }
            rows={orders.map((order) => ({
              key: order.id,
              search: [order.number, order.customer.name, order.customer.phone, order.store.name].join(' '),
              cells: [
                order.number,
                dateTime(order.createdAt),
                <Two top={order.customer.name} bottom={order.customer.phone} />,
                order.store.name,
                order.lines.reduce((sum, line) => sum + line.quantity, 0),
                rupees(order.bill.totalPaise),
                <Two top={words(order.paymentMethod)} bottom={words(order.paymentStatus)} />,
                <Badge value={order.status} />,
                <button type="button" className={smallButton} onClick={() => setOpen(order)}>
                  View
                </button>,
              ],
            }))}
          />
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

const Line = ({ label, paise }: { label: string; paise: number }) =>
  paise ? (
    <div className="flex justify-between gap-6">
      <span className="text-neutral-500">{label}</span>
      <span>{rupees(paise)}</span>
    </div>
  ) : null

const names: Partial<Record<GroceryState, string>> = {
  confirmed: 'Accept',
  preparing: 'Start packing',
  ready_for_pickup: 'Packed',
  picked_up: 'Out for delivery',
  delivered: 'Delivered',
  cancelled_by_restaurant: 'Store cancelled',
  cancelled_by_admin: 'Cancel order',
}
const isCancel = (state: string) => state.startsWith('cancelled')

/** One order with its bill, its history and the changes the admin may make. */
export function OrderDetail({ order, onClose, onChanged }: { order: GroceryOrderDto; onClose: () => void; onChanged: (order: GroceryOrderDto) => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const [otp, setOtp] = useState('')
  const { bill, address } = order
  const change = (to: GroceryState) =>
    run(async () => {
      const body = { to, ...(isCancel(to) ? { reason } : {}), ...(to === 'delivered' ? { otp } : {}) }
      await onChanged(await api(`/orders/${order.id}/status`, groceryOrderSchema, { method: 'POST', body }))
    })
  const blocked = (to: GroceryState) => (isCancel(to) && reason.trim().length < 3) || (to === 'delivered' && !/^\d{4}$/.test(otp))

  return (
    <Drawer title={`Order ${order.number}`} onClose={onClose}>
      <Badge value={order.status} />
      <div className="grid grid-cols-2 gap-4">
        <Two top={order.store.name} bottom={order.store.phone} />
        <Two top={order.customer.name} bottom={order.customer.phone} />
        <p className="col-span-2">
          {[address.line, address.landmark, address.city, address.pincode].filter(Boolean).join(', ')} ({order.distanceKm} km)
        </p>
        {order.note && <p className="col-span-2">Note: {order.note}</p>}
      </div>
      <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 px-4">
        {order.lines.map((line) => (
          <li key={line.packId} className="flex justify-between gap-4 py-2">
            <Two top={`${line.quantity} × ${line.name}`} bottom={line.packLabel} />
            <span>{rupees(line.quantity * line.pricePaise)}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-1">
        <Line label="Items" paise={bill.itemsPaise} />
        <Line label="GST" paise={bill.gstPaise} />
        <Line label="Delivery" paise={bill.deliveryPaise} />
        <Line label="Platform fee" paise={bill.platformFeePaise} />
        <Line label="GST on platform fee" paise={bill.platformFeeGstPaise} />
        <Line label="Round off" paise={bill.roundOffPaise} />
        <div className="flex justify-between border-t border-neutral-200 pt-2 font-semibold">
          <span>Total, cash</span>
          <span>{rupees(bill.totalPaise)}</span>
        </div>
      </div>
      <ol className="space-y-1 border-l-2 border-neutral-200 pl-4">
        {order.events.map((event) => (
          <li key={event.at + event.status}>
            {words(event.status)} <span className="text-xs text-neutral-500">{dateTime(event.at)}</span>
            {event.reason && <p className="text-xs text-neutral-500">{event.reason}</p>}
          </li>
        ))}
      </ol>
      {order.next.includes('delivered') && (
        <CodeInput value={otp} onChange={setOtp} />
      )}
      {order.next.some(isCancel) && (
        <input aria-label="Reason for cancelling" placeholder="Reason, when cancelling" value={reason} onChange={(e) => setReason(e.target.value)} className={`${control} w-full`} />
      )}
      <div className="flex flex-wrap gap-2">
        {order.next.map((to) => (
          <button key={to} type="button" disabled={busy || blocked(to)} className={smallButton} onClick={() => void change(to)}>
            {names[to] ?? words(to)}
          </button>
        ))}
      </div>
      <ActionError error={error} />
    </Drawer>
  )
}

const CodeInput = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
  <input aria-label="Customer's code" placeholder="Customer's 4-digit code, to mark it delivered" inputMode="numeric" maxLength={4} value={value} onChange={(e) => onChange(e.target.value)} className={`${control} w-full`} />
)

export const AllOrdersPage = () => <OrdersPage />
export const LiveOrdersPage = () => <OrdersPage group="live" />
const only = (status: GroceryState) => () => <OrdersPage status={status} />
export const PendingOrdersPage = only('created')
export const AcceptedOrdersPage = only('confirmed')
export const PackingOrdersPage = only('preparing')
export const PackedOrdersPage = only('ready_for_pickup')
export const OnTheWayOrdersPage = only('picked_up')
export const DeliveredOrdersPage = only('delivered')
