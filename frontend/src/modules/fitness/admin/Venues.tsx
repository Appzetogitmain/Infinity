import { useState } from 'react'
import { Grid2x2, Percent } from 'lucide-react'
import { z } from 'zod'
import { venueTypeNames } from '@shared/contracts/fitness'
import { adminVenueSchema, type AdminVenueDto } from '@shared/contracts/fitness/admin'
import { ownedVenueSchema, type OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { ActionError, box, Field, IconButton, Switch, Thumb, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, inForm, List, rupees, toBps, Two } from './parts'
import { ServicesWindow, waitingServices } from './ServicesWindow'

const fetchVenues = () => api('/venues', z.array(adminVenueSchema))
const right = { label: 'Action', className: 'text-right' }

const words = (v: OwnedVenueDto) => `${v.name} ${v.ownerName} ${v.phone} ${v.city}`
const venueCell = (v: OwnedVenueDto) => (
  <div key="venue" className="flex items-center gap-3">
    <Thumb src={v.image} name={v.name} />
    <Two top={v.name} bottom={venueTypeNames[v.venueType]} />
  </div>
)
const ownerCell = (v: OwnedVenueDto) => <Two top={v.ownerName} bottom={v.phone} />
const areaCell = (v: OwnedVenueDto) => <Two top={v.area || v.city} bottom={`${v.city}, ${v.state} ${v.pincode}`} />
const servicesCell = (v: AdminVenueDto) => {
  const waiting = waitingServices(v).length
  return <Two top={`${v.services.filter(({ isOn, approvalStatus }) => isOn && approvalStatus === 'approved').length} on sale`} bottom={waiting ? `${waiting} waiting` : ''} />
}

/** Every venue that was approved, with its commission and the switch that hides it. */
export function VenuesPage() {
  const state = useLoad(fetchVenues)
  const { run, busy, error } = useAction()
  const [editing, setEditing] = useState<OwnedVenueDto>()
  const [servicesOf, setServicesOf] = useState<string>()
  const setActive = (venue: OwnedVenueDto, isActive: boolean) =>
    void run(async () => {
      await api(`/venues/${venue.id}/active`, ownedVenueSchema, { method: 'PUT', body: { isActive } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(venues) => (
        <div className="space-y-6">
          <ActionError error={error} />
          <List
            rows={venues.filter((v) => v.approvalStatus === 'approved')}
            columns={['Gym Partner', 'Owner', 'Area', 'Services', 'Day pass', 'Rating', 'Commission', 'Visible', right]}
            label="Search by gym partner, owner, phone or city"
            note="Switching a gym partner off hides it from customers. Members keep what they bought."
            empty="No gym partner is approved yet"
            words={words}
            cells={(v) => [
              venueCell(v), ownerCell(v), areaCell(v), servicesCell(v), v.dayPassPaise ? rupees(v.dayPassPaise) : '—',
              v.ratingCount ? `${v.rating.toFixed(1)} (${v.ratingCount})` : '—', `${inForm(v.commissionBps)}%`,
              <Switch key="on" on={v.isActive} label={`${v.name} is visible`} disabled={busy} onChange={(on) => setActive(v, on)} />,
              <div key="act" className="flex justify-end gap-1">
                <IconButton icon={Grid2x2} label={`Services of ${v.name}`} onClick={() => setServicesOf(v.id)} />
                <IconButton icon={Percent} label={`Edit the commission of ${v.name}`} onClick={() => setEditing(v)} />
              </div>,
            ]}
          />
          {editing && <CommissionWindow venue={editing} onClose={() => setEditing(undefined)} onSaved={state.reload} />}
          {venues.filter(({ id }) => id === servicesOf).map((v) => <ServicesWindow key={v.id} venue={v} onClose={() => setServicesOf(undefined)} onChanged={state.reload} />)}
        </div>
      )}
    </LoadState>
  )
}

function CommissionWindow({ venue, onClose, onSaved }: { venue: OwnedVenueDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [percent, setPercent] = useState(inForm(venue.commissionBps))
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/venues/${venue.id}/commission`, ownedVenueSchema, { method: 'PUT', body: { commissionBps: toBps(percent) } })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title="Edit Commission" note={venue.name} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Update'} isBlocked={busy || percent === ''}>
      <Field label="Commission (%)" note="Bookings and memberships sold before keep the rate they were sold with.">
        <input autoFocus type="number" required min={0} max={100} step={0.01} value={percent} onChange={(e) => setPercent(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
