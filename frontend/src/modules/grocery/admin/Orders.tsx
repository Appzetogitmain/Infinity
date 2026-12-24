import { useRef, useState } from 'react'
import { BellRing, Filter } from 'lucide-react'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import { orderPageSchema, paymentStatuses, type DeskList } from '@shared/contracts/grocery/admin-desk'
import { control, Field, plainButton, rowButton, Window } from '../../../admin/look'
import { isCancelled, methodLabel, paymentLabel, PaymentStatus, queryOf, statusLabel, StatusPill, StoreSelect, useEvery } from './desk'
import { changeOrder, lastEvent, OrderById } from './OrderDetail'
import { base, OrderTable, type OrderColumn, type RunChange } from './OrderTable'
import { api, rupees, smallButton, toPaise, Two } from './parts'

export { DashboardPage } from './Dashboard'
export { LiveOrdersPage } from './LiveOperations'

type Order = GroceryOrderDto

const columns: OrderColumn[] = [
  base.number,
  base.date,
  {
    label: 'Customer Information',
    show: (o) => <Two top={o.customer.name} bottom={o.customer.phone} />,
    text: (o) => `${o.customer.name} ${o.customer.phone}`,
  },
  base.store,
  {
    label: 'Items',
    show: (o) => (
      <ul className="min-w-50 space-y-1.5">
        {o.lines.map((line) => (
          <li key={line.packId} className="flex items-center gap-2">
            <span className="rounded bg-slate-100 px-2 py-0.5 font-bold text-slate-900">{line.quantity}x</span>
            <span className="flex-1 text-slate-800">
              {line.name} <span className="text-xs text-slate-500">{line.packLabel}</span>
            </span>
            <span className="text-xs text-slate-500">{rupees(line.pricePaise)}</span>
          </li>
        ))}
      </ul>
    ),
    text: (o) => o.lines.map((line) => `${line.quantity}x ${line.name} (${line.packLabel})`).join(', '),
  },
  { label: 'Total Amount', show: (o) => <span className="font-medium text-slate-900">{rupees(o.bill.totalPaise)}</span>, text: (o) => o.bill.totalPaise / 100 },
  {
    label: 'Payment Type',
    show: (o) => <span className="font-medium whitespace-nowrap text-amber-600">{methodLabel(o.paymentMethod)}</span>,
    text: (o) => methodLabel(o.paymentMethod),
  },
  { label: 'Payment Status', show: (o) => <PaymentStatus status={o.paymentStatus} />, text: (o) => paymentLabel(o.paymentStatus) },
  {
    label: 'Order Status',
    show: (o) => (
      <div className="space-y-1">
        <StatusPill status={o.status} />
        {isCancelled(o.status) && <p className="max-w-52 text-xs text-rose-600">Reason: {lastEvent(o)?.reason || 'No reason given'}</p>}
      </div>
    ),
    text: (o) => (isCancelled(o.status) ? `${statusLabel(o.status)}: ${lastEvent(o)?.reason || 'No reason given'}` : statusLabel(o.status)),
  },
]

/** Accept and Reject, for an order the seller has not answered yet. */
function answerButtons(order: Order, run: RunChange, busy: boolean) {
  if (order.status !== 'created') return null
  const reject = () => {
    const reason = window.prompt(`Enter rejection reason for order ${order.number}:`, 'Order rejected by admin')?.trim()
    if (reason) run(() => changeOrder(order.id, { to: 'cancelled_by_admin', reason: reason.slice(0, 300) }))
  }
  return (
    <>
      <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={() => run(() => changeOrder(order.id, { to: 'confirmed' }))}>
        Accept
      </button>
      <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={reject}>
        Reject
      </button>
    </>
  )
}

/* ---------- Filters ---------- */

const noFilters = { paymentStatus: '', min: '', max: '', from: '', to: '', storeId: '' }
type OrderFilters = typeof noFilters

function FilterWindow({ filters, onApply, onClose }: { filters: OrderFilters; onApply: (filters: OrderFilters) => void; onClose: () => void }) {
  const [form, setForm] = useState(filters)
  const set = (part: Partial<OrderFilters>) => setForm((now) => ({ ...now, ...part }))
  const isWrong = (form.from && form.to && form.to < form.from) || (form.min && form.max && Number(form.max) < Number(form.min))
  const rupeesBox = (label: string, name: 'min' | 'max') => (
    <Field label={label}>
      <input type="number" min={0} max={10_000_000} step={0.01} value={form[name]} onChange={(e) => set({ [name]: e.target.value })} className={control} />
    </Field>
  )
  const dateBox = (label: string, name: 'from' | 'to') => (
    <Field label={label}>
      <input type="date" max="9999-12-31" value={form[name]} onChange={(e) => set({ [name]: e.target.value })} className={control} />
    </Field>
  )
  return (
    <Window title="Filter Orders" submit="Apply Filters" isBlocked={Boolean(isWrong)} onClose={onClose} onSubmit={() => onApply(form)}>
      <Field label="Payment Status">
        <select value={form.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value })} className={control}>
          <option value="">All</option>
          {paymentStatuses.map((status) => (
            <option key={status} value={status}>
              {paymentLabel(status)}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {rupeesBox('Min Amount (₹)', 'min')}
        {rupeesBox('Max Amount (₹)', 'max')}
        {dateBox('From Date', 'from')}
        {dateBox('To Date', 'to')}
      </div>
      <StoreSelect value={form.storeId} onChange={(storeId) => set({ storeId })} />
      {isWrong && <p className="text-rose-700">The end is before the start.</p>}
      <button type="button" className={plainButton} onClick={() => onApply(noFilters)}>
        Reset
      </button>
    </Window>
  )
}

const inPaise = (value: string) => (value ? toPaise(value) : undefined)

/** One of the order or payment lists. */
export function OrdersPage({ list, note, file }: { list: DeskList; note?: string; file?: string }) {
  const [filters, setFilters] = useState(noFilters)
  const [isOpen, setIsOpen] = useState(false)
  const { min, max, ...rest } = filters
  const count = Object.values(filters).filter(Boolean).length
  return (
    <>
      <OrderTable
        list={list}
        filters={queryOf({ ...rest, minPaise: inPaise(min), maxPaise: inPaise(max) })}
        columns={columns}
        file={`grocery-${file ?? `orders-${list.replaceAll('_', '-')}`}`}
        note={note}
        actions={answerButtons}
        tools={
          <button type="button" className={plainButton} onClick={() => setIsOpen(true)}>
            <Filter className="size-4" /> Filter{count > 0 && ` (${count})`}
          </button>
        }
      />
      {isOpen && (
        <FilterWindow
          filters={filters}
          onClose={() => setIsOpen(false)}
          onApply={(next) => {
            setFilters(next)
            setIsOpen(false)
          }}
        />
      )}
    </>
  )
}

/* ---------- New orders ---------- */

/** Two short tones. A browser stays silent until the page was clicked once. */
function ring() {
  const sound = new AudioContext()
  for (const start of [0, 0.3]) {
    const tone = sound.createOscillator()
    tone.frequency.value = 880
    tone.connect(sound.destination)
    tone.start(sound.currentTime + start)
    tone.stop(sound.currentTime + start + 0.2)
  }
  setTimeout(() => void sound.close(), 1000)
}

const LOOK_EVERY_MS = 10_000

/** All orders. A new one rings, and the list is loaded again. */
export function AllOrdersPage() {
  const newest = useRef<string | undefined>(undefined)
  const [arrived, setArrived] = useState<Order>()
  const [open, setOpen] = useState<string>()
  const [version, setVersion] = useState(0)
  const look = async () => {
    const { orders } = await api('/lists/orders?list=all&limit=1', orderPageSchema)
    const id = orders[0]?.id ?? ''
    if (newest.current !== undefined && id && id !== newest.current) {
      setArrived(orders[0])
      ring()
    }
    newest.current = id
  }
  // A failed look is not shown: the next one comes in ten seconds.
  useEvery(LOOK_EVERY_MS, () => void look().catch(() => {}))
  return (
    <>
      {arrived && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-6 py-4 text-sm text-emerald-900">
          <BellRing className="size-5" />
          <span className="font-semibold">New order received</span>
          <span className="flex-1">
            {arrived.store.name} · {arrived.number}
          </span>
          <button type="button" className={smallButton} onClick={() => setOpen(arrived.id)}>
            View
          </button>
          <button
            type="button"
            className={smallButton}
            onClick={() => {
              setArrived(undefined)
              setVersion((now) => now + 1)
            }}
          >
            Show in the list
          </button>
        </div>
      )}
      <OrdersPage key={version} list="all" />
      {open && (
        <OrderById
          id={open}
          onClose={() => {
            setOpen(undefined)
            setArrived(undefined)
            setVersion((now) => now + 1)
          }}
        />
      )}
    </>
  )
}

const only = (list: DeskList) => () => <OrdersPage list={list} />
export const PendingOrdersPage = only('created')
export const AcceptedOrdersPage = only('confirmed')
export const PackingOrdersPage = only('preparing')
export const PackedOrdersPage = only('ready_for_pickup')
export const OnTheWayOrdersPage = only('picked_up')
export const DeliveredOrdersPage = only('delivered')
