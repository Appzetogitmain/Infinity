import { useState, type ReactNode } from 'react'
import { Printer } from 'lucide-react'
import { foodOrderSchema, type FoodOrderDto, type FoodState } from '@shared/contracts/food'
import type { DeskOrder } from '@shared/contracts/food/order-desk'
import { printTable } from '../../../admin/exports'
import { box, card, Pill, plainButton, rowButton, Window } from '../../../admin/look'
import { ActionError, api, Badge, dateTime, rupees, useAction, words } from './parts'

export const isCancel = (state: string) => state.startsWith('cancelled')

/** What a button that moves an order says. */
export const actionLabels: Partial<Record<FoodState, string>> = {
  confirmed: 'Accept',
  preparing: 'Start preparing',
  ready_for_pickup: 'Ready for pickup',
  delivered: 'Handed over to the customer',
  cancelled_by_restaurant: 'Cancel for the restaurant',
  cancelled_by_admin: 'Cancel order',
}

export const moveOrder = (id: string, to: FoodState, reason?: string) =>
  api(`/orders/${id}/status`, foodOrderSchema, { method: 'POST', body: { to, ...(reason ? { reason } : {}) } })

/** Why it was cancelled, in the words of who did it. */
export const cancelReason = (order: FoodOrderDto) =>
  isCancel(order.status) ? (order.events.findLast((event) => event.status === order.status)?.reason ?? '') : ''

type Line = FoodOrderDto['lines'][number]
export const lineName = (line: Line) => `${line.name}${line.variantName && ` (${line.variantName})`}`
const addonsOf = (line: Line) => line.addons.map((addon) => `${addon.quantity} × ${addon.name}`).join(', ')
const linePaise = (line: Line) =>
  line.quantity * (line.pricePaise + line.addons.reduce((sum, addon) => sum + addon.pricePaise * addon.quantity, 0))

const billLines = ({ bill }: FoodOrderDto): [label: string, paise: number][] =>
  (
    [
      ['Subtotal', bill.itemsPaise],
      ['Discount', -bill.discountPaise],
      ['Packaging', bill.packagingPaise],
      ['Delivery Charge', bill.deliveryPaise],
      ['Platform Fee', bill.platformFeePaise],
      ['Tax (GST)', bill.gstPaise],
      ['GST on Platform Fee', bill.platformFeeGstPaise],
      ['Tip', bill.tipPaise],
      ['Round Off', bill.roundOffPaise],
    ] as [string, number][]
  ).filter(([label, paise]) => paise || label === 'Subtotal' || label === 'Delivery Charge')

const addressOf = ({ address }: FoodOrderDto) =>
  [address.line, address.landmark, address.city, address.pincode].filter(Boolean).join(', ')

export const printOrder = (order: FoodOrderDto) =>
  printTable(
    `Order ${order.number}`,
    ['Item', 'Quantity', 'Amount'],
    [
      ['Order Date', '', dateTime(order.createdAt)],
      ['Restaurant', '', order.restaurant.name],
      ['Customer', '', [order.customer.name, order.customer.phone].filter(Boolean).join(', ')],
      [order.isTakeaway ? 'Takeaway, collected at' : 'Delivery Address', '', addressOf(order)],
      ...order.lines.map((line) => [[lineName(line), addonsOf(line)].filter(Boolean).join(' + '), String(line.quantity), rupees(linePaise(line))]),
      ...billLines(order).map(([label, paise]) => [label, '', rupees(paise)]),
      ['Total Amount', '', rupees(order.bill.totalPaise)],
      ['Payment', '', `${words(order.paymentMethod)}, ${words(order.paymentStatus).toLowerCase()}`],
    ]
  )

export const TakeawayPill = ({ order }: { order: FoodOrderDto }) => order.isTakeaway && <Pill tone="violet">Takeaway</Pill>

/** Marks a bulk order, and what it waits for. */
export const BulkPill = ({ bulk }: { bulk: DeskOrder['bulk'] }) =>
  bulk && (
    <Pill tone={bulk.waitsFor === 'driver' ? 'red' : bulk.waitsFor === 'restaurant' ? 'amber' : 'violet'}>
      Bulk{bulk.waitsFor === 'driver' ? ' · no rider' : bulk.waitsFor === 'restaurant' ? ' · waiting' : ''}
    </Pill>
  )

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={`${card} space-y-1 p-4 text-slate-700`}>
    <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">{title}</h3>
    {children}
  </section>
)
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-6">
    <span className="text-slate-500">{label}</span>
    <span className="text-right font-medium text-slate-900">{children}</span>
  </div>
)

export function OrderWindow({ order, onClose, onChanged }: { order: DeskOrder; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const { restaurant, customer, driver, bulk } = order
  const why = cancelReason(order)
  const change = (to: FoodState) =>
    run(async () => {
      await moveOrder(order.id, to, isCancel(to) ? reason.trim() : undefined)
      await onChanged()
    })

  return (
    <Window title={`Order ${order.number}`} note={`Placed on ${dateTime(order.createdAt)}`} onClose={onClose} wide>
      <div className="flex flex-wrap items-center gap-2">
        <Badge value={order.status} />
        <TakeawayPill order={order} />
        <BulkPill bulk={bulk} />
        <button type="button" onClick={() => printOrder(order)} className={`${plainButton} ml-auto h-9`}>
          <Printer className="size-4" /> Print
        </button>
      </div>
      {why && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700">Reason: {why}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <Part title="Customer Information">
          <Row label="Customer Name">{customer.name}</Row>
          <Row label="Phone">{customer.phone ?? '—'}</Row>
          <Row label="Payment">
            {words(order.paymentMethod)}, {words(order.paymentStatus).toLowerCase()}
          </Row>
        </Part>
        <Part title="Restaurant Information">
          <Row label="Restaurant Name">{restaurant.name}</Row>
          <Row label="Phone">{restaurant.phone}</Row>
          <Row label="Address">{restaurant.address}</Row>
        </Part>
        <Part title={order.isTakeaway ? 'Takeaway' : 'Delivery Address'}>
          <p className="font-medium text-slate-900">{addressOf(order)}</p>
          <p className="text-xs text-slate-500">
            {order.isTakeaway ? 'The customer collects it at the restaurant.' : `${order.distanceKm} km from the restaurant`}
          </p>
          {order.note && <p>Note: {order.note}</p>}
          {!order.sendCutlery && <p>No cutlery, please.</p>}
        </Part>
        <Part title="Delivery Partner Information">
          {driver ? (
            <>
              <Row label="Name">{driver.name}</Row>
              <Row label="Phone">{driver.phone}</Row>
              <Row label="Vehicle">{driver.vehicleNumber || 'No number'}</Row>
            </>
          ) : (
            <p>{order.isTakeaway ? 'None: this is a takeaway.' : 'Nobody has taken this order yet.'}</p>
          )}
        </Part>
        {bulk && (
          <Part title="Bulk Order">
            <Row label="Counted as bulk by">{bulk.reason === 'amount' ? 'Its amount' : 'The quantity of one dish'}</Row>
            <Row label="Time to approve">{bulk.approvalMinutes === null ? 'The usual wait' : `${bulk.approvalMinutes} minutes`}</Row>
            <Row label="Vehicles">{bulk.vehicleTypes.length ? bulk.vehicleTypes.map(words).join(', ') : 'Any'}</Row>
          </Part>
        )}
      </div>

      <Part title={`Order Items (${order.lines.length})`}>
        <ul className="divide-y divide-slate-100">
          {order.lines.map((line, index) => (
            <li key={index} className="flex justify-between gap-4 py-2">
              <div>
                <p className="font-medium text-slate-900">
                  {line.quantity} × {lineName(line)}
                </p>
                <p className="text-xs text-slate-500">{addonsOf(line)}</p>
              </div>
              <span className="font-medium">{rupees(linePaise(line))}</span>
            </li>
          ))}
        </ul>
      </Part>

      <div className="grid gap-4 md:grid-cols-2">
        <Part title="Pricing Breakdown">
          {billLines(order).map(([label, paise]) => (
            <Row key={label} label={label}>
              {rupees(paise)}
            </Row>
          ))}
          <div className="border-t border-slate-200 pt-2 text-base">
            <Row label="Total Amount">{rupees(order.bill.totalPaise)}</Row>
          </div>
          {order.restaurantPaise !== null && <Row label="Restaurant gets">{rupees(order.restaurantPaise)}</Row>}
          {order.riderPayPaise !== null && <Row label="Delivery partner gets">{rupees(order.riderPayPaise)}</Row>}
        </Part>
        <Part title="Order History">
          <ol className="space-y-2">
            {order.events.map((event) => (
              <li key={event.at + event.status}>
                <span className="font-medium text-slate-900">{words(event.status)}</span>{' '}
                <span className="text-xs text-slate-500">{dateTime(event.at)}</span>
                {event.reason && <p className="text-xs text-slate-500">{event.reason}</p>}
              </li>
            ))}
          </ol>
        </Part>
      </div>

      {order.next.length > 0 && (
        <Part title="Change Status">
          {order.next.some(isCancel) && (
            <input
              aria-label="Reason for cancelling"
              placeholder="Reason, needed when you cancel"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={box}
            />
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            {order.next.map((state) => (
              <button
                key={state}
                type="button"
                disabled={busy || (isCancel(state) && reason.trim().length < 3)}
                className={`${rowButton} ${isCancel(state) ? 'bg-rose-600' : 'bg-emerald-600'}`}
                onClick={() => void change(state)}
              >
                {actionLabels[state] ?? words(state)}
              </button>
            ))}
          </div>
        </Part>
      )}
      <ActionError error={error} />
    </Window>
  )
}
