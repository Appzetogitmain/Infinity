import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { KeyRound, Trash2 } from 'lucide-react'
import { binSchema, can, stockSchema } from '@shared/contracts/warehousing'
import {
  countSheetSchema, countStateNames, returnSchema, roomSchema, sensorKeySchema, shelfInputSchema, shelfSchema, unknownParcelSchema, type AlarmDto, type CountSheetDto, type ReturnDto, type RoomDto, type ShelfDto,
} from '@shared/contracts/warehousing/work'
import { ActionError, AddButton, box, button, card, Field, IconButton, ImageField, Panel, Pill, PillTabs, plainButton, smallButton, Switch, useAction, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, Bar, dateTime, Line, List, toTenths, Two } from '../parts'
import { post, uploadPhoto, useScanId, useWarehouseApi } from './api'
import { read } from './forms'
import { ScanForm } from './ScanForm'
import type { WarehouseProps } from './Setup'
import { alarmTitle, GradePill, ReturnView, RoomCard } from './WorkParts'

/** The work beside orders: returns, stock counts, cold rooms and the shelves near the packing table. */

const openButton = (label: string, onClick: () => void) => <button type="button" className={smallButton} onClick={onClick}>{label}</button>

/* ---------- Returns ---------- */

const stepOf = ({ doneAt, decision, grade }: ReturnDto) => (doneAt ? 'Finished' : grade === 'unknown' ? 'Find the owner' : !decision ? 'The seller decides' : decision === 'repair' ? 'Repair it' : decision === 'send_back' ? 'Send it to the seller' : 'Dispose of it')
export function ReturnsPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/returns', z.array(returnSchema)), [api]))
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [openId, setOpenId] = useState<string>()
  const [closing, setClosing] = useState<string>()
  const [isAdding, setAdding] = useState(false)
  const send = async (path: string, body?: object) => state.setData(await api(`/returns/${path}`, z.array(returnSchema), post(body)))
  if (closing) return <AskWindow title="Close the case" label="What became of the parcel?" note="For example: collected by the carrier." submit="Close the case" onClose={() => setClosing(undefined)} onSend={(note) => send(`${closing}/close-case`, { note })} />
  return (
    <LoadState {...state}>
      {(rows) => {
        const open = rows.find(({ id }) => id === openId)
        const isMine = open && !open.doneAt && open.decision !== ''
        return (
          <div className="space-y-6">
            <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'open', label: 'Open', count: rows.filter(({ doneAt }) => !doneAt).length }, { value: 'done', label: 'Finished' }]} />
            <List
              rows={rows.filter(({ doneAt }) => Boolean(doneAt) === (tab === 'done'))} label="Item, order or number" empty={tab === 'open' ? 'Nothing is waiting' : 'Nothing finished yet'} words={(row) => `${row.code} ${row.sku} ${row.name} ${row.externalId} ${row.sellerName}`}
              note="Grade what comes back under Orders, with the status Coming back. The seller then decides what happens with it." tools={<AddButton label="A parcel nobody knows" onClick={() => setAdding(true)} />} columns={['Photo', 'Item', 'Seller', 'Grade', 'Next step', 'Since', '']}
              cells={(row) => [
                row.photos[0] ? <img src={photoUrl(row.photos[0])} alt="" className="size-12 rounded-xl border border-slate-200 bg-slate-100 object-cover" /> : '', <Two top={row.sku ? `${row.quantity} × ${row.sku}` : row.code} bottom={row.sku ? `Order ${row.externalId}${row.bin ? `, bin ${row.bin}` : ''}` : row.note} />,
                row.sellerName || '—', <GradePill value={row.grade} />, stepOf(row), dateTime(row.createdAt), openButton('Open', () => setOpenId(row.id)),
              ]}
            />
            {open && (
              <Window wide title={open.code} note={open.sellerName} onClose={() => setOpenId(undefined)}>
                <ReturnView one={open} />
                <ActionError error={error} />
                {isMine && <button type="button" className={button} disabled={busy} onClick={() => void run(() => send(`${open.id}/finish`))}>{open.decision === 'repair' ? 'Repaired, back on sale' : open.decision === 'send_back' ? 'Sent to the seller' : 'Disposed of'}</button>}
                {open.grade === 'unknown' && !open.doneAt && can(warehouse.role, 'manage') && <button type="button" className={button} onClick={() => setClosing(open.id)}>Close the case</button>}
              </Window>
            )}
            {isAdding && <UnknownWindow onClose={() => setAdding(false)} onSend={(body) => send('unknown', body)} />}
          </div>
        )
      }}
    </LoadState>
  )
}
function UnknownWindow({ onClose, onSend }: { onClose: () => void; onSend: (body: object) => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState('')
  const save = async () => { if (await run(async () => onSend(read(unknownParcelSchema, { note, photos: photo ? [photo] : [] })))) onClose() }
  return (
    <Window title="A parcel nobody knows" note="It gets a case number at once. Write the number on the parcel." onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Get a case number'} isBlocked={busy}>
      <Field label="What do you see?"><textarea autoFocus rows={3} maxLength={300} className={box} placeholder="Blue box, torn label, about 2 kg" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <ImageField label="Photo" folder="" value={photo} onChange={setPhoto} upload={uploadPhoto} />
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Stock counts ---------- */

const countTones: Record<CountSheetDto['status'], Tone> = { counting: 'blue', recount: 'amber', review: 'red', done: 'green' }
export function CountsPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/counts', z.array(countSheetSchema)), [api]))
  const [openId, setOpenId] = useState<string>()
  const [isPlanning, setPlanning] = useState(false)
  return (
    <LoadState {...state}>
      {(rows) => (
        <>
          <List
            rows={rows} label="Number or reason" empty="No counts yet" words={(row) => `${row.code} ${row.reason}`} tools={can(warehouse.role, 'manage') && <AddButton label="Plan a count" onClick={() => setPlanning(true)} />}
            note="Nobody sees how many should be there. A difference is counted again by a second person, and a manager approves it." columns={['Count', 'Bins', 'Progress', 'Status', '']}
            cells={(row) => {
              const done = row.lines.filter(({ isOpen }) => !isOpen).length
              return [<Two top={row.code} bottom={`${row.reason} · ${dateTime(row.createdAt)}`} />, new Set(row.lines.map(({ bin }) => bin)).size, row.status === 'counting' ? <Bar value={done} of={row.lines.length} /> : '', <Pill tone={countTones[row.status]}>{countStateNames[row.status]}</Pill>, openButton(row.lines.some(({ isOpen }) => isOpen) && row.status !== 'done' ? 'Count' : 'Open', () => setOpenId(row.id))]
            }}
          />
          {isPlanning && <PlanWindow warehouse={warehouse} onClose={() => setPlanning(false)} onDone={async (id) => { await state.reload(); setPlanning(false); setOpenId(id) }} />}
          {openId && <CountWindow key={openId} id={openId} warehouse={warehouse} onClose={() => { setOpenId(undefined); void state.reload() }} />}
        </>
      )}
    </LoadState>
  )
}
function PlanWindow({ warehouse, onClose, onDone }: WarehouseProps & { onClose: () => void; onDone: (id: string) => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const bins = useLoad(useCallback(() => api('/bins', z.array(binSchema)), [api]))
  const { run, busy, error } = useAction()
  const [chosen, setChosen] = useState<string[]>([])
  const [reason, setReason] = useState('')
  return (
    <Window wide title="Plan a count" note="Nothing moves in these bins until the count is finished, so choose only a few." onClose={onClose} onSubmit={() => void run(async () => onDone((await api('/counts', countSheetSchema, post({ bins: chosen, reason }))).id))} submit={busy ? 'Saving…' : `Count ${chosen.length} bins`} isBlocked={busy || !chosen.length || reason.trim().length < 3}>
      <Field label="Why?"><input autoFocus className={box} placeholder="Weekly count" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <LoadState {...bins}>
        {(rows) => {
          const filled = rows.filter(({ items }) => items > 0)
          return filled.length ? <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">{filled.map(({ code, items }) => <label key={code} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3"><input type="checkbox" checked={chosen.includes(code)} onChange={(e) => setChosen(e.target.checked ? [...chosen, code] : chosen.filter((one) => one !== code))} /><Two top={code} bottom={items ? 'has goods' : ''} /></label>)}</div> : <p className="text-slate-500">All bins are empty.</p>
        }}
      </LoadState>
      <ActionError error={error} />
    </Window>
  )
}
function CountWindow({ id, warehouse, onClose }: WarehouseProps & { id: string; onClose: () => void }) {
  const api = useWarehouseApi(warehouse.id)
  const at = `/counts/${id}`
  const state = useLoad(useCallback(() => api(at, countSheetSchema), [api, at]))
  const { run, busy, error } = useAction()
  const [counted, setCounted] = useState('')
  const [reason, setReason] = useState('')
  const send = (step: string, body: object) => void run(async () => { state.setData(await api(`${at}/${step}`, countSheetSchema, post(body))); setCounted('') })
  return (
    <Window wide title={state.data?.code ?? 'Count'} note={state.data?.reason} onClose={onClose}>
      <LoadState {...state}>
        {(sheet) => {
          const line = sheet.status === 'counting' || sheet.status === 'recount' ? sheet.lines.find(({ isOpen }) => isOpen) : undefined
          const results = sheet.lines.filter(({ result }) => result)
          const isDifferent = results.some(({ result }) => (result!.recounted ?? result!.counted) !== result!.expected)
          return (
            <div className="space-y-5">
              <Pill tone={countTones[sheet.status]}>{countStateNames[sheet.status]}</Pill>
              {line && (
                <div className="space-y-4 rounded-2xl bg-slate-900 p-5 text-white">
                  <div><p className="text-sm text-slate-300">Go to bin</p><p className="text-4xl font-bold">{line.bin}</p><p className="mt-2">{line.sku}, {line.name}{line.batch && `, batch ${line.batch}`}{line.state === 'damaged' && ', only the damaged ones'}</p></div>
                  <div className="rounded-xl bg-white p-4 text-slate-900"><ScanForm busy={busy} submit="Save and go on" isReady={counted !== ''} onSubmit={() => send('enter', { lineId: line.id, quantity: Number(counted) })}><Field label="How many are there? 0 when none"><input key={line.id} autoFocus type="number" min={0} className={box} value={counted} onChange={(e) => setCounted(e.target.value)} /></Field></ScanForm></div>
                </div>
              )}
              {!line && (sheet.status === 'counting' || sheet.status === 'recount') && <p className="text-slate-600">Your part is done. Somebody else counts what is left, so that two people have seen it.</p>}
              {results.length > 0 && <div>{results.map(({ id: lineId, bin, sku, result }) => <Line key={lineId} label={`${bin}, ${sku}`}>expected {result!.expected}, counted {result!.counted}{result!.recounted !== null && `, then ${result!.recounted}`}{result!.isCorrected && ', corrected'}</Line>)}</div>}
              {sheet.status === 'review' && results.length > 0 && isDifferent && (
                <div className="space-y-3">
                  <Field label="Why is it different?"><input className={box} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
                  <div className="flex flex-wrap gap-3"><button type="button" className={button} disabled={busy || reason.trim().length < 3} onClick={() => send('decide', { isApproved: true, reason })}>Correct the stock</button><button type="button" className={plainButton} disabled={busy || reason.trim().length < 3} onClick={() => send('decide', { isApproved: false, reason })}>Change nothing</button></div>
                </div>
              )}
              {sheet.status === 'review' && !results.length && <p className="text-slate-600">A manager looks at the difference and decides.</p>}
              <ActionError error={error} />
            </div>
          )
        }}
      </LoadState>
    </Window>
  )
}

/* ---------- Cold rooms ---------- */

export function ColdPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/cold-rooms', z.array(roomSchema)), [api]))
  const { reload } = state
  useEffect(() => {
    const timer = setInterval(() => void reload(), 30_000)
    return () => clearInterval(timer)
  }, [reload])
  const send = async (path: string, body?: object) => state.setData(await api(path, z.array(roomSchema), post(body)))
  return (
    <LoadState {...state}>
      {(rooms) => {
        const alarms = rooms.flatMap((room) => room.alarms)
        const past = alarms.filter(({ closedAt }) => closedAt)
        return (
          <div className="space-y-6">
            {!rooms.length && <Panel title="No cold room yet"><p className="text-sm text-slate-600">Give a zone its lowest and highest temperature under Zones and bins. Then it is watched here.</p></Panel>}
            {alarms.filter(({ closedAt }) => !closedAt).map((one) => <Alarm key={one.id} alarm={one} warehouse={warehouse} onSend={send} />)}
            <div className="grid gap-6 xl:grid-cols-2">{rooms.map((room) => <RoomCard key={room.zoneId} room={room}>{can(warehouse.role, 'floor') && <RoomTools room={room} warehouse={warehouse} onSend={send} onChanged={reload} />}</RoomCard>)}</div>
            {past.length > 0 && <Panel title="Past alarms">{past.slice(0, 50).map((one) => <Line key={one.id} label={`${dateTime(one.createdAt)}, ${alarmTitle(one)}`}>{one.action}{one.kind === 'temperature' && (one.isSafe ? ' (goods safe)' : ' (goods stay blocked)')}</Line>)}</Panel>}
          </div>
        )
      }}
    </LoadState>
  )
}
type Send = (path: string, body?: object) => Promise<unknown>
function RoomTools({ room, warehouse, onSend, onChanged }: WarehouseProps & { room: RoomDto; onSend: Send; onChanged: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [warmth, setWarmth] = useState('')
  const [key, setKey] = useState('')
  const [isAsking, setAsking] = useState(false)
  const save = () => void run(async () => { await onSend(`/cold-rooms/${room.zoneId}/readings`, { tenths: toTenths(warmth) }); setWarmth('') })
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ScanForm busy={busy} submit="Save" isReady={warmth !== ''} onSubmit={save}><Field label="Thermometer, °C"><input type="number" step="0.1" className={box} value={warmth} onChange={(e) => setWarmth(e.target.value)} /></Field></ScanForm>
        {can(warehouse.role, 'manage') && <button type="button" className={plainButton} onClick={() => setAsking(true)}><KeyRound className="size-4" /> {room.hasSensor ? 'New sensor key' : 'Connect a sensor'}</button>}
      </div>
      <ActionError error={error} />
      {isAsking && <AskWindow title={room.hasSensor ? 'Make a new key' : 'Connect a sensor'} asks={false} note={room.hasSensor ? 'The key of the sensor that is there now stops working at once.' : 'The sensor sends its readings with a secret key. You see the key once.'} submit="Make the key" onClose={() => setAsking(false)} onSend={async () => { setKey((await api(`/cold-rooms/${room.zoneId}/key`, sensorKeySchema, post())).key); await onChanged() }} />}
      {key && (
        <Window title="The key of the sensor" note="Copy it now. It is not shown again." onClose={() => setKey('')}>
          <p className="rounded-xl bg-slate-100 p-4 font-mono text-sm break-all select-all">{key}</p>
          <p className="text-slate-600">The sensor sends <code>POST {window.location.origin}/api/v1/warehousing/sensors/readings</code> with the header <code>X-Sensor-Key</code> and <code>{'{"tenths": 45}'}</code> for 4.5 °C, at least every 5 minutes.</p>
        </Window>
      )}
    </div>
  )
}
function Alarm({ alarm, warehouse, onSend }: WarehouseProps & { alarm: AlarmDto; onSend: Send }) {
  const { run, busy, error } = useAction()
  const [action, setAction] = useState('')
  const [isSafe, setSafe] = useState(false)
  const isSilent = alarm.kind === 'silent'
  return (
    <section role="alert" className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50 p-6">
      <div><h2 className="text-lg font-bold text-rose-700">{alarmTitle(alarm)}</h2><p className="text-sm text-slate-700">{isSilent ? 'Measure it by hand until it works again.' : alarm.blocked ? `${alarm.blocked} batches are blocked since ${dateTime(alarm.createdAt)}.` : `Since ${dateTime(alarm.createdAt)}. No goods were inside.`}</p></div>
      {!alarm.acceptedAt && can(warehouse.role, 'floor') && <button type="button" className={button} disabled={busy} onClick={() => void run(() => onSend(`/alarms/${alarm.id}/accept`))}>I take care of it</button>}
      {alarm.acceptedAt && (can(warehouse.role, 'manage') ? (
        <>
          <Field label="What did you do?"><textarea rows={2} maxLength={500} className={box} value={action} onChange={(e) => setAction(e.target.value)} /></Field>
          {!isSilent && <div className="flex items-center justify-between text-sm">I checked the goods. They can be sold. <Switch label="The goods can be sold" on={isSafe} onChange={setSafe} /></div>}
          <button type="button" className={button} disabled={busy || action.trim().length < 5} onClick={() => void run(() => onSend(`/alarms/${alarm.id}/close`, { action, isSafe: isSilent || isSafe }))}>Close the alarm</button>
        </>
      ) : <p className="text-sm">A manager closes it when the room is right again.</p>)}
      <ActionError error={error} />
    </section>
  )
}

/* ---------- Shelves near the packing table ---------- */

export function ShelvesPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/shelves', z.array(shelfSchema)), [api]))
  const { run, busy, error } = useAction()
  const [isAdding, setAdding] = useState(false)
  const isManager = can(warehouse.role, 'manage')
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-6">
          <ActionError error={error} />
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">{rows.filter(({ refill }) => refill).map((shelf) => <Refill key={`${shelf.id}${shelf.quantity}`} shelf={shelf} warehouse={warehouse} onDone={state.reload} />)}</div>
          <List
            rows={rows} label="Bin or SKU" empty="No shelves yet" words={(row) => `${row.bin} ${row.sku} ${row.name}`} note="Keep what sells most in a bin near the packing table. This page says when to fill it up, and from where." tools={isManager && <AddButton label="Add a shelf" onClick={() => setAdding(true)} />}
            columns={['Bin', 'Product', 'Inside', 'Fill up at', '']} cells={(row) => [<b>{row.bin}</b>, <Two top={row.sku} bottom={row.name} />, <div className="space-y-1"><Bar value={row.quantity} of={row.refillTo} tone={row.quantity <= row.refillAt ? 'bg-amber-500' : undefined} /><span className="text-xs text-slate-500">{row.quantity} of {row.refillTo}</span></div>, row.refillAt, isManager && <IconButton icon={Trash2} tone="red" label={`Remove the shelf ${row.bin}`} disabled={busy} onClick={() => void run(async () => state.setData(await api(`/shelves/${row.id}/remove`, z.array(shelfSchema), post())))} />]}
          />
          {isAdding && <ShelfWindow warehouse={warehouse} onClose={() => setAdding(false)} onSaved={state.setData} />}
        </div>
      )}
    </LoadState>
  )
}
function Refill({ shelf, warehouse, onDone }: WarehouseProps & { shelf: ShelfDto; onDone: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [scanId] = useScanId()
  const { stockId, fromBin, quantity, isUrgent } = shelf.refill!
  return (
    <section className={`${card} space-y-4 p-5`}>
      <div className="flex items-start justify-between gap-3"><Two top={`${quantity} × ${shelf.sku}`} bottom={shelf.name} />{isUrgent && <Pill tone="red">Empty</Pill>}</div>
      <p className="text-2xl font-bold">{fromBin} → {shelf.bin}</p>
      <button type="button" className={button} disabled={busy} onClick={() => void run(async () => { await api('/stock/move', z.array(stockSchema), post({ scanId, stockId, toBin: shelf.bin, quantity })); await onDone() })}>They are in {shelf.bin} now</button>
      <ActionError error={error} />
    </section>
  )
}
function ShelfWindow({ warehouse, onClose, onSaved }: WarehouseProps & { onClose: () => void; onSaved: (rows: ShelfDto[]) => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({ bin: '', sku: '', refillAt: '5', refillTo: '20' })
  const save = async () => { if (await run(async () => onSaved(await api('/shelves', z.array(shelfSchema), post(read(shelfInputSchema, { ...values, refillAt: Number(values.refillAt), refillTo: Number(values.refillTo) })))))) onClose() }
  return (
    <Window title="Add a shelf" onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <div className="grid gap-4 sm:grid-cols-2">
        {([['bin', 'Bin', 'text'], ['sku', 'SKU', 'text'], ['refillAt', 'Fill up at', 'number'], ['refillTo', 'Fill up to', 'number']] as const).map(([name, label, type]) => <Field key={name} label={label}><input type={type} className={box} value={values[name]} onChange={(e) => setValues({ ...values, [name]: e.target.value.toUpperCase() })} /></Field>)}
      </div>
      <ActionError error={error} />
    </Window>
  )
}
