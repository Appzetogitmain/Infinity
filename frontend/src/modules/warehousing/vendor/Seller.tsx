import { useState } from 'react'
import { z } from 'zod'
import type { AccountDto } from '@shared/contracts/accounts'
import {
  contractSchema, enquiryInputSchema, goodsNames, goodsTypes, sellerInputSchema, sellerSchema, spaceSchema, usageSchema, type ContractDto, type GoodsType, type SellerDto, type SpaceDto,
} from '@shared/contracts/warehousing'
import { ActionError, box, button, card, Field, Panel, Pill, plainButton, SearchBox, smallButton, Toolbar, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, dateTime, day, History, Line, List, pickFields, placeFields, rupees, StatusPill, TextFields, today, Two } from '../parts'
import { fetchBalance, partnerApi, payFromBalance, payOnline, post, sellerApi } from './api'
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
  const [asking, setAsking] = useState<{ zone: Zone; name: string }>()
  return (
    <LoadState {...state}>
      {(spaces) => {
        const found = spaces.filter(({ warehouse }) => [warehouse.name, warehouse.city, warehouse.state, warehouse.pincode].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
        return (
          <div className="space-y-6">
            <Toolbar note="Ask a warehouse for space. You get a quote with the rates, the deposit and the terms before you pay anything."><SearchBox label="City, PIN code or name" value={search} onChange={setSearch} /></Toolbar>
            {!found.length && <Panel title="No warehouse found"><p className="text-sm text-slate-500">{spaces.length ? 'Try another city.' : 'No warehouse offers space yet.'}</p></Panel>}
            {found.map(({ warehouse, zones }) => (
              <section key={warehouse.id} className={`${card} p-6`}>
                <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-bold">{warehouse.name}</h2>{warehouse.isOurs && <Pill tone="blue">Run by Infinity</Pill>}</div>
                <p className="mt-1 text-sm text-slate-500">{warehouse.addressLine}, {warehouse.city}, {warehouse.state} {warehouse.pincode}</p>
                {warehouse.about && <p className="mt-2 text-sm text-slate-700">{warehouse.about}</p>}
                <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {zones.map((zone) => (
                    <div key={zone.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                      <Two top={zone.name} bottom={zone.goods.map((type) => goodsNames[type]).join(', ')} />
                      <Two top={`${rupees(zone.ratePaise)} a day`} bottom="for one pallet place" />
                      <Two top={`${zone.unitsFree} free`} bottom="pallet places" />
                      <button type="button" className={plainButton} disabled={zone.unitsFree < 1} onClick={() => setAsking({ zone, name: warehouse.name })}>{zone.unitsFree < 1 ? 'Full' : 'Ask for a quote'}</button>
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
        <Field label="Pallet places"><input type="number" min={1} className={box} value={units} onChange={(e) => setUnits(e.target.value)} /></Field>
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
      <Line label="Space">{contract.units} pallet places in {contract.zoneName}</Line>
      <Line label="Time">{day(contract.startDay)} – {day(contract.endDay) || 'until notice'}</Line>
      {isPriced && (
        <>
          <Line label="Storage, a pallet place and day">{rupees(contract.storagePaise)}</Line>
          <Line label="Handling, each unit received">{rupees(contract.handlingPaise)}</Line>
          <Line label="Each order, with one item">{rupees(contract.orderPaise)}</Line>
          <Line label="Each further item">{rupees(contract.itemPaise)}</Line>
          <Line label="Deposit">{rupees(contract.depositPaise)}{contract.paidPaise > 0 && ', paid'}</Line>
          <Line label="Notice">{contract.noticeDays} days</Line>
        </>
      )}
      {contract.noticeEndsOn && <Line label="Notice ends">{day(contract.noticeEndsOn)}</Line>}
      {contract.status === 'ended' && <Line label="Deposit given back">{rupees(contract.returnedPaise)}{contract.duesPaise > 0 && ` (${rupees(contract.duesPaise)} kept: ${contract.duesNote})`}</Line>}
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
                <Two top={row.warehouse.name} bottom={`${row.zoneName}, ${row.warehouse.city}`} />, `${row.units} pallet places`, `${day(row.startDay)} – ${day(row.endDay) || 'until notice'}`,
                <div className="space-y-1"><StatusPill value={row.status} />{row.duePaise > 0 && <p className="text-xs font-semibold text-amber-700">Deposit to pay</p>}</div>, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>,
              ]}
            />
            {open && <ContractWindow key={open.id} account={account} contract={open} onChanged={state.reload} onClose={() => setOpenId(undefined)} />}
          </>
        )
      }}
    </LoadState>
  )
}

function ContractWindow({ account, contract, onChanged, onClose }: { account: AccountDto; contract: ContractDto; onChanged: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const balance = useLoad(fetchBalance)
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
      {contract.duePaise > 0 && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-semibold text-slate-900">Pay the deposit of {rupees(contract.duePaise)} to start.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} className={button} onClick={() => void change(() => payOnline(contract.id, account.phone))}>{busy ? 'Please wait…' : 'Pay online'}</button>
            {(balance.data ?? 0) >= contract.duePaise && <button type="button" disabled={busy} className={plainButton} onClick={() => void change(() => payFromBalance(contract.id))}>Pay from my balance ({rupees(balance.data ?? 0)})</button>}
          </div>
        </div>
      )}
      <ActionError error={error} />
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
