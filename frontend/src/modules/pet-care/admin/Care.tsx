import { useState } from 'react'
import { z } from 'zod'
import { incidentStatuses, type IncidentInput } from '@shared/contracts/pet-care'
import { adminReviewSchema, incidentSchema, updateIncidentSchema, type IncidentDto } from '@shared/contracts/pet-care/admin'
import { ActionError, box, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, Switch, TableCard, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, Two } from './parts'

const kindWords: Record<IncidentInput['kind'], string> = {
  lost_pet: 'Lost pet', injury: 'Injury', bite: 'Bite', conflict: 'Conflict', cruelty: 'Cruelty', other: 'Something else',
}
const statusWords: Record<IncidentDto['status'], [string, Tone]> = { open: ['New', 'red'], working: ['Working on it', 'amber'], closed: ['Closed', 'green'] }
const fetchIncidents = () => api('/incidents', z.array(incidentSchema))

/** The desk for lost pets, injuries and everything else that cannot wait. */
/** The later features send their own words. */
const subjectWords: Record<string, string> = { booking: 'At a visit', walk: 'On a walk', stay: 'In boarding or daycare' }
export function IncidentsPage() {
  const state = useLoad(fetchIncidents)
  const [tab, setTab] = useState<IncidentDto['status']>('open')
  const [open, setOpen] = useState<string>()
  const rows = (state.data ?? []).filter(({ status }) => status === tab)
  const { shown, pager } = usePager(rows)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {(all) => (
        <div className="space-y-6">
          <PillTabs
            value={tab}
            onChange={setTab}
            tabs={incidentStatuses.map((value) => ({ value, label: statusWords[value][0], count: all.filter(({ status }) => status === value).length }))}
          />
          <TableCard columns={['Reported', 'What', 'By', 'Note', { label: 'Action', className: 'text-right' }]} isEmpty={!rows.length} empty="No Data Found" emptyNote="No report is in this list" footer={pager}>
            {shown.map((one) => (
              <tr key={one.id} className="hover:bg-slate-50/80">
                <Cell>{dateTime(one.createdAt)}</Cell>
                <Cell><Two top={kindWords[one.kind]} bottom={subjectWords[one.subject] ?? one.subject} /></Cell>
                <Cell><Two top={one.reportedBy.name || '—'} bottom={`${one.reportedBy.role === 'partner' ? 'Partner' : 'Customer'}, ${one.reportedBy.phone}`} /></Cell>
                <Cell><p className="max-w-80 truncate">{one.note || '—'}</p></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(one.id)}>Open</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <IncidentWindow key={opened.id} incident={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function IncidentWindow({ incident: one, onClose, onChanged }: { incident: IncidentDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [resolution, setResolution] = useState(one.resolution)
  const save = async (status: 'working' | 'closed') => {
    const isDone = await run(async () => {
      await api(`/incidents/${one.id}`, incidentSchema, { method: 'PATCH', body: updateIncidentSchema.parse({ status, resolution }) })
      await onChanged()
    })
    if (isDone) onClose()
  }
  return (
    <Window title={kindWords[one.kind]} note={`Reported ${dateTime(one.createdAt)}, ${one.subject} ${one.orderId}`} onClose={onClose}>
      <Pill tone={statusWords[one.status][1]}>{statusWords[one.status][0]}</Pill>
      <p className="whitespace-pre-line text-slate-900">{one.note || 'No note was written.'}</p>
      <p>
        {one.reportedBy.name || 'Unknown'}, {one.reportedBy.role === 'partner' ? 'the partner' : 'the customer'}:{' '}
        <a className="font-medium text-blue-600 hover:underline" href={`tel:+91${one.reportedBy.phone}`}>{one.reportedBy.phone}</a>
      </p>
      {one.location ? (
        <a className="inline-block font-medium text-blue-600 hover:underline" href={`https://www.google.com/maps?q=${one.location.latitude},${one.location.longitude}`} rel="noreferrer" target="_blank">
          See where it was reported
        </a>
      ) : (
        <p className="text-slate-500">The phone did not send its place.</p>
      )}
      {one.status === 'closed' ? (
        <p className="border-t border-slate-200 pt-4"><b>What was done:</b> {one.resolution}</p>
      ) : (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <Field label="What our team did" note="Needed to close it. Only our team reads this.">
            <textarea rows={4} maxLength={1000} value={resolution} onChange={(e) => setResolution(e.target.value)} className={box} />
          </Field>
          <ActionError error={error} />
          <div className="flex justify-end gap-3">
            <button type="button" disabled={busy} className={plainButton} onClick={() => void save('working')}>{one.status === 'open' ? 'I work on it' : 'Save the note'}</button>
            <button type="button" disabled={busy || resolution.trim().length < 3} className={plainButton} onClick={() => void save('closed')}>Close it</button>
          </div>
        </div>
      )}
    </Window>
  )
}

const fetchReviews = () => api('/reviews', z.array(adminReviewSchema))
export function ReviewsPage() {
  const state = useLoad(fetchReviews)
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const found = (state.data ?? []).filter((r) => `${r.provider} ${r.customerName} ${r.comment}`.toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, pager } = usePager(found)
  const show = (orderId: string, isVisible: boolean) =>
    void run(async () => {
      await api(`/reviews/${orderId}/hidden`, z.unknown(), { method: 'PUT', body: { isHidden: !isVisible } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="A hidden review is not shown and does not count in the stars.">
            <SearchBox label="Search by partner, customer or words" value={search} onChange={setSearch} />
          </Toolbar>
          <ActionError error={error} />
          <TableCard columns={['Partner', 'Customer', 'Stars', 'Review', 'Written', 'Visible']} isEmpty={!found.length} empty="No Data Found" emptyNote={search ? 'Nothing matches your search' : 'Nobody wrote a review yet'} footer={pager}>
            {shown.map((r) => (
              <tr key={r.orderId} className="hover:bg-slate-50/80">
                <Cell>{r.provider}</Cell>
                <Cell>{r.customerName || '—'}</Cell>
                <Cell>{r.rating} of 5</Cell>
                <Cell><p className="max-w-96 whitespace-normal">{r.comment || '—'}</p></Cell>
                <Cell>{dateTime(r.createdAt)}</Cell>
                <Cell><Switch on={!r.isHidden} label={`Show the review of ${r.customerName || 'this customer'}`} disabled={busy} onChange={(on) => show(r.orderId, on)} /></Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}
