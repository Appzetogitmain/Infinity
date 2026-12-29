import { useState } from 'react'
import { z } from 'zod'
import type { AccountDto } from '@shared/contracts/accounts'
import {
  conditionNames, contractSchema, enquiryInputSchema, goodsNames, goodsTypes, sellerInputSchema, sellerSchema, spaceSchema, usageSchema, zoneKindNames, zoneKinds, type ContractDto, type GoodsType, type SellerDto, type SpaceDto, type ZoneKind,
} from '@shared/contracts/warehousing'
import { degrees } from '@shared/contracts/warehousing/work'
import { ActionError, box, button, card, Field, Panel, Pill, PillTabs, plainButton, SearchBox, smallButton, Toolbar, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, dateTime, day, History, Line, List, pickFields, placeFields, rupees, Shots, StatusPill, TextFields, today, Two, unitName, unitsOf } from '../parts'
import { fetchBalance, fetchModes, partnerApi, payFromBalance, payOnline, post, sellerApi } from './api'
import { read } from './forms'

/** A seller's business, finding space, and the storage contracts. */

const sellerFields = [['businessName', 'Business name'], ['contactName', 'Your name'], ['phone', 'Phone'], ['email', 'Email', 'Not required'], ['gstin', 'GST number', 'Not required'], ...placeFields] as const

export function SellerForm({ account, seller, onSaved }: { account: AccountDto; seller: SellerDto | null; onSaved: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState(() => pickFields(seller ?? { contactName: account.name, phone: account.phone }, sellerFields))
  const [isSaved, setSaved] = useState(false)
  const save = () => run(async () => {
    setSaved(false)
    await partnerApi('/seller', sellerSchema, { method: 'PUT', body: read(sellerInputSchema, values) })
    setSaved(true)
    await onSaved()
  })
  return (
    <Panel title="Your business" note="Warehouses see this when you ask for space.">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <TextFields fields={sellerFields} values={values} onChange={setValues} />
        <ActionError error={error} />
        <div className="flex items-center gap-4">
          <button type="submit" className={button} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          {isSaved && <p role="status" className="text-sm text-emerald-700">Saved.</p>}
        </div>
      </form>
    </Panel>
  )
}

/* ---------- Finding space ---------- */

const fetchSpaces = () => sellerApi('/spaces', z.array(spaceSchema))
type Zone = SpaceDto['zones'][number]

export function SpacesPage({ onAsked }: { onAsked: () => void }) {
  const state = useLoad(fetchSpaces)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<ZoneKind>('storage')
  const [asking, setAsking] = useState<{ zone: Zone; name: string }>()
  return (
    <LoadState {...state}>
      {(spaces) => {
        const places = spaces.map((one) => ({ ...one, zones: one.zones.filter((zone) => zone.kind === kind) })).filter(({ zones }) => zones.length)
        const found = places.filter(({ warehouse }) => [warehouse.name, warehouse.city, warehouse.state, warehouse.pincode].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
        return (
          <div className="space-y-6">
            <PillTabs value={kind} onChange={setKind} tabs={zoneKinds.map((value) => ({ value, label: zoneKindNames[value] }))} />
            <Toolbar note="Ask a warehouse for space. You get a quote with the rates, the deposit and the terms before you pay anything."><SearchBox label="City, PIN code or name" value={search} onChange={setSearch} /></Toolbar>
            {!found.length && <Panel title="No warehouse found"><p className="text-sm text-slate-500">{places.length ? 'Try another city.' : 'No warehouse offers this yet.'}</p></Panel>}
            {found.map(({ warehouse, zones }) => (
              <section key={warehouse.id} className={`${card} p-6`}>
                <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-bold">{warehouse.name}</h2>{warehouse.isOurs && <Pill tone="blue">Run by Infinity</Pill>}</div>
                <p className="mt-1 text-sm text-slate-500">{warehouse.addressLine}, {warehouse.city}, {warehouse.state} {warehouse.pincode}</p>
                {warehouse.about && <p className="mt-2 text-sm text-slate-700">{warehouse.about}</p>}
                <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {zones.map((zone) => (
                    <div key={zone.id} className="space-y-3 py-4 text-sm">
                      <div className="grid items-center gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
                        <Two top={zone.name} bottom={zone.goods.map((type) => goodsNames[type]).join(', ')} />
                        <Two top={`${rupees(zone.ratePaise)} a day`} bottom={`for one ${unitName(zone.kind, false)}`} />
                        <Two top={`${zone.unitsFree} free`} bottom={unitName(zone.kind, zone.unitsFree !== 1)} />
                        <button type="button" className={plainButton} disabled={zone.unitsFree < 1} onClick={() => setAsking({ zone, name: warehouse.name })}>{zone.unitsFree < 1 ? 'Full' : 'Ask for a quote'}</button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-slate-600">{zone.minTenths !== null && <Pill tone="blue">{degrees(zone.minTenths)} to {degrees(zone.maxTenths ?? 0)}</Pill>}{sizeOf(zone).map((words) => <Pill key={words}>{words}</Pill>)}</div>
                      {zone.rules && <p className="text-slate-600">{zone.rules}</p>}
                      <Shots paths={zone.photos} name={zone.name} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
            {asking && <EnquiryWindow {...asking} onClose={() => setAsking(undefined)} onDone={onAsked} />}
          </div>
        )
      }}
    </LoadState>
  )
}

const sizeOf = ({ areaSqft, heightFt, docks, accessHours }: Zone) => [areaSqft && `${areaSqft.toLocaleString('en-IN')} sq ft`, heightFt && `${heightFt} ft high`, docks && `${docks} ${docks === 1 ? 'dock' : 'docks'}`, accessHours].filter((words) => typeof words === 'string' && words !== '') as string[]

function EnquiryWindow({ zone, name, onClose, onDone }: { zone: Zone; name: string; onClose: () => void; onDone: () => void }) {
  const { run, busy, error } = useAction()
  const [key] = useState(() => crypto.randomUUID())
  const [goodsType, setGoodsType] = useState<GoodsType>(zone.goods[0] ?? 'general')
  const [goods, setGoods] = useState('')
  const [units, setUnits] = useState('1')
  const [startDay, setStart] = useState(today)
  const [endDay, setEnd] = useState('')
  const send = async () => {
    const body = () => read(enquiryInputSchema, { zoneId: zone.id, goodsType, goods, units: Number(units), startDay, endDay: endDay || null })
    if (await run(async () => sellerApi('/contracts', contractSchema, { method: 'POST', body: body(), key }))) onDone()
  }
  return (
    <Window title="Ask for a quote" note={`${name}, ${zone.name}`} onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Sending…' : 'Send'} isBlocked={busy}>
      <Field label="Kind of goods" note={`This zone accepts: ${zone.goods.map((type) => goodsNames[type]).join(', ')}.`}>
        <select className={box} value={goodsType} onChange={(e) => setGoodsType(e.target.value as GoodsType)}>{goodsTypes.map((type) => <option key={type} value={type}>{goodsNames[type]}</option>)}</select>
      </Field>
      <Field label="What do you want to store?"><textarea required rows={3} className={box} value={goods} onChange={(e) => setGoods(e.target.value)} placeholder="Cartons of tea, 40 x 30 x 30 cm, 12 kg each" /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={`How many ${unitName(zone.kind)}`}><input type="number" min={1} className={box} value={units} onChange={(e) => setUnits(e.target.value)} /></Field>
        <Field label="From"><input type="date" min={today()} className={box} value={startDay} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Until"><input type="date" min={startDay} className={box} value={endDay} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <p className="text-xs text-slate-500">Leave "Until" empty to stay until one side gives notice.</p>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Contracts ---------- */

const fetchContracts = () => sellerApi('/contracts', z.array(contractSchema))

/** The rates and terms, as both sides see them. */
export function ContractLines({ contract }: { contract: ContractDto }) {
  const isPriced = contract.status !== 'enquiry' && contract.terms !== ''
  return (
    <div>
      <Line label="Goods">{goodsNames[contract.goodsType]}: {contract.goods}</Line>
      <Line label="Space">{unitsOf(contract)} in {contract.zoneName}</Line>
      <Line label="Time">{day(contract.startDay)} – {day(contract.endDay) || 'until notice'}</Line>
      {isPriced && (
        <>
          <Line label={`A ${unitName(contract.kind, false)} and day`}>{rupees(contract.storagePaise)}</Line>
          <Line label="Handling, each unit received">{rupees(contract.handlingPaise)}</Line>
          <Line label="Each order, with one item">{rupees(contract.orderPaise)}</Line>
          <Line label="Each further item">{rupees(contract.itemPaise)}</Line>
          <Line label="Deposit">{rupees(contract.depositPaise)}{contract.paidPaise > 0 && ', paid'}</Line>
          <Line label="Notice">{contract.noticeDays} days</Line>
        </>
      )}
      {contract.noticeEndsOn && <Line label="Notice ends">{day(contract.noticeEndsOn)}</Line>}
      {contract.status === 'ended' && <Line label="Deposit given back">{rupees(contract.returnedPaise)}{contract.duesPaise > 0 && ` (${rupees(contract.duesPaise)} kept: ${contract.duesNote})`}</Line>}
      {contract.visitAt && ['enquiry', 'quoted'].includes(contract.status) && <Line label="Visit">{dateTime(contract.visitAt)}{!contract.isVisitSet && ', not confirmed yet'}</Line>}
      {contract.people.length > 0 && <Line label="May enter">{contract.people.map(({ name, phone }) => `${name}, +91 ${phone}`).join(' · ')}</Line>}
      {contract.entryReport?.map(({ item, condition, note }) => {
        const end = contract.exitReport?.find((one) => one.item === item)
        return <Line key={item} label={`Condition: ${item}`}>{conditionNames[condition]}{note && ` (${note})`}{end && ` → ${conditionNames[end.condition]}${end.note ? ` (${end.note})` : ''}`}</Line>
      })}
      {isPriced && <p className="mt-3 rounded-xl bg-slate-50 p-4 whitespace-pre-wrap text-slate-700">{contract.terms}</p>}
    </div>
  )
}

export function UsageTable({ load }: { load: () => Promise<z.infer<typeof usageSchema>> }) {
  const [fetcher] = useState(() => load)
  const state = useLoad(fetcher)
  return (
    <LoadState {...state}>
      {(days) => days.length ? (
        <div>{days.slice(0, 31).map((one) => <Line key={one.day} label={day(one.day)}>{one.units} places reserved, {one.binsUsed} bins used, {one.items.toLocaleString('en-IN')} items</Line>)}</div>
      ) : <p className="text-slate-500">The first day is measured within a few minutes of the start.</p>}
    </LoadState>
  )
}

export function ContractsPage({ account }: { account: AccountDto }) {
  const state = useLoad(fetchContracts)
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(contracts) => {
        const open = contracts.find(({ id }) => id === openId)
        return (
          <>
            <List
              rows={contracts} label="Warehouse or goods" empty="No contracts yet. Find space first." words={(row) => `${row.warehouse.name} ${row.goods}`} columns={['Warehouse', 'Space', 'Time', 'Status', '']}
              cells={(row) => [
                <Two top={row.warehouse.name} bottom={`${row.zoneName}, ${row.warehouse.city}`} />, unitsOf(row), `${day(row.startDay)} – ${day(row.endDay) || 'until notice'}`,
                <div className="space-y-1"><StatusPill value={row.status} />{row.duePaise > 0 && <p className="text-xs font-semibold text-amber-700">{row.status === 'quoted' ? 'Deposit' : 'Invoice'} to pay</p>}</div>, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>,
              ]}
            />
            {open && <ContractWindow key={open.id} account={account} contract={open} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}

/** Pays what is due: the deposit at the start, later the open invoices. */
export function PayDue({ account, contract, onPaid }: { account: AccountDto; contract: ContractDto; onPaid: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const balance = useLoad(fetchBalance)
  const modes = useLoad(fetchModes).data
  const canUseBalance = modes?.wallet !== false && (balance.data ?? 0) >= contract.duePaise
  if (!contract.duePaise) return null
  const pay = (work: () => Promise<unknown>) => void run(async () => {
    await work()
    // Reading the contract also starts it, when the deposit was just paid.
    await sellerApi(`/contracts/${contract.id}`, contractSchema)
    await Promise.all([onPaid(), balance.reload()])
  })
  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="font-semibold text-slate-900">{contract.status === 'quoted' ? `Pay the deposit of ${rupees(contract.duePaise)} to start.` : `${rupees(contract.duePaise)} is open for the storage at ${contract.warehouse.name}.`}</p>
      <div className="flex flex-wrap gap-3">
        {modes?.online !== false && <button type="button" disabled={busy} className={button} onClick={() => pay(() => payOnline(contract.id, account.phone))}>{busy ? 'Please wait…' : 'Pay online'}</button>}
        {canUseBalance && <button type="button" disabled={busy} className={plainButton} onClick={() => pay(() => payFromBalance(contract.id))}>Pay from my balance ({rupees(balance.data ?? 0)})</button>}
        {modes?.online === false && !canUseBalance && <p className="text-slate-600">Paying is switched off for now. Please try again later.</p>}
      </div>
      <ActionError error={error} />
    </div>
  )
}

/** A time to look at the place. The other side confirms it by sending the same time. */
export function VisitForm({ label, start = '', onSend }: { label: string; start?: string; onSend: (at: string) => Promise<unknown> }) {
  const [time, setTime] = useState(start)
  return <div className="flex flex-wrap items-end gap-3"><Field label="Visit the space"><input type="datetime-local" className={box} value={time} onChange={(e) => setTime(e.target.value)} /></Field><button type="button" className={plainButton} disabled={!time} onClick={() => void onSend(new Date(time).toISOString())}>{label}</button></div>
}
function MoreForm({ contract, busy, onAdd }: { contract: ContractDto; busy: boolean; onAdd: (units: number) => void }) {
  const [units, setUnits] = useState('1')
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="More pallet places" note={`${rupees(contract.storagePaise * (Number(units) || 0))} more a day, from today`}><input type="number" min={1} className={box} value={units} onChange={(e) => setUnits(e.target.value)} /></Field>
      <button type="button" className={plainButton} disabled={busy || !(Number(units) > 0)} onClick={() => onAdd(Number(units))}>Add at my rate</button>
    </div>
  )
}
function PeopleForm({ contract: { people }, busy, onSave }: { contract: ContractDto; busy: boolean; onSave: (people: ContractDto['people']) => void }) {
  const [one, setOne] = useState({ name: '', phone: '' })
  return (
    <div className="space-y-2">
      <h3 className="font-bold">Who may enter</h3>
      {people.map(({ name, phone }) => <Line key={phone} label={`${name}, +91 ${phone}`}><button type="button" className={smallButton} disabled={busy} onClick={() => onSave(people.filter((other) => other.phone !== phone))}>Remove</button></Line>)}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name"><input className={box} value={one.name} onChange={(e) => setOne({ ...one, name: e.target.value })} /></Field>
        <Field label="Phone"><input className={box} maxLength={10} value={one.phone} onChange={(e) => setOne({ ...one, phone: e.target.value })} /></Field>
        <button type="button" className={plainButton} disabled={busy || one.name.trim().length < 2 || one.phone.length < 10} onClick={() => onSave([...people.filter(({ phone }) => phone !== one.phone), one])}>Add</button>
      </div>
    </div>
  )
}

function ContractWindow({ account, contract, onChanged, onClose }: { account: AccountDto; contract: ContractDto; onChanged: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [asks, setAsks] = useState<'decline' | 'notice'>()
  const at = `/contracts/${contract.id}`
  // Reading the contract also starts it, when the deposit was just paid.
  const change = (work: () => Promise<unknown>) => run(async () => {
    await work()
    await sellerApi(at, contractSchema)
    await onChanged()
  })
  if (asks) {
    const isNotice = asks === 'notice'
    return (
      <AskWindow
        title={isNotice ? 'End this contract' : 'Decline'} submit={isNotice ? 'Give notice' : 'Decline'} onClose={() => setAsks(undefined)}
        note={isNotice ? `The notice is ${contract.noticeDays} days. Take your goods out in that time. The deposit comes back, less what you still owe.` : 'The space is given to someone else.'}
        onSend={async (reason) => { await sellerApi(`${at}/${asks}`, contractSchema, post({ reason })); await onChanged() }}
      />
    )
  }
  const isQuoted = contract.status === 'quoted'
  return (
    <Window wide title={contract.warehouse.name} note={`${contract.warehouse.city} · +91 ${contract.warehouse.phone}`} onClose={onClose}>
      <StatusPill value={contract.status} />
      <ContractLines contract={contract} />
      {contract.status === 'enquiry' && <p className="text-slate-600">The warehouse is preparing your quote.</p>}
      {isQuoted && !contract.isAccepted && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
          <p className="text-slate-700">The space is kept for you until {contract.quoteUntil && dateTime(contract.quoteUntil)}. {contract.depositPaise > 0 ? 'After you agree, you pay the deposit.' : 'The contract starts when you agree.'}</p>
          <button type="button" disabled={busy} className={`${button} mt-3`} onClick={() => void change(() => sellerApi(`${at}/accept`, contractSchema, post({ expectedDepositPaise: contract.depositPaise })))}>I agree to the rates and terms</button>
        </div>
      )}
      <PayDue account={account} contract={contract} onPaid={onChanged} />
      <ActionError error={error} />
      {contract.kind !== 'storage' && (contract.status === 'enquiry' || isQuoted) && <VisitForm label={contract.visitAt ? 'Ask for another time' : 'Ask for a visit'} onSend={(visitAt) => change(() => sellerApi(`${at}/visit`, contractSchema, post({ at: visitAt })))} />}
      {contract.kind === 'storage' && contract.status === 'active' && <MoreForm contract={contract} busy={busy} onAdd={(units) => void change(() => sellerApi(`${at}/more`, contractSchema, post({ units })))} />}
      {contract.kind !== 'storage' && ['active', 'suspended', 'notice_given'].includes(contract.status) && <PeopleForm key={contract.people.length} contract={contract} busy={busy} onSave={(people) => void change(() => sellerApi(`${at}/people`, contractSchema, { method: 'PUT', body: { people } }))} />}
      <div className="flex flex-wrap gap-3">
        {(contract.status === 'enquiry' || isQuoted) && <button type="button" className={smallButton} onClick={() => setAsks('decline')}>Decline</button>}
        {(contract.status === 'active' || contract.status === 'suspended') && <button type="button" className={smallButton} onClick={() => setAsks('notice')}>End this contract</button>}
      </div>
      <h3 className="font-bold">History</h3>
      <History events={contract.history} />
      {!['enquiry', 'quoted', 'declined'].includes(contract.status) && <><h3 className="font-bold">What you used</h3><UsageTable load={() => sellerApi(`${at}/usage`, usageSchema)} /></>}
    </Window>
  )
}
