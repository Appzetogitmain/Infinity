import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { bookingSchema, CHECK_IN_BEFORE_MINUTES, joinSchema, kindNames, MAX_REPEAT, repeatedSchema, reviewInputSchema } from '@shared/contracts/fitness'
import type { BookingDto } from '@shared/contracts/fitness'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { EntryCode } from './EntryCode'
import { activityOf, dayOf, describeBooking, plural, showDay, showTime, splitBookings } from './model'
import { Body, box, Btn, CancelSheet, Failed, Field, Header, icons, Loading, Notice, Photo, Press, SectionHead, Skeletons, Stars, StatusPill, Stepper, text, Words } from './parts'
import { PayCard, useTimeLeft } from './Pay'
import { useFitness } from './store'

const reasons = ['My plans changed', 'I am not well', 'I booked the wrong time', 'Another reason'] as const
export const whenOf = ({ kind, startsAt }: BookingDto) => `${showDay(dayOf(startsAt))}${kind === 'class' ? `, ${showTime(startsAt)}` : ''}`

export function BookingCard({ booking }: { booking: BookingDto }) {
  const { open, picture } = useFitness()
  const { label, tone } = describeBooking(booking)
  const name = booking.session?.name ?? 'Day pass'
  return (
    <Press accessibilityLabel={`${name}, ${whenOf(booking)}, ${label}`} onPress={() => open({ id: booking.id, name: 'booking' })} style={box.card}>
      <View style={box.row}>
        <Photo style={styles.photo} uri={picture(activityOf(booking))?.image ?? ''} />
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{name}</Label>
          <Words style={text.small}>{whenOf(booking)} · {booking.venue.name}</Words>
        </View>
        <StatusPill label={label} tone={tone} />
      </View>
    </Press>
  )
}

export function Bookings() {
  const { back, bookings, reset, tabSpace } = useFitness()
  const { data, error, reload } = bookings
  const { upcoming, past } = splitBookings(data ?? [])
  return (
    <>
      <Header onBack={back} title="Your bookings" />
      <Body space={tabSpace}>
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Skeletons height={80} />)}
        {data?.length === 0 && (
          <Notice action={{ label: 'Find a class', onPress: () => reset({ name: 'classes' }) }} body="Classes and day passes you book show here." icon={icons.receipt} title="No bookings yet" />
        )}
        {upcoming.map((booking) => <BookingCard booking={booking} key={booking.id} />)}
        {past.length > 0 && <SectionHead title="Past" />}
        {past.map((booking) => <BookingCard booking={booking} key={booking.id} />)}
      </Body>
    </>
  )
}

export function BookingPage({ id }: { id: string }) {
  const { back, refresh } = useFitness()
  const load = useCallback(() => api(`/fitness/bookings/${id}`, bookingSchema), [id])
  const { data: booking, error, reload } = useLoad(load, 15_000)
  const [isCancelling, setIsCancelling] = useState(false)
  const update = useCallback(async () => {
    await reload()
    refresh()
  }, [refresh, reload])

  if (!booking) {
    return (
      <>
        <Header onBack={back} title="Booking" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const { label, tone } = describeBooking(booking)
  const { session, venue } = booking
  const line = (name: string, value: string) => (
    <View style={box.between}>
      <Words>{name}</Words>
      <Label style={text.strong}>{value}</Label>
    </View>
  )
  const isPaid = booking.paymentStatus === 'paid'
  return (
    <>
      <Header onBack={back} title={session?.name ?? 'Day pass'} />
      <Body>
        <View style={box.card}>
          <View style={box.row}>
            <StatusPill label={label} tone={tone} />
          </View>
          <Label style={styles.when}>{whenOf(booking)}</Label>
          <Words>{[venue.name, venue.addressLine, venue.area, venue.city].filter(Boolean).join(', ')}</Words>
          {session && <Words>{[kindNames[session.category], `${session.lengthMinutes} min`, session.trainerName, session.isOnline ? 'Online' : ''].filter(Boolean).join(' · ')}</Words>}
          {session !== null && session.note !== '' && <Words>{session.note}</Words>}
        </View>

        {booking.status === 'awaiting_payment' && !isPaid && (
          <View style={box.card}>
            <PayCard deadlineAt={booking.deadlineAt} id={id} onPaid={update} totalPaise={booking.totalPaise} />
          </View>
        )}
        {booking.isOffered && <Offer booking={booking} onDone={update} />}
        {booking.status === 'waitlisted' && !booking.isOffered && (
          <Words>
            You are number {booking.waitlistNumber ?? '-'} on the waitlist. When it is your turn the place is offered to you for 30 minutes. Please look here now and then: we cannot send a notification yet.
          </Words>
        )}
        {session?.isOnline && ['confirmed', 'checked_in'].includes(booking.status) && <Join booking={booking} onDone={update} />}
        {booking.status === 'confirmed' && !session?.isOnline && <EntryCode id={id} kind="booking" onClose={() => void update()} />}

        <View style={box.card}>
          {booking.learner && line('Learner', `${booking.learner.name}, ${booking.learner.age}`)}
          {booking.learner?.guardianName ? line('Guardian', booking.learner.guardianName) : null}
          {line('Places', booking.guests.length ? `${booking.places}, with ${booking.guests.join(', ')}` : plural(booking.places, 'place'))}
          {line('Price', booking.totalPaise ? rupees(booking.totalPaise) : booking.usesMembership ? 'Membership' : 'Free')}
          {booking.refundPaise > 0 && line('Back to your balance', rupees(booking.refundPaise))}
          {booking.cancelReason !== '' && <Words>{booking.cancelReason}</Words>}
        </View>

        {booking.status === 'confirmed' && booking.totalPaise === 0 && session && <Repeat id={id} onDone={update} />}
        {['checked_in', 'completed'].includes(booking.status) && (booking.review ? <Rated review={booking.review} /> : <Rate id={id} onDone={update} />)}
        {booking.canCancel && <Btn label="Cancel booking" onPress={() => setIsCancelling(true)} tone="danger" />}
        {booking.canCancel && isPaid && (
          <Words style={text.small}>
            {booking.cancelRefundPaise ? `${rupees(booking.cancelRefundPaise)} goes back to your Infinity balance.` : 'It is too late to get your money back, but you can free the place for others.'}
          </Words>
        )}
      </Body>
      {isCancelling && (
        <CancelSheet
          label="Cancel booking"
          onCancel={async (reason) => {
            await api(`/fitness/bookings/${id}/cancel`, bookingSchema, { body: { reason }, method: 'POST' })
            await update()
          }}
          onClose={() => setIsCancelling(false)}
          reasons={reasons}
        />
      )}
    </>
  )
}

/** Opens the video call of an online class. The server gives the link only shortly before it starts. */
function Join({ booking, onDone }: { booking: BookingDto; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const join = async () => {
    setBusy(true)
    setError('')
    try {
      const { url } = await api(`/fitness/bookings/${booking.id}/join`, joinSchema, { method: 'POST' })
      await Linking.openURL(url)
    } catch (e) {
      setError(messageOf(e))
    }
    await onDone()
    setBusy(false)
  }
  return (
    <View style={box.card}>
      <Words>You can join from {CHECK_IN_BEFORE_MINUTES} minutes before the class. Your camera can stay off.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Btn busy={busy} label="Join online" onPress={() => void join()} />
    </View>
  )
}

/** Books the same class in the next weeks. Every week is a booking of its own. */
function Repeat({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [weeks, setWeeks] = useState(4)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState('')
  const repeat = async () => {
    setBusy(true)
    try {
      const { booked, missed } = await api(`/fitness/bookings/${id}/repeat`, repeatedSchema, { body: { weeks }, method: 'POST' })
      setAnswer([`Booked ${plural(booked, 'more week')}.`, ...missed].join('\n'))
    } catch (e) {
      setAnswer(messageOf(e))
    }
    await onDone()
    setBusy(false)
  }
  return (
    <View style={box.card}>
      <View style={box.between}>
        <Label style={text.strong}>Repeat every week</Label>
        <Stepper name="week" onStep={(by) => setWeeks((now) => Math.max(1, Math.min(MAX_REPEAT, now + by)))} quantity={weeks} />
      </View>
      {answer !== '' && <Words>{answer}</Words>}
      <Btn busy={busy} label={`Book ${plural(weeks, 'more week')}`} onPress={() => void repeat()} tone="plain" />
    </View>
  )
}

/** A place opened for someone on the waitlist. */
function Offer({ booking, onDone }: { booking: BookingDto; onDone: () => Promise<void> }) {
  const left = useTimeLeft(booking.deadlineAt)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const accept = async () => {
    setBusy(true)
    setError('')
    try {
      await api(`/fitness/bookings/${booking.id}/accept`, bookingSchema, { method: 'POST' })
    } catch (e) {
      setError(messageOf(e))
    }
    await onDone()
    setBusy(false)
  }
  return (
    <View style={box.card}>
      <Label style={text.strong}>{left ? 'A place opened for you' : 'This offer has ended'}</Label>
      {left !== '' && <Words>Take it within {left}, or it goes to the next person.</Words>}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Btn busy={busy} disabled={!left} label={booking.paymentStatus === 'due' ? 'Take the place and pay' : 'Take the place'} onPress={() => void accept()} />
    </View>
  )
}

const Rated = ({ review }: { review: NonNullable<BookingDto['review']> }) => (
  <View style={box.card}>
    <Label style={text.strong}>Your rating</Label>
    <Stars size={20} value={review.rating} />
    {review.comment !== '' && <Words>{review.comment}</Words>}
  </View>
)

function Rate({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async () => {
    const checked = reviewInputSchema.safeParse({ comment, rating })
    if (!checked.success) return setError('Choose the stars first.')
    setBusy(true)
    try {
      await api(`/fitness/bookings/${id}/review`, bookingSchema, { body: checked.data, method: 'POST' })
      await onDone()
    } catch (e) {
      setError(messageOf(e))
    }
    setBusy(false)
  }
  return (
    <View style={box.card}>
      <Label style={text.strong}>How was it?</Label>
      <Stars onPick={setRating} size={30} value={rating} />
      <Field label="Comment (optional)" maxLength={500} onChangeText={setComment} value={comment} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Btn busy={busy} disabled={!rating} label="Send rating" onPress={() => void send()} />
    </View>
  )
}

const styles = StyleSheet.create({ photo: { borderRadius: 14, height: 52, width: 60 }, when: { fontSize: 20, fontWeight: '800' } })
