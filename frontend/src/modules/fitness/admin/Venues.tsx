import { useState } from 'react'
import { Check, Percent, X } from 'lucide-react'
import { z } from 'zod'
import { venueTypeNames } from '@shared/contracts/fitness'
import { ownedVenueSchema, type OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { ActionError, box, Field, IconButton, PillTabs, Switch, Thumb, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, AskWindow, dateTime, inForm, List, rupees, StatusPill, toBps, Two } from './parts'

const fetchVenues = () => api('/venues', z.array(ownedVenueSchema))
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

/** Every venue that was approved, with its commission and the switch that hides it. */
export function VenuesPage() {
  const state = useLoad(fetchVenues)
  const { run, busy, error } = useAction()
  const [editing, setEditing] = useState<OwnedVenueDto>()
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
            columns={['Venue', 'Owner', 'Area', 'Day pass', 'Rating', 'Commission', 'Visible', right]}
            label="Search by venue, owner, phone or city"
            note="Switching a venue off hides it from customers. Members keep what they bought."
            empty="No venue is approved yet"
            words={words}
            cells={(v) => [
              venueCell(v), ownerCell(v), areaCell(v), v.dayPassPaise ? rupees(v.dayPassPaise) : '—',
              v.ratingCount ? `${v.rating.toFixed(1)} (${v.ratingCount})` : '—', `${inForm(v.commissionBps)}%`,
              <Switch key="on" on={v.isActive} label={`${v.name} is visible`} disabled={busy} onChange={(on) => setActive(v, on)} />,
              <div key="act" className="flex justify-end">
                <IconButton icon={Percent} label={`Edit the commission of ${v.name}`} onClick={() => setEditing(v)} />
              </div>,
            ]}
          />
          {editing && <CommissionWindow venue={editing} onClose={() => setEditing(undefined)} onSaved={state.reload} />}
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

type Tab = 'pending' | 'rejected'

export function VenueApprovalsPage() {
  const state = useLoad(fetchVenues)
  const [tab, setTab] = useState<Tab>('pending')
  const [open, setOpen] = useState<{ action: 'approve' | 'reject'; venue: OwnedVenueDto }>()
  return (
    <LoadState {...state}>
      {(venues) => {
        const of = (status: Tab) => venues.filter((v) => v.approvalStatus === status)
        const answer = async (action: 'approve' | 'reject', venue: OwnedVenueDto, body?: object) => {
          await api(`/venues/${venue.id}/${action}`, ownedVenueSchema, { method: 'POST', body })
          await state.reload()
        }
        return (
          <div className="space-y-6">
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'pending', label: 'Pending Requests', count: of('pending').length },
                { value: 'rejected', label: 'Rejected Requests', count: of('rejected').length },
              ]}
            />
            <List
              key={tab}
              rows={of(tab)}
              columns={['Venue', 'Owner', 'Address', 'Offers', 'Requested', 'Status', right]}
              label="Search by venue, owner, phone or city"
              note={tab === 'pending' ? 'Gyms and studios that registered in the Vendor app.' : 'The owner can change the details and send them again.'}
              empty={tab === 'pending' ? 'No venue is waiting for approval' : 'No venue is rejected'}
              words={words}
              cells={(v) => [
                venueCell(v), ownerCell(v), <Two key="at" top={v.addressLine} bottom={`${v.area ? `${v.area}, ` : ''}${v.city} ${v.pincode}`} />,
                <span key="has" className="text-xs">{v.facilities.join(', ') || '—'}</span>, dateTime(v.requestedAt),
                <div key="status">
                  <StatusPill value={v.approvalStatus} />
                  {v.rejectionReason && <p className="mt-1 max-w-60 text-xs text-rose-600">{v.rejectionReason}</p>}
                </div>,
                <div key="act" className="flex justify-end gap-1">
                  <IconButton icon={Check} label={`Approve ${v.name}`} onClick={() => setOpen({ action: 'approve', venue: v })} />
                  {tab === 'pending' && <IconButton icon={X} tone="red" label={`Reject ${v.name}`} onClick={() => setOpen({ action: 'reject', venue: v })} />}
                </div>,
              ]}
            />
            {open?.action === 'approve' && (
              <AskWindow title={`Approve ${open.venue.name}?`} note="Customers see it straight away and can join and book. Set its commission under All Venues." submit="Approve Request" onClose={() => setOpen(undefined)} onSend={() => answer('approve', open.venue)} />
            )}
            {open?.action === 'reject' && (
              <AskWindow asks title={`Reject ${open.venue.name}?`} note="The owner sees this reason and can send the details again." submit="Reject Request" onClose={() => setOpen(undefined)} onSend={(reason) => answer('reject', open.venue, { reason })} />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}
