import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { bookingSchema, categories, categoryNames, FREE_CANCEL_HOURS, levelNames, isLesson, kindNames, MAX_GUESTS, sessionSchema } from '@shared/contracts/fitness'
import type { Category, SessionDto } from '@shared/contracts/fitness'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { LearnerFields, noLearner, readLearner } from './Learner'
import { agesOf, coveringMembership, dayOf, daysFrom, guestProblem, plural, showDay, showTime, today, totalOf } from './model'
import { Body, box, Btn, Chip, Chips, Failed, Field, Header, icons, Notice, Option, Press, Sheet, Skeletons, StatusPill, Stepper, text, v, Words } from './parts'
import { Caution } from './Pay'
import { useFitness } from './store'

const listSchema = z.array(sessionSchema)

/** The timetable of every studio near the customer. `first` is the kind that is chosen when it opens. */
export function Classes({ first }: { first?: Category }) {
  const { back, place, tabSpace } = useFitness()
  const near = place ? `&latitude=${place.latitude}&longitude=${place.longitude}` : ''
  return (
    <>
      <Header onBack={back} title="Classes" />
      <Body space={tabSpace}>
        <Timetable first={first} query={near} showsVenue />
      </Body>
    </>
  )
}

/** One day of classes with the days to choose from. `query` limits them to a place or a venue. */
export function Timetable({ query, first, showsVenue = false }: { query: string; first?: Category; showsVenue?: boolean }) {
  const [days] = useState(() => daysFrom(today(), 14))
  const [day, setDay] = useState(days[0]!)
  const [category, setCategory] = useState(first)
  const [booking, setBooking] = useState<SessionDto>()
  const path = `/fitness/sessions?day=${day}${category ? `&category=${category}` : ''}${query}`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  return (
    <>
      <Chips>
        {days.map((one) => (
          <Chip key={one} label={showDay(one)} on={one === day} onPress={() => setDay(one)} />
        ))}
      </Chips>
      <Chips>
        <Chip label="All" on={!category} onPress={() => setCategory(undefined)} />
        {categories.map((id) => (
          <Chip key={id} label={categoryNames[id]} on={id === category} onPress={() => setCategory(id)} />
        ))}
      </Chips>
      {isLoading ? (
        <Skeletons height={96} />
      ) : error && !data ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : data?.length ? (
        data.map((session) => <SessionCard key={session.id} onPress={() => setBooking(session)} session={session} showsVenue={showsVenue} />)
      ) : (
        <Notice body="Try another day." icon={icons.clock} title="No classes on this day" />
      )}
      {booking && <BookSheet onClose={() => setBooking(undefined)} session={booking} />}
    </>
  )
}

function SessionCard({ session, showsVenue, onPress }: { session: SessionDto; showsVenue: boolean; onPress: () => void }) {
  const isFull = session.placesLeft === 0 || session.waiting > 0
  return (
    <Press accessibilityLabel={`${session.name}, ${showTime(session.startsAt)}`} onPress={onPress} style={box.card}>
      <View style={box.row}>
        <View style={styles.time}>
          <Label style={styles.clock}>{showTime(session.startsAt)}</Label>
          <Label style={text.small}>{session.lengthMinutes} min</Label>
        </View>
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{session.name}</Label>
          <Words style={text.small}>
            {[showsVenue ? session.venue.name : '', session.trainerName, session.isOnline ? 'Online' : '', agesOf(session) || levelNames[session.level]].filter(Boolean).join(' · ')}
          </Words>
        </View>
        <View style={styles.end}>
          <Label style={text.strong}>{session.pricePaise ? rupees(session.pricePaise) : 'Free'}</Label>
          <StatusPill label={isFull ? 'Full' : `${session.placesLeft} left`} tone={isFull ? 'off' : session.placesLeft <= 3 ? 'live' : 'done'} />
        </View>
      </View>
    </Press>
  )
}

function BookSheet({ session, onClose }: { session: SessionDto; onClose: () => void }) {
  const { memberships, open, refresh, user } = useFitness()
  const [form, setForm] = useState(() => noLearner(user))
  const covering = coveringMembership(memberships.data ?? [], session)
  const [guests, setGuests] = useState<string[]>([])
  const [skipsMembership, setSkips] = useState(false)
  const [isRead, setIsRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newId)
  const usesMembership = covering !== undefined && !skipsMembership
  const total = totalOf(session.pricePaise, guests.length, usesMembership)
  const isFull = session.waiting > 0 || session.placesLeft < 1 + guests.length

  const canLearn = isLesson(session.category) || session.minAge !== null
  const book = async () => {
    const { learner, problem: wrong } = canLearn ? readLearner(form) : {}
    const problem = wrong ?? guestProblem(guests)
    if (problem) return setError(problem)
    setBusy(true)
    setError('')
    try {
      const booking = await api('/fitness/bookings', bookingSchema, {
        body: { cautionRead: isRead, expectedTotalPaise: total, guests, joinWaitlist: isFull, learner, sessionId: session.id, useMembership: usesMembership },
        headers: { 'Idempotency-Key': key },
        method: 'POST',
      })
      refresh()
      onClose()
      open({ id: booking.id, name: 'booking' })
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <Sheet
      footer={<Btn busy={busy} disabled={!isRead} label={isFull ? 'Join the waitlist' : total ? `Book for ${rupees(total)}` : 'Book now'} onPress={() => void book()} />}
      onClose={onClose}
      title={session.name}
    >
      <Words>
        {showDay(dayOf(session.startsAt))}, {showTime(session.startsAt)} · {session.lengthMinutes} min · {session.trainerName}
      </Words>
      <Words>{session.venue.name}, {session.venue.area || session.venue.city} · {kindNames[session.category]} · {levelNames[session.level]}</Words>
      {(agesOf(session) !== '' || session.spaceName !== '') && <Words>{[agesOf(session), session.spaceName].filter(Boolean).join(' · ')}</Words>}
      {session.safety !== '' && <Words>{session.safety}</Words>}
      {session.isOnline && <Words style={styles.strong}>This class is online. The button to join shows in your booking 30 minutes before it starts.</Words>}
      {session.note !== '' && <Words>{session.note}</Words>}
      {session.entry === 'after_introduction' && <Words style={styles.strong}>You need to finish an introduction class first.</Words>}
      {session.entry === 'introduction' && <Words style={styles.strong}>This is an introduction. After it you can book the normal classes.</Words>}
      {isFull && (
        <Words style={styles.strong}>
          This class is full{session.waiting ? `, ${plural(session.waiting, 'booking')} waiting` : ''}. When a place opens it is offered to you for 30 minutes. Look in Bookings: we cannot send a notification yet.
        </Words>
      )}
      {covering && (
        <Option label={`Use my membership (${covering.plan.name})`} on={usesMembership} onPress={() => setSkips(!skipsMembership)} role="checkbox" />
      )}
      {canLearn && (
        <LearnerFields
          form={form}
          onChange={(next) => {
            setForm(next)
            if (next.isOn) setGuests([])
          }}
        />
      )}
      {!form.isOn && (
      <View style={box.between}>
        <Label style={text.strong}>Bring guests</Label>
        <Stepper
          name="guest"
          onStep={(by) => setGuests((now) => (by < 0 ? now.slice(0, -1) : now.length < MAX_GUESTS ? [...now, ''] : now))}
          quantity={guests.length}
        />
      </View>
      )}
      {guests.map((name, i) => (
        <Field key={i} label={`Name of guest ${i + 1}`} maxLength={80} onChangeText={(next) => setGuests((now) => now.map((old, at) => (at === i ? next : old)))} value={name} />
      ))}
      <Words style={text.small}>
        Free to cancel until {FREE_CANCEL_HOURS} hours before the class. The money goes to your Infinity balance. Later than that nothing is given back.
      </Words>
      <Caution on={isRead} onChange={setIsRead} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  time: { alignItems: 'center', backgroundColor: v.tint, borderRadius: 14, minWidth: 74, paddingHorizontal: 8, paddingVertical: 8 },
  clock: { color: v.dark, fontSize: 14, fontWeight: '800' },
  end: { alignItems: 'flex-end', gap: 6 },
  strong: { color: v.dark, fontWeight: '600' },
})
