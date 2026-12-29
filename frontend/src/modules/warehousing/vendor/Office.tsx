import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { ClipboardCheck, ClipboardList, Gift, LayoutGrid, Mail, PackageCheck, PackageOpen, PackagePlus, PackageSearch, PauseCircle, Route as RouteIcon, ScanBarcode, TriangleAlert, Truck, Undo2, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  boardSchema, can, conditionNames, conditions, contractSchema, countTaskSchema, endContractSchema, movementSchema, quoteInputSchema, reportInputSchema, stockSchema, usageSchema, type BoardDto, type ContractDto, type CountTaskDto, type Permission, type ReportInput, type StockDto,
} from '@shared/contracts/warehousing'
import { ActionError, box, button, card, Field, PillTabs, smallButton, tones, useAction, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, dateTime, day, History, inForm, List, MovementList, rupees, StatusPill, toPaise, Two, unitsOf } from '../parts'
import { post, useScanId, useWarehouseApi } from './api'
import { read } from './forms'
import { ContractLines, UsageTable, VisitForm } from './Seller'
import { batchCell, stateCell, stockWords } from './SellerGoods'
import type { WarehouseProps } from './Setup'

/** The desk of the warehouse manager: what waits, contracts, and stock. */

type Tile = [key: keyof BoardDto, label: string, page: string, needs: Permission, icon: LucideIcon, tone: Tone]
const floor: Tile[] = [
  ['enquiries', 'Enquiries to answer', 'contracts', 'manage', Mail, 'violet'], ['arrivals', 'Arrivals to count', 'arrivals', 'floor', PackageOpen, 'blue'], ['toPutAway', 'Arrivals to put away', 'arrivals', 'floor', PackagePlus, 'blue'], ['onHold', 'Orders on hold', 'orders', 'view', PauseCircle, 'red'],
  ['toPick', 'Orders to pick', 'picking', 'floor', ScanBarcode, 'amber'], ['toPack', 'Orders being picked', 'picking', 'floor', PackageCheck, 'amber'], ['toDispatch', 'Orders to hand over', 'dispatch', 'dispatch', Truck, 'green'], ['toCount', 'Bins to count', 'stock', 'floor', ClipboardList, 'amber'],
]
const side: Tile[] = [
  ['toPutBack', 'Orders that came back', 'orders', 'floor', Undo2, 'amber'], ['returns', 'Returned items to finish', 'returns', 'floor', PackageSearch, 'amber'], ['loads', 'Vehicles to load or unload', 'loads', 'floor', RouteIcon, 'blue'],
  ['counts', 'Stock counts', 'counts', 'floor', ClipboardCheck, 'amber'], ['jobs', 'Packing jobs', 'jobs', 'floor', Gift, 'violet'], ['refills', 'Shelves to fill up', 'shelves', 'floor', LayoutGrid, 'green'],
]
export function BoardPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/board', boardSchema), [api]))
  const { reload } = state
  useEffect(() => {
    const timer = setInterval(() => void reload(), 30_000)
    return () => clearInterval(timer)
  }, [reload])
  return (
    <LoadState {...state}>
      {(board) => {
        const mine = (tiles: Tile[]) => tiles.filter(([, , , needs]) => can(warehouse.role, needs))
        const waiting = [...mine(floor), ...mine(side)].reduce((sum, [key]) => sum + board[key], 0)
        return (
          <div className="space-y-6">
            <section className="rounded-2xl bg-slate-900 p-6 text-white">
              <p className="text-sm text-slate-300">{warehouse.name}, {warehouse.city}</p>
              <h2 className="mt-1 text-2xl font-bold">{waiting ? `${waiting} ${waiting === 1 ? 'job waits' : 'jobs wait'} for you` : 'All work is done'}</h2>
              <p className="mt-1 text-sm text-slate-300">{waiting ? 'Choose a card to start. The numbers are new every half minute.' : 'New orders and arrivals show up here by themselves.'}</p>
            </section>
            {board.alarms > 0 && (
              <Link to="cold" className="flex items-center gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-700 hover:border-rose-400">
                <TriangleAlert className="size-6 shrink-0" /><span><b className="block">{board.alarms === 1 ? 'A cold room needs you' : `${board.alarms} alarms in the cold rooms`}</b><span className="text-sm">Goods can spoil. Look at it now.</span></span>
              </Link>
            )}
            <Tiles title="On the floor" tiles={mine(floor)} board={board} />
            <Tiles title="Also in the building" tiles={mine(side)} board={board} />
          </div>
        )
      }}
    </LoadState>
  )
}
const Tiles = ({ title, tiles, board }: { title: string; tiles: Tile[]; board: BoardDto }) => tiles.length > 0 && (
  <section className="space-y-3">
    <h2 className="text-lg font-bold text-slate-900">{title}</h2>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map(([key, label, page, , Icon, tone]) => (
        <Link key={key} to={page} className={`${card} flex items-start justify-between gap-3 p-5 transition hover:-translate-y-0.5 hover:border-slate-400`}>
          <span><span className={`block text-3xl font-bold ${board[key] ? 'text-slate-900' : 'text-slate-300'}`}>{board[key]}</span><span className="mt-1 block text-sm font-medium text-slate-600">{label}</span></span>
          <span className={`rounded-xl border p-2.5 ${tones[board[key] ? tone : 'grey']}`}><Icon className="size-5" /></span>
        </Link>
      ))}
    </div>
  </section>
)

/* ---------- Contracts ---------- */

export function WarehouseContractsPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/contracts', z.array(contractSchema)), [api]))
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <>
            <List
              rows={rows} label="Seller or goods" empty="No enquiries yet" words={(row) => `${row.seller.businessName} ${row.goods}`} columns={['Seller', 'Goods', 'Space', 'Time', 'Status', '']}
              cells={(row) => [
                <Two top={row.seller.businessName} bottom={`${row.seller.contactName}, +91 ${row.seller.phone}`} />, row.goods, <Two top={unitsOf(row)} bottom={row.zoneName} />, `${day(row.startDay)} – ${day(row.endDay) || 'until notice'}`,
                <div className="space-y-1"><StatusPill value={row.status} />{row.duePaise > 0 && <p className="text-xs text-slate-500">{row.status === 'quoted' ? 'Accepted, waits for the deposit' : `${rupees(row.duePaise)} not paid yet`}</p>}</div>, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>{row.status === 'enquiry' ? 'Quote' : 'Open'}</button>,
              ]}
            />
            {open && <ManageContract key={`${open.id}${open.status}`} warehouse={warehouse} contract={open} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}

type Asking = { path: 'decline' | 'suspend' | 'notice'; title: string; note: string }
const asks: Record<Asking['path'], Asking> = {
  decline: { path: 'decline', title: 'Decline', note: 'The seller reads the reason.' },
  suspend: { path: 'suspend', title: 'Suspend this contract', note: 'The seller cannot send new goods. Stock and orders that are here go on.' },
  notice: { path: 'notice', title: 'End this contract', note: 'The notice starts today. The seller takes the goods out in that time.' },
}
function ManageContract({ warehouse, contract, onChanged, onClose }: WarehouseProps & { contract: ContractDto; onChanged: () => Promise<unknown>; onClose: () => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [asking, setAsking] = useState<Asking>()
  const [isEnding, setEnding] = useState(false)
  const [reporting, setReporting] = useState<'entry' | 'exit'>()
  const at = `/contracts/${contract.id}`
  const { status } = contract
  if (status === 'enquiry' && !asking) return <QuoteWindow warehouse={warehouse} contract={contract} onClose={onClose} onDecline={() => setAsking(asks.decline)} onDone={onChanged} />
  if (reporting) return <ReportWindow warehouse={warehouse} contract={contract} when={reporting} onClose={() => setReporting(undefined)} onDone={onChanged} />
  if (isEnding) return <EndWindow warehouse={warehouse} contract={contract} onClose={() => setEnding(false)} onDone={onChanged} />
  if (asking) return <AskWindow title={asking.title} note={asking.note} submit={asking.title} onClose={() => setAsking(undefined)} onSend={async (reason) => { await api(`${at}/${asking.path}`, contractSchema, post({ reason })); await onChanged() }} />
  const ask = (path: Asking['path']) => <button type="button" className={smallButton} onClick={() => setAsking(asks[path])}>{asks[path].title}</button>
  return (
    <Window wide title={contract.seller.businessName} note={`${contract.seller.contactName} · +91 ${contract.seller.phone}`} onClose={onClose}>
      <StatusPill value={status} />
      {status === 'quoted' && contract.quoteUntil && <p className="text-slate-600">{contract.isAccepted ? 'The seller agreed and still has to pay the deposit.' : 'Waiting for the seller.'} The space is kept until {dateTime(contract.quoteUntil)}.</p>}
      <ContractLines contract={contract} />
      {contract.kind !== 'storage' && status === 'quoted' && <VisitAnswer warehouse={warehouse} contract={contract} onDone={onChanged} />}
      <ActionError error={error} />
      <div className="flex flex-wrap gap-3">
        {status === 'quoted' && ask('decline')}
        {status === 'active' && ask('suspend')}
        {status === 'suspended' && <button type="button" className={smallButton} disabled={busy} onClick={() => void run(async () => { await api(`${at}/resume`, contractSchema, post()); await onChanged() })}>Continue this contract</button>}
        {(status === 'active' || status === 'suspended') && ask('notice')}
        {contract.kind !== 'storage' && ['active', 'suspended', 'notice_given'].includes(status) && !contract.entryReport && <button type="button" className={smallButton} onClick={() => setReporting('entry')}>Write the condition at the start</button>}
        {contract.entryReport && status === 'notice_given' && !contract.exitReport && <button type="button" className={smallButton} onClick={() => setReporting('exit')}>Write the condition at the end</button>}
        {status === 'notice_given' && <button type="button" className={button} onClick={() => setEnding(true)}>Close and give the deposit back</button>}
      </div>
      <h3 className="font-bold">History</h3>
      <History events={contract.history} />
      {!['quoted', 'declined'].includes(status) && <><h3 className="font-bold">What was used</h3><UsageTable load={() => api(`${at}/usage`, usageSchema)} /></>}
    </Window>
  )
}

/** Agrees to the time the seller asked for, or names another one. */
function VisitAnswer({ warehouse, contract, onDone }: WarehouseProps & { contract: ContractDto; onDone: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const send = (at: string) => run(async () => { await api(`/contracts/${contract.id}/visit`, contractSchema, post({ at })); await onDone() })
  return (
    <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
      {contract.visitAt && !contract.isVisitSet && <div className="flex flex-wrap items-center justify-between gap-3"><p>The seller wants to come on <b>{dateTime(contract.visitAt)}</b>.</p><button type="button" className={button} disabled={busy} onClick={() => void send(contract.visitAt!)}>That is fine</button></div>}
      <VisitForm label="Set this time" onSend={send} />
      <ActionError error={error} />
    </div>
  )
}

/** The condition of a rented space, item by item. At the end the same items are looked at again. */
function ReportWindow({ warehouse, contract, when, onClose, onDone }: WarehouseProps & { contract: ContractDto; when: 'entry' | 'exit'; onClose: () => void; onDone: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [items, setItems] = useState<ReportInput['items']>(() => contract.entryReport?.map((one) => ({ ...one, note: '' })) ?? ['Floor', 'Walls', 'Shutter and locks', 'Lights'].map((item) => ({ item, condition: 'good' as const, note: '' })))
  const set = (index: number, change: Partial<ReportInput['items'][number]>) => setItems((now) => now.map((one, i) => (i === index ? { ...one, ...change } : one)))
  const save = async () => {
    if (await run(async () => { await api(`/contracts/${contract.id}/report`, contractSchema, post(read(reportInputSchema, { when, items }))); await onDone() })) onClose()
  }
  return (
    <Window wide title={when === 'entry' ? 'Condition at the start' : 'Condition at the end'} note={`${contract.zoneName}, ${contract.seller.businessName}. Look at it together. Both sides can read it, and it cannot be changed later.`} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      {items.map(({ item, condition, note }, index) => (
        <div key={index} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_3fr]">
          <Field label="Item"><input className={box} disabled={when === 'exit'} value={item} onChange={(e) => set(index, { item: e.target.value })} /></Field>
          <Field label="Condition"><select className={box} value={condition} onChange={(e) => set(index, { condition: e.target.value as typeof condition })}>{conditions.map((one) => <option key={one} value={one}>{conditionNames[one]}</option>)}</select></Field>
          <Field label="Note"><input className={box} maxLength={300} value={note} onChange={(e) => set(index, { note: e.target.value })} /></Field>
        </div>
      ))}
      {when === 'entry' && <button type="button" className={smallButton} onClick={() => setItems([...items, { item: '', condition: 'good', note: '' }])}>One more item</button>}
      <ActionError error={error} />
    </Window>
  )
}

const quoteFields = [['storagePaise', 'Each place, rack or space and day'], ['handlingPaise', 'Handling, for each unit received'], ['orderPaise', 'Each order, with one item'], ['itemPaise', 'Each further item'], ['depositPaise', 'Deposit']] as const
function QuoteWindow({ warehouse, contract, onClose, onDecline, onDone }: WarehouseProps & { contract: ContractDto; onClose: () => void; onDecline: () => void; onDone: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [amounts, setAmounts] = useState<Record<string, string>>({ storagePaise: inForm(contract.storagePaise), handlingPaise: '0', orderPaise: '0', itemPaise: '0', depositPaise: '0' })
  const [noticeDays, setNotice] = useState('30')
  const [terms, setTerms] = useState('')
  const send = async () => {
    const paise = Object.fromEntries(Object.entries(amounts).map(([name, value]) => [name, toPaise(value)]))
    if (await run(async () => { await api(`/contracts/${contract.id}/quote`, contractSchema, post(read(quoteInputSchema, { ...paise, noticeDays: Number(noticeDays), terms }))); await onDone() })) onClose()
  }
  return (
    <Window wide title={`Quote for ${contract.seller.businessName}`} note={`${contract.seller.contactName} · +91 ${contract.seller.phone}`} onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Send quote'} isBlocked={busy}>
      <ContractLines contract={contract} />
      {contract.kind !== 'storage' && <VisitAnswer warehouse={warehouse} contract={contract} onDone={onDone} />}
      <div className="grid gap-4 sm:grid-cols-3">
        {quoteFields.map(([name, label]) => <Field key={name} label={`${label}, ₹`}><input type="number" min={0} step="0.01" className={box} value={amounts[name]} onChange={(e) => setAmounts({ ...amounts, [name]: e.target.value })} /></Field>)}
        <Field label="Notice, in days"><input type="number" min={0} max={365} className={box} value={noticeDays} onChange={(e) => setNotice(e.target.value)} /></Field>
      </div>
      <Field label="Terms" note="Who insures the goods, who pays for loss and damage, working hours. The seller agrees to exactly this text."><textarea rows={5} className={box} value={terms} onChange={(e) => setTerms(e.target.value)} /></Field>
      <p className="text-slate-600">Infinity keeps the deposit until the contract ends. The space is kept for the seller for 7 days.</p>
      <ActionError error={error} />
      <button type="button" className={smallButton} onClick={onDecline}>Decline this enquiry</button>
    </Window>
  )
}

function EndWindow({ warehouse, contract, onClose, onDone }: WarehouseProps & { contract: ContractDto; onClose: () => void; onDone: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [dues, setDues] = useState('0')
  const [note, setNote] = useState('')
  const kept = toPaise(dues)
  const save = async () => {
    if (await run(async () => { await api(`/contracts/${contract.id}/end`, contractSchema, post(read(endContractSchema, { duesPaise: kept, note }))); await onDone() })) onClose()
  }
  return (
    <Window title="Close this contract" note="All goods must be out of the bins." onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Close the contract'} isBlocked={busy}>
      <p className="text-slate-600">The deposit is {rupees(contract.paidPaise)}.</p>
      <Field label="Keep for what is still owed, ₹"><input type="number" min={0} step="0.01" className={box} value={dues} onChange={(e) => setDues(e.target.value)} /></Field>
      {kept > 0 && <Field label="What is it for?" note="The seller reads this."><input className={box} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
      <p className="font-semibold">{rupees(Math.max(0, contract.paidPaise - kept))} goes back to the seller.</p>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Stock ---------- */

type Change = { kind: 'move' | 'damage' | 'correct' | 'block'; row: StockDto }
export function WarehouseStockPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const isManager = can(warehouse.role, 'manage')
  const [tab, setTab] = useState<'stock' | 'tasks' | 'movements'>('stock')
  const stock = useLoad(useCallback(() => api('/stock', z.array(stockSchema)), [api]))
  const tasks = useLoad(useCallback(async () => (can(warehouse.role, 'floor') ? api('/count-tasks', z.array(countTaskSchema)) : []), [api, warehouse.role]))
  const movements = useLoad(useCallback(async () => (isManager ? api('/movements', z.array(movementSchema)) : []), [api, isManager]))
  const [change, setChange] = useState<Change>()
  const [closing, setClosing] = useState<CountTaskDto>()
  const saved = async (rows: StockDto[]) => {
    stock.setData(rows)
    setChange(undefined)
    await movements.reload()
  }
  const act = (row: StockDto, kind: Change['kind'], label: string) => <button key={kind} type="button" className={smallButton} onClick={() => setChange({ kind, row })}>{label}</button>
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'In the bins' }, { value: 'tasks', label: 'Bins to count', count: tasks.data?.length }, ...(isManager ? [{ value: 'movements' as const, label: 'Movements' }] : [])]} />
      {tab === 'stock' && (
        <LoadState {...stock}>
          {(rows) => (
            <List
              rows={rows} label="SKU, batch, bin or seller" empty="Nothing in the bins yet" words={stockWords} columns={['Product', 'Seller', 'Batch', 'Bin', 'State', 'Quantity', '']}
              cells={(row) => [
                <Two top={row.sku} bottom={row.name} />, row.sellerName, batchCell(row), <b>{row.bin}</b>, stateCell(row), <Two top={row.quantity} bottom={row.reserved > 0 && `${row.reserved} reserved`} />,
                can(warehouse.role, 'floor') && <div className="flex flex-wrap gap-2">{act(row, 'move', 'Move')}{row.state === 'good' && act(row, 'damage', 'Damaged')}{isManager && act(row, 'correct', 'Correct')}{isManager && act(row, 'block', row.isBlocked ? 'Unblock batch' : 'Block batch')}</div>,
              ]}
            />
          )}
        </LoadState>
      )}
      {tab === 'tasks' && (
        <LoadState {...tasks}>
          {(rows) => (
            <List
              rows={rows} empty="No bin has to be counted" words={(row) => `${row.bin} ${row.sku}`} note="Something was missing here. New orders do not use this product in this bin until a manager closes the count." columns={['Bin', 'Product', 'Why', 'Since', '']}
              cells={(row) => [<b>{row.bin}</b>, row.sku, row.reason, dateTime(row.createdAt), isManager && <button type="button" className={smallButton} onClick={() => setClosing(row)}>Close the count</button>]}
            />
          )}
        </LoadState>
      )}
      {tab === 'movements' && <LoadState {...movements}>{(rows) => <MovementList movements={rows} />}</LoadState>}
      {change && <ChangeStock key={change.row.id} {...change} warehouse={warehouse} onClose={() => setChange(undefined)} onSaved={saved} />}
      {closing && <AskWindow title={`Close the count of ${closing.bin}`} note={`Count ${closing.sku} in ${closing.bin} first, and correct the stock if the number is wrong.`} submit="The number is right now" asks={false} onClose={() => setClosing(undefined)} onSend={async () => tasks.setData(await api(`/count-tasks/${closing.id}/close`, z.array(countTaskSchema), post()))} />}
    </div>
  )
}

const changes = {
  move: { title: 'Move', note: 'Only what is not reserved for orders can be moved.', submit: 'Move', needsReason: false },
  damage: { title: 'Mark as damaged', note: 'It stays in its bin, but no order gets it.', submit: 'Mark as damaged', needsReason: true },
  correct: { title: 'Correct the number', note: 'Enter what is really in the bin. The difference is saved as a movement with your name.', submit: 'Correct', needsReason: true },
  block: { title: 'Batch', note: 'A blocked batch is not promised to new orders, in any bin.', submit: 'Save', needsReason: true },
}
function ChangeStock({ kind, row, warehouse, onClose, onSaved }: Change & WarehouseProps & { onClose: () => void; onSaved: (rows: StockDto[]) => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const [quantity, setQuantity] = useState(String(kind === 'correct' ? row.quantity : row.quantity - row.reserved))
  const [toBin, setBin] = useState('')
  const [reason, setReason] = useState('')
  const { title, note, submit, needsReason } = changes[kind]
  const shared = { scanId, stockId: row.id, quantity: Number(quantity) }
  const send = () => run(async () => {
    const [path, body] = kind === 'block' ? [`/batches/${row.batchId}/block`, { isBlocked: !row.isBlocked, reason }] : [`/stock/${kind}`, kind === 'move' ? { ...shared, toBin } : { ...shared, reason }]
    await onSaved(await api(path, z.array(stockSchema), post(body)))
  })
  return (
    <Window title={kind === 'block' ? (row.isBlocked ? 'Unblock the batch' : 'Block the batch') : title} note={`${row.sku}, ${row.batch || 'no batch'}, bin ${row.bin}`} onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Saving…' : submit} isBlocked={busy || (needsReason ? reason.trim().length < 3 : !toBin)}>
      <p className="text-slate-600">{note}</p>
      {kind !== 'block' && <Field label={kind === 'correct' ? 'Counted in the bin' : 'Quantity'}><input type="number" min={kind === 'correct' ? 0 : 1} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>}
      {kind === 'move' && <Field label="To bin" note="Scan or type it."><input autoFocus className={box} value={toBin} onChange={(e) => setBin(e.target.value.toUpperCase())} /></Field>}
      {needsReason && <Field label="Reason"><textarea rows={3} maxLength={300} className={box} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      <ActionError error={error} />
    </Window>
  )
}
