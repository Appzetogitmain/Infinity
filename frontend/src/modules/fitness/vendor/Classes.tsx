import { useCallback, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { bookingSchema, categories, categoryNames, entries, kindNames, LATE_ENTRY_MINUTES, levelNames, levels, sessionSchema, type BookingDto, type Entry, type SessionDto } from '@shared/contracts/fitness'
import { changeSessionSchema, MAX_WEEKS, rosterSchema, sessionInputSchema, visitSchema } from '@shared/contracts/fitness/partner'
import { ActionError, AddButton, box, Field, Pill, plainButton, smallButton, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { addDays, dayOf, fullDay, momentOf, mondayOf, paise, plural, showDay, showTime, sortRoster, today } from './model'
import { AskWindow, problemsOf, rupees, StatusPill, Two, useVenueApi, type VenueProps } from './parts'

const listSchema = z.array(sessionSchema)
const entryNames: Record<Entry, string> = { open: 'Everyone', introduction: 'This is an introduction', after_introduction: 'After an introduction only' }

/** The timetable, one week at a time. A class opens over it; its id is in the address, so Home can link to it. */
export function ClassesPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const [monday, setMonday] = useState(() => mondayOf(today()))
  const [isAdding, setIsAdding] = useState(false)
  const [params, setParams] = useSearchParams()
  const openId = params.get('class')
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const load = useCallback(() => api(`/sessions?from=${monday}&to=${addDays(monday, 6)}`, listSchema), [api, monday])
  const state = useLoad(load)
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" aria-label="Week before" className={plainButton} onClick={() => setMonday(addDays(monday, -7))}>
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" className={plainButton} onClick={() => setMonday(mondayOf(today()))}>
          This week
        </button>
        <button type="button" aria-label="Week after" className={plainButton} onClick={() => setMonday(addDays(monday, 7))}>
          <ChevronRight className="size-4" />
        </button>
        <p className="flex-1 font-semibold">
          {fullDay(monday)} to {fullDay(addDays(monday, 6))}
        </p>
        <AddButton label="Add a class" onClick={() => setIsAdding(true)} />
      </div>
      <LoadState {...state}>
        {(sessions) => (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
            {days.map((day) => {
              const classes = sessions.filter(({ startsAt }) => dayOf(startsAt) === day)
              return (
                <section key={day} className={`rounded-2xl border bg-white p-3 ${day === today() ? 'border-blue-600' : 'border-slate-200'}`}>
                  <h2 className="mb-3 px-1 text-sm font-bold">{showDay(day)}</h2>
                  {!classes.length && <p className="px-1 text-xs text-slate-400">No classes</p>}
                  <div className="space-y-2">
                    {classes.map((one) => (
                      <button key={one.id} type="button" onClick={() => setParams({ class: one.id })} className="block w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs hover:border-slate-400">
                        <span className={`block text-sm font-semibold ${one.status === 'cancelled' ? 'text-slate-400 line-through' : ''}`}>{one.name}</span>
                        <span className="block text-slate-500">
                          {showTime(one.startsAt)} · {one.trainerName}
                        </span>
                        <span className={one.status === 'cancelled' ? 'text-rose-700' : one.placesLeft ? 'text-emerald-700' : 'text-amber-700'}>
                          {one.status === 'cancelled' ? 'Cancelled' : `${one.capacity - one.placesLeft} of ${one.capacity} taken${one.waiting ? `, ${one.waiting} waiting` : ''}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </LoadState>
      {isAdding && <AddWindow venue={venue} onClose={() => setIsAdding(false)} onSaved={state.reload} />}
      {openId && <ClassWindow key={openId} venue={venue} id={openId} onClose={() => setParams({})} onChanged={state.reload} />}
    </div>
  )
}

const first = { name: '', category: 'yoga' as SessionDto['category'], level: 'all' as SessionDto['level'], entry: 'open' as Entry, trainerName: '', day: '', time: '', length: '60', capacity: '20', price: '0', weeks: '1', note: '' }

function AddWindow({ venue, onClose, onSaved }: VenueProps & { onClose: () => void; onSaved: () => Promise<void> }) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState({ ...first, day: today() })
  const [problem, setProblem] = useState<string>()
  const set = (more: Partial<typeof form>) => setForm((now) => ({ ...now, ...more }))
  const text = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }), className: box })
  const save = async () => {
    const { day, time, length, capacity, price, weeks, ...rest } = form
    const checked = sessionInputSchema.safeParse({
      ...rest, startsAt: day && time ? momentOf(day, time) : '', lengthMinutes: Number(length), capacity: Number(capacity), pricePaise: paise(price || '0'), weeks: Number(weeks),
    })
    setProblem(!day || !time ? 'Choose the day and the time.' : problemsOf(checked.error))
    if (!checked.success) return
    if (await run(async () => { await api('/sessions', listSchema, { method: 'POST', body: checked.data }); await onSaved() })) onClose()
  }
  return (
    <Window wide title="Add a class" onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Add to the timetable'} isBlocked={busy}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name of the class">
          <input autoFocus required maxLength={80} placeholder="Morning yoga" {...text('name')} />
        </Field>
        <Field label="Trainer">
          <input required maxLength={80} {...text('trainerName')} />
        </Field>
        <Field label="Kind">
          <select
            value={form.category} className={box}
            // CrossFit usually needs an introduction first.
            onChange={(e) => set({ category: e.target.value as SessionDto['category'], entry: e.target.value === 'crossfit' ? 'after_introduction' : 'open' })}
          >
            {categories.map((id) => <option key={id} value={id}>{categoryNames[id]}</option>)}
          </select>
        </Field>
        <Field label="Level">
          <select {...text('level')}>{levels.map((id) => <option key={id} value={id}>{levelNames[id]}</option>)}</select>
        </Field>
        <Field label="Day">
          <input type="date" required min={today()} {...text('day')} />
        </Field>
        <Field label="Starts at">
          <input type="time" required {...text('time')} />
        </Field>
        <Field label="Length in minutes">
          <input type="number" required min={15} max={240} {...text('length')} />
        </Field>
        <Field label="Places" note="The smaller of what the room and the equipment allow.">
          <input type="number" required min={1} max={500} {...text('capacity')} />
        </Field>
        <Field label="Price for one place (₹)" note="0 is free.">
          <input inputMode="decimal" {...text('price')} />
        </Field>
        <Field label="Repeat every week, for how many weeks?" note="1 is only once.">
          <input type="number" required min={1} max={MAX_WEEKS} {...text('weeks')} />
        </Field>
        <Field label="Who can book">
          <select {...text('entry')}>{entries.map((id) => <option key={id} value={id}>{entryNames[id]}</option>)}</select>
        </Field>
        <Field label="What to bring and know (optional)">
          <textarea rows={2} maxLength={300} {...text('note')} />
        </Field>
      </div>
      <ActionError error={problem ?? error} />
    </Window>
  )
}

type Ask = { title: string; note: string; submit: string; asks?: boolean; send: (reason: string) => Promise<unknown> }

/** Who is coming to one class, attendance, and changing or cancelling it. */
function ClassWindow({ venue, id, onClose, onChanged }: VenueProps & { id: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const api = useVenueApi(venue)
  // With the moment it was read, which decides what can still be done.
  const load = useCallback(async () => ({ ...(await api(`/sessions/${id}`, rosterSchema)), readAt: Date.now() }), [api, id])
  const state = useLoad(load)
  const { run, busy, error } = useAction()
  const [ask, setAsk] = useState<Ask>()
  const [isChanging, setIsChanging] = useState(false)
  const update = async () => void (await Promise.all([state.reload(), onChanged()]))
  if (ask) return <AskWindow {...ask} onClose={() => setAsk(undefined)} onSend={async (reason) => { await ask.send(reason); await update() }} />
  const session = state.data?.session
  if (isChanging && session) return <ChangeWindow venue={venue} session={session} onClose={() => setIsChanging(false)} onSaved={update} />

  const cancel = (path: string, reason: string) => api(`${path}/cancel`, z.unknown(), { method: 'POST', body: { reason } })
  const refunded = 'Customers read your reason and get all their money back.'
  const buttons = (booking: BookingDto, isEntryClosed: boolean) => (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} className={smallButton} onClick={() => void run(async () => { await api(`/bookings/${booking.id}/check-in`, visitSchema, { method: 'POST' }); await update() })}>
        Mark present
      </button>
      {isEntryClosed && (
        <button
          type="button" className={smallButton}
          onClick={() => setAsk({ title: `${booking.customer.name} did not come?`, note: 'This cannot be undone. The customer gets no money back.', submit: 'Did not come', send: () => api(`/bookings/${booking.id}/no-show`, bookingSchema, { method: 'POST' }) })}
        >
          Did not come
        </button>
      )}
      <button type="button" className={smallButton} onClick={() => setAsk({ asks: true, title: `Cancel for ${booking.customer.name}?`, note: refunded, submit: 'Cancel and refund', send: (reason) => cancel(`/bookings/${booking.id}`, reason) })}>
        Cancel
      </button>
    </div>
  )
  return (
    <Window wide title={session?.name ?? 'Class'} onClose={onClose}>
      <LoadState {...state}>
        {({ session: one, bookings, readAt }) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-semibold">
                  {showDay(dayOf(one.startsAt))}, {showTime(one.startsAt)} · {one.lengthMinutes} min
                </p>
                <p className="text-slate-500">
                  {kindNames[one.category]} · {levelNames[one.level]} · {one.trainerName} · {one.pricePaise ? rupees(one.pricePaise) : 'Free'}
                </p>
                <p className="text-slate-500">
                  {one.capacity - one.placesLeft} of {one.capacity} places taken{one.waiting ? `, ${one.waiting} waiting` : ''}
                </p>
              </div>
              {one.status === 'cancelled' ? (
                <Pill tone="red">Cancelled</Pill>
              ) : (
                Date.parse(one.startsAt) > readAt && (
                  <div className="flex gap-2">
                    <button type="button" className={smallButton} onClick={() => setIsChanging(true)}>
                      Change
                    </button>
                    <button type="button" className={smallButton} onClick={() => setAsk({ asks: true, title: 'Cancel this class?', note: refunded, submit: 'Cancel class', send: (reason) => cancel(`/sessions/${id}`, reason) })}>
                      Cancel class
                    </button>
                  </div>
                )
              )}
            </div>
            <ActionError error={error} />
            {!bookings.length && <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-slate-500">Nobody has booked yet.</p>}
            <ul className="divide-y divide-slate-100">
              {sortRoster(bookings).map((booking) => (
                <li key={booking.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <Two
                    top={booking.customer.name}
                    bottom={[`+91 ${booking.customer.phone}`, plural(booking.places, 'place'), booking.usesMembership && 'membership', booking.guests.length > 0 && `with ${booking.guests.join(', ')}`].filter(Boolean).join(' · ')}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    {booking.status === 'confirmed' && buttons(booking, readAt > Date.parse(one.startsAt) + LATE_ENTRY_MINUTES * 60_000)}
                    {booking.waitlistNumber && <span className="text-xs text-slate-500">Number {booking.waitlistNumber}</span>}
                    {booking.isOffered ? <Pill tone="blue">Place offered</Pill> : <StatusPill value={booking.status} />}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </LoadState>
    </Window>
  )
}

function ChangeWindow({ venue, session, onClose, onSaved }: VenueProps & { session: SessionDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const api = useVenueApi(venue)
  const { run, busy, error } = useAction()
  const [trainerName, setTrainer] = useState(session.trainerName)
  const [capacity, setCapacity] = useState(String(session.capacity))
  const [note, setNote] = useState(session.note)
  const [problem, setProblem] = useState<string>()
  const save = async () => {
    const checked = changeSessionSchema.safeParse({ trainerName, capacity: Number(capacity), note })
    setProblem(problemsOf(checked.error))
    if (!checked.success) return
    if (await run(async () => { await api(`/sessions/${session.id}`, sessionSchema, { method: 'PATCH', body: checked.data }); await onSaved() })) onClose()
  }
  return (
    <Window title="Change this class" note="Time and price stay, because customers booked with them." onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <Field label="Trainer" note={trainerName.trim() === session.trainerName ? undefined : 'Everyone who booked is told, and can cancel for free until the class starts.'}>
        <input autoFocus required maxLength={80} value={trainerName} onChange={(e) => setTrainer(e.target.value)} className={box} />
      </Field>
      <Field label="Places">
        <input type="number" required min={1} max={500} value={capacity} onChange={(e) => setCapacity(e.target.value)} className={box} />
      </Field>
      <Field label="What to bring and know">
        <textarea rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={problem ?? error} />
    </Window>
  )
}
