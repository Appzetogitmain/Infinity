import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { venueTypeNames } from '@shared/contracts/fitness'
import { adminVenueSchema, type AdminVenueDto } from '@shared/contracts/fitness/admin'
import { ownedVenueSchema } from '@shared/contracts/fitness/partner'
import { serviceNames, type ServiceId } from '@shared/contracts/fitness/services'
import { adminApplicationRowSchema, type AdminApplicationRow } from '@shared/contracts/partners'
import { ActionError, Pill, PillTabs, plainButton, smallButton, Thumb, useAction, Window } from '../../../admin/look'
import { api as partnersApi } from '../../../admin/partners/api'
import { ApplicationStatusPill, ReviewWindow } from '../../../admin/partners/Review'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, AskWindow, dateTime, List, Two } from './parts'
import { approveServices, ServicesWindow, waitingServices } from './ServicesWindow'

const right = { label: 'Action', className: 'text-right' }

/** Every gym partner, and the sign-ups whose owner has not filled in a gym yet. */
async function fetchRequests() {
  const [venues, signups] = await Promise.all([
    api('/venues', z.array(adminVenueSchema)),
    partnersApi('/applications?service=fitness', z.array(adminApplicationRowSchema)),
  ])
  const known = new Set(venues.map(({ signup }) => signup?.id))
  return { venues, unfinished: signups.filter(({ id }) => !known.has(id)) }
}

/** What opens with a new gym partner. */
const chosenServices = ({ services }: AdminVenueDto) => services.filter(({ isOn, approvalStatus }) => isOn && approvalStatus !== 'rejected').map(({ service }) => service)
const words = (v: AdminVenueDto) => `${v.name} ${v.ownerName} ${v.phone} ${v.city}`
const Services = ({ ids }: { ids: ServiceId[] }) => (
  <div className="flex max-w-md flex-wrap gap-1">{ids.length ? ids.map((id) => <Pill key={id}>{serviceNames[id]}</Pill>) : <span className="text-xs text-slate-500">None chosen yet</span>}</div>
)
const Papers = ({ signup }: { signup: AdminVenueDto['signup'] }) => (signup ? <ApplicationStatusPill status={signup.status} /> : <Pill>No papers sent</Pill>)

const tabs = ['new', 'services', 'unfinished', 'rejected'] as const
type Tab = (typeof tabs)[number]

/** The only place where a gym partner is approved: its owner's papers, the gym and its services with one answer, and services that were added later. */
export function JoiningRequestsPage() {
  const state = useLoad(fetchRequests)
  // The dashboard opens the added services directly.
  const [query] = useSearchParams()
  const [tab, setTab] = useState<Tab>(tabs.find((one) => one === query.get('tab')) ?? 'new')
  const [openId, setOpenId] = useState<string>()
  const [papersId, setPapersId] = useState<string>()
  const [refusing, setRefusing] = useState<AdminVenueDto>()
  const { run, busy, error } = useAction()

  const approveAll = (venue: AdminVenueDto) =>
    void run(async () => {
      try {
        await approveServices(venue)
      } finally {
        await state.reload()
      }
    })

  return (
    <LoadState {...state}>
      {({ venues, unfinished }) => {
        const rows = {
          new: venues.filter((v) => v.approvalStatus === 'pending'),
          services: venues.filter((v) => v.approvalStatus === 'approved' && waitingServices(v).length > 0),
          rejected: venues.filter((v) => v.approvalStatus === 'rejected'),
        }
        const open = venues.find(({ id }) => id === openId)
        const who = (v: AdminVenueDto) => [
          <div key="venue" className="flex items-center gap-3">
            <Thumb src={v.image} name={v.name} />
            <Two top={v.name} bottom={venueTypeNames[v.venueType]} />
          </div>,
          <Two key="owner" top={v.ownerName} bottom={v.phone} />,
        ]
        return (
          <div className="space-y-6">
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'new', label: 'New gym partners', count: rows.new.length },
                { value: 'services', label: 'Added services', count: rows.services.length },
                { value: 'unfinished', label: 'Gym details missing', count: unfinished.length },
                { value: 'rejected', label: 'Rejected', count: rows.rejected.length },
              ]}
            />
            <ActionError error={error} />
            {tab === 'unfinished' ? (
              <Unfinished rows={unfinished} onPapers={setPapersId} />
            ) : tab === 'services' ? (
              <List
                key={tab}
                rows={rows.services}
                columns={['Gym Partner', 'Owner', 'Waiting for approval', right]}
                label="Search by gym partner, owner, phone or city"
                note="Services that an approved gym partner switched on later. Customers see one only after you approve it."
                empty="No added service is waiting"
                words={words}
                cells={(v) => [
                  ...who(v), <Services key="services" ids={waitingServices(v)} />,
                  <div key="act" className="flex justify-end gap-2">
                    <button type="button" disabled={busy} className={smallButton} onClick={() => approveAll(v)}>Approve all</button>
                    <button type="button" className={smallButton} onClick={() => setOpenId(v.id)}>One by one</button>
                  </div>,
                ]}
              />
            ) : (
              <List
                key={tab}
                rows={rows[tab]}
                columns={['Gym Partner', 'Owner', 'Services', 'Papers', 'Requested', right]}
                label="Search by gym partner, owner, phone or city"
                note={tab === 'new' ? 'One approval opens the gym with all the services it chose, and accepts the papers of its owner.' : 'The owner can change the details and send them again.'}
                empty={tab === 'new' ? 'No gym partner is waiting for approval' : 'No gym partner is rejected'}
                words={words}
                cells={(v) => [
                  ...who(v), <Services key="services" ids={chosenServices(v)} />, <Papers key="papers" signup={v.signup} />,
                  <div key="at">
                    {dateTime(v.requestedAt)}
                    {v.rejectionReason && <p className="mt-1 max-w-60 text-xs text-rose-600">{v.rejectionReason}</p>}
                  </div>,
                  <div key="act" className="flex justify-end">
                    <button type="button" className={smallButton} onClick={() => setOpenId(v.id)}>Review</button>
                  </div>,
                ]}
              />
            )}
            {/* One window at a time: the papers and the reason stand in front of the request, which is there again after them. */}
            {papersId ? (
              <ReviewWindow id={papersId} onClose={() => setPapersId(undefined)} onChanged={state.reload} />
            ) : refusing ? (
              <AskWindow
                asks
                title={`Reject ${refusing.name}?`}
                note="The owner sees this reason and can send the details again."
                submit="Reject Request"
                onClose={() => setRefusing(undefined)}
                onSend={async (reason) => {
                  await api(`/venues/${refusing.id}/reject`, ownedVenueSchema, { method: 'POST', body: { reason } })
                  setOpenId(undefined)
                  await state.reload()
                }}
              />
            ) : open && open.approvalStatus !== 'approved' ? (
              <RequestWindow venue={open} onClose={() => setOpenId(undefined)} onPapers={setPapersId} onReject={() => setRefusing(open)} onChanged={state.reload} />
            ) : open ? (
              <ServicesWindow venue={open} onClose={() => setOpenId(undefined)} onChanged={state.reload} />
            ) : null}
          </div>
        )
      }}
    </LoadState>
  )
}

function Unfinished({ rows, onPapers }: { rows: AdminApplicationRow[]; onPapers: (id: string) => void }) {
  return (
    <List
      rows={rows}
      columns={['Business', 'Owner', 'City', 'Sent', 'Papers', right]}
      label="Search by business, owner, phone or city"
      note="They signed up in the Vendor app and sent papers, but have not filled in the gym and its services yet. Then they move to New gym partners."
      empty="Nobody is in the middle of joining"
      words={(one) => `${one.businessName} ${one.ownerName} ${one.phone} ${one.city}`}
      cells={(one) => [
        <span key="name" className="font-semibold text-slate-900">{one.businessName}</span>, <Two key="owner" top={one.ownerName} bottom={one.phone} />, one.city,
        one.submittedAt ? dateTime(one.submittedAt) : '—', <ApplicationStatusPill key="status" status={one.status} />,
        <div key="act" className="text-right"><button type="button" className={smallButton} onClick={() => onPapers(one.id)}>See papers</button></div>,
      ]}
    />
  )
}

/** All there is to judge about a new gym partner, with one answer. */
function RequestWindow({ venue, onClose, onPapers, onReject, onChanged }: {
  venue: AdminVenueDto
  onClose: () => void
  onPapers: (id: string) => void
  onReject: () => void
  onChanged: () => Promise<void>
}) {
  const { run, busy, error } = useAction()
  const { signup } = venue
  const chosen = chosenServices(venue)
  const approve = async () => {
    const isDone = await run(async () => {
      try {
        await api(`/venues/${venue.id}/approve`, ownedVenueSchema, { method: 'POST' })
      } finally {
        await onChanged()
      }
    })
    if (isDone) onClose()
  }
  const details: [string, string][] = [
    ['Owner', `${venue.ownerName}, ${venue.phone}`],
    ['Kind of business', venueTypeNames[venue.venueType]],
    ['Address', `${venue.addressLine}, ${venue.area ? `${venue.area}, ` : ''}${venue.city}, ${venue.state} ${venue.pincode}`],
    ['Open', venue.openTime && venue.closeTime ? `${venue.openTime} to ${venue.closeTime}` : '—'],
    ['Has', venue.facilities.join(', ') || '—'],
    ['About', venue.about || '—'],
  ]
  return (
    <Window wide title={venue.name} note="Request of a gym partner" onClose={onClose} onSubmit={() => void approve()} submit={busy ? 'Saving…' : 'Approve All'} isBlocked={busy || !chosen.length || signup?.status === 'rejected'}>
      <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-medium text-slate-500">{label}</dt>
            <dd className="font-medium break-words text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Services it chose</h3>
        <Services ids={chosen} />
      </div>
      <div>
        <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Papers of the owner</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Papers signup={signup} />
          {signup && <button type="button" className={smallButton} onClick={() => onPapers(signup.id)}>See papers</button>}
        </div>
        {!signup && <p className="mt-2 text-xs text-amber-700">This owner has not sent any papers through the sign-up. Check who they are before you approve.</p>}
        {signup?.status === 'rejected' && <p className="mt-2 text-xs text-rose-700">The papers were sent back. You can approve once the owner has sent them again.</p>}
      </div>
      <p className="text-slate-600">
        {chosen.length
          ? `"Approve All" opens the gym with ${chosen.length === 1 ? 'this service' : `these ${chosen.length} services`}${signup?.status === 'pending' ? ' and accepts the papers' : ''}. The owner's dashboard opens at once.`
          : 'The owner has not chosen any services yet, so there is nothing to open.'}
      </p>
      {venue.approvalStatus === 'pending' && <button type="button" className={plainButton} disabled={busy} onClick={onReject}>Reject with a reason</button>}
      <ActionError error={error} />
    </Window>
  )
}
