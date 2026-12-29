import { useState } from 'react'
import { z } from 'zod'
import { Trash2, UserPlus } from 'lucide-react'
import type { AccountDto } from '@shared/contracts/accounts'
import { contractSchema, invoiceDetailSchema, invoiceSchema, productSchema, stockSchema, type ContractDto, type ProductDto, type StockDto } from '@shared/contracts/warehousing'
import {
  countResultSchema, decisionNames, decisions, jobInputSchema, jobSchema, loadSchema, personInputSchema, personSchema, releaseInputSchema, roomSchema, sellerReturnsSchema, transferInputSchema, type JobDto, type PersonDto,
} from '@shared/contracts/warehousing/work'
import { ActionError, AddButton, box, button, Field, IconButton, Panel, Pill, PillTabs, plainButton, smallButton, StatCards, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { InvoiceList } from '../Invoices'
import { AskWindow, dateTime, day, Line, List, rupees, Two } from '../parts'
import { post, sellerApi, useScanId } from './api'
import { read } from './forms'
import { PayDue } from './Seller'
import { alarmTitle, GradePill, JobPill, JobView, LoadPill, LoadView, loadWords, ReturnView, RoomCard, unitsOn } from './WorkParts'

/** The rest of what a seller does: invoices, returns, moving goods, packing jobs, counts and cold rooms. */

const fetchContracts = () => sellerApi('/contracts', z.array(contractSchema))
const openButton = (label: string, onClick: () => void) => <button type="button" className={smallButton} onClick={onClick}>{label}</button>

/* ---------- Invoices ---------- */

const fetchInvoices = () => sellerApi('/invoices', z.array(invoiceSchema))
const fetchInvoice = (id: string) => sellerApi(`/invoices/${id}`, invoiceDetailSchema)
export function SellerInvoicesPage({ account }: { account: AccountDto }) {
  const contracts = useLoad(fetchContracts)
  const [paid, setPaid] = useState(0)
  const due = contracts.data?.filter(({ duePaise, status }) => duePaise > 0 && status !== 'quoted') ?? []
  return <InvoiceList key={paid} load={fetchInvoices} loadOne={fetchInvoice} note="One invoice for each contract and month. Open it to see every arrival and order behind it." top={due.length > 0 && <div className="space-y-4">{due.map((one) => <PayDue key={one.id} account={account} contract={one} onPaid={async () => { await contracts.reload(); setPaid((now) => now + 1) }} />)}</div>} />
}

/* ---------- Returns ---------- */

const fetchReturns = () => sellerApi('/returns', sellerReturnsSchema)
export function SellerReturnsPage() {
  const state = useLoad(fetchReturns)
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [openId, setOpenId] = useState<string>()
  const send = (path: string, body: object, method: 'POST' | 'PUT' = 'POST') => run(async () => state.setData(await sellerApi(`/returns/${path}`, sellerReturnsSchema, { method, body })))
  return (
    <LoadState {...state}>
      {({ rule, items }) => {
        const isOpen = (one: (typeof items)[number]) => !one.decision && !one.doneAt
        const open = items.find(({ id }) => id === openId)
        return (
          <div className="space-y-6">
            <Panel title="When I do not answer" note="After 7 days the warehouse does this with an item that cannot be sold.">
              <PillTabs value={rule} onChange={(next) => void send('rule', { rule: next }, 'PUT')} tabs={[{ value: 'send_back', label: decisionNames.send_back }, { value: 'dispose', label: decisionNames.dispose }]} />
            </Panel>
            <ActionError error={error} />
            <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'open', label: 'Your decision', count: items.filter(isOpen).length }, { value: 'done', label: 'Decided' }]} />
            <List
              rows={items.filter((one) => isOpen(one) === (tab === 'open'))} label="Item or order" empty={tab === 'open' ? 'Nothing waits for you' : 'Nothing came back yet'} words={(row) => `${row.sku} ${row.name} ${row.externalId} ${row.code}`} columns={['Photo', 'Item', 'Warehouse', 'Grade', tab === 'open' ? 'Decide until' : 'What happens', '']}
              cells={(row) => [
                row.photos[0] ? <img src={photoUrl(row.photos[0])} alt="" className="size-12 rounded-xl border border-slate-200 bg-slate-100 object-cover" /> : '', <Two top={`${row.quantity} × ${row.sku}`} bottom={`Order ${row.externalId}`} />, row.warehouse.name, <GradePill value={row.grade} />,
                tab === 'open' ? day(row.decideBy.slice(0, 10)) : row.result || (row.decision && decisionNames[row.decision]), openButton(tab === 'open' ? 'Decide' : 'Open', () => setOpenId(row.id)),
              ]}
            />
            {open && (
              <Window wide title={`${open.quantity} × ${open.name}`} note={open.code} onClose={() => setOpenId(undefined)}>
                <ReturnView one={open} />
                <ActionError error={error} />
                {isOpen(open) && <div className="flex flex-wrap gap-3">{decisions.filter((one) => one !== 'repair' || open.mayRepair).map((decision, i) => <button key={decision} type="button" className={i ? plainButton : button} disabled={busy} onClick={() => void send(`${open.id}/decide`, { decision }).then((isDone) => { if (isDone) setOpenId(undefined) })}>{decisionNames[decision]}</button>)}</div>}
              </Window>
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

/* ---------- Counts and cold rooms ---------- */

const fetchCounts = () => sellerApi('/counts', z.array(countResultSchema))
export function SellerCountsPage() {
  const state = useLoad(fetchCounts)
  return (
    <LoadState {...state}>
      {(rows) => {
        const right = rows.filter(({ expected, counted }) => expected === counted).length
        return (
          <div className="space-y-6">
            <StatCards stats={[{ label: 'Bins counted', value: rows.length }, { label: 'Exactly right', value: rows.length ? `${Math.round((right / rows.length) * 100)} %` : '—' }, { label: 'Differences', value: rows.length - right }]} />
            <List rows={rows} label="SKU, bin or warehouse" empty="The warehouse has not counted your goods yet" words={(row) => `${row.sku} ${row.bin} ${row.warehouseName}`} columns={['When', 'Product', 'Where', 'Expected', 'Counted', 'Result']} cells={(row) => [dateTime(row.closedAt), <Two top={row.sku} bottom={row.batch} />, <Two top={row.warehouseName} bottom={`Bin ${row.bin}`} />, row.expected, <b>{row.counted}</b>, row.expected === row.counted ? <Pill tone="green">Right</Pill> : <Two top={<Pill tone="amber">{row.isCorrected ? 'Corrected' : 'Not changed'}</Pill>} bottom={row.note} />]} />
          </div>
        )
      }}
    </LoadState>
  )
}

const fetchRooms = () => sellerApi('/cold-rooms', z.array(roomSchema))
export function SellerColdPage() {
  const state = useLoad(fetchRooms)
  return (
    <LoadState {...state}>
      {(rooms) => {
        const alarms = rooms.flatMap((room) => room.alarms)
        return (
          <div className="space-y-6">
            {!rooms.length && <Panel title="No cold room yet"><p className="text-sm text-slate-600">Rent a zone that is cooled, and you see its temperature and every alarm here.</p></Panel>}
            <div className="grid gap-6 xl:grid-cols-2">{rooms.map((room) => <RoomCard key={room.zoneId} room={room} />)}</div>
            {alarms.length > 0 && <Panel title="Alarms">{alarms.map((one) => <Line key={one.id} label={`${dateTime(one.createdAt)}, ${alarmTitle(one)}`}>{one.closedAt ? one.action : 'Open. The warehouse is told.'}{one.kind === 'temperature' && one.closedAt && (one.isSafe ? ' (goods safe)' : ' (goods blocked)')}</Line>)}</Panel>}
          </div>
        )
      }}
    </LoadState>
  )
}

/* ---------- Moving and collecting ---------- */

const fetchLoads = () => sellerApi('/loads', z.array(loadSchema))
const fetchPeople = () => sellerApi('/people', z.array(personSchema))
/** What the forms need: warehouses with a running contract, the products, and the stock. */
const fetchWork = async () => {
  const [contracts, products, stock] = await Promise.all([fetchContracts(), sellerApi('/products', z.array(productSchema)), sellerApi('/stock', z.array(stockSchema))])
  const running = contracts.filter(({ status, kind }) => kind === 'storage' && ['active', 'suspended', 'notice_given'].includes(status))
  return { places: [...new Map(running.map(({ warehouse }) => [warehouse.id, warehouse])).values()], products: products.filter(({ isActive }) => isActive), stock }
}
type Place = ContractDto['warehouse']
type Work = { places: Place[]; products: ProductDto[]; stock: StockDto[] }
const isFree = (row: StockDto, place: Place | undefined) => row.warehouseName === place?.name && row.state === 'good' && !row.isBlocked
const freeOf = (stock: StockDto[], place: Place | undefined, test: (row: StockDto) => boolean) => stock.filter((row) => isFree(row, place) && test(row)).reduce((sum, row) => sum + row.quantity - row.reserved, 0)
const PlaceSelect = ({ label, places, value, onChange }: { label: string; places: Place[]; value: string; onChange: (id: string) => void }) => <Field label={label}><select className={box} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Choose</option>{places.map(({ id, name, city }) => <option key={id} value={id}>{name}, {city}</option>)}</select></Field>

export function SellerLoadsPage() {
  const state = useLoad(fetchLoads)
  const people = useLoad(fetchPeople)
  const work = useLoad(fetchWork)
  const [tab, setTab] = useState<'loads' | 'people'>('loads')
  const [adding, setAdding] = useState<'transfer' | 'release' | 'person'>()
  const [openId, setOpenId] = useState<string>()
  const [cancelling, setCancelling] = useState<string>()
  const { run, busy, error } = useAction()
  if (cancelling) return <AskWindow title="Cancel" note="The goods stay where they are." submit="Cancel it" onClose={() => setCancelling(undefined)} onSend={async (reason) => { await sellerApi(`/loads/${cancelling}/cancel`, loadSchema, post({ reason })); await state.reload() }} />
  const done = () => { setAdding(undefined); void work.reload() }
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <div className="space-y-6">
            <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'loads', label: 'Transfers and collections' }, { value: 'people', label: 'Who may collect', count: people.data?.length }]} />
            <ActionError error={error} />
            {tab === 'loads' ? (
              <List
                rows={rows} label="Number, place or vehicle" empty="Bring stock closer to your buyers, or let somebody collect a whole lot" words={loadWords} columns={['Number', 'Way', 'Units', 'Status', '']}
                tools={<><button type="button" className={plainButton} disabled={!work.data} onClick={() => setAdding('release')}>Let somebody collect</button><button type="button" className={button} disabled={!work.data} onClick={() => setAdding('transfer')}>Move to another warehouse</button></>}
                cells={(row) => [<Two top={row.code} bottom={dateTime(row.createdAt)} />, <Two top={row.to?.name ?? `${row.person?.name} collects`} bottom={`from ${row.from.name}`} />, unitsOn(row), <LoadPill value={row.status} />, openButton('Open', () => setOpenId(row.id))]}
              />
            ) : (
              <LoadState {...people}>
                {(list) => <List rows={list} label="Name or phone" empty="Add the first person" words={(row) => `${row.name} ${row.phone}`} note="The warehouse gives your goods only to these people." tools={<AddButton label="Add a person" onClick={() => setAdding('person')} />} columns={['Name', 'Phone', '']} cells={(row) => [<b>{row.name}</b>, `+91 ${row.phone}`, <IconButton icon={Trash2} tone="red" label={`Remove ${row.name}`} disabled={busy} onClick={() => void run(async () => people.setData(await sellerApi(`/people/${row.id}/remove`, z.array(personSchema), post())))} />]} />}
              </LoadState>
            )}
            {open && <Window wide title={open.code} onClose={() => setOpenId(undefined)}><LoadView load={open} />{open.status === 'requested' && openButton('Cancel', () => setCancelling(open.id))}</Window>}
            {adding === 'person' && <PersonWindow onClose={() => setAdding(undefined)} onSaved={people.setData} />}
            {adding === 'transfer' && work.data && <TransferWindow {...work.data} onClose={() => setAdding(undefined)} onDone={(next) => { state.setData(next); done() }} />}
            {adding === 'release' && work.data && <ReleaseWindow {...work.data} people={people.data ?? []} onPerson={() => setAdding('person')} onClose={() => setAdding(undefined)} onDone={(next) => { state.setData(next); done() }} />}
          </div>
        )
      }}
    </LoadState>
  )
}
type LoadDtos = z.infer<typeof loadSchema>[]
function PersonWindow({ onClose, onSaved }: { onClose: () => void; onSaved: (people: PersonDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({ name: '', phone: '' })
  const save = async () => { if (await run(async () => onSaved(await sellerApi('/people', z.array(personSchema), post(read(personInputSchema, values)))))) onClose() }
  return (
    <Window title="Who may collect" onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Add'} isBlocked={busy}>
      <Field label="Name"><input autoFocus className={box} value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} /></Field>
      <Field label="Phone"><input className={box} maxLength={10} value={values.phone} onChange={(e) => setValues({ ...values, phone: e.target.value })} /></Field>
      <ActionError error={error} />
    </Window>
  )
}
/** One number for each product and each place it goes to. */
function TransferWindow({ places, products, stock, onClose, onDone }: Work & { onClose: () => void; onDone: (loads: LoadDtos) => void }) {
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const [from, setFrom] = useState('')
  const [wanted, setWanted] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const place = places.find(({ id }) => id === from)
  const others = places.filter(({ id }) => id !== from)
  const rows = products.map((product) => ({ product, free: freeOf(stock, place, ({ productId }) => productId === product.id) })).filter(({ free }) => free > 0)
  const send = () => run(async () => {
    const stops = others.map(({ id }) => ({ toWarehouseId: id, lines: rows.map(({ product }) => ({ productId: product.id, quantity: Number(wanted[`${id}${product.id}`] ?? 0) })).filter(({ quantity }) => quantity > 0) })).filter(({ lines }) => lines.length)
    if (!stops.length) throw new Error('Enter how many go to which warehouse.')
    onDone(await sellerApi('/loads/transfer', z.array(loadSchema), post(read(transferInputSchema, { scanId, fromWarehouseId: from, note, stops }))))
  })
  return (
    <Window wide title="Move to another warehouse" note="You need a running contract in both places." onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Ask for the transfer'} isBlocked={busy || !from}>
      <PlaceSelect label="From" places={places} value={from} onChange={(id) => { setFrom(id); setWanted({}) }} />
      {place && !others.length && <p className="text-slate-600">Rent space in another warehouse first.</p>}
      {place && others.length > 0 && (rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-xs text-slate-500"><tr><th className="py-2">Product</th><th className="px-2">Free here</th>{others.map(({ id, name }) => <th key={id} className="px-2">To {name}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map(({ product, free }) => <tr key={product.id}><td className="py-2"><Two top={product.sku} bottom={product.name} /></td><td className="px-2">{free}</td>{others.map(({ id, name }) => <td key={id} className="px-2 py-2"><input type="number" min={0} aria-label={`${product.sku} to ${name}`} className={box} value={wanted[`${id}${product.id}`] ?? ''} onChange={(e) => setWanted({ ...wanted, [`${id}${product.id}`]: e.target.value })} /></td>)}</tr>)}</tbody>
          </table>
          {others.length > 1 && <p className="mt-2 text-xs text-slate-500">When there is not enough for all places, each one gets its fair share.</p>}
        </div>
      ) : <p className="text-slate-600">Nothing is free in this warehouse.</p>)}
      <Field label="Note" note="Not required"><input className={box} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <ActionError error={error} />
    </Window>
  )
}
function ReleaseWindow({ places, stock, people, onPerson, onClose, onDone }: Work & { people: PersonDto[]; onPerson: () => void; onClose: () => void; onDone: (loads: LoadDtos) => void }) {
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const [at, setAt] = useState('')
  const [personId, setPerson] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [wanted, setWanted] = useState<Record<string, string>>({})
  const place = places.find(({ id }) => id === at)
  const lots = [...new Map(stock.filter((row) => isFree(row, place)).map((row) => [row.batchId, row])).values()].map((row) => ({ ...row, free: freeOf(stock, place, ({ batchId }) => batchId === row.batchId) })).filter(({ free }) => free > 0)
  const send = () => run(async () => {
    const lines = Object.entries(wanted).map(([batchId, quantity]) => ({ batchId, quantity: Number(quantity) })).filter(({ quantity }) => quantity > 0)
    onDone(await sellerApi('/loads/release', z.array(loadSchema), post(read(releaseInputSchema, { scanId, warehouseId: at, personId, vehicle, lines }))))
  })
  return (
    <Window wide title="Let somebody collect" note="Each batch is kept apart. The warehouse checks the ID at the gate." onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Release these goods'} isBlocked={busy || !at || !personId}>
      <div className="grid gap-4 sm:grid-cols-3">
        <PlaceSelect label="Warehouse" places={places} value={at} onChange={(id) => { setAt(id); setWanted({}) }} />
        <Field label="Who collects?"><select className={box} value={personId} onChange={(e) => setPerson(e.target.value)}><option value="">Choose</option>{people.map(({ id, name, phone }) => <option key={id} value={id}>{name}, {phone}</option>)}</select></Field>
        <Field label="Vehicle number" note="Not required"><input className={box} value={vehicle} onChange={(e) => setVehicle(e.target.value.toUpperCase())} /></Field>
      </div>
      {!people.length && <button type="button" className={plainButton} onClick={onPerson}><UserPlus className="size-4" /> Add a person first</button>}
      {place && !lots.length && <p className="text-slate-600">Nothing is free in this warehouse.</p>}
      {lots.map((lot) => <div key={lot.batchId} className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3"><Two top={`${lot.sku}, ${lot.name}`} bottom={[lot.batch && `Batch ${lot.batch}`, lot.expiresOn && `expires ${day(lot.expiresOn)}`, `${lot.free} free`].filter(Boolean).join(' · ')} /><input type="number" min={0} max={lot.free} aria-label={`How many of ${lot.sku} ${lot.batch}`} className={`${box} max-w-32`} value={wanted[lot.batchId] ?? ''} onChange={(e) => setWanted({ ...wanted, [lot.batchId]: e.target.value })} /></div>)}
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Packing jobs ---------- */

const fetchJobs = () => sellerApi('/jobs', z.array(jobSchema))
export function SellerJobsPage() {
  const state = useLoad(fetchJobs)
  const work = useLoad(fetchWork)
  const { run, busy, error } = useAction()
  const [isAdding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string>()
  const [asks, setAsks] = useState<{ job: JobDto; step: 'answer' | 'stop' }>()
  const send = async (job: JobDto, step: string, body: object) => { await sellerApi(`/jobs/${job.id}/${step}`, jobSchema, post(body)); await state.reload() }
  if (asks) {
    const isStop = asks.step === 'stop'
    return <AskWindow title={isStop ? 'Cancel this job' : 'Something has to change'} label={isStop ? 'Reason' : 'What has to change?'} note={isStop ? 'Nothing was packed yet, so it costs nothing.' : 'The warehouse makes a new sample.'} submit={isStop ? 'Cancel the job' : 'Send it back'} onClose={() => setAsks(undefined)} onSend={(words) => send(asks.job, asks.step, isStop ? { reason: words } : { isApproved: false, expectedPricePaise: asks.job.pricePaise, note: words })} />
  }
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <>
            <List
              rows={rows} label="Number or product" empty="Gift boxes, bundles or new labels: order the first job" words={(row) => `${row.code} ${row.sku} ${row.name}`} note="You see a sample and its price before the work starts." tools={<AddButton label="Order a packing job" onClick={() => setAdding(true)} />} columns={['Job', 'Product', 'Warehouse', 'Made', 'Status', '']}
              cells={(row) => [<Two top={row.code} bottom={row.kind === 'set' ? 'Make sets' : 'Put labels on'} />, <Two top={`${row.quantity} × ${row.sku}`} bottom={row.name} />, row.warehouse.name, `${row.made} of ${row.quantity}`, <JobPill value={row.status} />, openButton(row.status === 'sample' ? 'See the sample' : 'Open', () => setOpenId(row.id))]}
            />
            {open && (
              <Window wide title={`${open.quantity} × ${open.name}`} note={`${open.code}, ${open.warehouse.name}`} onClose={() => setOpenId(undefined)}>
                <JobView job={open} />
                <ActionError error={error} />
                <div className="flex flex-wrap gap-3">
                  {open.status === 'sample' && <><button type="button" className={button} disabled={busy} onClick={() => void run(() => send(open, 'answer', { isApproved: true, expectedPricePaise: open.pricePaise }))}>Approve, {rupees(open.pricePaise * open.quantity)} in all</button><button type="button" className={plainButton} onClick={() => setAsks({ job: open, step: 'answer' })}>Something has to change</button></>}
                  {['requested', 'sample'].includes(open.status) && <button type="button" className={plainButton} onClick={() => setAsks({ job: open, step: 'stop' })}>Cancel this job</button>}
                </div>
              </Window>
            )}
            {isAdding && (work.data ? <JobForm {...work.data} onClose={() => setAdding(false)} onDone={(next) => { state.setData(next); setAdding(false) }} /> : <Window title="Order a packing job" onClose={() => setAdding(false)}><LoadState {...work}>{() => null}</LoadState></Window>)}
          </>
        )
      }}
    </LoadState>
  )
}
function JobForm({ places, products, stock, onClose, onDone }: Work & { onClose: () => void; onDone: (jobs: JobDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const [kind, setKind] = useState<'set' | 'label'>('set')
  const [values, setValues] = useState({ warehouseId: places[0]?.id ?? '', productId: '', quantity: '10', batchId: '', labelText: '', instruction: '' })
  const [parts, setParts] = useState([{ productId: '', quantity: '1' }])
  const set = (change: Partial<typeof values>) => setValues((now) => ({ ...now, ...change }))
  const place = places.find(({ id }) => id === values.warehouseId)
  const batches = [...new Map(stock.filter(({ productId, warehouseName }) => productId === values.productId && warehouseName === place?.name).map((row) => [row.batchId, row])).values()]
  const batch = batches.find(({ batchId }) => batchId === values.batchId)
  const send = () => run(async () => {
    if (!values.productId) throw new Error('Choose a product.')
    const isSet = kind === 'set'
    onDone(await sellerApi('/jobs', z.array(jobSchema), post(read(jobInputSchema, {
      ...values, scanId, kind, quantity: Number(values.quantity), batchId: isSet ? null : values.batchId || null, labelText: isSet ? '' : values.labelText, labelExpiry: isSet ? null : (batch?.expiresOn ?? null),
      parts: isSet ? parts.filter(({ productId }) => productId).map((part) => ({ ...part, quantity: Number(part.quantity) })) : [],
    }))))
  })
  const options = <><option value="">Choose</option>{products.map(({ id, sku, name }) => <option key={id} value={id}>{sku}, {name}</option>)}</>
  if (!places.length) return <Window title="Order a packing job" onClose={onClose}><p className="text-slate-600">You need a running storage contract first.</p></Window>
  return (
    <Window wide title="Order a packing job" onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Ask for a sample'} isBlocked={busy}>
      <PillTabs value={kind} onChange={setKind} tabs={[{ value: 'set', label: 'Make sets' }, { value: 'label', label: 'Put labels on' }]} />
      <div className="grid gap-4 sm:grid-cols-3">
        <PlaceSelect label="Warehouse" places={places} value={values.warehouseId} onChange={(warehouseId) => set({ warehouseId, batchId: '' })} />
        <Field label={kind === 'set' ? 'The finished set' : 'Product'} note={kind === 'set' ? 'Add it as its own product first.' : undefined}><select className={box} value={values.productId} onChange={(e) => set({ productId: e.target.value, batchId: '' })}>{options}</select></Field>
        <Field label="How many"><input type="number" min={1} className={box} value={values.quantity} onChange={(e) => set({ quantity: e.target.value })} /></Field>
      </div>
      {kind === 'set' ? (
        <div className="space-y-3">
          {parts.map((part, index) => (
            <div key={index} className="flex items-end gap-3">
              <div className="flex-1"><Field label={`In each set, item ${index + 1}`}><select className={box} value={part.productId} onChange={(e) => setParts(parts.map((one, i) => (i === index ? { ...one, productId: e.target.value } : one)))}>{options}</select></Field></div>
              <div className="w-28"><Field label="Quantity"><input type="number" min={1} className={box} value={part.quantity} onChange={(e) => setParts(parts.map((one, i) => (i === index ? { ...one, quantity: e.target.value } : one)))} /></Field></div>
              <IconButton icon={Trash2} label="Remove this item" tone="red" disabled={parts.length === 1} onClick={() => setParts(parts.filter((_, i) => i !== index))} />
            </div>
          ))}
          <button type="button" className={smallButton} onClick={() => setParts([...parts, { productId: '', quantity: '1' }])}>One more item</button>
        </div>
      ) : (
        <>
          <Field label="Batch"><select className={box} value={values.batchId} onChange={(e) => set({ batchId: e.target.value })}><option value="">Choose</option>{batches.map((row) => <option key={row.batchId} value={row.batchId}>{row.batch || 'No number'}{row.expiresOn && `, expires ${day(row.expiresOn)}`}</option>)}</select></Field>
          <Field label="Text on the label" note={batch?.expiresOn ? `The expiry date ${day(batch.expiresOn)} is printed with it. It cannot be changed.` : undefined}><textarea rows={3} maxLength={500} className={box} value={values.labelText} onChange={(e) => set({ labelText: e.target.value })} /></Field>
        </>
      )}
      <Field label="Tell the packers how"><textarea rows={3} maxLength={1000} className={box} placeholder="Two cups on top, red ribbon, card inside" value={values.instruction} onChange={(e) => set({ instruction: e.target.value })} /></Field>
      <ActionError error={error} />
    </Window>
  )
}
