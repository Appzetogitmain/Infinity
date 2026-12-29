import { useCallback, useState } from 'react'
import { z } from 'zod'
import { can } from '@shared/contracts/warehousing'
import { jobSchema, loadSchema, sampleSchema, startLoadSchema, type JobDto, type LoadDto } from '@shared/contracts/warehousing/work'
import { ActionError, box, button, Field, ImageField, PillTabs, smallButton, Switch, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, Bar, dateTime, List, toPaise, Two } from '../parts'
import { post, uploadPhoto, useScanId, useWarehouseApi } from './api'
import { read } from './forms'
import { ScanForm } from './ScanForm'
import type { WarehouseProps } from './Setup'
import { JobPill, JobView, LoadPill, LoadView, loadWords, unitsOn } from './WorkParts'

/** Vehicles that carry goods to another warehouse or to a person, and packing jobs, for the people of the warehouse. */

const isClosed = ({ status }: { status: string }) => ['closed', 'done', 'cancelled'].includes(status)
const openTabs = (rows: { status: string }[]) => [{ value: 'open' as const, label: 'Open', count: rows.filter((row) => !isClosed(row)).length }, { value: 'done' as const, label: 'Finished' }]
const upper = (value: string) => value.toUpperCase()

export function LoadsPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/loads', z.array(loadSchema)), [api]))
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <div className="space-y-6">
            <PillTabs value={tab} onChange={setTab} tabs={openTabs(rows)} />
            <List
              rows={rows.filter((row) => isClosed(row) === (tab === 'done'))} label="Number, seller, place or vehicle" empty={tab === 'open' ? 'No vehicle is waiting' : 'Nothing finished yet'} words={loadWords} note="Sellers ask for their goods to be moved to another warehouse, or to be collected by a person they named."
              columns={['Number', 'Seller', 'Way', 'Units', 'Status', '']}
              cells={(row) => [<Two top={row.code} bottom={dateTime(row.createdAt)} />, row.sellerName, row.person ? <Two top={`${row.person.name} collects`} bottom={`+91 ${row.person.phone}`} /> : row.from.id === warehouse.id ? `To ${row.to?.name}` : `From ${row.from.name}`, unitsOn(row), <LoadPill value={row.status} />, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>]}
            />
            {open && <LoadWindow key={open.id} load={open} warehouse={warehouse} onChange={(next) => state.setData(rows.map((one) => (one.id === next.id ? next : one)))} onClose={() => setOpenId(undefined)} />}
          </div>
        )
      }}
    </LoadState>
  )
}

type Send = (step: string, body?: object) => Promise<boolean>
type Line = LoadDto['cargo'][number]
function LoadWindow({ load, warehouse, onChange, onClose }: WarehouseProps & { load: LoadDto; onChange: (load: LoadDto) => void; onClose: () => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [isCancelling, setCancelling] = useState(false)
  const at = `/loads/${load.id}`
  const send: Send = (step, body) => run(async () => onChange(await api(`${at}/${step}`, loadSchema, post(body))))
  if (isCancelling) return <AskWindow title="Cancel this vehicle" note="The seller reads the reason." submit="Cancel it" onClose={() => setCancelling(false)} onSend={async (reason) => onChange(await api(`${at}/cancel`, loadSchema, post({ reason })))} />
  const isHere = load.from.id === warehouse.id
  const isLoading = load.status === 'loading'
  const canWork = can(warehouse.role, 'floor')
  // A new key after each scan, so the next one starts empty and with its own number.
  const progress = load.cargo.reduce((sum, one) => sum + one.loaded + one.received + one.refused + one.lost + one.returned, 0)
  const toUnload = load.cargo.map((one) => [one, one.loaded - one.received - one.refused - one.lost] as const).filter(([, left]) => left > 0)
  const toPutBack = load.cargo.map((one) => [one, isLoading ? one.loaded : one.refused - one.returned] as const).filter(([, left]) => left > 0)
  return (
    <Window wide title={load.code} note={load.person ? `Only ${load.person.name} may take these goods. Check the ID.` : undefined} onClose={onClose}>
      <LoadView load={load} />
      <ActionError error={error} />
      {canWork && isHere && load.status === 'requested' && <Gate load={load} busy={busy} send={send} />}
      {canWork && isHere && isLoading && <><LoadScan key={progress} busy={busy} send={send} />{load.cargo.length > 0 && <Leave isRelease={!load.to} busy={busy} send={send} />}</>}
      {canWork && !isHere && load.status === 'in_transit' && <Arrive seal={load.seal} busy={busy} send={send} />}
      {canWork && !isHere && load.status === 'arrived' && toUnload.map(([line, left]) => <Unload key={`${line.id}${progress}`} line={line} left={left} busy={busy} send={send} />)}
      {canWork && isHere && (isLoading || load.status === 'arrived') && toPutBack.map(([line, left]) => <PutBack key={`${line.id}${progress}`} line={line} left={left} note={isLoading ? 'On the vehicle' : 'Refused at the other end'} busy={busy} send={send} />)}
      {isHere && can(warehouse.role, 'manage') && ['requested', 'loading'].includes(load.status) && !load.cargo.some(({ loaded }) => loaded > 0) && <button type="button" className={smallButton} onClick={() => setCancelling(true)}>Cancel this vehicle</button>}
    </Window>
  )
}
const Group = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) => <section className="space-y-3 rounded-xl border border-slate-200 p-4"><Two top={title} bottom={note} />{children}</section>

type Step = { busy: boolean; send: Send }
function Gate({ load, busy, send }: Step & { load: LoadDto }) {
  const [values, setValues] = useState({ vehicle: load.vehicle, driver: load.person?.name ?? '', phone: load.person?.phone ?? '', kg: '', reason: '' })
  const [isCold, setCold] = useState(false)
  const [problem, setProblem] = useState<string>()
  const start = () => {
    try {
      setProblem(undefined)
      void send('start', read(startLoadSchema, { ...values, isCold, maxGrams: Math.round(Number(values.kg) * 1000) }))
    } catch (reason) { setProblem((reason as Error).message) }
  }
  const fields = [['vehicle', 'Vehicle number'], ['driver', 'Driver'], ['phone', 'Phone of the driver'], ['kg', 'Carries up to, kg'], ...(load.vehicle && load.vehicle !== values.vehicle ? [['reason', `Why not ${load.vehicle}?`] as const] : [])] as const
  return (
    <Group title="A vehicle is here" note="Write down who takes the goods before you load.">
      <div className="grid gap-3 sm:grid-cols-2">{fields.map(([name, label]) => <Field key={name} label={label}><input className={box} value={values[name]} onChange={(e) => setValues({ ...values, [name]: name === 'vehicle' ? upper(e.target.value) : e.target.value })} /></Field>)}</div>
      <div className="flex items-center justify-between">The vehicle is cooled <Switch label="The vehicle is cooled" on={isCold} onChange={setCold} /></div>
      <ActionError error={problem} />
      <button type="button" className={button} disabled={busy} onClick={start}>Start loading</button>
    </Group>
  )
}
function LoadScan({ busy, send }: Step) {
  const [scanId] = useScanId()
  const [bin, setBin] = useState('')
  const [code, setCode] = useState('')
  const [quantity, setQuantity] = useState('1')
  return (
    <Group title="Load">
      <ScanForm busy={busy} submit="Load it" isReady={bin !== '' && code !== '' && Number(quantity) > 0} onSubmit={() => void send('scan', { scanId, bin, code, quantity: Number(quantity) })}>
        <Field label="Bin"><input autoFocus className={box} value={bin} onChange={(e) => setBin(upper(e.target.value))} /></Field>
        <Field label="Barcode or SKU"><input className={box} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <div className="w-28"><Field label="Quantity"><input type="number" min={1} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field></div>
      </ScanForm>
    </Group>
  )
}
function Leave({ isRelease, busy, send }: Step & { isRelease: boolean }) {
  const [seal, setSeal] = useState('')
  const [kg, setKg] = useState('')
  return (
    <Group title={isRelease ? 'Hand it over' : 'Close the doors'}>
      <ScanForm busy={busy} submit={isRelease ? 'It leaves now' : 'The vehicle leaves'} isReady={seal !== ''} onSubmit={() => void send('leave', { seal, grams: Math.round(Number(kg) * 1000) })}>
        <Field label="Seal number"><input className={box} value={seal} onChange={(e) => setSeal(upper(e.target.value))} /></Field>
        <Field label="Weight on the scale, kg"><input type="number" min={0} step="0.1" className={box} value={kg} onChange={(e) => setKg(e.target.value)} /></Field>
      </ScanForm>
    </Group>
  )
}
function Arrive({ seal, busy, send }: Step & { seal: string }) {
  const [found, setFound] = useState('')
  const [reason, setReason] = useState('')
  const isOther = found.trim() !== '' && found.trim() !== seal.toUpperCase()
  return (
    <Group title="The vehicle is here" note="Read the seal on the door before you open it.">
      <ScanForm busy={busy} submit="Open the doors" isReady={found !== '' && (!isOther || reason.trim().length > 2)} onSubmit={() => void send('arrive', { seal: found, reason })}>
        <Field label="Seal number"><input autoFocus className={box} value={found} onChange={(e) => setFound(upper(e.target.value))} /></Field>
        {isOther && <Field label="Why is it another seal?"><input className={box} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      </ScanForm>
      {isOther && <p className="text-rose-700">This is not the seal it left with. Count everything.</p>}
    </Group>
  )
}
function Unload({ line, left, busy, send }: Step & { line: Line; left: number }) {
  const [scanId] = useScanId()
  const [result, setResult] = useState<'received' | 'refused' | 'lost'>('received')
  const [quantity, setQuantity] = useState(String(left))
  const [bin, setBin] = useState('')
  const [note, setNote] = useState('')
  const isReceived = result === 'received'
  return (
    <Group title={`${left} × ${line.sku}`} note={[line.name, line.batch].filter(Boolean).join(', ')}>
      <ScanForm busy={busy} submit="Save" isReady={Number(quantity) > 0 && (isReceived ? bin !== '' : note.trim().length > 2)} onSubmit={() => void send('unload', { scanId, lineId: line.id, result, quantity: Number(quantity), ...(isReceived ? { bin } : { note }) })}>
        <Field label="Result"><select className={box} value={result} onChange={(e) => setResult(e.target.value as typeof result)}><option value="received">Received</option><option value="refused">Refused</option><option value="lost">Not there</option></select></Field>
        <div className="w-28"><Field label="Quantity"><input type="number" min={1} max={left} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field></div>
        {isReceived ? <Field label="Bin"><input className={box} value={bin} onChange={(e) => setBin(upper(e.target.value))} /></Field> : <Field label="Why?"><input className={box} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
      </ScanForm>
    </Group>
  )
}
function PutBack({ line, left, note, busy, send }: Step & { line: Line; left: number; note: string }) {
  const [scanId] = useScanId()
  const [quantity, setQuantity] = useState(String(left))
  const [bin, setBin] = useState('')
  return (
    <Group title={`${left} × ${line.sku}`} note={note}>
      <ScanForm busy={busy} submit="Put back" isReady={bin !== '' && Number(quantity) > 0} onSubmit={() => void send('put-back', { scanId, lineId: line.id, quantity: Number(quantity), bin })}>
        <Field label="Bin"><input className={box} value={bin} onChange={(e) => setBin(upper(e.target.value))} /></Field>
        <div className="w-28"><Field label="Quantity"><input type="number" min={1} max={left} className={box} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field></div>
      </ScanForm>
    </Group>
  )
}

/* ---------- Packing jobs ---------- */

export function JobsPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/jobs', z.array(jobSchema)), [api]))
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        return (
          <div className="space-y-6">
            <PillTabs value={tab} onChange={setTab} tabs={openTabs(rows)} />
            <List
              rows={rows.filter((row) => isClosed(row) === (tab === 'done'))} label="Number, seller or product" empty={tab === 'open' ? 'No packing job is waiting' : 'Nothing finished yet'} words={(row) => `${row.code} ${row.sellerName} ${row.sku} ${row.name}`} note="Gift sets, bundles and labels. The work starts when the seller has approved a sample and its price."
              columns={['Job', 'Seller', 'Product', 'Progress', 'Status', '']}
              cells={(row) => [<Two top={row.code} bottom={row.kind === 'set' ? 'Make sets' : 'Put labels on'} />, row.sellerName, <Two top={`${row.quantity} × ${row.sku}`} bottom={row.name} />, <div className="space-y-1"><Bar value={row.made} of={row.quantity} /><span className="text-xs text-slate-500">{row.made} of {row.quantity}</span></div>, <JobPill value={row.status} />, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>]}
            />
            {open && <JobWindow key={open.id} job={open} warehouse={warehouse} onChange={(next) => state.setData(rows.map((one) => (one.id === next.id ? next : one)))} onClose={() => setOpenId(undefined)} />}
          </div>
        )
      }}
    </LoadState>
  )
}
function JobWindow({ job, warehouse, onChange, onClose }: WarehouseProps & { job: JobDto; onChange: (job: JobDto) => void; onClose: () => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [isStopping, setStopping] = useState(false)
  const at = `/jobs/${job.id}`
  const send: Send = (step, body) => run(async () => onChange(await api(`${at}/${step}`, jobSchema, post(body))))
  if (isStopping) return <AskWindow title="End this job early" note="What is finished stays in stock and is billed." submit="End the job" onClose={() => setStopping(false)} onSend={async (reason) => onChange(await api(`${at}/stop`, jobSchema, post({ reason })))} />
  const isManager = can(warehouse.role, 'manage')
  return (
    <Window wide title={`${job.quantity} × ${job.name}`} note={`${job.code}, ${job.sellerName}`} onClose={onClose}>
      <JobView job={job} />
      {isManager && job.status === 'requested' && <Sample busy={busy} send={send} />}
      {job.status === 'sample' && <p className="text-slate-600">The seller looks at the sample.</p>}
      {can(warehouse.role, 'floor') && job.status === 'approved' && <JobWork key={job.made + job.damaged} job={job} busy={busy} send={send} />}
      <ActionError error={error} />
      {isManager && !isClosed(job) && <button type="button" className={smallButton} onClick={() => setStopping(true)}>End this job</button>}
    </Window>
  )
}
function Sample({ busy, send }: Step) {
  const [photo, setPhoto] = useState('')
  const [price, setPrice] = useState('')
  return (
    <Group title="Make one, and show it to the seller">
      <ImageField label="Photo of the first piece" folder="" value={photo} onChange={setPhoto} upload={uploadPhoto} />
      <ScanForm busy={busy} submit="Send the sample" isReady={photo !== '' && price !== ''} onSubmit={() => void send('sample', sampleSchema.parse({ photo, pricePaise: toPaise(price) }))}><Field label="Price for each, ₹"><input type="number" min={0} step="0.01" className={box} value={price} onChange={(e) => setPrice(e.target.value)} /></Field></ScanForm>
    </Group>
  )
}
function JobWork({ job, busy, send }: Step & { job: JobDto }) {
  const [scanId] = useScanId()
  const [made, setMade] = useState('')
  const [damaged, setDamaged] = useState('0')
  const [bin, setBin] = useState('')
  const isSet = job.kind === 'set'
  return (
    <Group title="What is finished now?" note={`${job.quantity - job.made} left`}>
      <ScanForm busy={busy} submit="Save" isReady={Number(made) + Number(damaged) > 0 && (!isSet || bin !== '')} onSubmit={() => void send('work', { scanId, made: Number(made), damaged: Number(damaged), ...(isSet ? { bin } : {}) })}>
        <div className="w-28"><Field label="Finished"><input autoFocus type="number" min={0} className={box} value={made} onChange={(e) => setMade(e.target.value)} /></Field></div>
        <div className="w-28"><Field label="Damaged"><input type="number" min={0} className={box} value={damaged} onChange={(e) => setDamaged(e.target.value)} /></Field></div>
        {isSet && <Field label="Bin for the sets"><input className={box} value={bin} onChange={(e) => setBin(upper(e.target.value))} /></Field>}
      </ScanForm>
    </Group>
  )
}
