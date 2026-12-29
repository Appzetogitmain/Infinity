import { useCallback, useState } from 'react'
import { z } from 'zod'
import { coatNames, sizeNames, speciesNames } from '@shared/contracts/pet-care'
import {
  adminApplicationSchema, adminListingSchema, applicationStates, listingReportSchema, listingStates,
  type AdminApplicationDto, type AdminListingDto, type AdoptionAnimal, type ApplicationState, type ListingReportDto, type ListingState, type MarkKind, type ReportReason,
} from '@shared/contracts/pet-care/adoption'
import { ActionError, box, button, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { Facts, has, right, StateFilter } from './Orders'
import { api, dateTime, day, rupees, Two } from './parts'

const listingWords: Record<ListingState, [string, Tone]> = {
  draft: ['Not public yet', 'amber'], open: ['Public', 'green'], closed: ['Closed', 'grey'], adopted: ['Adopted', 'blue'], removed: ['Taken away', 'red'],
}
const applicationWords: Record<ApplicationState, [string, Tone]> = {
  submitted: ['Waits for the shelter', 'amber'], screening: ['Shelter checks it', 'blue'], meeting: ['Meeting', 'blue'], approved: ['Approved', 'blue'], adopted: ['Adopted', 'green'], rejected: ['Rejected', 'red'], withdrawn: ['Withdrawn', 'grey'],
}
const markWords: Record<MarkKind, [string, Tone]> = {
  price: ['Price in the text', 'red'], sale: ['Words for selling', 'red'], wild: ['Protected wild animal', 'red'], photo: ['Fraud check: same photo', 'red'], fee: ['Asks for a fee', 'amber'],
}
const reasonWords: Record<ReportReason, string> = { money: 'Asks for money', wrong_animal: 'Wrong animal', bad_treatment: 'Bad treatment', other: 'Other' }
/** The words of the server for a listing and an application, as an admin reads them. */
const eventWords: Record<string, string> = {
  review: 'Sent for review', reviewed: 'Approved by our team', refused: 'Refused by our team', open: 'Open', reserved: 'Reserved', closed: 'Closed', hidden: 'Hidden after reports', checked: 'Reports looked at, shown again', return_asked: 'Adopter wants to give it back',
  returned: 'Back at the shelter', submitted: 'Application sent', screening: 'Shelter checks it', meeting: 'Meeting planned', approved: 'Approved', adopted: 'Adopted', rejected: 'Rejected', withdrawn: 'Withdrawn', removed: 'Taken away',
}
const actorWords = { customer: 'customer', partner: 'shelter', admin: 'our team', system: 'by itself' }

const tabs = [{ value: 'review', label: 'To review' }, { value: 'listings', label: 'Listings' }, { value: 'applications', label: 'Applications' }, { value: 'reports', label: 'Reports' }] as const
type Tab = (typeof tabs)[number]['value']

export function AdoptionPage() {
  const [tab, setTab] = useState<Tab>('review')
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[...tabs]} />
      {tab === 'review' ? <Reviews /> : tab === 'listings' ? <Listings /> : tab === 'applications' ? <Applications /> : <Reports />}
    </div>
  )
}

const animalOf = (listing: AdminListingDto) => (listing.next?.animal ?? listing.live)!
const about = ({ species, breed }: AdoptionAnimal) => [speciesNames[species], breed].filter(Boolean).join(', ')
const Marks = ({ marks }: Pick<AdminListingDto, 'marks'>) => (
  <div className="flex flex-wrap gap-1">
    {marks.map(({ kind }) => <Pill key={kind} tone={markWords[kind][1]}>{markWords[kind][0]}</Pill>)}
  </div>
)
const animalCell = (listing: AdminListingDto) => {
  const animal = animalOf(listing)
  return <div className="flex items-center gap-3"><Thumb src={animal.photos[0] ?? ''} name={animal.name} /><Two top={animal.name} bottom={about(animal)} /></div>
}

/* ---------- To review ---------- */

const fetchReviews = () => api('/adoption/reviews', z.array(adminListingSchema))
function Reviews() {
  const state = useLoad(fetchReviews)
  const [open, setOpen] = useState<string>()
  const opened = state.data?.find(({ id }) => id === open)
  const { shown, pager } = usePager(state.data ?? [])
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-6">
          <Toolbar note="New and changed animals, the oldest first. Customers see nothing of them before you approve. Marks are found by the computer and can be wrong: read the text yourself." />
          <TableCard columns={['Animal', 'Shelter', 'Sent', 'Kind', 'Marks', right]} isEmpty={!rows.length} empty="Nothing to review" emptyNote="New listings of shelters show here" footer={pager}>
            {shown.map((one) => (
              <tr key={one.id} className="hover:bg-slate-50/80">
                <Cell>{animalCell(one)}</Cell>
                <Cell><Two top={one.shelter.name} bottom={one.shelter.phone} /></Cell>
                <Cell>{one.next ? dateTime(one.next.sentAt) : '—'}</Cell>
                <Cell>{one.live ? 'Change' : 'New'}</Cell>
                <Cell>{one.marks.length ? <Marks marks={one.marks} /> : '—'}</Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(one.id)}>Review</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <ReviewWindow key={`${opened.nextId}${opened.next?.sentAt}`} listing={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const yes = { yes: 'Yes', no: 'No', unknown: 'Not known' }
const temper = { friendly: 'Friendly', calm: 'Calm', playful: 'Playful', nervous: 'Nervous', aggressive: 'Aggressive' }
const sex = { male: 'Male', female: 'Female', unknown: 'Not known' }
/** Everything a shelter wrote, in the order a customer reads it. */
const wordsOf = (a: AdoptionAnimal): [string, string][] => [
  ['Name', a.name], ['Animal', about(a)], ['Sex', sex[a.sex]], ['Born about', a.birthMonth.split('-').reverse().join('/')], ['Size', sizeNames[a.size]], ['Coat', a.coat ? coatNames[a.coat] : ''],
  ['Fee', a.feePaise ? `${rupees(a.feePaise)}: ${a.feeWhy}` : 'None'],
  ['Story', a.story], ['Process', a.process], ['Area', a.area],
  ['Vaccinated', [yes[a.vaccinated], ...a.vaccinations.map((v) => `${v.title}: ${day(v.happenedOn)} to ${day(v.validUntil)}`)].join('\n')],
  ['Neutered', yes[a.neutered]], ['Illnesses', a.illnesses], ['Special needs', a.specialNeeds],
  ['Temper', temper[a.temperament]], ['Behaviour', a.behaviourNote], ['With children', yes[a.goodWithChildren]], ['With dogs', yes[a.goodWithDogs]], ['With cats', yes[a.goodWithCats]],
  ['Home', [a.flatIsFine ? 'A flat is fine' : 'Not for a flat', a.needsGarden && 'Needs a garden', a.noSmallChildren && 'No small children', a.needsExperience && 'Needs experience', a.homeNote].filter(Boolean).join('\n')],
]
const Pictures = ({ photos, name, old }: { photos: string[]; name: string; old?: string[] | undefined }) => (
  <div className="flex flex-wrap gap-2">
    {photos.map((photo, i) => (
      <a key={photo} href={photoUrl(photo)} target="_blank" rel="noopener noreferrer" className={`rounded-xl ${old && !old.includes(photo) ? 'ring-2 ring-amber-400' : ''}`}>
        <img src={photoUrl(photo)} alt={`${name}, photo ${i + 1}`} className="size-24 rounded-xl object-cover" />
      </a>
    ))}
  </div>
)

/** The old version beside the new one, with what changed marked. */
function Compare({ live, next }: { live: AdoptionAnimal; next: AdoptionAnimal }) {
  const before = wordsOf(live)
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left align-top">
        <thead><tr className="text-xs text-slate-500"><th className="w-28 py-2 font-semibold">Field</th><th className="w-1/2 py-2 pr-4 font-semibold">Customers see now</th><th className="w-1/2 py-2 font-semibold">New</th></tr></thead>
        <tbody>
          <tr className="border-t border-slate-200 align-top"><td className="py-2 text-slate-500">Photos</td><td className="py-2 pr-4"><Pictures photos={live.photos} name={live.name} /></td><td className="py-2"><Pictures photos={next.photos} name={next.name} old={live.photos} /></td></tr>
          {wordsOf(next).map(([name, value], i) => {
            const old = before[i]![1]
            const isChanged = old !== value
            return (old || value) && (
              <tr key={name} className={`border-t border-slate-200 align-top ${isChanged ? 'bg-amber-50' : ''}`}>
                <td className="py-2 text-slate-500">{name}{isChanged && <span className="block text-xs font-semibold text-amber-700">Changed</span>}</td>
                <td className="py-2 pr-4 whitespace-pre-line text-slate-700">{old || '—'}</td>
                <td className="py-2 font-medium whitespace-pre-line text-slate-900">{value || '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function ReviewWindow({ listing: { id, live, next, nextId, marks, shelter, openReports }, onClose, onChanged }: { listing: AdminListingDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  if (!next) return null
  const { animal, sentAt } = next
  const decide = async (body: object) => {
    const isDone = await run(async () => {
      await api(`/adoption/listings/${id}/decision`, adminListingSchema, { method: 'POST', body: { versionId: nextId, sentAt, ...body } })
      await onChanged()
    })
    if (isDone) onClose()
    // Someone changed or answered it meanwhile: the window shows the new words.
    else await onChanged()
  }
  return (
    <Window wide title={animal.name} note={`${shelter.name}, ${shelter.city}, ${shelter.phone}. Sent ${dateTime(sentAt)}`} onClose={onClose}>
      {marks.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
          {marks.map(({ kind, found }) => <p key={kind}><Pill tone={markWords[kind][1]}>{markWords[kind][0]}</Pill> <span className="text-slate-700">{found}</span></p>)}
        </div>
      )}
      {openReports > 0 && <p className="font-medium text-red-600">Reported by {openReports === 1 ? '1 customer' : `${openReports} customers`}. Look at the reports too.</p>}
      {live ? <Compare live={live} next={animal} /> : <><Pictures photos={animal.photos} name={animal.name} /><Facts facts={wordsOf(animal)} /></>}
      {animal.feePaise > 0 && <p className="text-slate-600">Approving this also approves the fee of {rupees(animal.feePaise)}.</p>}
      <div className="space-y-3 border-t border-slate-200 pt-4">
        <Field label="Reason, when you refuse" note="The shelter reads it and can correct the listing.">
          <textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
        <ActionError error={error} />
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy} className={button} onClick={() => void decide({ decision: 'approve' })}>{busy ? 'Saving…' : 'Approve'}</button>
          <button type="button" disabled={busy || reason.trim().length < 3} className={plainButton} onClick={() => void decide({ decision: 'refuse', reason })}>Refuse</button>
        </div>
      </div>
    </Window>
  )
}

/* ---------- Listings ---------- */

const History = ({ events }: Pick<AdminListingDto, 'events'>) => (
  <Facts facts={events.map(({ at, to, actor, note }) => [dateTime(at), `${eventWords[to] ?? to} (${actorWords[actor]})${note ? `\n${note}` : ''}`])} />
)

function Listings() {
  const [status, setStatus] = useState<ListingState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/adoption/listings${status ? `?status=${status}` : ''}`, z.array(adminListingSchema)), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((one) => has(search, animalOf(one).name, about(animalOf(one)), one.shelter.name, one.shelter.phone, one.shelter.city, one.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 500 newest animals of all shelters.">
            <StateFilter value={status} onChange={setStatus} states={listingStates.map((one) => [one, listingWords[one][0]])} />
            <SearchBox label="Search by animal, shelter, phone or city" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Animal', 'Shelter', 'Added', 'Applications', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No shelter has added an animal yet'} footer={pager}>
            {shown.map((one) => (
              <tr key={one.id} className="hover:bg-slate-50/80">
                <Cell>{animalCell(one)}</Cell>
                <Cell><Two top={one.shelter.name} bottom={`${one.shelter.city}, ${one.shelter.phone}`} /></Cell>
                <Cell>{dateTime(one.createdAt)}</Cell>
                <Cell>{one.open ? `${one.open} open` : '—'}</Cell>
                <Cell>
                  <div className="flex flex-wrap gap-1">
                    <Pill tone={listingWords[one.status][1]}>{listingWords[one.status][0]}</Pill>
                    {one.isHidden && <Pill tone="red">Hidden after reports</Pill>}
                    {one.status === 'open' && (one.isReserved || one.hasApproved) && <Pill tone="blue">Reserved</Pill>}
                    {one.next?.state === 'review' && <Pill tone="amber">To review</Pill>}
                  </div>
                </Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(one.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && (
            <Window wide title={animalOf(opened).name} note={`${opened.shelter.name}, number ${opened.id}`} onClose={() => setOpen(undefined)}>
              <Pill tone={listingWords[opened.status][1]}>{listingWords[opened.status][0]}</Pill>
              {opened.removeReason && <p className="text-slate-700">{opened.removeReason}</p>}
              <p className="text-slate-500">{opened.live ? 'The version our team approved last:' : 'Our team has approved no version yet:'}</p>
              <Pictures photos={(opened.live ?? animalOf(opened)).photos} name={animalOf(opened).name} />
              <Facts facts={wordsOf(opened.live ?? animalOf(opened))} />
              <h3 className="font-semibold text-slate-900">History</h3>
              <History events={opened.events} />
              {!['adopted', 'removed'].includes(opened.status) && <ReportsBox listingId={opened.id} canKeep={false} onDone={state.reload} />}
            </Window>
          )}
        </div>
      )}
    </LoadState>
  )
}

/* ---------- Applications ---------- */

function Applications() {
  const [status, setStatus] = useState<ApplicationState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/adoption/applications${status ? `?status=${status}` : ''}`, z.array(adminApplicationSchema)), [status])
  const state = useLoad(load)
  const found = (state.data ?? [])
    .filter((one) => has(search, one.animal, one.applicantName, one.shelter.name, one.shelter.phone, one.id))
    // Those that wait too long come first. The others stay the newest first.
    .sort((a, b) => Number(b.isStuck) - Number(a.isStuck))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 500 newest applications. What people wrote about themselves stays between them and the shelter, so you only see how far each one is.">
            <StateFilter value={status} onChange={setStatus} states={applicationStates.map((one) => [one, applicationWords[one][0]])} />
            <SearchBox label="Search by animal, applicant or shelter" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Animal', 'Applicant', 'Shelter', 'Sent', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'Nobody has applied yet'} footer={pager}>
            {shown.map((one) => (
              <tr key={one.id} className="hover:bg-slate-50/80">
                <Cell>{one.animal}</Cell>
                <Cell>{one.applicantName}</Cell>
                <Cell><Two top={one.shelter.name} bottom={one.shelter.phone} /></Cell>
                <Cell>{dateTime(one.createdAt)}</Cell>
                <Cell><States application={one} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(one.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && (
            <Window wide title={`${opened.applicantName} for ${opened.animal}`} note={`${opened.shelter.name}, ${opened.shelter.phone}. Number ${opened.id}`} onClose={() => setOpen(undefined)}>
              <States application={opened} />
              <Facts facts={[['Signed', opened.signedAt ? dateTime(opened.signedAt) : ''], ['Handed over', opened.adoptedAt ? dateTime(opened.adoptedAt) : ''], ['Return asked', opened.returnAskedAt ? dateTime(opened.returnAskedAt) : ''], ['Came back', opened.returnedAt ? dateTime(opened.returnedAt) : '']]} />
              <h3 className="font-semibold text-slate-900">History</h3>
              <History events={opened.events} />
              {['submitted', 'screening', 'meeting', 'approved'].includes(opened.status) && <EndBox id={opened.id} onDone={state.reload} />}
            </Window>
          )}
        </div>
      )}
    </LoadState>
  )
}
const States = ({ application: { status, isStuck, returnAskedAt, returnedAt } }: { application: AdminApplicationDto }) => (
  <div className="flex flex-wrap gap-1">
    <Pill tone={applicationWords[status][1]}>{applicationWords[status][0]}</Pill>
    {returnAskedAt && <Pill tone={returnedAt ? 'grey' : 'amber'}>{returnedAt ? 'Came back' : 'Comes back'}</Pill>}
    {isStuck && <Pill tone="red">Waits too long, call the shelter</Pill>}
  </div>
)

function EndBox({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const end = () =>
    run(async () => {
      await api(`/adoption/applications/${id}/end`, adminApplicationSchema, { method: 'POST', body: { reason } })
      await onDone()
    })
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label="End this application" note="Only when the applicant or the shelter cannot do it. Both read the reason. The animal is free for others again.">
        <input value={reason} maxLength={300} placeholder="Reason" onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
      <button type="button" disabled={busy || reason.trim().length < 3} className={plainButton} onClick={() => void end()}>{busy ? 'Saving…' : 'End it'}</button>
    </div>
  )
}

/* ---------- Reports ---------- */

const fetchReports = () => api('/adoption/reports', z.array(listingReportSchema))
function Reports() {
  const state = useLoad(fetchReports)
  const [open, setOpen] = useState<string>()
  const opened = state.data?.find(({ listingId }) => listingId === open)
  const { shown, pager } = usePager(state.data ?? [])
  const reasons = ({ reports }: ListingReportDto) => [...new Set(reports.map(({ reason }) => reasonWords[reason]))].join(', ')
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-6">
          <Toolbar note="What customers reported. Reports of three different people hide an animal until you have looked." />
          <TableCard columns={['Animal', 'Shelter', 'Reports', 'Status', right]} isEmpty={!rows.length} empty="No open reports" emptyNote="Reports of customers show here" footer={pager}>
            {shown.map((one) => (
              <tr key={one.listingId} className="hover:bg-slate-50/80">
                <Cell><div className="flex items-center gap-3"><Thumb src={one.photo} name={one.animal} /><span className="font-semibold text-slate-900">{one.animal}</span></div></Cell>
                <Cell><Two top={one.shelter.name} bottom={one.shelter.phone} /></Cell>
                <Cell><Two top={one.reports.length} bottom={reasons(one)} /></Cell>
                <Cell>{one.isHidden ? <Pill tone="red">Hidden</Pill> : <Pill tone={listingWords[one.status][1]}>{listingWords[one.status][0]}</Pill>}</Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(one.listingId)}>Look</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && (
            <Window wide title={`Reports about ${opened.animal}`} note={`${opened.shelter.name}, ${opened.shelter.phone}`} onClose={() => setOpen(undefined)}>
              <Facts facts={opened.reports.map(({ at, reason, note }) => [dateTime(at), `${reasonWords[reason]}${note ? `\n${note}` : ''}`])} />
              <p className="text-slate-500">Call the shelter before you decide. The names of those who reported it are not shown to the shelter.</p>
              <ReportsBox listingId={opened.listingId} canKeep canRemove={!['adopted', 'removed'].includes(opened.status)} onDone={state.reload} />
            </Window>
          )}
        </div>
      )}
    </LoadState>
  )
}

/** Ends the reports: the animal stays or is shown again, or it is taken away for good. */
function ReportsBox({ listingId, canKeep, canRemove = true, onDone }: { listingId: string; canKeep: boolean; canRemove?: boolean; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const decide = (decision: 'keep' | 'remove') =>
    run(async () => {
      await api(`/adoption/listings/${listingId}/reports`, adminListingSchema, { method: 'POST', body: { decision, reason } })
      await onDone()
    })
  const isBlocked = busy || reason.trim().length < 3
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label={canKeep ? 'What you found' : 'Take this listing away'} note={canRemove ? 'When you take it away, the shelter reads this, and everyone who applied gets a kind message. It cannot be undone.' : 'It is kept in our records.'}>
        <input value={reason} maxLength={300} placeholder="Reason" onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
      <div className="flex flex-wrap gap-3">
        {canKeep && <button type="button" disabled={isBlocked} className={button} onClick={() => void decide('keep')}>All is well</button>}
        {canRemove && <button type="button" disabled={isBlocked} className={plainButton} onClick={() => void decide('remove')}>Take it away</button>}
      </div>
    </div>
  )
}
