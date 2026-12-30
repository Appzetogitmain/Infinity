import { useCallback, useState } from 'react'
import { Alert, Linking, RefreshControl, ScrollView, View } from 'react-native'
import { appointmentSchema, salonSchema } from '@shared/contracts/beauty'
import type { AppointmentDto } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { payFromBalance, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { canRepair, cancelNote, dateOf, describe, isLive, isOpen, showDay, showTime, showWhen } from './model'
import { gap } from './layout'
import { payOnline } from './pay'
import { BillCard, Button, CancelSheet, Failed, Field, Header, IconButton, Loading, Notice, Press, Sheet, SkeletonList, TextLink, Words, box, color, icons, text, themed } from './parts'
import { SalonCard } from './SalonCard'
import { reasonOf, useAction, useBeauty } from './store'

const listSchema = z.array(appointmentSchema)
const fetchVisits = () => api('/beauty/appointments?limit=100', listSchema)
const fetchSaved = () => api('/beauty/favorites', z.array(salonSchema))

export function VisitsPage({ isInFront }: { isInFront: boolean }) {
  const { open, back } = useBeauty()
  const { data, error, reload } = useLoad(fetchVisits, isInFront ? 30_000 : 0, 'beauty-all-visits')
  const [today] = useState(() => dateOf(Date.now()))
  const coming = data?.filter(({ status }) => isOpen(status)).sort((a, b) => a.startAt.localeCompare(b.startAt)) ?? []
  const past = data?.filter(({ status }) => !isOpen(status)) ?? []
  const group = (title: string, visits: AppointmentDto[]) =>
    visits.length > 0 && (
      <View style={gap}>
        <Words style={text.title}>{title}</Words>
        {visits.map((visit) => (
          <Press key={visit.id} onPress={() => open({ id: visit.id, name: 'visit' })} style={box.card}>
            <Words style={text.strong}>{visit.salon.name}</Words>
            <Words>{showWhen(visit.startAt, today)} · {visit.items.filter(isLive).map(({ name }) => name).join(', ')}</Words>
            <Words style={styles.status}>{describe(visit)} · {rupees(visit.totalPaise)}</Words>
          </Press>
        ))}
      </View>
    )
  return (
    <>
      <Header onBack={back} title="My bookings" />
      <ScrollView contentContainerStyle={box.content}>
        {!data ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[100, 100, 100]} />
        ) : !data.length ? (
          <Notice body="Your salon bookings show here." icon={icons.clock} title="No visits yet" />
        ) : (
          <>
            {group('Coming up', coming)}
            {group('Before', past)}
          </>
        )}
      </ScrollView>
    </>
  )
}

export function SavedPage({ isInFront }: { isInFront: boolean }) {
  const { back, saved } = useBeauty()
  const { data, error, reload } = useLoad(fetchSaved, isInFront ? 60_000 : 0, 'beauty-saved')
  // One whose heart was just emptied leaves at once.
  const salons = data?.filter(({ id }) => saved.has(id))
  return (
    <>
      <Header onBack={back} title="My wishlist" />
      <ScrollView contentContainerStyle={box.content}>
        {!salons ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[230, 230]} />
        ) : salons.length ? (
          salons.map((salon) => <SalonCard key={salon.id} salon={salon} />)
        ) : (
          <Notice body="Tap the heart of a salon to keep it here." icon={icons.heart} title="Nothing saved yet" />
        )}
      </ScrollView>
    </>
  )
}

const reasons = ['My plans changed', 'I found another salon', 'I booked the wrong service', 'I want another time', 'Other'] as const

/** One visit: what happens now, and everything the customer can do about it. */
export function VisitPage({ id, isInFront, problem }: { id: string; isInFront: boolean; problem?: string | undefined }) {
  const { back, open, user } = useBeauty()
  const path = `/beauty/appointments/${id}`
  const load = useCallback(() => api(path, appointmentSchema), [path])
  const { data: visit, error, reload } = useLoad(load, isInFront ? 10_000 : 0)
  const action = useAction(problem)
  const modes = usePaymentModes()
  const [sheet, setSheet] = useState<'cancel' | 'review'>()
  const [now] = useState(() => Date.now())
  const today = dateOf(now)

  if (!visit) {
    return (
      <>
        <Header onBack={back} title="Your visit" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  /** Sends an answer and shows what became of the visit, also when it was refused. */
  const send = (to: string, body: object) =>
    action.run(async () => {
      try {
        await api(`${path}${to}`, appointmentSchema, { body, method: 'POST' })
      } finally {
        await reload()
      }
    })
  const pay = (how: () => Promise<unknown>) =>
    void action.run(async () => {
      try {
        await how()
      } finally {
        await reload()
      }
    })
  const { status, items, salon, address } = visit
  const isAsked = status === 'rescheduled' && visit.movedBy === 'salon'
  const proposed = items.filter(({ state }) => state === 'proposed')
  const isBeforeVisit = status === 'awaiting_payment' || (status === 'confirmed' && (visit.payBy === 'online' || visit.advancePaise > 0))
  const isInSalon = status === 'checked_in' || status === 'in_service'

  return (
    <>
      <Header onBack={back} right={<IconButton icon={icons.phone} label={`Call ${salon.name}`} onPress={() => void Linking.openURL(`tel:+91${salon.phone}`)} />} title={`Visit #${visit.number}`} />
      <ScrollView
        contentContainerStyle={box.content}
        refreshControl={<RefreshControl colors={[color.brand]} onRefresh={() => void reload()} refreshing={false} tintColor={color.brand} />}
      >
        <View accessibilityLiveRegion="polite" style={box.card}>
          <Words style={[text.title, styles.status]}>{describe(visit)}</Words>
          <Words style={text.strong}>{showWhen(visit.startAt, today)} – {showTime(visit.endAt)}</Words>
          {visit.answerBy && status === 'awaiting_payment' && <Words>Pay before {showTime(visit.answerBy)}, or the time is given to someone else.</Words>}
          {visit.answerBy && isAsked && <Words>Please answer by {showWhen(visit.answerBy, today)}. Without an answer the visit is cancelled and you get everything back.</Words>}
          {visit.reason ? <Words>{visit.reason}</Words> : null}
          {visit.isRepair && <Words>This is a free repair.</Words>}
          {isAsked && (
            <>
              <Button busy={action.busy} icon={icons.check} label="Accept the new time" onPress={() => void send('/move/answer', { isAccepted: true })} />
              <TextLink label="It does not suit me: cancel" onPress={() => void send('/move/answer', { isAccepted: false })} tint={color.error} />
            </>
          )}
        </View>

        {proposed.map((item) => {
          const old = items.find(({ id: other }) => other === item.replacesId)
          return (
            <View key={item.id} style={[box.card, styles.ask]}>
              <Words style={text.strong}>{old ? `Change ${old.name} (${old.option})?` : 'Add this service?'}</Words>
              <Words>{item.name} · {[item.option, ...item.addons].join(', ')} · {item.staff.name}</Words>
              <Words style={text.strong}>{old ? `${rupees(old.pricePaise)} → ` : ''}{rupees(item.pricePaise)}</Words>
              <Button busy={action.busy} icon={icons.check} label="Agree" onPress={() => void send(`/items/${item.id}/answer`, { isAccepted: true })} />
              <TextLink label="No, thank you" onPress={() => void send(`/items/${item.id}/answer`, { isAccepted: false })} tint={color.error} />
            </View>
          )
        })}

        <View style={box.card}>
          <Words style={text.strong}>{salon.name}</Words>
          <Words>{address ? `Comes to: ${[address.line, address.landmark, address.city].filter(Boolean).join(', ')}` : salon.addressLine}</Words>
          {!address && <TextLink label="Show the way" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${salon.location.latitude},${salon.location.longitude}`)} />}
        </View>

        <View style={box.card}>
          {items.filter(isLive).map((item) => (
            <View key={item.id}>
              <View style={box.between}>
                <Words style={[text.strong, styles.shrink]}>{item.name}</Words>
                <Words style={text.strong}>{rupees(item.pricePaise)}</Words>
              </View>
              {item.isFromPlan && <Words style={text.small}>Paid with your package</Words>}
              <Words>{[item.option, ...item.addons].join(', ')}</Words>
              <Words style={text.small}>{showTime(item.startAt)} · {item.staff.name}{item.state === 'done' ? ' · Finished' : item.state === 'started' ? ' · Started' : ''}</Words>
              {item.needsPatchTest && !item.patchTest && isOpen(status) && <Words style={text.error}>Please visit the salon before for a short patch test.</Words>}
              {item.aftercare ? <Words>Aftercare: {item.aftercare}</Words> : null}
              {canRepair(item, now) && (
                <TextLink label={`Free repair until ${showDay(dateOf(item.repairUntil!), today)}`} onPress={() => open({ id: item.id, name: 'repair', service: item.name })} />
              )}
            </View>
          ))}
        </View>

        <BillCard
          lines={[['Services', visit.totalPaise + visit.couponPaise - visit.travelPaise], [`Coupon ${visit.couponCode}`, -visit.couponPaise], ['Travel', visit.travelPaise], ['Paid', -visit.paidPaise], ['Back in your wallet', visit.refundPaise]]}
          total={status === 'awaiting_payment' ? 'To pay now' : isOpen(status) ? 'Still to pay' : 'Total'}
          totalPaise={isOpen(status) ? visit.duePaise : visit.totalPaise}
        />
        {visit.duePaise > 0 && (isBeforeVisit || isInSalon) && (
          <View style={gap}>
            {modes.online && <Button busy={action.busy} icon={icons.wallet} label={`Pay ${rupees(visit.duePaise)} online`} onPress={() => pay(() => payOnline('appointments', id, user.phone))} />}
            {modes.wallet && <TextLink label="Pay from my wallet" onPress={() => pay(() => payFromBalance(id))} />}
            {isInSalon && <Words style={text.small}>{address ? 'You can also pay the professional.' : 'You can also pay at the salon.'}</Words>}
          </View>
        )}
        {action.error !== '' && <Words style={text.error}>{action.error}</Words>}

        {visit.suggestedNextDate && <Words>The salon suggests your next visit on {showDay(visit.suggestedNextDate, today)}.</Words>}
        {status === 'completed' && !visit.isReviewed && <Button icon={icons.star} label="Rate this visit" onPress={() => setSheet('review')} />}
        {!isOpen(status) && <TextLink label="Book this salon again" onPress={() => open({ id: salon.id, name: 'salon' })} />}
        {status === 'confirmed' && !visit.isRepair && <TextLink label="Choose another time" onPress={() => open({ id, isLong: items.some(({ category }) => category === 'bridal'), name: 'move' })} />}
        {visit.cancelFeePaise !== null && !isAsked && (
          <View style={gap}>
            <Words style={text.small}>{cancelNote(visit, rupees)}</Words>
            <TextLink label="Cancel this visit" onPress={() => setSheet('cancel')} tint={color.error} />
          </View>
        )}
      </ScrollView>
      {sheet === 'cancel' && (
        <CancelSheet
          label="Cancel visit"
          onCancel={async (reason) => {
            await api(`${path}/cancel`, appointmentSchema, { body: { reason }, method: 'POST' })
            await reload()
          }}
          onClose={() => setSheet(undefined)}
          reasons={reasons}
        />
      )}
      {sheet === 'review' && (
        <ReviewSheet
          onClose={() => setSheet(undefined)}
          onSend={async (body) => {
            await api(`${path}/review`, z.null(), { body, method: 'POST' })
            setSheet(undefined)
            await reload()
          }}
        />
      )}
    </>
  )
}

function ReviewSheet({ onSend, onClose }: { onSend: (body: { rating: number; comment: string }) => Promise<void>; onClose: () => void }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      await onSend({ comment, rating })
    } catch (e) {
      setBusy(false)
      Alert.alert('Could not send your review', reasonOf(e))
    }
  }
  return (
    <Sheet footer={<Button busy={busy} disabled={!rating} label="Send" onPress={() => void send()} />} onClose={onClose} title="How was your visit?">
      <View accessibilityRole="radiogroup" style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <IconButton icon={icons.star} key={n} label={`${n} of 5 stars`} onPress={() => setRating(n)} tint={n <= rating ? '#F5A623' : color.line} />
        ))}
      </View>
      <Field label="Tell others about it (optional)" maxLength={1000} multiline onChangeText={setComment} value={comment} />
    </Sheet>
  )
}

const styles = themed(() => ({
  status: { color: color.brand },
  shrink: { flexShrink: 1 },
  ask: { borderColor: color.brand, borderWidth: 2 },
  stars: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  star: { height: 48, width: 48 },
}))
