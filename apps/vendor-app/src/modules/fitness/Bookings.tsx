import { useCallback, useState } from 'react'
import { Linking } from 'react-native'
import { bookingSchema, kindNames } from '@shared/contracts/fitness'
import type { BookingDto } from '@shared/contracts/fitness'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { appointmentServices, serviceKinds } from '@shared/contracts/fitness/services'
import { ClipboardList, MapPin, Phone } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Loading, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { canBeMissed, codeIn, describeBooking, rupees, showDate } from './model'

const listSchema = z.array(bookingSchema)
const groups = [['open', 'To answer'], ['next', 'Upcoming'], ['now', 'Running'], ['past', 'Past']] as const
type Group = (typeof groups)[number][0]
const statesOf: Record<Group, BookingDto['status'][]> = {
  open: ['requested'], next: ['confirmed', 'awaiting_payment', 'waitlisted'], now: ['checked_in'], past: ['completed', 'no_show', 'cancelled', 'expired'],
}
const appointmentKinds: readonly string[] = appointmentServices.flatMap((id) => serviceKinds[id])
const isAppointment = ({ session }: BookingDto) => session !== null && appointmentKinds.includes(session.category)

/** All bookings, or for a coach only the appointments. Requests come first. */
export function Bookings({ venue, onlyAppointments = false, first, onOpen }: { venue: OwnedVenueDto; onlyAppointments?: boolean; first?: Group | undefined; onOpen: (id: string) => void }) {
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/bookings`, listSchema), [venue.id])
  const { data, error, reload } = useLoad(load, 20_000, `fitness:bookings:${venue.id}`)
  const [chosen, setGroup] = useState(first)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const mine = data.filter((one) => !onlyAppointments || isAppointment(one))
  const has = (group: Group) => mine.filter(({ status }) => statesOf[group].includes(status))
  const group = chosen ?? (has('open').length ? 'open' : 'next')
  const shown = has(group)
  // The server sends the latest first: what comes next is easier the other way round.
  if (group === 'next') shown.reverse()
  return (
    <>
      <Choices label="Show" onPress={setGroup} options={groups.map(([id, name]) => [id, id === 'past' ? name : `${name} (${has(id).length})`] as const)} value={group} />
      {shown.length === 0 && <Empty icon={ClipboardList}>Nothing here.</Empty>}
      {shown.map((booking) => {
        const [label, tone] = describeBooking(booking.status)
        return (
          <Box key={booking.id} onPress={() => onOpen(booking.id)}>
            <Row>
              <Fill>
                <Strong>{booking.session?.name ?? 'Day pass'}</Strong>
                <Text size="caption" tone="muted">{showDate(booking.startsAt)} · {booking.customer.name}</Text>
              </Fill>
              <Tag label={label} tone={tone} />
            </Row>
          </Box>
        )
      })}
    </>
  )
}

/** One booking, and what comes next: answer, travel, start with the code, finish. */
export function BookingPage({ venue, id, onBack }: { venue: OwnedVenueDto; id: string; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}`
  const load = useCallback(() => api(`${path}/bookings/${id}`, bookingSchema), [path, id])
  const { data: booking, error, reload } = useLoad(load, 15_000)
  const say = useSay()
  const [busy, run] = useBusy()
  const [sheet, setSheet] = useState<'decline' | 'cancel' | 'finish' | 'no-show'>()
  const [words, setWords] = useState('')
  const [code, setCode] = useState('')
  const post = (address: string, done: string, body?: object) =>
    void run(async () => {
      try {
        await api(`${path}/${address}`, z.unknown(), { body, method: 'POST' })
        say(done, 'success')
        setSheet(undefined)
        setWords('')
        setCode('')
      } catch (e) {
        say(messageOf(e))
      }
      await reload()
    })
  if (!booking) return <Page onBack={onBack} title="Booking">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { customer, extra, session, status } = booking
  const [label, tone] = describeBooking(status)
  const isHome = session?.category === 'home'
  const to = extra?.location
  const sheets = {
    decline: { title: 'Decline this request?', text: 'The customer reads your reason. Nothing was paid.', button: 'Decline', send: () => post(`bookings/${id}/decline`, 'Declined.', { reason: words }) },
    cancel: { title: 'Cancel this booking?', text: 'The customer reads your reason and gets everything back.', button: 'Cancel and refund', send: () => post(`bookings/${id}/cancel`, 'Cancelled.', { reason: words }) },
    finish: { title: 'Finish the session', text: 'The customer can read your note.', button: 'Finish', send: () => post(`bookings/${id}/step`, 'Finished.', { note: words, step: 'finish' }) },
    'no-show': { title: `${customer.name} did not come?`, text: 'This cannot be undone. Nothing is given back.', button: 'Did not come', send: () => post(`bookings/${id}/no-show`, 'Written down.') },
  }
  const now = sheet && sheets[sheet]
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        now && (
          <Sheet onClose={() => setSheet(undefined)} title={now.title}>
            <Text tone="muted">{now.text}</Text>
            {sheet !== 'no-show' && <Input label={sheet === 'finish' ? 'Note (optional)' : 'Reason'} maxLength={300} multiline onChangeText={setWords} value={words} />}
            <Button busy={busy} disabled={(sheet === 'decline' || sheet === 'cancel') && words.trim().length < 3} label={now.button} onPress={now.send} tone={sheet === 'finish' ? 'primary' : 'danger'} />
          </Sheet>
        )
      }
      title={session?.name ?? 'Day pass'}
    >
      <Box>
        <Row>
          <Fill>
            <Strong>{showDate(booking.startsAt)}</Strong>
            <Text size="caption" tone="muted">{session ? `${kindNames[session.category]} · ${session.lengthMinutes} min · ${session.trainerName || 'no trainer'}` : 'One entry on this day'}</Text>
          </Fill>
          <Tag label={label} tone={tone} />
        </Row>
        <Text>{booking.totalPaise ? `${rupees(booking.totalPaise)}${booking.paymentStatus === 'offline' ? ', paid at the desk' : booking.paymentStatus === 'paid' ? ', paid' : ', not paid yet'}` : extra?.packageId ? 'Paid from a package' : booking.usesMembership ? 'Membership' : 'Free'}</Text>
        {extra?.travelFeePaise ? <Text size="caption" tone="muted">Including {rupees(extra.travelFeePaise)} for the way</Text> : null}
        {booking.cancelReason !== '' && <Text tone="muted">{booking.cancelReason}</Text>}
      </Box>
      <Box>
        <Strong>{customer.name}</Strong>
        <Text tone="muted">+91 {customer.phone}</Text>
        {booking.learner && <Text>For {booking.learner.name}, {booking.learner.age} years{booking.learner.guardianPhone ? `. Guardian ${booking.learner.guardianName}, +91 ${booking.learner.guardianPhone}` : ''}</Text>}
        {extra?.goal ? <Text>Goal: {extra.goal}</Text> : null}
        {extra?.address ? <Text>{extra.address}</Text> : null}
        <Button icon={Phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${customer.phone}`).catch(() => {})} tone="soft" />
        {to && ['confirmed', 'checked_in'].includes(status) && (
          <Button icon={MapPin} label="Navigate" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${to.latitude},${to.longitude}`).catch(() => {})} tone="soft" />
        )}
      </Box>

      {status === 'requested' && (
        <>
          <Button busy={busy} label="Accept" onPress={() => post(`bookings/${id}/accept`, 'Accepted. The customer is told.')} />
          <Button label="Decline" onPress={() => setSheet('decline')} tone="danger" />
        </>
      )}
      {status === 'confirmed' && isHome && !extra?.journeyAt && <Button busy={busy} label="Start the journey" onPress={() => post(`bookings/${id}/step`, 'The customer knows you are on the way.', { step: 'journey' })} />}
      {status === 'confirmed' && isHome && extra?.journeyAt && !extra.arrivedAt && <Button busy={busy} label="I have arrived" onPress={() => post(`bookings/${id}/step`, 'The customer is told.', { step: 'arrived' })} />}
      {status === 'confirmed' && (!isHome || extra?.arrivedAt) && (
        <Box>
          <Strong>Start with the code</Strong>
          <Text tone="muted">{'The customer opens this booking and taps "Show entry code".'}</Text>
          <Input keyboardType="number-pad" label="6-digit code" maxLength={7} onChangeText={setCode} value={code} />
          <Button busy={busy} disabled={!codeIn(code)} label="Start" onPress={() => post('check-ins', 'Started.', { code: codeIn(code) })} />
        </Box>
      )}
      {status === 'checked_in' && extra && <Button label="Finish the session" onPress={() => setSheet('finish')} />}
      {status === 'confirmed' && session && canBeMissed(booking.startsAt) && <Button label="Did not come" onPress={() => setSheet('no-show')} tone="soft" />}
      {['confirmed', 'awaiting_payment', 'waitlisted'].includes(status) && <Button label="Cancel booking" onPress={() => setSheet('cancel')} tone="danger" />}
      {extra?.answer ? (
        <Box alert={extra.answer === 'problem'}>
          <Strong>{extra.answer === 'problem' ? 'The customer reported a problem' : 'The customer confirmed the session'}</Strong>
          {extra.problem !== '' && <Text>{extra.problem}</Text>}
        </Box>
      ) : null}
      {extra?.trainerNote ? <Text tone="muted">Your note: {extra.trainerNote}</Text> : null}
    </Page>
  )
}
