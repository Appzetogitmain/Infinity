import { useCallback, useState } from 'react'
import { bookingSchema, categories, categoryNames, entries, isLesson, isSlot, kindNames, levelNames, levels, sessionSchema } from '@shared/contracts/fitness'
import type { BookingDto, Category, Entry, SessionDto } from '@shared/contracts/fitness'
import { changeSessionSchema, rosterSchema, sessionInputSchema, visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { weekdayNames } from '@shared/contracts/fitness/resources'
import { serviceOf } from '@shared/contracts/fitness/services'
import type { ServiceId } from '@shared/contracts/fitness/services'
import { ApiRequestError } from '@shared/contracts/http'
import { CalendarDays, Plus, Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { useResources } from './Resources'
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
        {kindNames[session.category]} · {session.minAge === null ? levelNames[session.level] : `from ${session.minAge} years`}{session.spaceName ? ` · ${session.spaceName}` : ''}{session.isOnline ? ' · online' : ''} · {session.pricePaise ? rupees(session.pricePaise) : 'Free'}
        {session.waiting ? ` · ${session.waiting} waiting` : ''}
      </Text>
    </Box>
  )
}

/** Seven days to choose from, and the weeks before and after them. */
export function DayPicker({ label, value, onChange, first, last }: { label: string; value: string; onChange: (day: string) => void; first: number; last: number }) {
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
export function Classes({ venue, onOpen, onAdd }: { venue: OwnedVenueDto; onOpen: (id: string) => void; onAdd?: (() => void) | undefined }) {
  const [day, setDay] = useState(() => nextDays(1)[0]!)
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/sessions?from=${day}&to=${day}`, listSchema), [venue.id, day])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  return (
    <>
      {onAdd && <Button icon={Plus} label="Add a class" onPress={onAdd} />}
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
export function ClassForm({ venue, services, onBack, onDone }: { venue: OwnedVenueDto; services: readonly ServiceId[]; onBack: () => void; onDone: () => void }) {
  const [day, setDay] = useState(() => nextDays(1)[0]!)
  const [time, setTime] = useState('')
  const [name, setName] = useState('')
  // Only what the business offers. Other kinds come with their service, under Manage services.
  const kinds = categories.filter((id) => services.includes(serviceOf(id)!))
  const [category, setCategory] = useState<Category>(kinds[0] ?? 'yoga')
  const [weekdays, setWeekdays] = useState<string[]>([])
  const [level, setLevel] = useState<SessionDto['level']>('all')
  const [entry, setEntry] = useState<Entry>('open')
  const [trainerName, setTrainer] = useState('')
  const [length, setLength] = useState('60')
  const [capacity, setCapacity] = useState('20')
  const [price, setPrice] = useState('')
  const [weeks, setWeeks] = useState('1')
  const [note, setNote] = useState('')
  const { data: resources } = useResources(venue.id)
  const [trainerId, setTrainerId] = useState('')
  const [spaceId, setSpaceId] = useState('')
  const [ages, setAges] = useState({ from: '', to: '' })
  const [coaches, setCoaches] = useState('')
  const [perCoach, setPerCoach] = useState('')
  const [safety, setSafety] = useState('')
  const [onlineUrl, setOnlineUrl] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const lesson = isLesson(category)
  const ready = (kind: 'space' | 'trainer') => resources?.filter((one) => one.kind === kind && one.isActive && one.approvalStatus === 'approved') ?? []

  const save = () =>
    run(async () => {
      const at = toTime(time)
      const pricePaise = toPaise(price.trim() || '0')
      const wrong: Record<string, string> = {}
      if (!at) wrong.startsAt = 'Use a 24-hour time such as 06:30.'
      if (pricePaise === undefined) wrong.pricePaise = 'Enter an amount, such as 250.'
      const checked = sessionInputSchema.safeParse({
        capacity: toCount(capacity), category, entry, lengthMinutes: toCount(length), level, name, note, pricePaise,
        startsAt: at ? momentOf(day, at) : undefined, trainerName, weeks: toCount(weeks), days: weekdays.map(Number),
        coaches: toCount(coaches.trim() || '0'), learnersPerCoach: toCount(perCoach.trim() || '0'), maxAge: ages.to.trim() ? toCount(ages.to) : null, minAge: ages.from.trim() ? toCount(ages.from) : null,
        onlineUrl: lesson ? '' : onlineUrl.trim(), safety, spaceId: spaceId || null, trainerId: trainerId || null,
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
  const choose = (next: Category) => {
    setCategory(next)
    setEntry(next === 'crossfit' ? 'after_introduction' : 'open')
  }

  return (
    <Page onBack={onBack} title="Add a class">
      <Input label="Name of the class" maxLength={80} onChangeText={setName} placeholder="Morning yoga" value={name} {...error('name')} />
      <Choices label="Kind" onPress={choose} options={kinds.map((id) => [id, categoryNames[id]] as const)} value={category} />
      <Choices label="Level" onPress={setLevel} options={levels.map((id) => [id, levelNames[id]] as const)} value={level} />
      <Choices label="Who can book" onPress={setEntry} options={entries.map((id) => [id, entryNames[id]] as const)} value={entry} />
      {ready('trainer').length > 0 && (
        <Choices
          label="Take one of your trainers"
          onPress={(id) => {
            setTrainerId(id)
            if (id) setTrainer(ready('trainer').find((one) => one.id === id)!.name)
          }}
          options={[['', 'None'], ...ready('trainer').map((one) => [one.id, one.childSafe ? `${one.name} (children too)` : one.name] as const)]}
          value={trainerId}
        />
      )}
      {errors.trainerId ? <Text tone="danger">{errors.trainerId}</Text> : null}
      <Input label="Trainer, as customers read it" maxLength={80} onChangeText={setTrainer} value={trainerName} {...error('trainerName')} />
      {ready('space').length > 0 && (
        <Choices label="Court, ground or pool it takes" onPress={setSpaceId} options={[['', 'None'], ...ready('space').map((one) => [one.id, one.name] as const)]} value={spaceId} />
      )}
      {errors.spaceId ? <Text tone="danger">{errors.spaceId}</Text> : null}
      <Box>
        <Strong>Who can come</Strong>
        <Text size="caption" tone="muted">Leave both empty for adults. For children, choose a trainer an admin approved for them.</Text>
        <Input keyboardType="number-pad" label="Youngest age" maxLength={2} onChangeText={(from) => setAges({ ...ages, from })} value={ages.from} {...error('minAge')} />
        <Input keyboardType="number-pad" label="Oldest age" maxLength={2} onChangeText={(to) => setAges({ ...ages, to })} value={ages.to} {...error('maxAge')} />
        {lesson && (
          <>
            <Input keyboardType="number-pad" label="How many coaches" maxLength={2} onChangeText={setCoaches} value={coaches} {...error('coaches')} />
            <Input keyboardType="number-pad" label="Learners for each coach" maxLength={2} onChangeText={setPerCoach} value={perCoach} {...error('learnersPerCoach')} />
          </>
        )}
        {category === 'swimming' && <Input label="Lifeguard and pool safety" maxLength={200} onChangeText={setSafety} value={safety} {...error('safety')} />}
      </Box>
      {!lesson && (
        <Input autoCapitalize="none" keyboardType="url" label="Online class? Link of the video call (optional)" maxLength={500} onChangeText={setOnlineUrl} placeholder="https://meet..." value={onlineUrl} {...error('onlineUrl')} />
      )}
      <DayPicker first={0} label="First day" last={FIRST_CLASS_WEEKS} onChange={setDay} value={day} />
      <Input label="Starts at (24-hour time)" maxLength={5} onChangeText={setTime} placeholder="06:30" value={time} {...error('startsAt')} />
      <Input keyboardType="number-pad" label="Length in minutes" maxLength={3} onChangeText={setLength} value={length} {...error('lengthMinutes')} />
      <Input keyboardType="number-pad" label="Places: the smaller of room and equipment" maxLength={3} onChangeText={setCapacity} value={capacity} {...error('capacity')} />
      <Input keyboardType="decimal-pad" label="Price for one place (₹). 0 is free." maxLength={9} onChangeText={setPrice} value={price} {...error('pricePaise')} />
      <Input keyboardType="number-pad" label="For how many weeks? 1 is only this week." maxLength={2} onChangeText={setWeeks} value={weeks} {...error('weeks')} />
      <Choices label="On which weekdays? None: only that of the first day" onPress={(id) => setWeekdays((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))} options={weekdayNames.map((one, i) => [String(i), one] as const)} value={weekdays} />
      <Input label="What to bring and know (optional)" maxLength={300} multiline onChangeText={setNote} value={note} {...error('note')} />
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Add to the timetable" onPress={() => void save()} />
    </Page>
  )
}

/** Who is coming to one class, attendance, and changing or cancelling it. */
export function ClassPage({ venue, id, canChange, onBack, onBooking }: { venue: OwnedVenueDto; id: string; canChange: boolean; onBack: () => void; onBooking: (id: string) => void }) {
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
  const isHour = isSlot(session.category)
  const isOpen = canChange && !isHour && session.status === 'scheduled' && new Date(session.startsAt) > new Date()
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
          <Box key={booking.id} {...(isHour ? { onPress: () => onBooking(booking.id) } : {})}>
            <Row>
              <Fill>
                <Strong>{booking.customer.name}</Strong>
                <Text size="caption" tone="muted">
                  +91 {booking.customer.phone} · {plural(booking.places, 'place')}
                  {booking.usesMembership ? ' · membership' : ''}
                </Text>
                {booking.learner && <Text size="caption" tone="muted">Learner: {booking.learner.name}, {booking.learner.age}{booking.learner.guardianPhone ? ` · guardian ${booking.learner.guardianName}, +91 ${booking.learner.guardianPhone}` : ''}</Text>}
                {booking.guests.length > 0 && <Text size="caption" tone="muted">With {booking.guests.join(', ')}</Text>}
              </Fill>
              <Tag label={booking.waitlistNumber ? `${label} ${booking.waitlistNumber}` : booking.isOffered ? 'Place offered' : label} tone={tone} />
            </Row>
            {isHour && <Text size="caption" tone="muted">Tap to open: answer, start, finish or cancel.</Text>}
            {booking.status === 'confirmed' && !isHour && (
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
