import { useCallback, useRef, useState } from 'react'
import { z } from 'zod'
import { Download, Printer } from 'lucide-react'
import {
  ANSWER_HOURS, can, countLineSchema, dispatchSchema, inboundSchema, orderSchema, pickListSchema, type DispatchDto, type InboundDto, type OrderDto, type OrderState, type PickListDto, type StockState, type WarehouseDto,
} from '@shared/contracts/warehousing'
import { gradeNames, grades, type Grade } from '@shared/contracts/warehousing/work'
import { ApiRequestError } from '@shared/contracts/http'
import { downloadCsv } from '../../../admin/exports'
import { ActionError, AddButton, box, button, Field, ImageField, Panel, Pill, plainButton, smallButton, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, dateTime, day, History, Line, List, StatusPill, toTenths, Two } from '../parts'
import { post, uploadPhoto, useScanId, useWarehouseApi } from './api'
import { read } from './forms'
import { printLabels } from './labels'
import { ScanForm } from './ScanForm'
import { CountedLines } from './SellerGoods'
import { itemsOf, OrderDetails, OrderStatus, orderWords, StatusFilter } from './SellerOrders'
import type { WarehouseProps } from './Setup'

/** The work on the floor. A scanner on USB or Bluetooth types the code and presses Enter, so each step is a small form. */

type Detail<T> = WarehouseProps & { onClose: () => void; onChanged: () => Promise<unknown> } & T
const number = (value: string) => Number(value)
/* ---------- Arrivals ---------- */

export function ArrivalsPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/inbounds', z.array(inboundSchema)), [api]))
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(rows) => (
        <>
          <List
            rows={rows} label="Number or seller" empty="Nothing is announced" words={(row) => `${row.code} ${row.sellerName} ${row.vehicle}`} columns={['Number', 'Seller', 'Expected', 'Items', 'Status', '']}
            cells={(row) => [<Two top={row.code} bottom={row.vehicle} />, row.sellerName, dateTime(row.expectedAt), row.products.reduce((sum, { planned }) => sum + planned, 0), <StatusPill value={row.status} />, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>]}
          />
          {openId && <Arrival key={openId} id={openId} warehouse={warehouse} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
        </>
      )}
    </LoadState>
  )
}

function Arrival({ id, warehouse, onClose, onChanged }: Detail<{ id: string }>) {
  const api = useWarehouseApi(warehouse.id)
  const at = `/inbounds/${id}`
  const state = useLoad(useCallback(() => api(at, inboundSchema), [api, at]))
  const { run, busy, error } = useAction()
  const [isRejecting, setRejecting] = useState(false)
  const [now] = useState(() => Date.now())
  /** A product is typed and not added yet, so the count is not finished. */
  const [isTyping, setTyping] = useState(false)
  const send = (path: string) => run(async () => { state.setData(await api(`${at}/${path}`, inboundSchema, post())); await onChanged() })
  if (isRejecting) return <AskWindow title="Refuse these goods" note="Nothing goes into stock. The seller reads the reason." submit="Refuse" onClose={() => setRejecting(false)} onSend={async (reason) => { state.setData(await api(`${at}/reject`, inboundSchema, post({ reason }))); await onChanged() }} />
  const step = (path: string, label: string, isBlocked = false) => <button type="button" className={button} disabled={busy || isBlocked} onClick={() => void send(path)}>{busy ? 'Saving…' : label}</button>
  const inbound = state.data
  const isManager = can(warehouse.role, 'manage')
  return (
    <Window wide title={inbound?.code ?? 'Arrival'} note={inbound && `${inbound.sellerName}, expected ${dateTime(inbound.expectedAt)}`} onClose={onClose}>
      <LoadState {...state}>
        {(row) => (
          <div className="space-y-5">
            <StatusPill value={row.status} />
            <CountedLines inbound={row} />
            {row.note && <Line label="Note of the seller">{row.note}</Line>}
            {row.answerNote && <Line label="Answer of the seller">{row.answerNote}</Line>}
            {row.status === 'planned' && step('arrive', 'The goods are here')}
            {row.status === 'arrived' && step('check', 'Start counting')}
            {row.status === 'checking' && (
              <>
                <CountForm warehouse={warehouse} at={at} onCounted={state.setData} onTyping={setTyping} />
                {row.counted.map((one) => <Line key={one.id} label={`${one.sku} ${one.batch}${one.expiresOn ? `, expires ${day(one.expiresOn)}` : ''}`}>{one.good} good, {one.damaged} damaged</Line>)}
                {step('finish', 'Everything is counted', isTyping)}
              </>
            )}
            {row.status === 'difference_found' && (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-slate-700">The seller has {ANSWER_HOURS} hours to accept the count or ask for a recount.</p>
                {isManager && <div className="flex flex-wrap gap-3">{row.checkedAt && now - Date.parse(row.checkedAt) > ANSWER_HOURS * 3_600_000 && step('go-on', 'Go on with our count')}<button type="button" className={plainButton} onClick={() => setRejecting(true)}>Refuse these goods</button></div>}
              </div>
            )}
            {row.status === 'put_away' && <PutAway warehouse={warehouse} inbound={row} onPlaced={async (next) => { state.setData(next); if (next.status !== row.status) await onChanged() }} />}
            <ActionError error={error} />
            <History events={row.history} />
          </div>
        )}
      </LoadState>
    </Window>
  )
}

function CountForm({ warehouse, at, onCounted, onTyping }: WarehouseProps & { at: string; onCounted: (inbound: InboundDto) => void; onTyping: (isTyping: boolean) => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [scanId, nextScan] = useScanId()
  const empty = { code: '', batch: '', expiresOn: '', good: '1', damaged: '0', warmth: '', photo: '' }
  const [values, setValues] = useState(empty)
  const set = (change: Partial<typeof empty>) => setValues((now) => ({ ...now, ...change }))
  const code = useRef<HTMLInputElement>(null)
  const send = async () => {
    const isDone = await run(async () => onCounted(await api(`${at}/lines`, inboundSchema, post(read(countLineSchema, {
      scanId, code: values.code, batch: values.batch, expiresOn: values.expiresOn || null, good: number(values.good), damaged: number(values.damaged), photos: values.photo ? [values.photo] : [], tenths: toTenths(values.warmth),
    })))))
    if (!isDone) return
    nextScan()
    setValues(empty)
    onTyping(false)
    code.current?.focus()
  }
  return (
    <Panel title="Count" note="Scan the barcode, or type the SKU. The same product can be counted in several steps.">
      <div className="space-y-4">
        <ScanForm busy={busy} submit="Add" isReady={values.code !== ''} onSubmit={() => void send()}>
          <Field label="Barcode or SKU"><input ref={code} autoFocus className={box} value={values.code} onChange={(e) => { set({ code: e.target.value }); onTyping(e.target.value !== '') }} /></Field>
          <Field label="Batch number"><input className={box} value={values.batch} onChange={(e) => set({ batch: e.target.value.toUpperCase() })} /></Field>
          <Field label="Expiry date"><input type="date" className={box} value={values.expiresOn} onChange={(e) => set({ expiresOn: e.target.value })} /></Field>
          <div className="w-24"><Field label="Good"><input type="number" min={0} className={box} value={values.good} onChange={(e) => set({ good: e.target.value })} /></Field></div>
          <div className="w-24"><Field label="Damaged"><input type="number" min={0} className={box} value={values.damaged} onChange={(e) => set({ damaged: e.target.value })} /></Field></div>
          <div className="w-28"><Field label="°C, cold goods"><input type="number" step="0.1" className={box} value={values.warmth} onChange={(e) => set({ warmth: e.target.value })} /></Field></div>
        </ScanForm>
        {number(values.damaged) > 0 && <ImageField label="Photo of the damage" folder="" value={values.photo} onChange={(photo) => set({ photo })} upload={uploadPhoto} />}
        <ActionError error={error} />
      </div>
    </Panel>
  )
}

function PutAway({ warehouse, inbound, onPlaced }: WarehouseProps & { inbound: InboundDto; onPlaced: (inbound: InboundDto) => Promise<unknown> }) {
  const open = inbound.counted.flatMap((line) => ([['good', line.good - line.goodPlaced], ['damaged', line.damaged - line.damagedPlaced]] as const).filter(([, left]) => left > 0).map(([state, left]) => ({ line, state, left })))
  return <div className="space-y-4">{open.map(({ line, state, left }) => <PutAwayLine key={`${line.id}${state}${left}`} warehouse={warehouse} at={`/inbounds/${inbound.id}`} line={line} state={state} left={left} onPlaced={onPlaced} />)}</div>
}
function PutAwayLine({ warehouse, at, line, state, left, onPlaced }: WarehouseProps & { at: string; line: InboundDto['counted'][number]; state: StockState; left: number; onPlaced: (inbound: InboundDto) => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const [bin, setBin] = useState('')
  const [quantity, setQuantity] = useState(String(left))
  const hint = line.suggestedBins.length ? `Try ${line.suggestedBins.join(', ')}` : undefined
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-3"><Two top={`${left} × ${line.sku}`} bottom={[line.name, line.batch].filter(Boolean).join(', ')} />{state === 'damaged' && <Pill tone="red">Damaged: use a bin for damaged goods</Pill>}</div>
      <ScanForm busy={busy} submit="Put away" isReady={bin !== '' && number(quantity) > 0} onSubmit={() => void run(async () => onPlaced(await api(`${at}/put-away`, inboundSchema, post({ scanId, lineId: line.id, bin, quantity: number(quantity), state }))))}>
        <Field label="Bin" note={hint}><input className={box} value={bin} onChange={(e) => setBin(e.target.value.toUpperCase())} /></Field>
        <div className="w-28"><Field label="Quantity"><input type="number" min={1} max={left} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field></div>
      </ScanForm>
      <ActionError error={error} />
    </div>
  )
}

/* ---------- Orders ---------- */

const useOrders = (warehouse: WarehouseDto, status?: OrderState) => {
  const api = useWarehouseApi(warehouse.id)
  return useLoad(useCallback(() => api(`/orders${status ? `?status=${status}` : ''}`, z.array(orderSchema)), [api, status]))
}

export function WarehouseOrdersPage({ warehouse }: WarehouseProps) {
  const [status, setStatus] = useState<OrderState | ''>('')
  const state = useOrders(warehouse, status || undefined)
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <>
            <List
              rows={rows} label="Order, parcel, name or SKU" empty="No orders here" words={orderWords} tools={<StatusFilter value={status} onChange={setStatus} />} columns={['Order', 'Seller', 'Ship to', 'Items', 'Status', '']}
              cells={(row) => [
                <Two top={row.externalId} bottom={`${row.channel}${row.isUrgent ? ' · Urgent' : ''}`} />, row.sellerName, <Two top={row.shipTo.name} bottom={`${row.shipTo.city} ${row.shipTo.pincode}`} />, itemsOf(row),
                <div className="space-y-1"><OrderStatus order={row} />{row.toPutBack.length > 0 && <Pill tone="amber">{row.status === 'returning' ? 'Items to grade' : 'Items to put back'}</Pill>}</div>, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>,
              ]}
            />
            {open && <WarehouseOrder key={open.id} order={open} warehouse={warehouse} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}

type OrderAsk = { path: 'hold' | 'cancel' | 'close-return' | 'delivered' | 'returning'; title: string; note: string; label?: string }
const orderAsks: OrderAsk[] = [
  { path: 'hold', title: 'Put on hold', note: 'The stock that is not picked yet becomes free again.' }, { path: 'cancel', title: 'Cancel this order', note: 'The seller reads the reason. Picked items must go back into their bins.' },
  { path: 'delivered', title: 'It was delivered', note: 'Taken from the carrier.', label: 'Who received it?' }, { path: 'returning', title: 'It comes back', note: 'Each item is graded and goes into a bin when it is here.', label: 'Why?' },
  { path: 'close-return', title: 'Close without the rest', note: 'Something did not come back. The seller reads the reason.' },
]
function WarehouseOrder({ order, warehouse, onChanged, onClose }: Detail<{ order: OrderDto }>) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [asking, setAsking] = useState<OrderAsk>()
  const at = `/orders/${order.id}`
  const is = (...states: OrderState[]) => states.includes(order.status)
  if (asking) {
    const isOutcome = asking.path === 'delivered' || asking.path === 'returning'
    const send = async (text: string) => { await api(`${at}/${isOutcome ? 'outcome' : asking.path}`, orderSchema, post(isOutcome ? { outcome: asking.path, note: text } : { reason: text })); await onChanged() }
    return <AskWindow title={asking.title} note={asking.note} label={asking.label} submit={asking.title} onClose={() => setAsking(undefined)} onSend={send} />
  }
  const isManager = can(warehouse.role, 'manage')
  const allowed: Record<OrderAsk['path'], boolean> = {
    hold: isManager && is('allocated', 'picking'), cancel: isManager && is('on_hold', 'allocated', 'packed'), delivered: can(warehouse.role, 'dispatch') && is('dispatched'), returning: can(warehouse.role, 'dispatch') && is('dispatched', 'delivered'), 'close-return': isManager && is('returning'),
  }
  return (
    <Window wide title={`Order ${order.externalId}`} note={`${order.sellerName}, ${order.channel}`} onClose={onClose}>
      <OrderDetails order={order} />
      {can(warehouse.role, 'floor') && order.toPutBack.map((item) => <PutBack key={`${item.allocationId}${item.quantity}`} warehouse={warehouse} at={at} item={item} isReturn={order.status === 'returning'} onDone={onChanged} />)}
      <ActionError error={error} />
      <div className="flex flex-wrap gap-3">
        {isManager && is('on_hold') && <button type="button" className={button} disabled={busy} onClick={() => void run(async () => { await api(`${at}/allocate`, orderSchema, post()); await onChanged() })}>Try to reserve stock again</button>}
        {order.parcels.length > 0 && <button type="button" className={plainButton} onClick={() => printParcels(order)}><Printer className="size-4" /> Print parcel labels</button>}
        {orderAsks.filter(({ path }) => allowed[path]).map((one) => <button key={one.path} type="button" className={plainButton} onClick={() => setAsking(one)}>{one.title}</button>)}
      </div>
    </Window>
  )
}
const printParcels = ({ parcels, shipTo, externalId }: OrderDto) =>
  printLabels(parcels.map(({ code }, index) => ({ code, lines: [`Order ${externalId}, parcel ${index + 1} of ${parcels.length}`, `${shipTo.name}, ${shipTo.phone}`, shipTo.address, `${shipTo.city}, ${shipTo.state} ${shipTo.pincode}`] })))

/** What was never sent goes back as it was. What comes back from a customer is graded first. */
function PutBack({ warehouse, at, item, isReturn, onDone }: WarehouseProps & { at: string; item: OrderDto['toPutBack'][number]; isReturn: boolean; onDone: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const [bin, setBin] = useState('')
  const [quantity, setQuantity] = useState(String(item.quantity))
  const [state, setState] = useState<StockState>('good')
  const [grade, setGrade] = useState<Grade | ''>('')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState('')
  const body = { scanId, allocationId: item.allocationId, bin, quantity: number(quantity) }
  const send = () => void run(async () => { await api(`${at}/${isReturn ? 'grade' : 'put-back'}`, orderSchema, post(isReturn ? { ...body, grade, note, photos: [photo] } : { ...body, state })); await onDone() })
  return (
    <div className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <Two top={`${isReturn ? 'Look at' : 'Put back'} ${item.quantity} × ${item.sku}`} bottom={[item.name, item.batch, `was in ${item.bin}`].filter(Boolean).join(', ')} />
      {isReturn && <ImageField label="Photo of the item" folder="" value={photo} onChange={setPhoto} upload={uploadPhoto} />}
      <ScanForm busy={busy} submit={isReturn ? 'Save the grade' : 'Put back'} isReady={bin !== '' && (!isReturn || (grade !== '' && photo !== ''))} onSubmit={send}>
        {isReturn ? <Field label="How is it?"><select className={box} value={grade} onChange={(e) => setGrade(e.target.value as Grade)}><option value="">Choose</option>{grades.map((one) => <option key={one} value={one}>{gradeNames[one]}</option>)}</select></Field>
          : <Field label="State"><select className={box} value={state} onChange={(e) => setState(e.target.value as StockState)}><option value="good">Good</option><option value="damaged">Damaged</option></select></Field>}
        <div className="w-28"><Field label="Quantity"><input type="number" min={1} max={item.quantity} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field></div>
        <Field label="Bin"><input className={box} value={bin} onChange={(e) => setBin(e.target.value.toUpperCase())} /></Field>
        {isReturn && <Field label="Note"><input className={box} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
      </ScanForm>
      <ActionError error={error} />
    </div>
  )
}

/* ---------- Pick and pack ---------- */

export function PickingPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const waiting = useOrders(warehouse, 'allocated')
  const lists = useLoad(useCallback(() => api('/pick-lists', z.array(pickListSchema)), [api]))
  const [chosen, setChosen] = useState<string[]>([])
  const [openId, setOpenId] = useState<string>()
  const [packing, setPacking] = useState<string>()
  const { run, busy, error } = useAction()
  const reload = async () => { await Promise.all([waiting.reload(), lists.reload()]) }
  const start = () => run(async () => {
    const { id } = await api('/pick-lists', pickListSchema, post({ orderIds: chosen }))
    setChosen([])
    await reload()
    setOpenId(id)
  })
  return (
    <div className="space-y-6">
      <ActionError error={error} />
      <LoadState {...lists}>
        {(rows) => {
          const open = rows.find(({ id }) => id === openId)
          return (
            <>
              {rows.map((list) => (
                <Panel key={list.id} title={`Pick list ${list.code}`} note={`${list.picker || 'Someone'}, since ${dateTime(list.createdAt)}`} action={<button type="button" className={button} onClick={() => setOpenId(list.id)}>Pick</button>}>
                  {list.orders.map((order) => (
                    <div key={order.id} className="flex items-center justify-between gap-3 border-t border-slate-100 py-2 text-sm">
                      <span className="font-semibold">Order {order.externalId}{order.isUrgent && ' · Urgent'}</span>
                      {order.isPicked ? <button type="button" className={smallButton} onClick={() => setPacking(order.id)}>Pack</button> : <Pill>Not picked yet</Pill>}
                    </div>
                  ))}
                </Panel>
              ))}
              {open && <PickWindow key={open.id} list={open} warehouse={warehouse} onChanged={reload} onClose={() => setOpenId(undefined)} />}
            </>
          )
        }}
      </LoadState>
      <LoadState {...waiting}>
        {(rows) => (
          <List
            rows={rows} label="Order or SKU" empty="No order waits for picking" words={orderWords} note="Choose the orders for one walk. Urgent ones are first." columns={['', 'Order', 'Seller', 'Items']}
            tools={<button type="button" className={button} disabled={!chosen.length || busy} onClick={() => void start()}>Start picking ({chosen.length})</button>}
            cells={(row) => [<input type="checkbox" aria-label={`Choose order ${row.externalId}`} checked={chosen.includes(row.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, row.id] : chosen.filter((id) => id !== row.id))} />, <Two top={row.externalId} bottom={row.isUrgent ? 'Urgent' : row.channel} />, row.sellerName, itemsOf(row)]}
          />
        )}
      </LoadState>
      {packing && <PackWindow key={packing} id={packing} warehouse={warehouse} onChanged={reload} onClose={() => setPacking(undefined)} />}
    </div>
  )
}

function PickWindow({ list, warehouse, onChanged, onClose }: Detail<{ list: PickListDto }>) {
  const left = list.lines.filter(({ quantity, picked }) => picked < quantity)
  const [line] = left
  return (
    <Window wide title={`Pick list ${list.code}`} note={`${left.length} places to go`} onClose={onClose}>
      {line ? <PickLine key={`${line.allocationId}${line.picked}`} listId={list.id} line={line} warehouse={warehouse} onChanged={onChanged} /> : <p role="status" className="font-semibold">Everything is picked. Pack the orders now.</p>}
      {left.slice(1).map((one) => <Line key={one.allocationId} label={`${one.bin} · order ${one.externalId}`}>{one.quantity - one.picked} × {one.sku}</Line>)}
    </Window>
  )
}
function PickLine({ listId, line, warehouse, onChanged }: WarehouseProps & { listId: string; line: PickListDto['lines'][number]; onChanged: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const left = line.quantity - line.picked
  const [bin, setBin] = useState('')
  const [code, setCode] = useState('')
  const [quantity, setQuantity] = useState(String(left))
  const send = (path: string, body: object) => void run(async () => { await api(`/pick-lists/${listId}/${path}`, pickListSchema, post({ scanId, allocationId: line.allocationId, ...body })); await onChanged() })
  return (
    <div className="space-y-4 rounded-xl border border-sky-200 bg-sky-50 p-5">
      <p className="text-3xl font-bold">{line.bin}</p>
      <Two top={`Take ${left} × ${line.sku}`} bottom={`${line.name}${line.batch ? `, batch ${line.batch}` : ''}, for order ${line.externalId}`} />
      <ScanForm busy={busy} submit="Picked" isReady={bin !== '' && code !== ''} onSubmit={() => send('scan', { bin, code, quantity: number(quantity) })}>
        <Field label="Scan the bin"><input autoFocus className={box} value={bin} onChange={(e) => setBin(e.target.value.toUpperCase())} /></Field>
        <Field label="Scan the product"><input className={box} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <div className="w-28"><Field label="Quantity"><input type="number" min={1} max={left} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field></div>
      </ScanForm>
      <button type="button" className={smallButton} disabled={busy} onClick={() => send('short', {})}>Missing here: {left}</button>
      <ActionError error={error} />
    </div>
  )
}

type Box = { box: string; kg: string; items: Record<string, number> }
const newBox = (): Box => ({ box: '', kg: '', items: {} })
function PackWindow({ id, warehouse, onChanged, onClose }: Detail<{ id: string }>) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api(`/orders/${id}`, orderSchema), [api, id]))
  const { run, busy, error } = useAction()
  const [boxes, setBoxes] = useState<Box[]>(() => [newBox()])
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState('')
  const [needsCheck, setNeedsCheck] = useState(false)
  const [isChecked, setChecked] = useState(false)
  const order = state.data
  const last = boxes.length - 1
  const setBox = (index: number, change: Partial<Box>) => setBoxes((now) => now.map((one, i) => (i === index ? { ...one, ...change } : one)))
  const packed = (sku: string) => boxes.reduce((sum, { items }) => sum + (items[sku] ?? 0), 0)
  if (!order) return <Window title="Pack" onClose={onClose}><LoadState {...state}>{() => null}</LoadState></Window>
  if (order.status === 'packed') {
    return (
      <Window title={`Order ${order.externalId} is packed`} onClose={onClose}>
        {order.parcels.map((parcel) => <Line key={parcel.id} label={parcel.box}>{parcel.code}</Line>)}
        <button type="button" className={button} onClick={() => printParcels(order)}><Printer className="size-4" /> Print the labels</button>
      </Window>
    )
  }
  const add = (text: string) => {
    const wanted = text.trim()
    const line = order.lines.find(({ sku, barcode }) => sku === wanted.toUpperCase() || (barcode !== '' && barcode === wanted))
    setCode('')
    if (!line) return setProblem(`${wanted} does not belong to this order.`)
    if (packed(line.sku) >= line.quantity) return setProblem(`${line.sku}: all ${line.quantity} are packed already.`)
    setProblem('')
    setBox(last, { items: { ...boxes[last]!.items, [line.sku]: (boxes[last]!.items[line.sku] ?? 0) + 1 } })
  }
  const isComplete = order.lines.every(({ sku, quantity }) => packed(sku) === quantity) && boxes.every(({ box: name, kg, items }) => name.trim() && Number(kg) > 0 && Object.keys(items).length > 0)
  const send = () => run(async () => {
    const parcels = boxes.map(({ box: name, kg, items }) => ({ box: name, grams: Math.round(Number(kg) * 1000), items: Object.entries(items).map(([sku, quantity]) => ({ code: sku, quantity })) }))
    try {
      state.setData(await api(`/orders/${id}/pack`, orderSchema, post({ parcels, isWeightChecked: isChecked })))
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.code === 'CHECK_WEIGHT') setNeedsCheck(true)
      throw reason
    }
    await onChanged()
  })
  return (
    <Window wide title={`Pack order ${order.externalId}`} note="Scan every item once more. The parcel closes only when all of them are in." onClose={onClose}>
      {order.lines.map((line) => <Line key={line.id} label={`${line.sku}, ${line.name}`}>{packed(line.sku)} of {line.quantity}</Line>)}
      <ScanForm busy={busy} submit="Add" isReady={code !== ''} onSubmit={() => add(code)}><Field label={`Scan an item into parcel ${boxes.length}`}><input autoFocus className={box} value={code} onChange={(e) => setCode(e.target.value)} /></Field></ScanForm>
      <ActionError error={problem} />
      {boxes.map((one, index) => (
        <div key={index} className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
          <Field label={`Parcel ${index + 1}: box`}><input className={box} placeholder="Medium" value={one.box} onChange={(e) => setBox(index, { box: e.target.value })} /></Field>
          <Field label="Weight on the scale, kg"><input type="number" min={0} step="0.001" className={box} value={one.kg} onChange={(e) => setBox(index, { kg: e.target.value })} /></Field>
          <div className="text-slate-600">{Object.entries(one.items).map(([sku, quantity]) => `${quantity} × ${sku}`).join(', ') || 'Empty'}{Object.keys(one.items).length > 0 && <button type="button" className={`${smallButton} mt-2 block`} onClick={() => setBox(index, { items: {} })}>Take out</button>}</div>
        </div>
      ))}
      {needsCheck && <label className="flex items-center gap-2"><input type="checkbox" checked={isChecked} onChange={(e) => setChecked(e.target.checked)} /> I looked inside, and the weight is right</label>}
      <ActionError error={error} />
      <div className="flex flex-wrap gap-3">
        <button type="button" className={plainButton} onClick={() => setBoxes((now) => [...now, newBox()])}>One more parcel</button>
        <button type="button" className={button} disabled={busy || !isComplete} onClick={() => void send()}>{busy ? 'Saving…' : 'Close the parcels'}</button>
      </div>
    </Window>
  )
}

/* ---------- Dispatch ---------- */

export function DispatchPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/dispatches', z.array(dispatchSchema)), [api]))
  const packed = useOrders(warehouse, 'packed')
  const [isAdding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string>()
  const waiting = (packed.data ?? []).flatMap(({ parcels }) => parcels.filter(({ dispatchId }) => !dispatchId)).length
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        const change = async (next: DispatchDto) => { state.setData(rows.some(({ id }) => id === next.id) ? rows.map((one) => (one.id === next.id ? next : one)) : [next, ...rows]); await packed.reload() }
        return (
          <>
            <List
              rows={rows} label="Carrier or parcel" empty="Make a list when the carrier comes" note={`Packed parcels on no list yet: ${waiting}`} words={(row) => `${row.code} ${row.carrier} ${row.parcels.map(({ code }) => code).join(' ')}`} tools={<AddButton label="New list" onClick={() => setAdding(true)} />}
              columns={['List', 'Carrier', 'Parcels', 'Handed over', '']} cells={(row) => [<b>{row.code}</b>, <Two top={row.carrier} bottom={row.vehicle} />, row.parcels.length, row.handedAt ? <Two top={dateTime(row.handedAt)} bottom={`to ${row.handedTo}`} /> : <Pill tone="amber">Being loaded</Pill>, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>]}
            />
            {isAdding && <NewDispatch warehouse={warehouse} onClose={() => setAdding(false)} onDone={async (next) => { await change(next); setAdding(false); setOpenId(next.id) }} />}
            {open && <LoadWindow key={open.id} dispatch={open} waiting={(packed.data ?? []).filter(({ parcels }) => parcels.some(({ dispatchId }) => dispatchId !== open.id))} warehouse={warehouse} onChange={change} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}
function NewDispatch({ warehouse, onClose, onDone }: WarehouseProps & { onClose: () => void; onDone: (dispatch: DispatchDto) => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [carrier, setCarrier] = useState('')
  const [vehicle, setVehicle] = useState('')
  return (
    <Window title="New dispatch list" onClose={onClose} onSubmit={() => void run(async () => onDone(await api('/dispatches', dispatchSchema, post({ carrier, vehicle }))))} submit={busy ? 'Saving…' : 'Start loading'} isBlocked={busy || carrier.trim().length < 2}>
      <Field label="Carrier or driver"><input autoFocus className={box} value={carrier} onChange={(e) => setCarrier(e.target.value)} /></Field>
      <Field label="Vehicle number" note="Not required"><input className={box} value={vehicle} onChange={(e) => setVehicle(e.target.value)} /></Field>
      <ActionError error={error} />
    </Window>
  )
}
function LoadWindow({ dispatch, waiting, warehouse, onChange, onClose }: WarehouseProps & { dispatch: DispatchDto; waiting: OrderDto[]; onChange: (dispatch: DispatchDto) => Promise<unknown>; onClose: () => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [code, setCode] = useState('')
  const [counted, setCounted] = useState('')
  const [handedTo, setHandedTo] = useState('')
  const [seal, setSeal] = useState('')
  const at = `/dispatches/${dispatch.id}`
  const send = (path: string, body?: object) => run(async () => onChange(await api(`${at}/${path}`, dispatchSchema, post(body))))
  const isOpen = !dispatch.handedAt
  return (
    <Window wide title={`List ${dispatch.code}`} note={[dispatch.carrier, dispatch.vehicle].filter(Boolean).join(', ')} onClose={onClose}>
      {isOpen && <ScanForm busy={busy} submit="Load" isReady={code !== ''} onSubmit={() => void send('scan', { code }).then((isDone) => { if (isDone) setCode('') })}><Field label="Scan a parcel"><input autoFocus className={box} value={code} onChange={(e) => setCode(e.target.value)} /></Field></ScanForm>}
      <ActionError error={error} />
      {dispatch.parcels.map((parcel) => <Line key={parcel.id} label={`${parcel.code}, order ${parcel.externalId}, ${parcel.city}`}>{isOpen ? <button type="button" className={smallButton} disabled={busy} onClick={() => void send(`parcels/${parcel.id}/remove`)}>Take off</button> : 'Loaded'}</Line>)}
      {!dispatch.parcels.length && <p className="text-slate-500">No parcels yet.</p>}
      {isOpen && waiting.length > 0 && <p className="text-slate-500">Still waiting: {waiting.flatMap(({ parcels }) => parcels.filter(({ dispatchId }) => dispatchId !== dispatch.id).map((one) => one.code)).join(', ')}</p>}
      {isOpen && dispatch.parcels.length > 0 && (
        <Panel title="Hand over" note="Count the parcels together with the carrier.">
          <ScanForm busy={busy} submit="Hand over" isReady={number(counted) > 0 && handedTo.trim().length > 1} onSubmit={() => void send('hand-over', { parcels: number(counted), handedTo, seal })}>
            <div className="w-32"><Field label="Parcels counted"><input type="number" min={1} className={box} value={counted} onChange={(e) => setCounted(e.target.value)} /></Field></div>
            <Field label="Taken by"><input className={box} value={handedTo} onChange={(e) => setHandedTo(e.target.value)} /></Field>
            <Field label="Seal number"><input className={box} value={seal} onChange={(e) => setSeal(e.target.value)} /></Field>
          </ScanForm>
        </Panel>
      )}
      {dispatch.parcels.length > 0 && <button type="button" className={plainButton} onClick={() => downloadCsv(`dispatch-${dispatch.code}`, ['Order', 'Parcel', 'Carrier', 'City', 'Handed over'], dispatch.parcels.map(({ code: parcel, externalId, city }) => [externalId, parcel, dispatch.carrier, city, dispatch.handedAt ?? '']))}><Download className="size-4" /> Download the list</button>}
      {dispatch.handedAt && <Line label="Handed over">{dateTime(dispatch.handedAt)} to {dispatch.handedTo}{dispatch.seal && `, seal ${dispatch.seal}`}</Line>}
    </Window>
  )
}
