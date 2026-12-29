import { useCallback, useState, type ReactNode } from 'react'
import { MapPin, Package, Printer, User, X } from 'lucide-react'
import { groceryOrderSchema, type GroceryOrderDto, type GroceryState } from '@shared/contracts/grocery'
import { businessSetupSchema } from '@shared/contracts/business'
import { printTable } from '../../../admin/exports'
import { plainButton, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { isCancelled, mapUrl, methodLabel, PaymentStatus, StatusPill, statusLabel } from './desk'
import { ActionError, api, button, control, dateTime, rupees, useAction } from './parts'

type Order = GroceryOrderDto

export const changeOrder = (id: string, body: { to: GroceryState; reason?: string; otp?: string }) =>
  api(`/orders/${id}/status`, groceryOrderSchema, { method: 'POST', body })

/** The last thing that happened. For a cancelled order that is the cancelling, with its reason. */
export const lastEvent = (order: Order) => order.events.at(-1)
const addressText = ({ line, landmark, city, pincode }: Order['address']) => [line, landmark, city, pincode].filter(Boolean).join(', ')

const billLines = ({ bill }: Order): [label: string, paise: number][] => [
  ['Subtotal', bill.itemsPaise],
  ['Tax (GST)', bill.gstPaise],
  ['Delivery Charge', bill.deliveryPaise],
  ['Platform Fee', bill.platformFeePaise],
  ['GST on Platform Fee', bill.platformFeeGstPaise],
  ['Coupon Discount', -(bill.discountPaise ?? 0)],
  ['Round Off', bill.roundOffPaise],
]

/** Opens the print window with the order. The company of Global > Settings > Business Setup is at the top, once it is filled in. */
export async function printOrder(order: Order) {
  const company = await adminSession.request('/business-setup', businessSetupSchema)
  const lines = order.lines.map((line) => [`${line.name} (${line.packLabel})`, String(line.quantity), rupees(line.pricePaise), rupees(line.quantity * line.pricePaise)])
  const text = (label: string, value: string) => [label, '', '', value]
  printTable(
    `${company.companyName ? `${company.companyName} · ` : ''}Order ${order.number}`,
    ['Item', 'Quantity', 'Price', 'Amount'],
    [
      ...lines,
      ...billLines(order).map(([label, paise]) => text(label, rupees(paise))),
      text('Total Amount', rupees(order.bill.totalPaise)),
      text('Order Date', dateTime(order.createdAt)),
      text('Status', statusLabel(order.status)),
      text('Payment', methodLabel(order.paymentMethod)),
      text('Seller', `${order.store.name}, ${order.store.phone}`),
      text('Customer', `${order.customer.name}, ${order.customer.phone}`),
      text('Delivery Address', addressText(order.address)),
      ...(company.companyName ? [text('Contact', [company.phone, company.email, company.address, company.state, company.pincode].filter(Boolean).join(', '))] : []),
    ]
  )
}

const Block = ({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) => (
  <section className="border-t border-slate-200 pt-4">
    <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-700">
      {icon} {title}
    </h3>
    {children}
  </section>
)
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{label}</p>
    <div className="mt-1 font-medium text-slate-900">{children}</div>
  </div>
)

const names: Partial<Record<GroceryState, string>> = {
  confirmed: 'Accept',
  preparing: 'Start picking',
  ready_for_pickup: 'Packed',
  picked_up: 'Out for delivery',
  delivered: 'Delivered',
  cancelled_by_restaurant: 'Seller cancelled',
  cancelled_by_admin: 'Cancel order',
}

/** Everything about one order, and the changes an admin may make. */
export function OrderDetail({ order, onClose, onChanged }: { order: Order; onClose: () => void; onChanged: (order: Order) => unknown }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const [otp, setOtp] = useState('')
  const end = lastEvent(order)
  const change = (to: GroceryState) =>
    run(async () => {
      await onChanged(await changeOrder(order.id, { to, ...(isCancelled(to) ? { reason } : {}), ...(to === 'delivered' ? { otp } : {}) }))
    })
  const blocked = (to: GroceryState) => (isCancelled(to) && reason.trim().length < 3) || (to === 'delivered' && !/^\d{4}$/.test(otp))

  return (
    <Window wide title="Order Details" note="View complete information about this order" onClose={onClose}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Fact label="Order ID">{order.number}</Fact>
        <Fact label="Order Status">
          <StatusPill status={order.status} />
        </Fact>
        <Fact label="Order Date">{dateTime(order.createdAt)}</Fact>
        <Fact label="Payment">
          {methodLabel(order.paymentMethod)} · <PaymentStatus status={order.paymentStatus} />
        </Fact>
        {order.status === 'delivered' && end && <Fact label="Delivered At">{dateTime(end.at)}</Fact>}
        {order.note && <Fact label="Note">{order.note}</Fact>}
      </div>

      <Block title="Customer Information" icon={<User className="size-4" />}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Fact label="Customer Name">{order.customer.name}</Fact>
          <Fact label="Phone">{order.customer.phone}</Fact>
        </div>
      </Block>
      <Block title="Seller Information">
        <div className="grid gap-4 sm:grid-cols-2">
          <Fact label="Seller Name">{order.store.name}</Fact>
          <Fact label="Phone">{order.store.phone}</Fact>
        </div>
      </Block>

      <Block title={`Order Items (${order.lines.length})`} icon={<Package className="size-4" />}>
        <ul className="space-y-2">
          {order.lines.map((line) => (
            <li key={line.packId} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
              <span className="rounded bg-white px-2 py-0.5 font-bold text-slate-900">{line.quantity}x</span>
              <span className="flex-1 text-slate-800">
                {line.name} <span className="text-xs text-slate-500">{line.packLabel}</span>
              </span>
              <span className="font-semibold text-slate-900">{rupees(line.quantity * line.pricePaise)}</span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Delivery Address" icon={<MapPin className="size-4" />}>
        <p className="text-slate-700">{addressText(order.address)}</p>
        <p className="mt-1 text-xs text-slate-500">
          {order.address.label && `${order.address.label} · `}
          {order.distanceKm} km from the seller ·{' '}
          <a href={mapUrl(order.address.location)} target="_blank" rel="noreferrer" className="font-medium text-blue-600">
            View on map
          </a>
        </p>
      </Block>

      {isCancelled(order.status) && (
        <Block title="Cancellation" icon={<X className="size-4" />}>
          <p className="text-slate-700">
            {statusLabel(order.status)}
            {end && `, ${dateTime(end.at)}`}
          </p>
          <p className="text-slate-500">{end?.reason || 'No reason given'}</p>
        </Block>
      )}

      <Block title="Pricing Breakdown">
        <dl className="space-y-1">
          {billLines(order).map(([label, paise]) => (
            <div key={label} className="flex justify-between text-slate-600">
              <dt>{label}</dt>
              <dd>{label === 'Delivery Charge' && !paise ? 'Free delivery' : rupees(paise)}</dd>
            </div>
          ))}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
            <dt>Total Amount</dt>
            <dd>{rupees(order.bill.totalPaise)}</dd>
          </div>
        </dl>
      </Block>

      <Block title="History">
        <ol className="space-y-1 border-l-2 border-slate-200 pl-4 text-slate-700">
          {order.events.map((event) => (
            <li key={event.at + event.status}>
              {statusLabel(event.status)} <span className="text-xs text-slate-500">{dateTime(event.at)}</span>
            </li>
          ))}
        </ol>
      </Block>

      {order.next.length > 0 && (
        <Block title="Change the order">
          <div className="space-y-3">
            {order.next.includes('delivered') && (
              <input
                aria-label="Customer's code"
                placeholder="Customer's 4-digit code, to mark it delivered"
                inputMode="numeric"
                maxLength={4}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className={`${control} w-full`}
              />
            )}
            {order.next.some(isCancelled) && (
              <input
                aria-label="Reason for cancelling"
                placeholder="Reason, when cancelling"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={`${control} w-full`}
              />
            )}
            <div className="flex flex-wrap gap-2">
              {order.next.map((to) => (
                <button key={to} type="button" disabled={busy || blocked(to)} className={isCancelled(to) ? plainButton : button} onClick={() => void change(to)}>
                  {names[to] ?? statusLabel(to)}
                </button>
              ))}
            </div>
          </div>
        </Block>
      )}
      <ActionError error={error} />
      <button type="button" disabled={busy} className={plainButton} onClick={() => void run(() => printOrder(order))}>
        <Printer className="size-4" /> Print Order
      </button>
    </Window>
  )
}

/** The same window for a page that only knows the order's id. */
export function OrderById({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => unknown }) {
  const fetchOrder = useCallback(() => api(`/orders/${id}`, groceryOrderSchema), [id])
  const state = useLoad(fetchOrder)
  if (state.data) {
    return (
      <OrderDetail
        order={state.data}
        onClose={onClose}
        onChanged={(order) => {
          state.setData(order)
          return onChanged?.()
        }}
      />
    )
  }
  return (
    <Window title="Order Details" onClose={onClose}>
      <LoadState {...state}>{() => null}</LoadState>
    </Window>
  )
}
