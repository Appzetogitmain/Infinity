import { useState } from 'react'
import { z } from 'zod'
import { ownedSalonSchema, type OwnedSalonDto } from '@shared/contracts/beauty'
import { weekdays } from '@shared/contracts/booking'
import { Decide, inForm, rupees, toBps, words } from '../../../admin/kit'
import {
  ActionError, box, button, Cell, Field, Pill, PillTabs, SearchBox, smallButton, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, approvalTones, mapLink, when } from './api'

const listSchema = z.array(ownedSalonSchema)
const fetchSalons = () => api('/salons', listSchema)
type Tab = 'all' | OwnedSalonDto['status']

export const SalonRequestsPage = () => <Salons start="pending" />
export const SalonsPage = () => <Salons start="all" />

function Salons({ start }: { start: Tab }) {
  const state = useLoad(fetchSalons)
  return <LoadState {...state}>{(salons) => <List salons={salons} start={start} onDone={state.reload} />}</LoadState>
}

function List({ salons, start, onDone }: { salons: OwnedSalonDto[]; start: Tab; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>(start)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()
  const query = search.trim().toLowerCase()
  const rows = salons
    .filter((salon) => tab === 'all' || salon.status === tab)
    .filter((salon) => `${salon.name} ${salon.ownerName} ${salon.phone} ${salon.city}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = salons.find(({ id }) => id === openId)
  const tabs = (['all', 'pending', 'approved', 'rejected'] as const).map((value) => ({
    value, label: words(value), count: value === 'all' ? salons.length : salons.filter(({ status }) => status === value).length,
  }))
  const send = (path: string, method: 'POST' | 'PATCH', body: object) =>
    run(async () => {
      await api(path, ownedSalonSchema, { method, body })
      await onDone()
    })

  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      <Toolbar note="Salons that registered in the Vendor app. Customers see a salon once it is approved and switched on.">
        <SearchBox label="Search by salon, owner, phone or city" value={search} onChange={setSearch} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Salon', 'Owner', 'Area', 'Rating', 'Commission', 'Status', 'On', 'Action']} isEmpty={!rows.length} empty="No salons found" footer={pager}>
        {shown.map((salon) => (
          <tr key={salon.id}>
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={salon.photos[0] ?? ''} name={salon.name} />
                <span className="font-semibold text-slate-900">{salon.name}</span>
              </div>
            </Cell>
            <Cell>{salon.ownerName}<br /><span className="text-xs text-slate-500">{salon.phone}</span></Cell>
            <Cell>{salon.area || salon.city}</Cell>
            <Cell>{salon.ratingCount ? `${salon.rating.toFixed(1)} (${salon.ratingCount})` : 'New'}</Cell>
            <Cell>{salon.commissionBps === null ? 'Standard' : `${inForm(salon.commissionBps)}%`}</Cell>
            <Cell><Pill tone={approvalTones[salon.status]}>{words(salon.status)}</Pill>{salon.clinicStatus === 'pending' && <><br /><span className="text-xs text-amber-700">Check the laser licence</span></>}</Cell>
            <Cell>
              <Switch on={salon.isActive} label={`${salon.name} is on`} disabled={busy} onChange={(isActive) => void send(`/salons/${salon.id}`, 'PATCH', { isActive })} />
            </Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(salon.id)}>View</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Details key={open.id} salon={open} busy={busy} error={error} onClose={() => setOpenId(undefined)} onSend={send} />}
    </div>
  )
}

function Details({ salon, busy, error, onClose, onSend }: {
  salon: OwnedSalonDto
  busy: boolean
  error: string | undefined
  onClose: () => void
  onSend: (path: string, method: 'POST' | 'PATCH', body: object) => Promise<boolean>
}) {
  const [commission, setCommission] = useState(salon.commissionBps === null ? '' : inForm(salon.commissionBps))
  const facts: [string, string][] = [
    ['Owner', `${salon.ownerName}, ${salon.phone}`],
    ['Address', [salon.addressLine, salon.area, salon.city, salon.state, salon.pincode].filter(Boolean).join(', ')],
    ['GST number', salon.gstNumber || 'Not given'],
    ['Serves', salon.serves === 'all' ? 'Everyone' : words(salon.serves)],
    ['Prices', salon.fromPaise === null ? 'No services yet' : `From ${rupees(salon.fromPaise)}`],
    ['Bookings', `${salon.isAcceptingBookings ? 'Takes bookings' : 'Takes no bookings now'}, ${salon.autoConfirm ? 'confirmed at once' : 'answered by the salon'}`],
    ['Home visits', salon.offersHome ? `Up to ${salon.homeRadiusKm} km, ${salon.travelPaise ? `travel ${rupees(salon.travelPaise)}` : 'no travel charge'}` : 'No'],
    ['Registered', when(salon.createdAt)],
  ]
  return (
    <Window title={salon.name} note={salon.description} onClose={onClose} wide>
      <dl className="grid gap-4 sm:grid-cols-2">
        {facts.map(([name, value]) => (
          <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="font-medium">{value}</dd></div>
        ))}
        <div className="sm:col-span-2">
          <dt className="text-xs text-slate-500">Opening hours</dt>
          <dd>{weekdays.map((day) => `${day.slice(0, 3)} ${salon.hours[day]?.map(({ open, close }) => `${open}–${close}`).join(', ') || 'closed'}`).join(' · ')}</dd>
        </div>
      </dl>
      <a className="text-blue-600 underline" href={mapLink(salon.location)} target="_blank" rel="noreferrer">Show on the map</a>
      {salon.photos.length > 0 && (
        <div className="flex flex-wrap gap-3">{salon.photos.map((photo) => <Thumb key={photo} src={photo} name={salon.name} className="size-24" />)}</div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Pill tone={approvalTones[salon.status]}>{words(salon.status)}</Pill>
        {salon.rejectionReason && <span>{salon.rejectionReason}</span>}
        <Decide busy={busy} isApproved={salon.status === 'approved'} onDecide={(decision) => void onSend(`/salons/${salon.id}/decision`, 'POST', decision)} />
      </div>
      <Clinic salon={salon} busy={busy} onSend={onSend} />
      <Field label="Commission of this salon (%)" note="Leave empty for the standard commission of the settings.">
        <input type="number" min={0} max={100} step={0.01} value={commission} onChange={(e) => setCommission(e.target.value)} className={box} />
      </Field>
      <button type="button" disabled={busy} className={button} onClick={() => void onSend(`/salons/${salon.id}`, 'PATCH', { commissionBps: commission.trim() === '' ? null : toBps(commission) })}>
        Save commission
      </button>
      <ActionError error={error} />
    </Window>
  )
}

/** The licence for laser. Customers can only book laser once it is approved. */
function Clinic({ salon: { id, clinic, clinicStatus, clinicReason }, busy, onSend }: {
  salon: OwnedSalonDto
  busy: boolean
  onSend: (path: string, method: 'POST' | 'PATCH', body: object) => Promise<boolean>
}) {
  if (!clinic || !clinicStatus) return null
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">Clinic licence for laser</h3>
      <p>Licence {clinic.licenceNumber}, valid until {clinic.licenceUntil}</p>
      <p>{clinic.practitioner}, {clinic.qualification}, registration {clinic.registrationNumber}</p>
      {clinic.document && <a className="text-blue-600 underline" href={clinic.document} target="_blank" rel="noreferrer">Open the licence</a>}
      <div className="flex flex-wrap items-center gap-3">
        <Pill tone={approvalTones[clinicStatus]}>{words(clinicStatus)}</Pill>
        {clinicReason && <span>{clinicReason}</span>}
        <Decide busy={busy} isApproved={clinicStatus === 'approved'} onDecide={(decision) => void onSend(`/salons/${id}/clinic`, 'POST', decision)} />
      </div>
    </section>
  )
}
