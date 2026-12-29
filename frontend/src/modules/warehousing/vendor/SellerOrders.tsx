import { useState } from 'react'
import { z } from 'zod'
import { Download, Trash2, Upload } from 'lucide-react'
import {
  IMPORT_ROWS, importColumns, importInputSchema, importResultSchema, orderInputSchema, orderSchema, orderStates, productSchema, shipToSchema, stateNames, type ImportResult, type OrderDto, type OrderState, type ProductDto,
} from '@shared/contracts/warehousing'
import { downloadCsv } from '../../../admin/exports'
import { ActionError, AddButton, box, button, control, Field, IconButton, plainButton, smallButton, Switch, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, dateTime, History, kilos, Line, List, pickFields, StatusPill, TextFields, Two } from '../parts'
import { post, sellerApi } from './api'
import { read } from './forms'

/** The orders of a seller's customers: typed in or from a file, and what became of them. */

const fetchOrders = () => sellerApi('/orders', z.array(orderSchema))
const fetchProducts = () => sellerApi('/products', z.array(productSchema))
const shipFields = [['name', 'Receiver'], ['phone', 'Phone'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']] as const

export function StatusFilter({ value, onChange }: { value: OrderState | ''; onChange: (value: OrderState | '') => void }) {
  return <select aria-label="Status" className={control} value={value} onChange={(e) => onChange(e.target.value as OrderState | '')}><option value="">Every status</option>{orderStates.map((state) => <option key={state} value={state}>{stateNames[state]}</option>)}</select>
}
export const orderWords = (row: OrderDto) => `${row.externalId} ${row.channel} ${row.sellerName} ${row.shipTo.name} ${row.shipTo.phone} ${row.shipTo.city} ${row.lines.map(({ sku }) => sku).join(' ')} ${row.parcels.map(({ code }) => code).join(' ')}`
export const itemsOf = (row: OrderDto) => row.lines.map(({ sku, quantity }) => `${quantity} × ${sku}`).join(', ')
/** The status, with the reason and who has to act when it is on hold. */
export const OrderStatus = ({ order }: { order: OrderDto }) => (
  <div className="max-w-64 space-y-1">
    <StatusPill value={order.status} />
    {order.holdReason && <p className="text-xs text-rose-700">{order.holdReason.replace(/\.?$/, '.')} {order.heldFor === 'seller' ? 'The seller has to act.' : 'The warehouse has to act.'}</p>}
  </div>
)

/** Everything about one order, for both sides. */
export function OrderDetails({ order }: { order: OrderDto }) {
  const { shipTo } = order
  return (
    <div className="space-y-4">
      <OrderStatus order={order} />
      <div>
        <Line label="Ship to">{shipTo.name}, +91 {shipTo.phone}<br />{shipTo.address}, {shipTo.city}, {shipTo.state} {shipTo.pincode}</Line>
        {order.splitFrom && <Line label="Part of">Order {order.splitFrom}, sent from two or more warehouses</Line>}
        <Line label="Warehouse">{order.warehouse?.name ?? 'Not chosen yet'}</Line>
        {order.lines.map((line) => <Line key={line.id} label={`${line.sku}, ${line.name}`}>{line.quantity}{order.status === 'picking' && ` (${line.picked} picked)`}</Line>)}
        {order.parcels.map((parcel) => <Line key={parcel.id} label={`Parcel ${parcel.code}`}>{parcel.box}, {kilos(parcel.grams)}: {parcel.items.map(({ sku, quantity }) => `${quantity} × ${sku}`).join(', ')}</Line>)}
        {order.carrier && <Line label="Carrier">{order.carrier}</Line>}
        {order.proof && <Line label="Proof">{order.proof}</Line>}
        {order.note && <Line label="Note">{order.note}</Line>}
      </div>
      <History events={order.history} />
    </div>
  )
}

export function SellerOrdersPage() {
  const state = useLoad(fetchOrders)
  const [status, setStatus] = useState<OrderState | ''>('')
  const [openId, setOpenId] = useState<string>()
  const [adding, setAdding] = useState<'one' | 'file'>()
  return (
    <LoadState {...state}>
      {(orders) => {
        const open = orders.find(({ id }) => id === openId)
        const done = async () => { await state.reload(); setAdding(undefined) }
        return (
          <>
            <List
              rows={orders.filter((row) => !status || row.status === status)} label="Order, name or SKU" empty="No orders yet" words={orderWords} columns={['Order', 'Ship to', 'Items', 'Status', '']}
              tools={<><StatusFilter value={status} onChange={setStatus} /><button type="button" className={plainButton} disabled={!orders.some(({ parcels }) => parcels.length)} onClick={() => downloadCsv('infinity-tracking', ['Order', 'Channel', 'Status', 'Carrier', 'Parcel'], orders.flatMap((row) => row.parcels.map(({ code }) => [row.externalId, row.channel, stateNames[row.status], row.carrier, code])))}><Download className="size-4" /> Tracking file</button><button type="button" className={plainButton} onClick={() => setAdding('file')}><Upload className="size-4" /> Import a file</button><AddButton label="New order" onClick={() => setAdding('one')} /></>}
              cells={(row) => [<Two top={row.externalId} bottom={`${row.channel} · ${dateTime(row.createdAt)}${row.isUrgent ? ' · Urgent' : ''}`} />, <Two top={row.shipTo.name} bottom={`${row.shipTo.city} ${row.shipTo.pincode}`} />, itemsOf(row), <OrderStatus order={row} />, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>]}
            />
            {adding === 'one' && <NewOrder onClose={() => setAdding(undefined)} onDone={done} />}
            {adding === 'file' && <ImportWindow onClose={() => setAdding(undefined)} onImported={state.reload} />}
            {open && <OrderWindow key={open.id} order={open} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}

function OrderWindow({ order, onChanged, onClose }: { order: OrderDto; onChanged: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [mode, setMode] = useState<'cancel' | 'address'>()
  const [ship, setShip] = useState(() => pickFields(order.shipTo, shipFields))
  const at = `/orders/${order.id}`
  const is = (...states: OrderState[]) => states.includes(order.status)
  if (mode === 'cancel') {
    return <AskWindow title={`Cancel ${order.externalId}`} note="Reserved stock becomes free again. Packed items go back into their bins." submit="Cancel order" onClose={() => setMode(undefined)} onSend={async (reason) => { await sellerApi(`${at}/cancel`, orderSchema, post({ reason })); await onChanged() }} />
  }
  if (mode === 'address') {
    const save = async () => {
      if (await run(async () => { await sellerApi(`${at}/address`, orderSchema, { method: 'PUT', body: read(shipToSchema, ship) }); await onChanged() })) setMode(undefined)
    }
    return <Window title="Change the address" onClose={() => setMode(undefined)} onSubmit={() => void save()} isBlocked={busy}><TextFields fields={shipFields} values={ship} onChange={setShip} /><ActionError error={error} /></Window>
  }
  return (
    <Window wide title={`Order ${order.externalId}`} note={order.channel} onClose={onClose}>
      <OrderDetails order={order} />
      <ActionError error={error} />
      <div className="flex flex-wrap gap-3">
        {is('on_hold') && <button type="button" className={button} disabled={busy} onClick={() => void run(async () => { await sellerApi(`${at}/allocate`, orderSchema, post()); await onChanged() })}>Try to reserve stock again</button>}
        {is('received', 'on_hold', 'allocated', 'picking') && <button type="button" className={plainButton} onClick={() => setMode('address')}>Change the address</button>}
        {is('received', 'on_hold', 'allocated', 'packed') && <button type="button" className={plainButton} onClick={() => setMode('cancel')}>Cancel this order</button>}
      </div>
    </Window>
  )
}

function NewOrder({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const state = useLoad(fetchProducts)
  return state.data ? <NewOrderForm products={state.data.filter(({ isActive }) => isActive)} onClose={onClose} onDone={onDone} /> : <Window title="New order" onClose={onClose}><LoadState {...state}>{() => null}</LoadState></Window>
}
function NewOrderForm({ products, onClose, onDone }: { products: ProductDto[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [externalId, setExternalId] = useState('')
  const [ship, setShip] = useState<Record<string, string>>({})
  const [isUrgent, setUrgent] = useState(false)
  const [canSplit, setSplit] = useState(false)
  const [note, setNote] = useState('')
  const [lines, setLines] = useState([{ sku: '', quantity: '1' }])
  const setLine = (index: number, change: object) => setLines((now) => now.map((line, i) => (i === index ? { ...line, ...change } : line)))
  const send = () => run(async () => {
    const chosen = lines.filter(({ sku }) => sku).map(({ sku, quantity }) => ({ sku, quantity: Number(quantity) }))
    const blank = Object.fromEntries(shipFields.map(([name]) => [name, '']))
    await sellerApi('/orders', orderSchema, post(read(orderInputSchema, { externalId, shipTo: { ...blank, ...ship }, isUrgent, canSplit, note, lines: chosen })))
    await onDone()
  })
  return (
    <Window wide title="New order" onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Send order'} isBlocked={busy}>
      <Field label="Your order number" note="The same number twice is one order."><input className={box} value={externalId} onChange={(e) => setExternalId(e.target.value)} /></Field>
      {lines.map((line, index) => (
        <div key={index} className="flex items-end gap-3">
          <div className="flex-1"><Field label={`Product ${index + 1}`}><select className={box} value={line.sku} onChange={(e) => setLine(index, { sku: e.target.value })}><option value="">Choose</option>{products.map((one) => <option key={one.id} value={one.sku}>{one.sku}, {one.name} ({one.available} available)</option>)}</select></Field></div>
          <div className="w-28"><Field label="Quantity"><input type="number" min={1} className={box} value={line.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} /></Field></div>
          <IconButton icon={Trash2} label="Remove this product" tone="red" disabled={lines.length === 1} onClick={() => setLines((now) => now.filter((_, i) => i !== index))} />
        </div>
      ))}
      <button type="button" className={smallButton} onClick={() => setLines((now) => [...now, { sku: '', quantity: '1' }])}>One more product</button>
      <TextFields fields={shipFields} values={ship} onChange={setShip} />
      <Field label="Note for the warehouse" note="Not required"><input className={box} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex items-center justify-between">Urgent: the warehouse picks it first <Switch label="Urgent" on={isUrgent} onChange={setUrgent} /></div>
      <div className="flex items-center justify-between">Send it from several warehouses when one does not have everything <Switch label="Several warehouses" on={canSplit} onChange={setSplit} /></div>
      <ActionError error={error} />
    </Window>
  )
}

function ImportWindow({ onClose, onImported }: { onClose: () => void; onImported: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [channel, setChannel] = useState('')
  const [file, setFile] = useState<File>()
  const [result, setResult] = useState<ImportResult>()
  const send = () => run(async () => {
    if (!file) return
    setResult(await sellerApi('/orders/import', importResultSchema, post(read(importInputSchema, { channel, csv: await file.text() }))))
    await onImported()
  })
  return (
    <Window wide title="Import orders" note={`A CSV file with at most ${IMPORT_ROWS} rows. One row is one product of an order.`} onClose={onClose} {...(result ? {} : { onSubmit: () => void send(), submit: busy ? 'Importing…' : 'Import', isBlocked: busy || !file })}>
      {result ? (
        <div className="space-y-4">
          <p role="status" className="font-semibold">{result.created} new orders. {result.repeated > 0 && `${result.repeated} were already here and are unchanged.`}</p>
          {result.errors.length > 0 && <div><p className="mb-2 text-rose-700">These rows were not imported. Correct them and send the file again: the other orders stay single.</p>{result.errors.map((one, index) => <Line key={index} label={`Row ${one.row}, order ${one.orderId || '?'}`}>{one.problem}</Line>)}</div>}
        </div>
      ) : (
        <>
          <p className="text-slate-600">Columns: {importColumns.join(', ')}. <button type="button" className="underline" onClick={() => downloadCsv('infinity-orders', [...importColumns], [['1001', 'SKU-1', 2, 'Name', '9000000000', 'Street and number', 'Indore', 'Madhya Pradesh', '452001']])}>Get an example file</button></p>
          <Field label="Where are these orders from?" note="Such as the name of your shop. Keep it the same each time."><input className={box} value={channel} onChange={(e) => setChannel(e.target.value)} /></Field>
          <Field label="File"><input type="file" accept=".csv,text/csv" className={box} onChange={(e) => setFile(e.target.files?.[0])} /></Field>
        </>
      )}
      <ActionError error={error} />
    </Window>
  )
}
