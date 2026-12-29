import { useState } from 'react'
import { z } from 'zod'
import { Pencil, Trash2 } from 'lucide-react'
import {
  ANSWER_HOURS, contractSchema, goodsNames, inboundInputSchema, inboundSchema, movementSchema, productInputSchema, productSchema, stockSchema, storableGoods, type ContractDto, type InboundDto, type ProductDto, type ProductInput, type StockDto,
} from '@shared/contracts/warehousing'
import { ActionError, AddButton, box, button, Field, IconButton, Pill, PillTabs, plainButton, smallButton, StatCards, Switch, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, dateTime, day, fromTenths, History, Line, List, MovementList, StatusPill, toTenths, Two } from '../parts'
import { post, sellerApi } from './api'
import { read } from './forms'

/** What a seller sells, where it is, and what is on its way to the warehouse. */

const fetchProducts = () => sellerApi('/products', z.array(productSchema))
const fetchStock = () => sellerApi('/stock', z.array(stockSchema))
const fetchMovements = () => sellerApi('/movements', z.array(movementSchema))

export function ProductsPage() {
  const state = useLoad(fetchProducts)
  const [editing, setEditing] = useState<ProductDto | 'new'>()
  return (
    <LoadState {...state}>
      {(products) => {
        const sum = (field: 'onHand' | 'reserved' | 'available') => products.reduce((total, one) => total + one[field], 0)
        return (
          <div className="space-y-6">
            <StatCards stats={[{ label: 'On hand', value: sum('onHand') }, { label: 'Reserved for orders', value: sum('reserved') }, { label: 'Available', value: sum('available') }, { label: 'Running low', value: products.filter(({ isLow }) => isLow).length }]} />
            <List
              rows={products} label="SKU, name or barcode" empty="Add the products you want to store" words={(row) => `${row.sku} ${row.name} ${row.barcode}`} tools={<AddButton label="Add product" onClick={() => setEditing('new')} />}
              note="Available is what is on hand, less what is reserved for orders, less what is damaged, blocked or expired."
              columns={['Product', 'Kind', 'On hand', 'Reserved', 'Blocked', 'On the road', 'Available', '']}
              cells={(row) => [
                <Two top={row.sku} bottom={row.name} />, goodsNames[row.goodsType], row.onHand, row.reserved, row.blocked, row.inTransit,
                <div className="flex items-center gap-2"><b>{row.available}</b>{row.isLow && <Pill tone="red">Low</Pill>}{!row.isActive && <Pill>Off</Pill>}</div>, <IconButton icon={Pencil} label={`Change ${row.sku}`} onClick={() => setEditing(row)} />,
              ]}
            />
            {editing && <ProductWindow product={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} onSaved={state.setData} />}
          </div>
        )
      }}
    </LoadState>
  )
}

function ProductWindow({ product, onClose, onSaved }: { product?: ProductDto; onClose: () => void; onSaved: (products: ProductDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState<ProductInput>(product ?? { sku: '', name: '', barcode: '', goodsType: 'general', hasExpiry: false, unitGrams: 0, lowStockAt: 0, isActive: true, isHygiene: false, safetyStock: 0, maxTenths: null })
  const [warmest, setWarmest] = useState(fromTenths(product?.maxTenths))
  const set = (change: Partial<ProductInput>) => setValues((now) => ({ ...now, ...change }))
  const save = async () => {
    const isDone = await run(async () => onSaved(await sellerApi(product ? `/products/${product.id}` : '/products', z.array(productSchema), { method: product ? 'PUT' : 'POST', body: read(productInputSchema, { ...values, maxTenths: toTenths(warmest) }) })))
    if (isDone) onClose()
  }
  return (
    <Window title={product ? `Change ${product.sku}` : 'Add product'} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <Field label="SKU" note="Your own short code. It is unique in your list."><input className={box} value={values.sku} onChange={(e) => set({ sku: e.target.value.toUpperCase() })} /></Field>
      <Field label="Name"><input className={box} value={values.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Barcode" note="What a scanner reads on the pack. Empty: the SKU is used."><input className={box} value={values.barcode} onChange={(e) => set({ barcode: e.target.value })} /></Field>
      <Field label="Kind of goods"><select className={box} value={values.goodsType} onChange={(e) => set({ goodsType: e.target.value as ProductInput['goodsType'] })}>{storableGoods.map((type) => <option key={type} value={type}>{goodsNames[type]}</option>)}</select></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Weight of one, in grams" note="Used to check parcels. 0: not known."><input type="number" min={0} className={box} value={values.unitGrams} onChange={(e) => set({ unitGrams: Number(e.target.value) })} /></Field>
        <Field label="Low stock at" note="0: no mark."><input type="number" min={0} className={box} value={values.lowStockAt} onChange={(e) => set({ lowStockAt: Number(e.target.value) })} /></Field>
        <Field label="Keep back from other shops" note={product ? `Offer at most ${product.forChannels} in all shops together.` : 'So two shops never sell the last one.'}><input type="number" min={0} className={box} value={values.safetyStock} onChange={(e) => set({ safetyStock: Number(e.target.value) })} /></Field>
        <Field label="Must stay below, in °C" note="Only for cold goods. Then only a cold room takes it."><input type="number" step="0.1" className={box} value={warmest} onChange={(e) => setWarmest(e.target.value)} /></Field>
      </div>
      <div className="flex items-center justify-between">It has an expiry date <Switch label="It has an expiry date" on={values.hasExpiry} onChange={(hasExpiry) => set({ hasExpiry })} /></div>
      <div className="flex items-center justify-between">Hygiene item: a return is never sold again <Switch label="Hygiene item" on={values.isHygiene === true} onChange={(isHygiene) => set({ isHygiene })} /></div>
      <div className="flex items-center justify-between">Active <Switch label="Active" on={values.isActive} onChange={(isActive) => set({ isActive })} /></div>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Where it is ---------- */

/** The rows of a stock list, the same for a seller and a warehouse. */
export const stockWords = (row: StockDto) => `${row.sku} ${row.name} ${row.barcode} ${row.batch} ${row.bin} ${row.sellerName}`
export const batchCell = ({ batch, expiresOn, isBlocked }: StockDto) => (
  <div className="space-y-1"><Two top={batch || '—'} bottom={expiresOn && `Expires ${day(expiresOn)}`} />{isBlocked && <Pill tone="red">Blocked</Pill>}</div>
)
export const stateCell = ({ state }: StockDto) => <Pill tone={state === 'good' ? 'green' : 'red'}>{state === 'good' ? 'Good' : 'Damaged'}</Pill>

export function SellerStockPage() {
  const [tab, setTab] = useState<'stock' | 'movements'>('stock')
  const stock = useLoad(fetchStock)
  const movements = useLoad(fetchMovements)
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'In the bins' }, { value: 'movements', label: 'Movements' }]} />
      {tab === 'movements' ? <LoadState {...movements}>{(rows) => <MovementList movements={rows} />}</LoadState> : (
        <LoadState {...stock}>
          {(rows) => (
            <List
              rows={rows} label="SKU, batch or bin" empty="Nothing in stock yet" words={stockWords} columns={['Product', 'Batch', 'Warehouse', 'State', 'Quantity', 'Reserved']}
              cells={(row) => [<Two top={row.sku} bottom={row.name} />, batchCell(row), <Two top={row.warehouseName} bottom={`Bin ${row.bin}`} />, stateCell(row), row.quantity, row.reserved]}
            />
          )}
        </LoadState>
      )}
    </div>
  )
}

/* ---------- Arrivals ---------- */

const fetchInbounds = () => sellerApi('/inbounds', z.array(inboundSchema))
const fetchPlan = async () => {
  const [contracts, products] = await Promise.all([sellerApi('/contracts', z.array(contractSchema)), fetchProducts()])
  return { contracts: contracts.filter(({ status, kind }) => kind === 'storage' && (status === 'active' || status === 'notice_given')), products: products.filter(({ isActive }) => isActive) }
}

/** Planned beside counted, for both sides. */
export function CountedLines({ inbound }: { inbound: InboundDto }) {
  const photos = inbound.counted.flatMap((one) => one.photos)
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500"><tr><th className="py-2">Product</th><th>Planned</th><th>Good</th><th>Damaged</th><th>Difference</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {inbound.products.map((one) => (
              <tr key={one.productId}>
                <td className="py-2"><Two top={one.sku} bottom={one.name} /></td><td>{one.planned}</td><td>{one.good}</td><td>{one.damaged}</td>
                <td>{inbound.checkedAt && one.difference !== 0 ? <b className="text-rose-700">{one.difference > 0 ? `+${one.difference}` : one.difference}</b> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {photos.length > 0 && <div className="flex flex-wrap gap-3">{photos.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt="Damage" className="size-24 rounded-xl border border-slate-200 object-cover" /></a>)}</div>}
    </div>
  )
}

export function SellerArrivalsPage() {
  const state = useLoad(fetchInbounds)
  const [openId, setOpenId] = useState<string>()
  const [isPlanning, setPlanning] = useState(false)
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <>
            <List
              rows={rows} label="Number or warehouse" empty="Nothing planned yet" words={(row) => `${row.code} ${row.warehouse.name}`} tools={<AddButton label="Send goods" onClick={() => setPlanning(true)} />}
              note="Tell the warehouse what you send. It counts everything, and your stock goes up when the goods are in their bins." columns={['Number', 'Warehouse', 'Expected', 'Items', 'Status', '']}
              cells={(row) => [<b>{row.code}</b>, row.warehouse.name, dateTime(row.expectedAt), row.products.reduce((sum, { planned }) => sum + planned, 0), <StatusPill value={row.status} />, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>{row.status === 'difference_found' ? 'Answer' : 'Open'}</button>]}
            />
            {isPlanning && <PlanWindow onClose={() => setPlanning(false)} onDone={async () => { await state.reload(); setPlanning(false) }} />}
            {open && <ArrivalWindow key={open.id} inbound={open} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}

function ArrivalWindow({ inbound, onChanged, onClose }: { inbound: InboundDto; onChanged: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [isCancelling, setCancelling] = useState(false)
  const [note, setNote] = useState('')
  const at = `/inbounds/${inbound.id}`
  const answer = (choice: 'accept' | 'recount') => run(async () => { await sellerApi(`${at}/answer`, inboundSchema, post({ answer: choice, note })); await onChanged() })
  if (isCancelling) {
    return <AskWindow title="Cancel this delivery" note="The warehouse no longer expects these goods." submit="Cancel delivery" onClose={() => setCancelling(false)} onSend={async (reason) => { await sellerApi(`${at}/cancel`, inboundSchema, post({ reason })); await onChanged() }} />
  }
  return (
    <Window wide title={inbound.code} note={`${inbound.warehouse.name}, expected ${dateTime(inbound.expectedAt)}`} onClose={onClose}>
      <StatusPill value={inbound.status} />
      <CountedLines inbound={inbound} />
      {inbound.status === 'difference_found' && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-slate-700">The count differs from your plan, or something is damaged. After {ANSWER_HOURS} hours without an answer the warehouse goes on with its count.</p>
          <Field label="Note to the warehouse"><input className={box} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={button} disabled={busy} onClick={() => void answer('accept')}>Accept the count</button>
            <button type="button" className={plainButton} disabled={busy} onClick={() => void answer('recount')}>Ask for a recount</button>
          </div>
        </div>
      )}
      <ActionError error={error} />
      {inbound.vehicle && <Line label="Vehicle">{inbound.vehicle}</Line>}
      {inbound.note && <Line label="Note">{inbound.note}</Line>}
      <History events={inbound.history} />
      {inbound.status === 'planned' && <button type="button" className={smallButton} onClick={() => setCancelling(true)}>Cancel this delivery</button>}
    </Window>
  )
}

function PlanWindow({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const state = useLoad(fetchPlan)
  return state.data ? <PlanForm {...state.data} onClose={onClose} onDone={onDone} /> : <Window title="Send goods" onClose={onClose}><LoadState {...state}>{() => null}</LoadState></Window>
}
/** The value of a date and time field, in the time of this computer. */
const inField = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

function PlanForm({ contracts, products, onClose, onDone }: { contracts: ContractDto[]; products: ProductDto[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [key] = useState(() => crypto.randomUUID())
  const [contractId, setContract] = useState(contracts[0]?.id ?? '')
  const [expectedAt, setExpected] = useState(() => inField(new Date(Date.now() + 86_400_000)))
  const [vehicle, setVehicle] = useState('')
  const [note, setNote] = useState('')
  const [lines, setLines] = useState([{ productId: '', quantity: '1' }])
  const setLine = (index: number, change: object) => setLines((now) => now.map((line, i) => (i === index ? { ...line, ...change } : line)))
  if (!contracts.length || !products.length) {
    return <Window title="Send goods" onClose={onClose}><p className="text-slate-600">{contracts.length ? 'Add your products first.' : 'You need a running storage contract first.'}</p></Window>
  }
  const send = () => run(async () => {
    const chosen = lines.filter(({ productId }) => productId).map(({ productId, quantity }) => ({ productId, quantity: Number(quantity) }))
    await sellerApi('/inbounds', inboundSchema, { method: 'POST', key, body: read(inboundInputSchema, { contractId, expectedAt: new Date(expectedAt).toISOString(), vehicle, note, lines: chosen }) })
    await onDone()
  })
  return (
    <Window wide title="Send goods" onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Tell the warehouse'} isBlocked={busy || !expectedAt}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="To"><select className={box} value={contractId} onChange={(e) => setContract(e.target.value)}>{contracts.map((one) => <option key={one.id} value={one.id}>{one.warehouse.name}, {one.zoneName}</option>)}</select></Field>
        <Field label="Arrives about"><input type="datetime-local" className={box} value={expectedAt} onChange={(e) => setExpected(e.target.value)} /></Field>
      </div>
      {lines.map((line, index) => (
        <div key={index} className="flex items-end gap-3">
          <div className="flex-1"><Field label={`Product ${index + 1}`}><select className={box} value={line.productId} onChange={(e) => setLine(index, { productId: e.target.value })}><option value="">Choose</option>{products.map((one) => <option key={one.id} value={one.id}>{one.sku}, {one.name}</option>)}</select></Field></div>
          <div className="w-28"><Field label="Quantity"><input type="number" min={1} className={box} value={line.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} /></Field></div>
          <IconButton icon={Trash2} label="Remove this product" tone="red" disabled={lines.length === 1} onClick={() => setLines((now) => now.filter((_, i) => i !== index))} />
        </div>
      ))}
      <button type="button" className={smallButton} onClick={() => setLines((now) => [...now, { productId: '', quantity: '1' }])}>One more product</button>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Vehicle number" note="Not required"><input className={box} value={vehicle} onChange={(e) => setVehicle(e.target.value)} /></Field>
        <Field label="Note" note="Not required"><input className={box} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <ActionError error={error} />
    </Window>
  )
}
