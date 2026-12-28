import { useCallback, useState } from 'react'
import { Linking, View } from 'react-native'
import { bookingSchema, consentSchema } from '@shared/contracts/pet-care'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { bookingStep, bookingSteps, bookingWords, placeWords, refusalWords, showClock, showDay, showTime } from './model'
import { Body, Btn, CancelSheet, Failed, Header, Line, Loading, Photo, Photos, SectionHead, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet, cancelReasons } from './sheets'
import { TrainingPart } from './TrainingBooking'
import { whyOf } from './why'

const open = (url: string) => void Linking.openURL(url).catch(() => undefined)

/** One visit, from the request to the note of the vet. */
export function Booking({ id, user, onBack, onChanged, onAgain, onPlan }: {
  id: string
  user: User
  onBack: () => void
  onChanged: () => Promise<unknown>
  onAgain: (providerId: string) => void
  /** Opens a training plan. Without it the page says where the plan is. */
  onPlan?: ((planId: string) => void) | undefined
}) {
  const path = `/pet-care/bookings/${id}`
  const load = useCallback(() => api(path, bookingSchema), [path])
  const { data: booking, error, reload } = useLoad(load, 10_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'review' | 'problem'>()
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  const act = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name)
    setProblem('')
    try {
      await action()
      await refresh()
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy('')
  }
  if (!booking) return <><Header onBack={onBack} title="Booking" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, provider, pet } = booking
  const isTraining = booking.service.type === 'assessment' || booking.service.type === 'lesson'
  const isLesson = booking.pack !== null
  const { label, tone } = isTraining && status === 'refused' ? { label: 'Stopped', tone: 'off' as const } : bookingWords[status]
  const step = bookingStep(status)
  const isHere = status === 'checked_in' || status === 'in_service'
  const asked = isHere ? booking.lines.filter((line) => line.status === 'proposed') : []
  const isOver = step === -1
  return (
    <>
      <Header onBack={onBack} title={booking.service.name} />
      <Body>
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{showTime(booking.startsAt)}</Words>
            <StatusPill label={label} tone={tone} />
          </View>
          <Words>For {pet.name} · {placeWords[booking.place]}</Words>
          {status === 'requested' && booking.replyBy && <Words>{provider.name} answers before {showClock(booking.replyBy)}. If not, the booking ends by itself and costs nothing.</Words>}
          {booking.refusalReason && <Words>{isTraining && booking.refusalReason === 'aggression' ? `${pet.name} was too upset to go on safely.` : refusalWords[booking.refusalReason]}</Words>}
          {booking.cancelReason !== '' && <Words>{booking.cancelReason}</Words>}
          {!isOver && <Timeline names={bookingSteps} step={step} />}
          {isOver && !isLesson && <Btn label="Choose another time" onPress={() => onAgain(provider.id)} />}
        </View>
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {isTraining && <TrainingPart booking={booking} onOpen={onAgain} onPlan={onPlan} />}

        {asked.map((line) => (
          <View key={line.id} style={[box.card, { borderColor: k.accent }]}>
            <Words style={text.strong}>Do you agree to an extra charge?</Words>
            <Line name={line.name} strong value={rupees(line.amountPaise)} />
            <Words>It is done and charged only when you say yes.</Words>
            <View style={box.row}>
              <View style={box.fill}><Btn disabled={busy !== ''} label="No" onPress={() => void act('no', () => api(`${path}/extras/${line.id}`, bookingSchema, { body: { approve: false }, method: 'POST' }))} tone="plain" /></View>
              <View style={box.fill}><Btn busy={busy === line.id} label="Yes" onPress={() => void act(line.id, () => api(`${path}/extras/${line.id}`, bookingSchema, { body: { approve: true }, method: 'POST' }))} /></View>
            </View>
          </View>
        ))}

        <View style={box.card}>
          <View style={box.row}>
            <Photo icon={icons.paw} style={{ borderRadius: 14, height: 52, width: 52 }} uri={provider.image} />
            <View style={box.fill}>
              <Words style={text.strong}>{provider.name}</Words>
              <Words>{[provider.addressLine, provider.area, provider.city].filter(Boolean).join(', ')}</Words>
            </View>
          </View>
          <View style={box.row}>
            <View style={box.fill}><Btn icon={icons.phone} label="Call" onPress={() => open(`tel:+91${provider.phone}`)} tone="plain" /></View>
            {booking.place === 'center' && <View style={box.fill}><Btn icon={icons.pin} label="Way" onPress={() => open(`https://www.google.com/maps/dir/?api=1&destination=${provider.location.latitude},${provider.location.longitude}`)} tone="plain" /></View>}
          </View>
          {booking.address && <Words>They come to: {booking.address.line}, {booking.address.city}</Words>}
        </View>

        <View style={box.card}>
          {booking.lines.filter((line) => line.status === 'approved').map((line) => <Line key={line.id} name={line.name} value={rupees(line.amountPaise)} />)}
          {isLesson && booking.totalPaise === 0 ? <Line name="To pay" strong value="Paid with your plan" /> : <MoneyLines money={booking} />}
          {booking.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(booking.duePaise)}`} onPress={() => setSheet('pay')} />}
          {booking.canPayOnline && <Words style={text.small}>Or pay in cash at the visit.</Words>}
        </View>

        {status === 'completed' && (
          <>
            <SectionHead title="After the visit" />
            <View style={box.card}>
              <Words>{booking.visitNote || 'No note was written.'}</Words>
              {booking.prescription !== '' && <><Words style={text.strong}>Prescription</Words><Words>{booking.prescription}</Words></>}
              {booking.nextVisitOn && <Line name="Next visit" value={showDay(booking.nextVisitOn)} />}
            </View>
            {booking.beforePhotos.length > 0 && <Words style={text.strong}>Before</Words>}
            <Photos photos={booking.beforePhotos} />
            {booking.afterPhotos.length > 0 && <Words style={text.strong}>After</Words>}
            <Photos photos={booking.afterPhotos} />
            {booking.review ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={booking.review.rating} />{booking.review.comment !== '' && <Words>{booking.review.comment}</Words>}</View> : <Btn icon={icons.star} label="Rate this visit" onPress={() => setSheet('review')} />}
            {!isTraining && <Btn label="Book again" onPress={() => onAgain(provider.id)} tone="plain" />}
          </>
        )}

        {!isOver && status !== 'completed' && (
          <View style={box.card}>
            <Words style={text.strong}>{booking.sharesHealth ? `${provider.name} can read ${pet.name}'s health records` : 'The health records are not shared'}</Words>
            {busy === 'share' ? <Words>One moment</Words> : booking.sharesHealth ? (
              <TextLink label="Stop sharing" onPress={() => void act('share', () => api(`/pet-care/pets/${pet.id}/consents/${provider.id}`, z.array(consentSchema), { method: 'DELETE' }))} tint={k.danger} />
            ) : (
              <TextLink label="Share them for 30 days" onPress={() => void act('share', () => api(`/pet-care/pets/${pet.id}/consents`, z.array(consentSchema), { body: { days: 30, providerId: provider.id }, method: 'POST' }))} />
            )}
          </View>
        )}
        {booking.reason !== '' && <Words>You wrote: {booking.reason}</Words>}
        <Photos photos={booking.photos} />
        {booking.canCancel && isLesson && <Words>If you cancel now, the lesson goes back to your plan.</Words>}
        {booking.canCancel && <CancelNote paidPaise={booking.paidOnlinePaise + booking.paidCashPaise} refundPaise={booking.cancelRefundPaise} />}
        {booking.canCancel && <Btn label="Cancel this booking" onPress={() => setSheet('cancel')} tone="danger" />}
        {status !== 'requested' && status !== 'declined' && <View style={{ alignItems: 'center' }}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={booking.duePaise} onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel booking" onCancel={async (reason) => {
          await api(`${path}/cancel`, bookingSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
      {sheet === 'review' && <ReviewSheet name={provider.name} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
    </>
  )
}
