import { useCallback, useEffect, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Eye, FileText, Filter, Printer, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { foodStates, ownedRestaurantSchema, type FoodState } from '@shared/contracts/food'
import { orderDeskSchema, paymentStatuses, type DeskOrder, type OrderGroup } from '@shared/contracts/food/order-desk'
import { downloadCsv, printTable } from '../../../admin/exports'
import { box, Cell, ExportButton, IconButton, PillTabs, plainButton, rowButton, SearchBox, TableCard, Toolbar, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { BulkPill, cancelReason, lineName, moveOrder, OrderWindow, printOrder } from './OrderWindow'
import { ActionError, api, Badge, dateTime, Field, rupees, toPaise, useAction, words } from './parts'

const PAGE = 20
const REFRESH_MS = 15_000
const EXPORT_PAGE = 200
const EXPORT_MAX = 5_000

type Filters = { status: string; paymentStatus: string; minAmount: string; maxAmount: string; from: string; to: string; restaurantId: string }
const noFilters: Filters = { status: '', paymentStatus: '', minAmount: '', maxAmount: '', from: '', to: '', restaurantId: '' }

function toQuery(group: OrderGroup, search: string, filters: Filters) {
  const { minAmount, maxAmount, ...same } = filters
  const all = {
    group,
    search,
    ...same,
    minPaise: minAmount && String(toPaise(minAmount)),
    maxPaise: maxAmount && String(toPaise(maxAmount)),
  }
  return new URLSearchParams(Object.entries(all).filter(([, value]) => value)).toString()
}
const fetchOrders = (query: string, page: number, limit: number) =>
  api(`/order-desk?${query}&page=${page}&limit=${limit}`, orderDeskSchema)

/* ---------- Export ---------- */

const exportColumns = ['Order ID', 'Order Date', 'Customer', 'Phone', 'Restaurant', 'Food Items', 'Total Amount (Rs)', 'Payment Type', 'Payment Status', 'Order Status', 'Delivery Partner']
const exportRow = (order: DeskOrder) => [
  order.number,
  dateTime(order.createdAt),
  order.customer.name,
  order.customer.phone ?? '',
  order.restaurant.name,
  order.lines.map((line) => `${line.quantity} x ${lineName(line)}`).join('; '),
  order.bill.totalPaise / 100,
  words(order.paymentMethod),
  words(order.paymentStatus),
  words(order.status),
  order.driver?.name ?? (order.isTakeaway ? 'Takeaway' : ''),
]

/** Everything the filters find, not only the page on the screen. */
async function fetchForExport(query: string) {
  const orders: DeskOrder[] = []
  for (let page = 1; ; page++) {
    const next = await fetchOrders(query, page, EXPORT_PAGE)
    orders.push(...next.orders)
    if (next.orders.length < EXPORT_PAGE || orders.length >= next.total) return { orders, isCut: false }
    if (orders.length >= EXPORT_MAX) return { orders, isCut: true }
  }
}

/* ---------- Filters ---------- */

const restaurantsSchema = z.array(ownedRestaurantSchema)
const fetchRestaurants = () => api('/restaurants?status=approved', restaurantsSchema)

function FilterWindow({ value, onApply, onClose }: { value: Filters; onApply: (filters: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value)
  const restaurants = useLoad(fetchRestaurants)
  const field = (key: keyof Filters) => ({
    value: draft[key],
    onChange: (e: { target: { value: string } }) => setDraft((now) => ({ ...now, [key]: e.target.value })),
    className: box,
  })
  const isWrong =
    (draft.from && draft.to && draft.from > draft.to) ||
    (draft.minAmount && draft.maxAmount && Number(draft.minAmount) > Number(draft.maxAmount))

  return (
    <Window title="Filter Orders" onClose={onClose} onSubmit={() => onApply(draft)} submit="Apply Filters" isBlocked={!!isWrong}>
      <Field label="Order Status">
        <select {...field('status')}>
          <option value="">All</option>
          {foodStates.map((state) => (
            <option key={state} value={state}>
              {words(state)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Payment Status">
        <select {...field('paymentStatus')}>
          <option value="">All</option>
          {paymentStatuses.map((status) => (
            <option key={status} value={status}>
              {words(status)}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Min Amount (₹)">
          <input type="number" min={0} step="0.01" placeholder="0" {...field('minAmount')} />
        </Field>
        <Field label="Max Amount (₹)">
          <input type="number" min={0} step="0.01" placeholder="10000" {...field('maxAmount')} />
        </Field>
        <Field label="From Date">
          <input type="date" {...field('from')} />
        </Field>
        <Field label="To Date">
          <input type="date" {...field('to')} />
        </Field>
      </div>
      <Field label="Restaurant" note={restaurants.error}>
        <select {...field('restaurantId')}>
          <option value="">All Restaurants</option>
          {restaurants.data?.map(({ id, name, area, city }) => (
            <option key={id} value={id}>
              {name}, {area || city}
            </option>
          ))}
        </select>
      </Field>
      {isWrong && <p className="text-rose-700">The second value must be at least the first.</p>}
      <button type="button" className={plainButton} onClick={() => onApply(noFilters)}>
        Reset
      </button>
    </Window>
  )
}

/* ---------- The list ---------- */

const tabs: { value: OrderGroup; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'live', label: 'Not finished' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
]

const columns = [
  'SI', 'Order ID', 'Order Date', 'Customer Information', 'Restaurant', { label: 'Food Items', className: 'min-w-52' },
  { label: 'Total Amount', className: 'text-right' }, 'Payment Type', 'Payment Status', 'Order Status', 'Delivery Partner', 'Actions',
]

/** The table of orders with its search, filters, pages and export. The server does the searching. */
export function OrderDesk({ group, note, hasTabs = false }: { group: OrderGroup; note?: string; hasTabs?: boolean }) {
  // The dashboard links here with ?show=cancelled or ?status=preparing.
  const [params] = useSearchParams()
  const [tab, setTab] = useState<OrderGroup>(() => tabs.find((one) => one.value === params.get('show'))?.value ?? group)
  const [filters, setFilters] = useState<Filters>(() => {
    const status = foodStates.find((state) => state === params.get('status')) ?? ''
    return { ...noFilters, status: hasTabs ? status : '' }
  })
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [isFiltering, setIsFiltering] = useState(false)
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()

  const query = toQuery(hasTabs ? tab : group, search, filters)
  const wanted = `${query}&page=${page}`
  const fetchPage = useCallback(async () => ({ ...(await fetchOrders(query, page, PAGE)), of: wanted }), [query, page, wanted])
  const state = useLoad(fetchPage)
  const { reload } = state

  useEffect(() => {
    if (typed.trim() === search) return
    const timer = window.setTimeout(() => {
      setSearch(typed.trim())
      setPage(1)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [typed, search])
  useEffect(() => {
    // A tab nobody is looking at does not ask the server.
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload()
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  const move = (order: DeskOrder, to: FoodState, reason?: string) =>
    run(async () => {
      await moveOrder(order.id, to, reason)
      await reload()
    })
  const reject = (order: DeskOrder) => {
    const reason = window.prompt(`Reason for rejecting order ${order.number}. The customer can read it:`)?.trim()
    if (reason) void move(order, 'cancelled_by_admin', reason)
  }
  const exportAs = (kind: 'csv' | 'print') =>
    run(async () => {
      const { orders, isCut } = await fetchForExport(query)
      if (kind === 'csv') downloadCsv(`food-orders-${new Date().toLocaleDateString('en-CA')}`, exportColumns, orders.map(exportRow))
      else printTable('Orders', exportColumns, orders.map((order) => exportRow(order).map(String)))
      if (isCut) throw new Error(`Only the newest ${orders.length.toLocaleString('en-IN')} orders were exported. Use the filters to get the others.`)
    })
  const filterCount = Object.values(filters).filter(Boolean).length

  return (
    <LoadState {...state}>
      {({ orders, total, of }) => {
        const open = orders.find((order) => order.id === openId)
        const last = Math.max(1, Math.ceil(total / PAGE))
        const start = (page - 1) * PAGE
        return (
          <div className="space-y-6">
            <Toolbar note={[`${total.toLocaleString('en-IN')} ${total === 1 ? 'order' : 'orders'}.`, note].filter(Boolean).join(' ')}>
              {hasTabs && (
                <PillTabs
                  value={tab}
                  tabs={tabs}
                  onChange={(value) => {
                    setTab(value)
                    setPage(1)
                  }}
                />
              )}
              <SearchBox label="Search your order..." value={typed} onChange={setTyped} />
              <ExportButton disabled={busy || !total} onClick={() => void exportAs('csv')} />
              <button type="button" title="Print, or save as PDF" disabled={busy || !total} onClick={() => void exportAs('print')} className={plainButton}>
                <FileText className="size-4" /> PDF
              </button>
              <button type="button" onClick={() => setIsFiltering(true)} className={plainButton}>
                <Filter className="size-4" /> Filters{filterCount > 0 && ` (${filterCount})`}
              </button>
            </Toolbar>
            <ActionError error={error} />

            {/* Paler while the shown rows are not yet those of the chosen page and filters. */}
            <div className={of === wanted ? '' : 'opacity-60'}>
              <TableCard
                columns={columns}
                isEmpty={!orders.length}
                empty="No Data Found"
                emptyNote="There are no orders matching your criteria"
                footer={
                  (total > PAGE || page > 1) && (
                    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
                      <span>
                        Showing {orders.length ? start + 1 : 0} to {start + orders.length} of {total.toLocaleString('en-IN')} orders
                      </span>
                      <div className="flex items-center gap-2">
                        <IconButton icon={ChevronLeft} label="Previous page" tone="grey" disabled={page === 1} onClick={() => setPage(page - 1)} />
                        <span className="font-medium text-slate-700">
                          {page} / {Math.max(last, page)}
                        </span>
                        <IconButton icon={ChevronRight} label="Next page" tone="grey" disabled={page >= last} onClick={() => setPage(page + 1)} />
                      </div>
                    </div>
                  )
                }
              >
                {orders.map((order, index) => (
                  <tr key={order.id} className="align-top hover:bg-slate-50/80">
                    <Cell>{start + index + 1}</Cell>
                    <Cell className="space-y-1 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{order.number}</p>
                      <BulkPill bulk={order.bulk} />
                    </Cell>
                    <Cell className="whitespace-nowrap">{dateTime(order.createdAt)}</Cell>
                    <Cell>
                      <p className="font-medium">{order.customer.name}</p>
                      <p className="text-xs text-slate-500">{order.customer.phone}</p>
                    </Cell>
                    <Cell>{order.restaurant.name}</Cell>
                    <Cell>
                      <ul className="space-y-1">
                        {order.lines.map((line, at) => (
                          <li key={at} className="flex items-center gap-2">
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-900">{line.quantity}x</span>
                            <span className="flex-1">{lineName(line)}</span>
                            <span className="text-xs text-slate-500">{rupees(line.pricePaise)}</span>
                          </li>
                        ))}
                      </ul>
                    </Cell>
                    <Cell className="text-right font-medium whitespace-nowrap text-slate-900">{rupees(order.bill.totalPaise)}</Cell>
                    <Cell className="whitespace-nowrap">{order.paymentMethod !== 'cash' ? words(order.paymentMethod) : order.isTakeaway ? 'Cash at Restaurant' : 'Cash on Delivery'}</Cell>
                    <Cell>
                      <Badge value={order.paymentStatus} />
                    </Cell>
                    <Cell>
                      <Badge value={order.status} />
                      {cancelReason(order) && <p className="mt-1 max-w-52 text-xs text-rose-600">Reason: {cancelReason(order)}</p>}
                    </Cell>
                    <Cell>
                      <p className="font-medium">{order.driver?.name ?? (order.isTakeaway ? 'Takeaway' : 'Not assigned')}</p>
                      <p className="text-xs text-slate-500">{order.driver?.phone}</p>
                    </Cell>
                    <Cell>
                      <div className="flex items-center gap-1">
                        {order.status === 'created' && (
                          <>
                            <button type="button" disabled={busy} className={`${rowButton} inline-flex items-center gap-1 bg-emerald-600`} onClick={() => void move(order, 'confirmed')}>
                              <Check className="size-3.5" /> Accept
                            </button>
                            <button type="button" disabled={busy} className={`${rowButton} inline-flex items-center gap-1 bg-rose-600`} onClick={() => reject(order)}>
                              <X className="size-3.5" /> Reject
                            </button>
                          </>
                        )}
                        <IconButton icon={Eye} label="View Details" onClick={() => setOpenId(order.id)} />
                        <IconButton icon={Printer} label="Print Order" tone="grey" onClick={() => printOrder(order)} />
                      </div>
                    </Cell>
                  </tr>
                ))}
              </TableCard>
            </div>

            {isFiltering && (
              <FilterWindow
                value={filters}
                onClose={() => setIsFiltering(false)}
                onApply={(next) => {
                  setFilters(next)
                  setPage(1)
                  setIsFiltering(false)
                }}
              />
            )}
            {open && <OrderWindow key={open.id} order={open} onClose={() => setOpenId(undefined)} onChanged={reload} />}
          </div>
        )
      }}
    </LoadState>
  )
}
