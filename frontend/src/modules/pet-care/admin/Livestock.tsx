import { useCallback, useState } from 'react'
import { z } from 'zod'
import { bookingStates, type BookingState } from '@shared/contracts/pet-care'
import {
  adminFarmVisitSchema, farmAnimalNames, farmServiceNames, farmWordsSchema, outbreakHandledSchema, readFarmWordsSchema, type AdminFarmVisitDto, type FarmWords,
} from '@shared/contracts/pet-care/livestock'
import { ActionError, box, Cell, Field, Pill, plainButton, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { CancelBox, EndBox, Facts, has, moneyCell, right, StateFilter } from './Orders'
import { api, dateTime, day, rupees, Two } from './parts'

const words: Record<BookingState, [string, Tone]> = {
  requested: ['Waiting for the vet', 'amber'], confirmed: ['Confirmed', 'blue'], checked_in: ['Vet is there', 'blue'], in_service: ['Being treated', 'blue'], completed: ['Finished', 'green'],
  declined: ['Declined', 'red'], refused: ['Not treated', 'red'], no_show: ['Nobody was there', 'red'], cancelled: ['Cancelled', 'grey'],
}
const visitsSchema = z.array(adminFarmVisitSchema)
const herd = ({ herd: { animal, count } }: AdminFarmVisitDto) => `${count} ${farmAnimalNames[animal].toLowerCase()}`
const when = ({ startsAt, wish }: AdminFarmVisitDto) => (startsAt ? dateTime(startsAt) : wish ? `${day(wish.day)}, ${wish.part}` : 'As soon as possible')

const Marks = ({ visit: v }: { visit: AdminFarmVisitDto }) => (
  <div className="flex flex-wrap gap-1">
    <Pill tone={words[v.status][1]}>{v.isUnanswered ? 'Not answered in time' : words[v.status][0]}</Pill>
    {v.isUrgent && <Pill tone={v.status === 'requested' ? 'red' : 'grey'}>Urgent</Pill>}
    {v.isOutbreak && <Pill tone={v.outbreakHandledAt ? 'grey' : 'red'}>{v.outbreakHandledAt ? 'Outbreak, handled' : 'Outbreak'}</Pill>}
  </div>
)

export function LivestockPage() {
  const [status, setStatus] = useState<BookingState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/farm-visits${status ? `?status=${status}` : ''}`, visitsSchema), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((v) => has(search, herd(v), v.herd.farmName, v.city, v.provider.name, v.provider.phone, v.customer.name, v.customer.phone, v.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 500 newest farm visits. Urgent requests that wait for an answer come first. Call the owner of each outbreak report.">
            <StateFilter value={status} onChange={setStatus} states={bookingStates.map((one) => [one, words[one][0]])} />
            <SearchBox label="Search by animal, farm, city, vet, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Visit', 'Animals', 'Customer', 'Vet', 'Price', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No farm visit was asked for yet'} footer={pager}>
            {shown.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50/80">
                <Cell><Two top={when(v)} bottom={farmServiceNames[v.kind]} /></Cell>
                <Cell><Two top={herd(v)} bottom={`${v.herd.farmName}, ${v.city}`} /></Cell>
                <Cell><Two top={v.customer.name || 'Customer'} bottom={v.customer.phone} /></Cell>
                <Cell><Two top={v.provider.name} bottom={v.provider.phone} /></Cell>
                <Cell>{moneyCell(v)}</Cell>
                <Cell><Marks visit={v} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(v.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <VisitWindow key={opened.id} visit={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function VisitWindow({ visit: v, onClose, onChanged }: { visit: AdminFarmVisitDto; onClose: () => void; onChanged: () => Promise<void> }) {
  return (
    <Window wide title={`Farm visit for ${herd(v)}`} note={`Asked for ${dateTime(v.createdAt)}, number ${v.id}`} onClose={onClose}>
      <Marks visit={v} />
      <Facts
        facts={[
          ['When', when(v)], ['Service', `${farmServiceNames[v.kind]}, ${v.minutes} minutes`], ['Farm', [v.herd.farmName, v.address?.line, v.city].filter(Boolean).join(', ')], ['Tags', v.herd.tags.join(', ')],
          ['Customer', `${v.customer.name}, ${v.customer.phone}`], ['Vet', `${v.provider.name}, ${v.provider.phone}. ${v.provider.vetName}, registration ${v.provider.registrationNumber}`],
          ['Way', `${v.distanceKm} km, about ${v.travelMinutes} minutes`], ['Answer before', v.replyBy ? dateTime(v.replyBy) : ''],
          ['Arrived', v.checkedInAt ? dateTime(v.checkedInAt) : ''], ['Finished', v.completedAt ? dateTime(v.completedAt) : ''],
          ['Treatments', String(v.noteCount)], ['No milk until', v.milkUntil ? day(v.milkUntil) : ''], ['No meat until', v.meatUntil ? day(v.meatUntil) : ''], ['Next visit', v.followUpOn ? day(v.followUpOn) : ''],
          ['Price', `Visit ${rupees(v.visitFeePaise)}, animals ${rupees(v.animalsPaise)}, travel ${rupees(v.travelPaise)}. Total ${rupees(v.totalPaise)}`],
          ['Paid', v.paidOnlinePaise || v.paidCashPaise ? `${rupees(v.paidOnlinePaise)} online, ${rupees(v.paidCashPaise)} in cash` : 'Nothing yet'],
          ['To pay now', v.duePaise ? rupees(v.duePaise) : ''], ['Given back', v.refundPaise ? rupees(v.refundPaise) : ''], ['Reason', v.cancelReason],
          ['Outbreak', v.outbreakHandledAt ? `Handled ${dateTime(v.outbreakHandledAt)}: ${v.outbreakNote}` : ''], ['Review', v.review ? `${v.review.rating} of 5. ${v.review.comment}` : ''],
        ]}
      />
      {v.isOutbreak && !v.outbreakHandledAt && <Outbreak id={v.id} onDone={onChanged} />}
      <Medical id={v.id} />
      {v.status === 'in_service' && (
        <EndBox
          path={`/farm-visits/${v.id}/end`} schema={adminFarmVisitSchema} title="End this visit for the vet" button="End this visit" onDone={onChanged}
          note="Only when its time is over. Call the vet and the owner first. The visit counts as done and the vet earns it. No money goes back by itself."
        />
      )}
      {v.canCancel && <CancelBox path={`/farm-visits/${v.id}/cancel`} schema={adminFarmVisitSchema} money={{ paidOnlinePaise: v.paidOnlinePaise, visitFeePaise: v.travelPaise }} feeName="the travel fee" onDone={onChanged} />}
    </Window>
  )
}

function Outbreak({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [note, setNote] = useState('')
  const checked = outbreakHandledSchema.safeParse({ note })
  const save = () => run(async () => {
    await api(`/farm-visits/${id}/outbreak`, adminFarmVisitSchema, { method: 'POST', body: checked.data })
    await onDone()
  })
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label="Several animals fell ill or died. What was done?" note="Call the owner first, and the animal husbandry office of the district when it is needed.">
        <input value={note} maxLength={500} placeholder="Called the owner and the district office" onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
      <button type="button" disabled={busy || !checked.success} className={plainButton} onClick={() => void save()}>{busy ? 'Saving…' : 'Mark as handled'}</button>
    </div>
  )
}

/** Closed until somebody gives a reason. Each look is written down with the name of who looked. */
function Medical({ id }: { id: string }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const [words, setWords] = useState<FarmWords>()
  const checked = readFarmWordsSchema.safeParse({ reason })
  const read = () => run(async () => setWords(await api(`/farm-visits/${id}/words`, farmWordsSchema, { method: 'POST', body: checked.data })))
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      {words ? (
        <>
          <Facts
            facts={[
              ['Owner wrote', words.problem || 'Only photos'],
              ...words.notes.map((n): [string, string] => [n.animal || 'Whole group', [
                n.finding, n.treatment,
                n.medicine && `${n.medicine.name}, ${n.medicine.dose}, ${n.medicine.courseDays === 1 ? '1 day' : `${n.medicine.courseDays} days`}. ${[n.medicine.milkUntil && `Milk not until ${day(n.medicine.milkUntil)}`, n.medicine.meatUntil && `meat not until ${day(n.medicine.meatUntil)}`].filter(Boolean).join(', ') || 'No waiting period'}`,
                `${n.vetName}, ${n.registrationNumber}, ${dateTime(n.madeAt)}`,
              ].filter(Boolean).join('\n')]),
              ['Advice', words.advice],
            ]}
          />
          {words.photos.length > 0 && <div className="flex flex-wrap gap-2">{words.photos.map((photo) => <Thumb key={photo} src={photo} name="Photo of the owner" className="size-24" />)}</div>}
        </>
      ) : (
        <>
          <Field label="Read the medical words" note="What the owner wrote and what the vet did. Only for a complaint. Your name and the reason are written down.">
            <input value={reason} maxLength={300} placeholder="Reason" onChange={(e) => setReason(e.target.value)} className={box} />
          </Field>
          <ActionError error={error} />
          <button type="button" disabled={busy || !checked.success} className={plainButton} onClick={() => void read()}>{busy ? 'Opening…' : 'Open and write it down'}</button>
        </>
      )}
    </div>
  )
}
