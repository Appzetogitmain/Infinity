import { useCallback, useState } from 'react'
import { bookingSchema, categories, categoryNames, entries, levelNames, levels, sessionSchema } from '@shared/contracts/fitness'
import type { BookingDto, Entry, SessionDto } from '@shared/contracts/fitness'
import { changeSessionSchema, rosterSchema, sessionInputSchema, visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { ApiRequestError } from '@shared/contracts/http'
import { CalendarDays, Plus, Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { FIRST_CLASS_WEEKS, PAST_WEEKS, TIMETABLE_WEEKS, canBeMissed, describeBooking, inForm, momentOf, nextDays, plural, rupees, showDate, showDay, showTime, sortRoster, toCount, toPaise, toTime, weekFrom } from './model'

const listSchema = z.array(sessionSchema)
const entryNames: Record<Entry, string> = { open: 'Everyone', introduction: 'This is an introduction', after_introduction: 'After an introduction only' }

export function SessionCard({ session, onPress }: { session: SessionDto; onPress: () => void }) {
  const taken = session.capacity - session.placesLeft
  return (
    <Box onPress={onPress}>
      <Row>
        <Fill>
          <Strong>{session.name}</Strong>
          <Text size="caption" tone="muted">
            {showTime(session.startsAt)} · {session.lengthMinutes} min · {session.trainerName}
          </Text>
        </Fill>
        {session.status === 'cancelled' ? <Tag label="Cancelled" tone="danger" /> : <Tag label={`${taken}/${session.capacity}`} tone={session.placesLeft ? 'success' : 'warning'} />}
      </Row>
      <Text size="caption" tone="muted">
        {categoryNames[session.category]} · {levelNames[session.level]} · {session.pricePaise ? rupees(session.pricePaise) : 'Free'}
        {session.waiting ? ` · ${session.waiting} waiting` : ''}
      </Text>
    </Box>
  )
}

/** Seven days to choose from, and the weeks before and after them. */
function DayPicker({ label, value, onChange, first, last }: { label: string; value: string; onChange: (day: string) => void; first: number; last: number }) {
  const [week, setWeek] = useState(0)
  const go = (next: number) => {
    // The same weekday, so a weekly class is followed with one tap.
    const at = weekFrom(week).indexOf(value)
    setWeek(next)
    onChange(weekFrom(next)[Math.max(0, at)]!)
  }
  return (
    <>
      <Choices label={label} onPress={onChange} options={weekFrom(week).map((day) => [day, showDay(day)] as const)} value={value} />
      <Row>
        <Fill>
          <Link disabled={week <= first} label="Week before" onPress={() => go(week - 1)} />
        </Fill>
        {week !== 0 && <Link label="Today" onPress={() => { setWeek(0); onChange(weekFrom(0)[0]!) }} />}
        <Link disabled={week >= last} label="Week after" onPress={() => go(week + 1)} />
      </Row>
    </>
  )
}

/** The timetable, one day at a time. */
export function Classes({ venue, onOpen, onAdd }: { venue: OwnedVenueDto; onOpen: (id: string) => void; onAdd: () => void }) {
  const [day, setDay] = useState(() => nextDays(1)[0]!)
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/sessions?from=${day}&to=${day}`, listSchema), [venue.id, day])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  return (
    <>
      <Button icon={Plus} label="Add a class" onPress={onAdd} />
      <DayPicker first={-PAST_WEEKS} label="Day" last={TIMETABLE_WEEKS} onChange={setDay} value={day} />
      {isLoading ? (
        <Loading />
      ) : error && !data ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : data?.length ? (
        data.map((session) => <SessionCard key={session.id} onPress={() => onOpen(session.id)} session={session} />)
      ) : (
        <Empty icon={CalendarDays}>No classes on this day.</Empty>
      )}
    </>
  )
}

/** A new class, once or every week. */
export function ClassForm({ venue, onBack, onDone }: { venue: OwnedVenueDto; onBack: () => void; onDone: () => void }) {
  const [day, setDay] = useState(() => nextDays(1)[0]!)
  const [time, setTime] = useState('')
  const [name, setName] = useState('')
  const [category, setCategory] = useState<SessionDto['category']>('yoga')
  const [level, setLevel] = useState<SessionDto['level']>('all')
  const [entry, setEntry] = useState<Entry>('open')
  const [trainerName, setTrainer] = useState('')
  const [length, setLength] = useState('60')
  const [capacity, setCapacity] = useState('20')
  const [price, setPrice] = useState('')
  const [weeks, setWeeks] = useState('1')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()

  const save = () =>
    run(async () => {
      const at = toTime(time)
      const pricePaise = toPaise(price.trim() || '0')
      const wrong: Record<string, string> = {}
      if (!at) wrong.startsAt = 'Use a 24-hour time such as 06:30.'
      if (pricePaise === undefined) wrong.pricePaise = 'Enter an amount, such as 250.'
      const checked = sessionInputSchema.safeParse({
        capacity: toCount(capacity), category, entry, lengthMinutes: toCount(length), level, name, note, pricePaise,
        startsAt: at ? momentOf(day, at) : undefined, trainerName, weeks: toCount(weeks),
      })
      if (!checked.success || Object.keys(wrong).length) {
        return setErrors({ ...Object.fromEntries((checked.error?.issues ?? []).map(({ path, message }) => [String(path[0]), message])), ...wrong })
      }
      try {
        await api(`/fitness/partner/venues/${venue.id}/sessions`, listSchema, { body: checked.data, method: 'POST' })
        onDone()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  const error = (field: string) => (errors[field] ? { error: errors[field] } : {})
  /** CrossFit usually needs an introduction first. */
  const choose = (next: SessionDto['category']) => {
    setCategory(next)
    setEntry(next === 'crossfit' ? 'after_introduction' : 'open')
  }

  return (
    <Page onBack={onBack} title="Add a class">
      <Input label="Name of the class" maxLength={80} onChangeText={setName} placeholder="Morning yoga" value={name} {...error('name')} />
      <Choices label="Kind" onPress={choose} options={categories.map((id) => [id, categoryNames[id]] as const)} value={category} />
      <Choices label="Level" onPress={setLevel} options={levels.map((id) => [id, levelNames[id]] as const)} value={level} />
      <Choices label="Who can book" onPress={setEntry} options={entries.map((id) => [id, entryNames[id]] as const)} value={entry} />
      <Input label="Trainer" maxLength={80} onChangeText={setTrainer} value={trainerName} {...error('trainerName')} />
      <DayPicker first={0} label="First day" last={FIRST_CLASS_WEEKS} onChange={setDay} value={day} />
      <Input label="Starts at (24-hour time)" maxLength={5} onChangeText={setTime} placeholder="06:30" value={time} {...error('startsAt')} />
      <Input keyboardType="number-pad" label="Length in minutes" maxLength={3} onChangeText={setLength} value={length} {...error('lengthMinutes')} />
      <Input keyboardType="number-pad" label="Places: the smaller of room and equipment" maxLength={3} onChangeText={setCapacity} value={capacity} {...error('capacity')} />
      <Input keyboardType="decimal-pad" label="Price for one place (₹). 0 is free." maxLength={9} onChangeText={setPrice} value={price} {...error('pricePaise')} />
      <Input keyboardType="number-pad" label="Repeat every week, for how many weeks? 1 is only once." maxLength={2} onChangeText={setWeeks} value={weeks} {...error('weeks')} />
      <Input label="What to bring and know (optional)" maxLength={300} multiline onChangeText={setNote} value={note} {...error('note')} />
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Add to the timetable" onPress={() => void save()} />
    </Page>
  )
}

/** Who is coming to one class, attendance, and changing or cancelling it. */
export function ClassPage({ venue, id, onBack }: { venue: OwnedVenueDto; id: string; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}`
  const load = useCallback(() => api(`${path}/sessions/${id}`, rosterSchema), [path, id])
  const { data, error, reload } = useLoad(load, 15_000)
  const say = useSay()
  const [busy, run] = useBusy()
  const [isChanging, setIsChanging] = useState(false)
  /** What is being cancelled: the class, or one booking. */
  const [cancelling, setCancelling] = useState<'class' | BookingDto>()
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState<BookingDto>()

  const act = (action: () => Promise<unknown>, done: string) =>
    run(async () => {
      try {
        await action()
        say(done, 'success')
        setCancelling(undefined)
        setMissing(undefined)
        setReason('')
      } catch (e) {
        say(messageOf(e))
      }
      await reload()
    })
  const cancel = () => {
    if (!cancelling) return
    const target = cancelling === 'class' ? `/sessions/${id}` : `/bookings/${cancelling.id}`
    // The answers differ and are not used: the list is read again.
    void act(() => api(`${path}${target}/cancel`, z.unknown(), { body: { reason }, method: 'POST' }), 'Cancelled. The money goes back to the customer.')
  }

  if (!data) return <Page onBack={onBack} title="Class">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { session } = data
  const isOpen = session.status === 'scheduled' && new Date(session.startsAt) > new Date()
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        cancelling ? (
          <Sheet onClose={() => setCancelling(undefined)} title={cancelling === 'class' ? 'Cancel this class?' : `Cancel for ${cancelling.customer.name}?`}>
            <Text tone="muted">Customers read your reason and get all their money back.</Text>
            <Input label="Reason" maxLength={300} multiline onChangeText={setReason} value={reason} />
            <Button busy={busy} disabled={reason.trim().length < 3} label="Cancel and refund" onPress={cancel} tone="danger" />
          </Sheet>
        ) : missing ? (
          <Sheet onClose={() => setMissing(undefined)} title={`${missing.customer.name} did not come?`}>
            <Text tone="muted">This cannot be undone. The customer gets no money back.</Text>
            <Button
              busy={busy}
              label="Did not come"
              onPress={() => void act(() => api(`${path}/bookings/${missing.id}/no-show`, bookingSchema, { method: 'POST' }), 'Written down.')}
              tone="danger"
            />
          </Sheet>
        ) : isChanging ? (
          <ChangeSheet onClose={() => setIsChanging(false)} onSaved={reload} path={`${path}/sessions/${id}`} session={session} />
        ) : undefined
      }
      title={session.name}
    >
      <Box>
        <Row>
          <Fill>
            <Strong>{showDate(session.startsAt)}</Strong>
            <Text size="caption" tone="muted">{session.lengthMinutes} min · {session.trainerName} · {session.pricePaise ? rupees(session.pricePaise) : 'Free'}</Text>
          </Fill>
          {session.status === 'cancelled' && <Tag label="Cancelled" tone="danger" />}
        </Row>
        <Text>{session.capacity - session.placesLeft} of {session.capacity} places taken{session.waiting ? `, ${session.waiting} waiting` : ''}</Text>
        {isOpen && (
          <Row>
            <Link label="Change" onPress={() => setIsChanging(true)} />
            <Link danger label="Cancel class" onPress={() => setCancelling('class')} />
          </Row>
        )}
      </Box>
      {data.bookings.length === 0 && <Empty icon={Users}>Nobody has booked yet.</Empty>}
      {sortRoster(data.bookings).map((booking) => {
        const [label, tone] = describeBooking(booking.status)
        return (
          <Box key={booking.id}>
            <Row>
              <Fill>
                <Strong>{booking.customer.name}</Strong>
                <Text size="caption" tone="muted">
                  +91 {booking.customer.phone} · {plural(booking.places, 'place')}
                  {booking.usesMembership ? ' · membership' : ''}
                </Text>
                {booking.guests.length > 0 && <Text size="caption" tone="muted">With {booking.guests.join(', ')}</Text>}
              </Fill>
              <Tag label={booking.waitlistNumber ? `${label} ${booking.waitlistNumber}` : booking.isOffered ? 'Place offered' : label} tone={tone} />
            </Row>
            {booking.status === 'confirmed' && (
              <Row>
                <Link disabled={busy} label="Mark present" onPress={() => void act(() => api(`${path}/bookings/${booking.id}/check-in`, visitSchema, { method: 'POST' }), 'Marked present.')} />
                {canBeMissed(session.startsAt) && <Link disabled={busy} label="Did not come" onPress={() => setMissing(booking)} />}
                <Link danger disabled={busy} label="Cancel booking" onPress={() => setCancelling(booking)} />
              </Row>
            )}
          </Box>
        )
      })}
    </Page>
  )
}

function ChangeSheet({ session, path, onClose, onSaved }: { session: SessionDto; path: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [trainerName, setTrainer] = useState(session.trainerName)
  const [capacity, setCapacity] = useState(String(session.capacity))
  const [note, setNote] = useState(session.note)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      const checked = changeSessionSchema.safeParse({ capacity: toCount(capacity), note, trainerName })
      if (!checked.success) return setError(checked.error.issues[0]!.message)
      try {
        await api(path, sessionSchema, { body: checked.data, method: 'PATCH' })
        await onSaved()
        onClose()
      } catch (e) {
        setError((e instanceof ApiRequestError && Object.values(e.fieldErrors ?? {})[0]) || messageOf(e))
      }
    })
  return (
    <Sheet onClose={onClose} title="Change this class">
      <Text tone="muted">{`Time and price (₹${inForm(session.pricePaise)}) stay, because customers booked with them.`}</Text>
      <Input label="Trainer" maxLength={80} onChangeText={setTrainer} value={trainerName} />
      {trainerName.trim() !== session.trainerName && <Text size="caption" tone="muted">Everyone who booked is told, and can cancel for free until the class starts.</Text>}
      <Input keyboardType="number-pad" label="Places" maxLength={3} onChangeText={setCapacity} value={capacity} />
      <Input label="What to bring and know" maxLength={300} multiline onChangeText={setNote} value={note} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Sheet>
  )
}
