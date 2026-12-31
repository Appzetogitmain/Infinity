import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Eye, FileText, Filter, Printer } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { laundryStates, problemNames, quantityText, services, stageNames } from '@shared/contracts/laundry'
import { adminOrderSchema, adminOrdersSchema, type AdminList, type AdminOrder, type AdminOrderCard } from '@shared/contracts/laundry/admin'
import { withQuery } from '../../../admin/board/lists'
import { downloadCsv, printTable } from '../../../admin/exports'
import { rupees, toPaise, words } from '../../../admin/kit'
import { ActionError, box, button, card, Cell, ExportButton, Field, IconButton, Pill, PillTabs, plainButton, SearchBox, TableCard, Toolbar, useAction, Window } from '../../../admin/look'
import { photoUrl } from '../../../shell/session'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { addressText, api, fetchShops, newId, paymentNames, paymentTones, payNames, stateNames, toneOf, when } from './api'

type Group = AdminList['group']
const PAGE = 20
const REFRESH_MS = 30_000
const EXPORT_PAGE = 200
const EXPORT_MAX = 5_000

type Filters = { status: string; payBy: string; minAmount: string; maxAmount: string; from: string; to: string; shopId: string }
const noFilters: Filters = { status: '', payBy: '', minAmount: '', maxAmount: '', from: '', to: '', shopId: '' }
const toQuery = (group: Group, search: string, { minAmount, maxAmount, ...same }: Filters) => ({ group, search, ...same, minPaise: minAmount && toPaise(minAmount), maxPaise: maxAmount && toPaise(maxAmount) })
const fetchOrders = (query: ReturnType<typeof toQuery>, page: number, limit: number) => api(withQuery('/orders', { ...query, page, limit }), adminOrdersSchema)

const kindOf = (order: AdminOrderCard) => `${order.kind === 'visit' ? 'Visit' : order.origin === 'counter' ? 'Counter' : 'Pickup'}${order.isExpress ? ', express' : ''}`
const statusOf = (order: AdminOrderCard) => (order.isLate ? `Late, ${stateNames[order.status].toLowerCase()}` : stateNames[order.status])
const exportColumns = ['Order ID', 'Order Date', 'Customer', 'Phone', 'Shop', 'Services', 'Kind', 'Promised', 'Total Amount (Rs)', 'Payment Type', 'Payment Status', 'Order Status', 'Rider']
const exportRow = (order: AdminOrderCard) => [
  order.number, when(order.createdAt), order.customer.name, order.customer.phone, order.shop.name, order.title, kindOf(order), when(order.dueAt), order.totalPaise / 100, payNames[order.payBy], paymentNames[order.payment], statusOf(order), order.rider?.name ?? '',
]
/** Everything the filters find, not only the page on the screen. */
async function fetchForExport(query: ReturnType<typeof toQuery>) {
  const orders: AdminOrderCard[] = []
  for (let page = 1; ; page++) {
    const { rows, total } = await fetchOrders(query, page, EXPORT_PAGE)
    orders.push(...rows)
    if (rows.length < EXPORT_PAGE || orders.length >= total) return { orders, isCut: false }
    if (orders.length >= EXPORT_MAX) return { orders, isCut: true }
  }
}

function FilterWindow({ value, onApply, onClose }: { value: Filters; onApply: (filters: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value)
  const shops = useLoad(fetchShops)
  const field = (key: keyof Filters) => ({ value: draft[key], onChange: (e: { target: { value: string } }) => setDraft((now) => ({ ...now, [key]: e.target.value })), className: box })
  const isWrong = Boolean((draft.from && draft.to && draft.from > draft.to) || (draft.minAmount && draft.maxAmount && Number(draft.minAmount) > Number(draft.maxAmount)))
  return (
    <Window title="Filter Orders" onClose={onClose} onSubmit={() => onApply(draft)} submit="Apply Filters" isBlocked={isWrong}>
      <Field label="Order Status">
        <select {...field('status')}>
          <option value="">All</option>
          {laundryStates.map((state) => <option key={state} value={state}>{stateNames[state]}</option>)}
        </select>
      </Field>
      <Field label="Payment Type">
        <select {...field('payBy')}><option value="">All</option><option value="online">Online</option><option value="cash">Cash</option></select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Min Amount (₹)"><input type="number" min={0} step="0.01" placeholder="0" {...field('minAmount')} /></Field>
        <Field label="Max Amount (₹)"><input type="number" min={0} step="0.01" placeholder="10000" {...field('maxAmount')} /></Field>
        <Field label="From Date"><input type="date" {...field('from')} /></Field>
        <Field label="To Date"><input type="date" {...field('to')} /></Field>
      </div>
      <Field label="Shop">
        <select {...field('shopId')}>
          <option value="">All Shops</option>
          {shops.data?.map(({ id, name, area, city }) => <option key={id} value={id}>{name}, {area || city}</option>)}
        </select>
      </Field>
      {isWrong && <p className="text-rose-700">The second value must be at least the first.</p>}
      <button type="button" className={plainButton} onClick={() => onApply(noFilters)}>Reset</button>
    </Window>
  )
}

const tabs: { value: Group; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'new', label: 'New' }, { value: 'open', label: 'Not finished' }, { value: 'awaiting', label: 'Awaiting approval' }, { value: 'visits', label: 'Visits' }, { value: 'counter', label: 'Counter' }, { value: 'done', label: 'Delivered' }, { value: 'cancelled', label: 'Cancelled' },
]
const columns = ['SI', 'Order ID', 'Order Date', 'Customer Information', 'Shop', { label: 'Services', className: 'min-w-44' }, 'Promised', { label: 'Total Amount', className: 'text-right' }, 'Payment Type', 'Payment Status', 'Order Status', 'Rider', 'Actions']

/** The table of orders with its search, filters, pages and export. The server does the searching, so an old order is found too. */
function OrderDesk({ group, note, hasTabs = false }: { group: Group; note?: string; hasTabs?: boolean }) {
  // The dashboard links here with ?show=awaiting or ?status=processing.
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Group>(() => (hasTabs && tabs.find((one) => one.value === params.get('show'))?.value) || group)
  const [filters, setFilters] = useState<Filters>(() => ({ ...noFilters, status: (hasTabs && laundryStates.find((state) => state === params.get('status'))) || '' }))
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [isFiltering, setIsFiltering] = useState(false)
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()
  const query = toQuery(hasTabs ? tab : group, search, filters)
  const key = JSON.stringify(query)
  const state = useLoad(useCallback(() => fetchOrders(JSON.parse(key) as typeof query, page, PAGE), [key, page]))
  const { reload } = state

  useEffect(() => {
    if (typed.trim() === search) return
    const timer = window.setTimeout(() => { setSearch(typed.trim()); setPage(1) }, 350)
    return () => window.clearTimeout(timer)
  }, [typed, search])
  useEffect(() => {
    // A tab nobody is looking at does not ask the server.
    const timer = window.setInterval(() => { if (!document.hidden) void reload() }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  const exportAs = (kind: 'csv' | 'print') =>
    run(async () => {
      const { orders, isCut } = await fetchForExport(query)
      if (kind === 'csv') downloadCsv(`laundry-orders-${new Date().toLocaleDateString('en-CA')}`, exportColumns, orders.map(exportRow))
      else printTable('Laundry Orders', exportColumns, orders.map((order) => exportRow(order).map(String)))
      if (isCut) throw new Error(`Only the newest ${orders.length.toLocaleString('en-IN')} orders were exported. Use the filters to get the others.`)
    })
  const filterCount = Object.values(filters).filter(Boolean).length

  return (
    <LoadState {...state}>
      {({ rows, total }) => {
        const last = Math.max(1, Math.ceil(total / PAGE))
        const start = (page - 1) * PAGE
        return (
          <div className="space-y-6">
            {hasTabs && <PillTabs value={tab} tabs={tabs} onChange={(value) => { setTab(value); setPage(1) }} />}
            <Toolbar note={[`${total.toLocaleString('en-IN')} ${total === 1 ? 'order' : 'orders'}.`, note].filter(Boolean).join(' ')}>
              <SearchBox label="Number, shop, name or phone" value={typed} onChange={setTyped} />
              <ExportButton disabled={busy || !total} onClick={() => void exportAs('csv')} />
              <button type="button" title="Print, or save as PDF" disabled={busy || !total} onClick={() => void exportAs('print')} className={plainButton}><FileText className="size-4" /> PDF</button>
              <button type="button" onClick={() => setIsFiltering(true)} className={plainButton}><Filter className="size-4" /> Filters{filterCount > 0 && ` (${filterCount})`}</button>
            </Toolbar>
            <ActionError error={error} />
            <div className={state.isUpdating ? 'opacity-60' : ''}>
              <TableCard
                columns={columns} isEmpty={!rows.length} empty="No Data Found" emptyNote="There are no orders matching your criteria"
                footer={(total > PAGE || page > 1) && (
                  <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
                    <span>Showing {rows.length ? start + 1 : 0} to {start + rows.length} of {total.toLocaleString('en-IN')} orders</span>
                    <div className="flex items-center gap-2">
                      <IconButton icon={ChevronLeft} label="Previous page" tone="grey" disabled={page === 1} onClick={() => setPage(page - 1)} />
                      <span className="font-medium text-slate-700">{page} / {Math.max(last, page)}</span>
                      <IconButton icon={ChevronRight} label="Next page" tone="grey" disabled={page >= last} onClick={() => setPage(page + 1)} />
                    </div>
                  </div>
                )}
              >
                {rows.map((order, index) => (
                  <tr key={order.id} className="align-top hover:bg-slate-50/80">
                    <Cell>{start + index + 1}</Cell>
                    <Cell className="whitespace-nowrap"><p className="font-medium text-slate-900">{order.number}</p><p className="text-xs text-slate-500">{kindOf(order)}</p></Cell>
                    <Cell className="whitespace-nowrap">{when(order.createdAt)}</Cell>
                    <Cell><p className="font-medium">{order.customer.name}</p><p className="text-xs text-slate-500">{order.customer.phone}</p></Cell>
                    <Cell>{order.shop.name}</Cell><Cell>{order.title}</Cell><Cell className="whitespace-nowrap">{when(order.dueAt)}</Cell>
                    <Cell className="text-right font-medium whitespace-nowrap text-slate-900">{rupees(order.totalPaise)}{order.duePaise > 0 && <p className="text-xs font-normal text-amber-700">{rupees(order.duePaise)} due</p>}</Cell>
                    <Cell>{payNames[order.payBy]}</Cell><Cell><Pill tone={paymentTones[order.payment]}>{paymentNames[order.payment]}</Pill></Cell>
                    <Cell><Pill tone={toneOf(order)}>{statusOf(order)}</Pill></Cell>
                    <Cell><p className="font-medium">{order.rider?.name ?? 'Not assigned'}</p><p className="text-xs text-slate-500">{order.rider?.phone}</p></Cell>
                    <Cell><IconButton icon={Eye} label={`View order ${order.number}`} onClick={() => setOpenId(order.id)} /></Cell>
                  </tr>
                ))}
              </TableCard>
            </div>
            {isFiltering && <FilterWindow value={filters} onClose={() => setIsFiltering(false)} onApply={(next) => { setFilters(next); setPage(1); setIsFiltering(false) }} />}
            {openId && <OrderWindow key={openId} id={openId} onClose={() => { setOpenId(undefined); void reload() }} />}
          </div>
        )
      }}
    </LoadState>
  )
}

export const AllOrdersPage = () => <OrderDesk group="all" hasTabs note="Opening an order is written to the activity log." />
/** Orders the shop has not answered. */
export const NewOrdersPage = () => <OrderDesk group="new" note="They end by themselves when the shop does not answer in time." />
export const ComingOrdersPage = () => <OrderDesk group="coming" note="Accepted, or on the way to the shop." />
export const WorkingOrdersPage = () => <OrderDesk group="working" note="In a shop: inspected, cleaned or checked." />
export const LateOrdersPage = () => <OrderDesk group="late" note="More than two hours past the start of the promised window, the oldest first." />
export const DeliveredOrdersPage = () => <OrderDesk group="done" note="Completed means that the time for complaints is over too." />
export const CancelledOrdersPage = () => <OrderDesk group="cancelled" note="Cancelled, declined, not answered, or given back without work." />

export function OrderWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const state = useLoad(useCallback(() => api(`/orders/${id}`, adminOrderSchema), [id]))
  return (
    <Window title={state.data ? `Order #${state.data.number}` : 'Order'} note={state.data ? `${state.data.shop.name} · ${state.data.title}` : ''} onClose={onClose} wide>
      <LoadState {...state}>{(order) => <Details order={order} onChanged={state.setData} />}</LoadState>
    </Window>
  )
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={`${card} space-y-1 p-4 text-slate-700`}>
    <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">{title}</h3>
    {children}
  </section>
)
const Row = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex justify-between gap-6"><span className="text-slate-500">{label}</span><span className="text-right font-medium text-slate-900">{children}</span></div>
const Photos = ({ photos, name }: { photos: string[]; name: string }) => photos.length > 0 && (
  <span className="mt-1 flex flex-wrap gap-2">{photos.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt={name} className="size-14 rounded-lg object-cover" /></a>)}</span>
)
const holders = { customer: 'Customer', rider: 'Rider', shop: 'Shop' }

const billLines = ({ bill, coveredPaise }: AdminOrder): [string, number][] => ([
  ['Service', bill.servicePaise], ['Pickup', bill.pickupPaise], ['Return', bill.returnPaise], ['Platform fee', bill.platformPaise], ['Coupon', -bill.discountPaise], ['Paid by a plan', coveredPaise],
] as [string, number][]).filter(([, paise]) => paise !== 0)
const printOrder = (order: AdminOrder) =>
  printTable(`Order ${order.number}, ${order.shop.name}, ${order.customer.name}`, ['Item', 'Quantity', 'Amount'], [
    ...order.items.map((item) => [`${item.name} (${services[item.service].name})`, quantityText(item.accepted ?? item.declared, item.unit), rupees(item.linePaise)]), ...billLines(order).map(([label, paise]) => [label, '', rupees(paise)]), ['Total', '', rupees(order.bill.totalPaise)],
  ])

function Details({ order, onChanged }: { order: AdminOrder; onChanged: (order: AdminOrder) => void }) {
  const { settled } = order
  const isDone = order.status === 'delivered' || order.status === 'completed'
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={toneOf(order)}>{stateNames[order.status]}</Pill>{order.isLate && <Pill tone="red">Late</Pill>}{order.isExpress && <Pill tone="violet">Express</Pill>}{order.rewashOf && <Pill tone="amber">Free repeat of {order.rewashOf}</Pill>}
        <span className="text-slate-500">Promised {when(order.dueAt)}{order.dueAt !== order.firstDueAt && `, first ${when(order.firstDueAt)}`}</span>
        <button type="button" onClick={() => printOrder(order)} className={`${plainButton} ml-auto h-9`}><Printer className="size-4" /> Print</button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Part title="Customer Information">
          <Row label="Customer Name">{order.customer.name}</Row><Row label="Phone">{order.customer.phone}</Row><Row label="Payment">{order.payBy === 'cash' ? 'Cash' : 'In the app'}{order.duePaise > 0 ? `, ${rupees(order.duePaise)} to pay` : ''}</Row>
        </Part>
        <Part title="Shop Information"><Row label="Shop Name">{order.shop.name}</Row><Row label="Phone">{order.shop.phone}</Row><Row label="Address">{order.shop.address}</Row></Part>
        <Part title="Addresses">
          <Row label={order.kind === 'visit' ? 'Visit at' : 'Pickup'}>{addressText(order.pickupAddress) || 'At the counter'}</Row>{order.kind !== 'visit' && <Row label="Return">{addressText(order.returnAddress) || 'At the counter'}</Row>}
          {order.note && <p>Note: {order.note}</p>}
        </Part>
        <Part title="Journeys">
          {order.tasks.length ? order.tasks.map((task) => <Row key={task.id} label={`${task.leg === 'pickup' ? 'Pickup' : 'Return'} ${task.attempt}, ${task.by === 'counter' ? 'at the counter' : (task.rider?.name ?? 'no rider')}`}>{words(task.status)}{task.failReason && `: ${task.failReason}`}</Row>) : <p>None.</p>}
        </Part>
      </div>
      <Part title={`Order Items (${order.items.length})`}>
        <ul className="divide-y divide-slate-100">
          {order.items.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-4 py-2">
              <div>
                <p className="font-medium text-slate-900">{quantityText(item.accepted ?? item.declared, item.unit)} × {item.name}{item.tag && ` · tag ${item.tag}`}</p>
                <p className="text-xs text-slate-500">{services[item.service].name} · said {quantityText(item.declared, item.unit)}{item.accepted !== null && `, found ${quantityText(item.accepted, item.unit)}`} · {item.received} in, {item.packed} packed, {item.returned} back, {item.missing} missing{item.condition && ` · ${item.condition}`}{item.refusal && ` · ${item.refusal}`}</p>
                <Photos photos={item.photos} name={item.name} />
              </div>
              <div className="space-y-1 text-right"><p className="font-medium text-slate-900">{rupees(item.linePaise)}</p><Pill tone={!item.isAccepted || item.missing ? 'red' : item.stage === 'packed' ? 'green' : 'blue'}>{item.isAccepted ? stageNames[item.stage] : 'Not accepted'}</Pill></div>
            </li>
          ))}
        </ul>
      </Part>
      <div className="grid gap-4 md:grid-cols-2">
        <Part title="Pricing Breakdown">
          {billLines(order).map(([label, paise]) => <Row key={label} label={label}>{rupees(paise)}</Row>)}
          <div className="border-t border-slate-200 pt-2 text-base"><Row label="Total Amount">{rupees(order.bill.totalPaise)}</Row></div>
          <Row label="Paid">{rupees(order.paidPaise)}</Row>{order.refundPaise > 0 && <Row label="Given back">{rupees(order.refundPaise)}</Row>}<Row label="Still to pay">{rupees(order.duePaise)}</Row>
          {isDone && <><Row label="Shop gets">{rupees(settled.shopPaise)}</Row><Row label="Captains get">{rupees(settled.ridersPaise)}</Row><Row label="Infinity keeps">{rupees(settled.platformPaise)}</Row><Row label="Commission in it">{rupees(settled.commissionPaise)}</Row></>}
        </Part>
        <Part title="Order History">
          <ol className="space-y-2">{order.events.map((event, i) => <li key={i}><span className="font-medium text-slate-900">{stateNames[event.status]}</span> <span className="text-xs text-slate-500">{when(event.at)}</span>{event.reason && <p className="text-xs text-slate-500">{event.reason}</p>}</li>)}</ol>
        </Part>
        <Part title="Bags and Handovers">
          {order.bagList.length ? order.bagList.map((bag) => <Row key={bag.code} label={`${bag.code}${bag.rack ? `, rack ${bag.rack}` : ''}`}>{bag.isMissing ? `Missing, last with ${holders[bag.holder].toLowerCase()}` : holders[bag.holder]}</Row>) : <p>No bags yet.</p>}
          {order.handovers.map((one, i) => <p key={i} className="py-0.5 text-xs text-slate-500">{when(one.at)}: {one.bagCodes.join(', ')} from {one.from} to {one.to} ({one.proof}){one.note && `, ${one.note}`}</p>)}
        </Part>
        {order.quotes.length > 0 && <Part title="Quotes">{order.quotes.map((quote) => <Row key={quote.version} label={`Version ${quote.version}, ${when(quote.createdAt)}${quote.reason ? `: ${quote.reason}` : ''}`}>{rupees(quote.oldPaise)} to {rupees(quote.totalPaise)}, {words(quote.status).toLowerCase()}{quote.answer && `: ${quote.answer}`}</Row>)}</Part>}
        {order.found.length > 0 && <Part title="Found in the Clothes">{order.found.map((one) => <div key={one.at}><Row label={when(one.at)}>{one.name}</Row><Photos photos={one.photos} name={one.name} /></div>)}</Part>}
        {order.claims.length > 0 && <Part title="Complaints">{order.claims.map((claim) => <Row key={claim.id} label={`${claim.number}, ${problemNames[claim.problem]}`}>{words(claim.status)}</Row>)}</Part>}
      </div>
      {order.bagList.some(({ holder }) => holder !== 'customer') && <Handover order={order} onChanged={onChanged} />}
    </div>
  )
}

/** For when the apps could not do it: a lost phone, a wrong number of codes, a bag that turned up. */
function Handover({ order, onChanged }: { order: AdminOrder; onChanged: (order: AdminOrder) => void }) {
  const { run, busy, error } = useAction()
  const [isOpen, setOpen] = useState(false)
  const [operation, setOperation] = useState(newId)
  const [codes, setCodes] = useState<string[]>([])
  const [to, setTo] = useState<'customer' | 'rider' | 'shop'>('shop')
  const [note, setNote] = useState('')
  if (!isOpen) return <button type="button" className={plainButton} onClick={() => setOpen(true)}>Confirm a handover by hand</button>
  const save = () =>
    run(async () => {
      onChanged(await api(`/orders/${order.id}/handover`, adminOrderSchema, { method: 'POST', body: { bagCodes: codes, note: note.trim(), operation, to } }))
      setOperation(newId())
      setCodes([])
      setNote('')
      setOpen(false)
    })
  return (
    <div className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="font-medium text-amber-900">Only after both sides have told you who has the bags. This moves them, and the order follows. It stays in the activity log with your name.</p>
      <div className="flex flex-wrap gap-3">{order.bagList.filter(({ holder }) => holder !== 'customer').map((bag) => <label key={bag.code} className="flex items-center gap-2"><input type="checkbox" checked={codes.includes(bag.code)} onChange={() => setCodes(codes.includes(bag.code) ? codes.filter((one) => one !== bag.code) : [...codes, bag.code])} />{bag.code} ({holders[bag.holder].toLowerCase()})</label>)}</div>
      <Field label="Who has them now?"><select value={to} onChange={(e) => setTo(e.target.value as 'shop')} className={box}><option value="shop">The shop</option><option value="rider">The rider</option><option value="customer">The customer</option></select></Field>
      <Field label="Who confirmed it, and how?"><textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={box} /></Field>
      <ActionError error={error} />
      <div className="flex gap-3"><button type="button" className={plainButton} onClick={() => setOpen(false)}>Close</button><button type="button" disabled={busy || !codes.length || note.trim().length < 10} className={button} onClick={() => void save()}>Confirm the handover</button></div>
    </div>
  )
}
