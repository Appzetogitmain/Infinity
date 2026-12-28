import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { bookingSchema, categories, categoryNames, FREE_CANCEL_HOURS, isLesson, kindNames, levelNames, levels, MAX_GUESTS, sessionSchema } from '@shared/contracts/fitness'
import type { Category, SessionDto } from '@shared/contracts/fitness'
import { serviceOf } from '@shared/contracts/fitness/services'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { Days } from './Days'
import { LearnerFields, noLearner, readLearner } from './Learner'
import { activityOf, addDays, agesOf, bookingOf, classSorts, coveringMembership, dayOf, describeBooking, guestProblem, isFullClass, pickClasses, plural, showDay, showTime, today, totalOf } from './model'
import type { ClassFilter } from './model'
import { Body, box, Btn, Chip, Chips, Failed, Field, icons, Notice, Option, Photo, Press, Sheet, Skeletons, Stepper, text, v, Words } from './parts'
import { Caution } from './Pay'
import { useFitness } from './store'
import { SearchBar, Top } from './Top'

const listSchema = z.array(sessionSchema)
const noFilter: ClassFilter = { level: '', onlyFree: false, onlyOpen: false, search: '', sort: 'time' }

/** The timetable of every studio near the customer. `first` is the kind that is chosen when it opens. */
export function Classes({ first }: { first?: Category }) {
  const { back, place, tabSpace } = useFitness()
  const [filter, setFilter] = useState(noFilter)
  const [isFiltering, setIsFiltering] = useState(false)
  const set = (part: Partial<ClassFilter>) => setFilter((now) => ({ ...now, ...part }))
  const near = place ? `&latitude=${place.latitude}&longitude=${place.longitude}` : ''
  return (
    <>
      <Top onBack={back} title="Classes" />
      <SearchBar
        isFiltered={filter.level !== '' || filter.onlyFree || filter.onlyOpen || filter.sort !== 'time'}
        label="Search classes or trainers"
        onChange={(search) => set({ search })}
        onFilter={() => setIsFiltering(true)}
        value={filter.search}
      />
      <Body space={tabSpace}>
        <Timetable filter={filter} first={first} onSort={() => setIsFiltering(true)} query={near} showsVenue />
      </Body>
      {isFiltering && (
        <Sheet footer={<Btn label="Show classes" onPress={() => setIsFiltering(false)} />} onClose={() => setIsFiltering(false)} title="Filter and sort">
          <Label style={text.strong}>Sort</Label>
          <View style={styles.wrap}>
            {classSorts.map(([id, name]) => <Chip key={id} label={name} on={id === filter.sort} onPress={() => set({ sort: id })} />)}
          </View>
          <Label style={text.strong}>Level</Label>
          <View style={styles.wrap}>
            <Chip label="Any" on={!filter.level} onPress={() => set({ level: '' })} />
            {levels.filter((id) => id !== 'all').map((id) => <Chip key={id} label={levelNames[id]} on={id === filter.level} onPress={() => set({ level: id })} />)}
          </View>
          <Option label="Only with places left" on={filter.onlyOpen} onPress={() => set({ onlyOpen: !filter.onlyOpen })} role="checkbox" />
          <Option label="Only free classes" on={filter.onlyFree} onPress={() => set({ onlyFree: !filter.onlyFree })} role="checkbox" />
        </Sheet>
      )}
    </>
  )
}

/** One day of classes with the days to choose from. `query` limits them to a place or a venue. */
export function Timetable({ query, first, onPick, filter = noFilter, onSort, showsVenue = false }: {
  query: string
  first?: Category
  filter?: ClassFilter
  onSort?: () => void
  /** Another use than booking, such as moving a booking to this class. */
  onPick?: (session: SessionDto) => void
  showsVenue?: boolean
}) {
  const [day, setDay] = useState(() => today())
  const [category, setCategory] = useState(first)
  const [booking, setBooking] = useState<SessionDto>()
  const path = `/fitness/sessions?day=${day}${category ? `&category=${category}` : ''}${query}`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  const shown = pickClasses(data ?? [], filter)
  const isToday = day === today()
  return (
    <>
      <Days day={day} onChange={setDay} />
      <Chips>
        <Chip label="All" on={!category} onPress={() => setCategory(undefined)} />
        {categories.map((id) => (
          <Chip key={id} label={categoryNames[id]} on={id === category} onPress={() => setCategory(id)} />
        ))}
      </Chips>
      <View style={box.between}>
        <Label accessibilityRole="header" style={styles.heading}>{isToday ? "Today's classes" : showDay(day)}</Label>
        {onSort && (
          <Press accessibilityLabel="Sort the classes" hitSlop={10} onPress={onSort} style={styles.sort}>
            <Icon size={17} source={icons.sort} tint={v.teal} />
            <Label style={styles.sortText}>{classSorts.find(([id]) => id === filter.sort)![1]}</Label>
          </Press>
        )}
      </View>
      {isLoading ? (
        <Skeletons height={142} />
      ) : error && !data ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : shown.length ? (
        shown.map((session, i) => (
          <Appear delay={Math.min(i, 5) * 40} key={session.id}>
            <SessionCard onBook={() => (onPick ? onPick(session) : setBooking(session))} session={session} showsVenue={showsVenue} />
          </Appear>
        ))
      ) : data?.length ? (
        <Notice body="Try other words or filters." icon={icons.search} title="No class fits your search" />
      ) : (
        <Notice
          action={{ label: isToday ? 'See tomorrow' : 'See the next day', onPress: () => setDay(addDays(day, 1)) }}
          icon={icons.calendar}
          title={isToday ? 'No more classes today' : 'No classes on this day'}
        />
      )}
      {booking && <BookSheet onClose={() => setBooking(undefined)} session={booking} />}
    </>
  )
}

/** One class with its photo. It says "Booked" when the customer is in it, and then opens the booking. */
function SessionCard({ session, showsVenue, onBook }: { session: SessionDto; showsVenue: boolean; onBook: () => void }) {
  const { bookings, open, picture } = useFitness()
  const mine = bookingOf(bookings.data ?? [], session.id)
  const isFull = isFullClass(session)
  const press = mine ? () => open({ id: mine.id, name: 'booking' }) : onBook
  const activity = picture(activityOf({ session: { ...session, trainerBefore: '' } }))
  return (
    <View style={styles.card}>
      <Press accessibilityLabel={`${session.name}, ${showTime(session.startsAt)}`} onPress={press} style={styles.cardRow}>
        <Photo style={styles.photo} uri={activity?.photo || activity?.image || session.venue.image} />
        <View style={styles.words}>
          <Label style={styles.when}>{showTime(session.startsAt).toUpperCase()} • {session.lengthMinutes} min</Label>
          <Label adjustsFontSizeToFit={false} style={styles.name}>{session.name}</Label>
          <Label adjustsFontSizeToFit={false} style={styles.sub}>with {session.trainerName}</Label>
          <View style={styles.where}>
            <Icon size={13} source={showsVenue && !session.isOnline ? icons.pin : icons.star} tint={v.teal} />
            <Label adjustsFontSizeToFit={false} style={[styles.sub, styles.shrink]}>{[session.isOnline ? 'Online' : '', showsVenue ? session.venue.name : agesOf(session) || levelNames[session.level]].filter(Boolean).join(' • ')}</Label>
            {showsVenue && !session.isOnline && session.distanceKm !== null && <Label style={styles.sub}>• {session.distanceKm} km</Label>}
          </View>
          <View style={styles.rule} />
          {/* Keeps the room of the button, which stands over the card. */}
          <View style={styles.bottom}>
            {mine ? (
              <View style={styles.booked}>
                {['confirmed', 'checked_in', 'completed'].includes(mine.status) && <Icon size={14} source={icons.check} tint={v.deep} />}
                <Label style={styles.bookedText}>{mine.status === 'awaiting_payment' ? 'Pay now' : describeBooking(mine).label}</Label>
              </View>
            ) : (
              <View>
                <Label style={styles.price}>{session.pricePaise ? rupees(session.pricePaise) : 'Free'}</Label>
                {(isFull || session.placesLeft <= 3 || agesOf(session) !== '') && (
                  <Label style={styles.few}>{isFull ? 'Full' : session.placesLeft <= 3 ? `${session.placesLeft} left` : agesOf(session)}</Label>
                )}
              </View>
            )}
          </View>
        </View>
      </Press>
      {mine ? (
        <Press accessibilityLabel={`Details of ${session.name}`} hitSlop={10} onPress={press} style={[styles.act, styles.details]}>
          <Label style={styles.sortText}>Details</Label>
          <View style={styles.right}>
            <Icon size={14} source={icons.chevron} tint={v.teal} />
          </View>
        </Press>
      ) : (
        <Press accessibilityLabel={`${isFull ? 'Join the waitlist of' : 'Book'} ${session.name}`} hitSlop={6} onPress={press} style={[styles.act, styles.book, isFull && styles.wait]}>
          <Label style={[styles.bookText, isFull && styles.waitText]}>{isFull ? 'Waitlist' : 'Book'}</Label>
        </Press>
      )}
    </View>
  )
}

function BookSheet({ session, onClose }: { session: SessionDto; onClose: () => void }) {
  const { memberships, open, packages, refresh, user } = useFitness()
  const [form, setForm] = useState(() => noLearner(user))
  const covering = coveringMembership(memberships.data ?? [], session, serviceOf)
  const pack = packages.data?.find((one) => one.status === 'active' && one.left > 0 && one.venue.id === session.venue.id && one.service === serviceOf(session.category) && dayOf(session.startsAt) <= one.endDay)
  const [skipsPack, setSkipsPack] = useState(false)
  const [guests, setGuests] = useState<string[]>([])
  const [skipsMembership, setSkips] = useState(false)
  const [isRead, setIsRead] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(newId)
  const usesMembership = covering !== undefined && !skipsMembership
  const usesPack = pack !== undefined && !usesMembership && !skipsPack && guests.length === 0
  const total = totalOf(session.pricePaise, guests.length, usesMembership || usesPack)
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
        body: { cautionRead: isRead, expectedTotalPaise: total, guests, joinWaitlist: isFull, learner, sessionId: session.id, useMembership: usesMembership, ...(usesPack ? { packageId: pack.id } : {}) },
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
          This class is full{session.waiting ? `, ${plural(session.waiting, 'booking')} waiting` : ''}. When a place opens it is offered to you for 30 minutes. We send a notification if your phone allows it.
        </Words>
      )}
      {covering && (
        <Option label={`Use my membership (${covering.plan.name})`} on={usesMembership} onPress={() => setSkips(!skipsMembership)} role="checkbox" />
      )}
      {pack && !usesMembership && <Option label={`Use ${pack.name} (${pack.left} left)`} on={usesPack} onPress={() => setSkipsPack(!skipsPack)} role="checkbox" />}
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
  strong: { color: v.dark, fontWeight: '600' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heading: { color: v.text, flexShrink: 1, fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  sort: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  sortText: { color: v.teal, fontSize: 14, fontWeight: '700' },

  card: { backgroundColor: v.white, borderColor: v.line, borderRadius: 18, borderWidth: 1 },
  cardRow: { flexDirection: 'row' },
  photo: { alignSelf: 'stretch', borderRadius: 17, minHeight: 142, width: '37%' },
  words: { flex: 1, gap: 2, paddingBottom: 9, paddingHorizontal: 13, paddingTop: 10 },
  when: { color: v.teal, fontSize: 13, fontWeight: '700' },
  name: { color: v.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  sub: { color: v.sub, fontSize: 13 },
  shrink: { flexShrink: 1 },
  where: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  rule: { backgroundColor: v.line, height: 1, marginTop: 6 },
  bottom: { height: 38, justifyContent: 'flex-end' },
  price: { color: v.text, fontSize: 17, fontWeight: '800' },
  few: { color: v.dark, fontSize: 11, fontWeight: '700' },
  act: { bottom: 10, position: 'absolute', right: 12 },
  book: { alignItems: 'center', backgroundColor: v.teal, borderRadius: 11, height: 33, justifyContent: 'center', minWidth: 84, paddingHorizontal: 14 },
  bookText: { color: v.white, fontSize: 14, fontWeight: '700' },
  wait: { backgroundColor: v.white, borderColor: v.teal, borderWidth: 1.5 },
  waitText: { color: v.teal },
  booked: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#DDFB7B', borderRadius: 16, flexDirection: 'row', gap: 6, height: 31, maxWidth: '64%', paddingHorizontal: 12 },
  bookedText: { color: v.deep, flexShrink: 1, fontSize: 13, fontWeight: '800' },
  details: { alignItems: 'center', flexDirection: 'row', gap: 3, height: 31 },
  right: { transform: [{ rotate: '-90deg' }] },
})
