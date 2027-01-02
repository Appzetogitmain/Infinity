import { useCallback, useState } from 'react'
import { z } from 'zod'
import { bookingSchema, bookingStates, walkSchema, walkStates, type BookingDto, type BookingState, type WalkDto, type WalkState } from '@shared/contracts/pet-care'
import { cancelForSchema, endWalkSchema } from '@shared/contracts/pet-care/admin'
import { ActionError, box, Cell, Field, Pill, plainButton, SearchBox, smallButton, smallControl, TableCard, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, rupees, Two } from './parts'

const bookingWords: Record<BookingState, [string, Tone]> = {
  requested: ['Waiting for the partner', 'amber'], confirmed: ['Confirmed', 'blue'], checked_in: ['Arrived', 'blue'], in_service: ['In care', 'blue'],
  completed: ['Finished', 'green'], declined: ['Declined', 'red'], refused: ['Not treated', 'red'], no_show: ['Did not come', 'red'], cancelled: ['Cancelled', 'grey'],
}
const walkWords: Record<WalkState, [string, Tone]> = {
  requested: ['Looking for a walker', 'amber'], assigned: ['Walker found', 'blue'], pet_received: ['With the walker', 'blue'], in_progress: ['Walking now', 'blue'],
  incident: ['Problem reported', 'red'], returned: ['Finished', 'green'], unfilled: ['No walker found', 'red'], cancelled: ['Cancelled', 'grey'],
}
const placeWords = { center: "At the partner's place", home: 'At home', van: 'In the van' }
export const right = { label: 'Action', className: 'text-right' }

export type Money = Pick<BookingDto, 'totalPaise' | 'duePaise' | 'refundPaise' | 'paymentStatus'>
export const moneyCell = ({ totalPaise, duePaise, refundPaise, paymentStatus }: Money) => (
  <Two
    key="money"
    top={rupees(totalPaise)}
    bottom={refundPaise > 0 ? `${rupees(refundPaise)} given back` : duePaise > 0 ? `${rupees(duePaise)} to pay` : paymentStatus === 'paid' ? 'Paid' : 'Nothing to pay'}
  />
)
export const StateFilter = <T extends string>({ value, onChange, states }: { value: T | ''; onChange: (value: T | '') => void; states: [T, string][] }) => (
  <select aria-label="Status" value={value} onChange={(e) => onChange(e.target.value as T | '')} className={smallControl}>
    <option value="">Every status</option>
    {states.map(([state, label]) => <option key={state} value={state}>{label}</option>)}
  </select>
)
export const has = (search: string, ...values: (string | undefined)[]) => values.join(' ').toLowerCase().includes(search.trim().toLowerCase())

export function BookingsPage() {
  const [status, setStatus] = useState<BookingState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/bookings${status ? `?status=${status}` : ''}`, z.array(bookingSchema)), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((b) => has(search, b.pet.name, b.provider.name, b.customer.name, b.customer.phone, b.service.name, b.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 500 newest visits to vets, clinics and groomers.">
            <StateFilter value={status} onChange={setStatus} states={bookingStates.map((one) => [one, bookingWords[one][0]])} />
            <SearchBox label="Search by pet, partner, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Visit', 'Pet', 'Customer', 'Partner', 'Bill', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No visit was booked yet'} footer={pager}>
            {shown.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50/80">
                <Cell><Two top={dateTime(b.startsAt)} bottom={b.service.name} /></Cell>
                <Cell>{b.pet.name}</Cell>
                <Cell><Two top={b.customer.name || 'Customer'} bottom={b.customer.phone} /></Cell>
                <Cell><Two top={b.provider.name} bottom={placeWords[b.place]} /></Cell>
                <Cell>{moneyCell(b)}</Cell>
                <Cell><Pill tone={bookingWords[b.status][1]}>{bookingWords[b.status][0]}</Pill></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(b.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <BookingWindow booking={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

export const Facts = ({ facts }: { facts: [string, string][] }) => (
  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
    {facts.filter(([, value]) => value).map(([name, value]) => (
      <div key={name} className="contents">
        <dt className="text-slate-500">{name}</dt>
        <dd className="font-medium whitespace-pre-line text-slate-900">{value}</dd>
      </div>
    ))}
  </dl>
)
const moneyFacts = (m: BookingDto | WalkDto): [string, string][] => [
  ['Total', rupees(m.totalPaise)],
  ['Paid', [m.paidOnlinePaise > 0 && `${rupees(m.paidOnlinePaise)} online`, m.paidCashPaise > 0 && `${rupees(m.paidCashPaise)} in cash`].filter(Boolean).join(', ') || 'Nothing yet'],
  ['Given back', m.refundPaise ? rupees(m.refundPaise) : ''],
  ['Reason', m.cancelReason],
]

function BookingWindow({ booking: b, onClose, onChanged }: { booking: BookingDto; onClose: () => void; onChanged: () => Promise<void> }) {
  return (
    <Window wide title={`${b.service.name} for ${b.pet.name}`} note={`Booked ${dateTime(b.createdAt)}, number ${b.id}`} onClose={onClose}>
      <Pill tone={bookingWords[b.status][1]}>{bookingWords[b.status][0]}</Pill>
      {/* What the vet wrote is between the vet and the owner, so it is not shown here. */}
      <Facts
        facts={[
          ['When', dateTime(b.startsAt)], ['Where', placeWords[b.place]], ['Address', b.address ? `${b.address.line}, ${b.address.city}` : ''],
          ['Customer', `${b.customer.name}, ${b.customer.phone}`], ['Partner', `${b.provider.name}, ${b.provider.phone}`],
          ['Bill', b.lines.filter(({ status }) => status !== 'rejected').map((l) => `${l.name}: ${rupees(l.amountPaise)}${l.status === 'proposed' ? ' (not agreed yet)' : ''}`).join('\n')],
          ...moneyFacts(b),
        ]}
      />
      {['requested', 'confirmed', 'checked_in'].includes(b.status) && <CancelBox path={`/bookings/${b.id}/cancel`} schema={bookingSchema} money={b} onDone={onChanged} />}
      {b.status === 'in_service' && (
        <EndBox
          path={`/bookings/${b.id}/end`} schema={bookingSchema} title="End this booking for the partner" button="End the booking" onDone={onChanged}
          note="Only when its time is over. Call the partner and the owner first. It counts as done, and the partner earns it."
        />
      )}
    </Window>
  )
}

export function WalksPage() {
  const [status, setStatus] = useState<WalkState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/walks${status ? `?status=${status}` : ''}`, z.array(walkSchema)), [status])
  const state = useLoad(load)
  const names = (w: WalkDto) => w.pets.map(({ name }) => name).join(', ')
  const found = (state.data ?? []).filter((w) => has(search, names(w), w.walker?.name, w.walker?.phone, w.customer.name, w.customer.phone, w.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 500 newest dog walks. A walk that no walker takes ends by itself and costs nothing.">
            <StateFilter value={status} onChange={setStatus} states={walkStates.map((one) => [one, walkWords[one][0]])} />
            <SearchBox label="Search by dog, walker, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Walk', 'Dogs', 'Customer', 'Walker', 'Price', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No walk was asked for yet'} footer={pager}>
            {shown.map((w) => (
              <tr key={w.id} className="hover:bg-slate-50/80">
                <Cell><Two top={dateTime(w.startsAt)} bottom={`${w.minutes} minutes`} /></Cell>
                <Cell>{names(w)}</Cell>
                <Cell><Two top={w.customer.name || 'Customer'} bottom={w.customer.phone} /></Cell>
                <Cell>{w.walker ? <Two top={w.walker.name} bottom={w.walker.phone} /> : '—'}</Cell>
                <Cell>{moneyCell(w)}</Cell>
                <Cell><Pill tone={walkWords[w.status][1]}>{walkWords[w.status][0]}</Pill></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(w.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && (
            <Window wide title={`Walk for ${names(opened)}`} note={`Asked for ${dateTime(opened.createdAt)}, number ${opened.id}`} onClose={() => setOpen(undefined)}>
              <Pill tone={walkWords[opened.status][1]}>{walkWords[opened.status][0]}</Pill>
              <Facts
                facts={[
                  ['When', `${dateTime(opened.startsAt)}, ${opened.minutes} minutes`], ['From', `${opened.address.line}, ${opened.address.city}`],
                  ['Customer', `${opened.customer.name}, ${opened.customer.phone}`], ['Walker', opened.walker ? `${opened.walker.name}, ${opened.walker.phone}` : ''],
                  ['Owner wrote', opened.handlingNote], ['Started', opened.startedAt ? dateTime(opened.startedAt) : ''], ['Given back at', opened.returnedAt ? dateTime(opened.returnedAt) : ''],
                  ['Walked', opened.summary ? `${(opened.summary.meters / 1000).toFixed(1)} km in ${opened.summary.minutes} min` : ''], ['Note', opened.summary?.note ?? ''],
                  ...moneyFacts(opened),
                ]}
              />
              {['requested', 'assigned'].includes(opened.status) && <CancelBox path={`/walks/${opened.id}/cancel`} schema={walkSchema} money={opened} onDone={state.reload} />}
              {['pet_received', 'in_progress', 'incident'].includes(opened.status) && <EndBox
                  path={`/walks/${opened.id}/end`} schema={walkSchema} title="End this walk without the code" button="End the walk" onDone={state.reload}
                  note="Only when you are sure where the dog is. The map stops, and the walk counts as finished."
                />}
            </Window>
          )}
        </div>
      )}
    </LoadState>
  )
}

/** Cancels for the customer. Everything paid goes back unless the box is ticked. */
export function CancelBox({ path, schema, money, feeName = 'the visit fee', onDone }: { path: string; schema: z.ZodType; money: Pick<BookingDto, 'paidOnlinePaise' | 'visitFeePaise'>; feeName?: string; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const [keepFee, setKeepFee] = useState(false)
  const cancel = () =>
    run(async () => {
      await api(path, schema, { method: 'POST', body: cancelForSchema.parse({ reason, keepFee }) })
      await onDone()
    })
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label="Cancel this" note="The customer and the partner read the reason.">
        <input value={reason} maxLength={300} placeholder="Reason" onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      {money.paidOnlinePaise > 0 && money.visitFeePaise > 0 && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={keepFee} onChange={(e) => setKeepFee(e.target.checked)} className="size-4" />
          Keep {feeName} of {rupees(money.visitFeePaise)}. Without this, everything goes back.
        </label>
      )}
      <ActionError error={error} />
      <button type="button" disabled={busy || reason.trim().length < 3} className={plainButton} onClick={() => void cancel()}>{busy ? 'Saving…' : 'Cancel and give back'}</button>
    </div>
  )
}

/** For when the owner cannot read the code to the walker, such as after an accident. */
export function EndBox({ path, schema, title, note: about, button, onDone }: { path: string; schema: z.ZodType; title: string; note: string; button: string; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [note, setNote] = useState('')
  const end = () =>
    run(async () => {
      await api(path, schema, { method: 'POST', body: endWalkSchema.parse({ note }) })
      await onDone()
    })
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label={title} note={about}>
        <input value={note} maxLength={500} placeholder="What happened" onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
      <button type="button" disabled={busy || note.trim().length < 3} className={plainButton} onClick={() => void end()}>{busy ? 'Saving…' : button}</button>
    </div>
  )
}
