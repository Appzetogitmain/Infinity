import { useState } from 'react'
import { z } from 'zod'
import { weekdays } from '@shared/contracts/booking'
import { ownedPlaceSchema, specialtyNames, type OwnedPlaceDto } from '@shared/contracts/healthcare'
import { Decide, words } from '../../../admin/kit'
import { ActionError, Cell, Pill, PillTabs, SearchBox, smallButton, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, approvalTones, when } from './api'

const fetchPlaces = () => api('/places', z.array(ownedPlaceSchema))
type Tab = 'all' | OwnedPlaceDto['status']

export function PlacesPage() {
  const state = useLoad(fetchPlaces)
  return <LoadState {...state}>{(places) => <List places={places} onDone={state.reload} />}</LoadState>
}

function List({ places, onDone }: { places: OwnedPlaceDto[]; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()
  const query = search.trim().toLowerCase()
  const rows = places
    .filter(({ status }) => tab === 'all' || status === tab)
    .filter(({ name, phone, city, registrationNumber }) => `${name} ${phone} ${city} ${registrationNumber}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = places.find(({ id }) => id === openId)
  const tabs = (['all', 'pending', 'approved', 'rejected'] as const).map((value) => ({
    value, label: words(value), count: value === 'all' ? places.length : places.filter(({ status }) => status === value).length,
  }))
  const send = (path: string, method: 'POST' | 'PATCH', body: object) =>
    run(async () => {
      await api(path, ownedPlaceSchema, { method, body })
      await onDone()
    })
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      <Toolbar note="Patients see a clinic or hospital once it is approved, switched on and has an approved doctor.">
        <SearchBox label="Search by name, phone, city or registration" value={search} onChange={setSearch} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Name', 'Kind', 'City', 'Registration', 'Status', 'On', 'Action']} isEmpty={!rows.length} empty="No clinics or hospitals found" footer={pager}>
        {shown.map((place) => (
          <tr key={place.id}>
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={place.photos[0] ?? ''} name={place.name} />
                <span className="font-semibold text-slate-900">{place.name}<br /><span className="text-xs font-normal text-slate-500">{place.phone}</span></span>
              </div>
            </Cell>
            <Cell>{words(place.kind)}</Cell>
            <Cell>{place.area || place.city}</Cell>
            <Cell>{place.registrationNumber}</Cell>
            <Cell><Pill tone={approvalTones[place.status]}>{words(place.status)}</Pill></Cell>
            <Cell><Switch on={place.isActive} label={`${place.name} is on`} disabled={busy} onChange={(isActive) => void send(`/places/${place.id}`, 'PATCH', { isActive })} /></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(place.id)}>View</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.name} note={open.about} onClose={() => setOpenId(undefined)} wide>
          <dl className="grid gap-4 sm:grid-cols-2">
            {([
              ['Registration number', open.registrationNumber],
              ['Phone', open.phone],
              ['Address', [open.addressLine, open.area, open.city, open.state, open.pincode].filter(Boolean).join(', ')],
              ['Specialties of approved doctors', open.specialties.map((one) => specialtyNames[one]).join(', ') || 'None yet'],
              ['Bookings', `${open.isTakingBookings ? 'Takes bookings' : 'Takes no bookings now'}, ${open.autoConfirm ? 'confirmed at once' : 'answered by the clinic'}`],
              ['Registered', when(open.createdAt)],
              ['Opening hours', weekdays.map((day) => `${day.slice(0, 3)} ${open.hours[day]?.map((slot) => `${slot.open}–${slot.close}`).join(', ') || 'closed'}`).join(' · ')],
            ] as const).map(([name, value]) => <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="font-medium">{value}</dd></div>)}
          </dl>
          <a className="text-blue-600 underline" href={`https://www.google.com/maps?q=${open.location.latitude},${open.location.longitude}`} target="_blank" rel="noreferrer">Show on the map</a>
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone={approvalTones[open.status]}>{words(open.status)}</Pill>
            {open.rejectionReason && <span>{open.rejectionReason}</span>}
            <Decide busy={busy} isApproved={open.status === 'approved'} onDecide={(decision) => void send(`/places/${open.id}/decision`, 'POST', decision)} />
          </div>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
