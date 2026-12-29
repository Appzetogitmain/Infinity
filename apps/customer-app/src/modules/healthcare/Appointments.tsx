import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { appointmentSchema } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { payFromBalance, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { cancelNote, dateOf, describe, isOpen, showWhen, toneOf } from './model'
import { Button, CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Press, StatusPill, TextLink, Words, box, call, icons, openMap, text, useAction } from './parts'
import { payOnline } from './pay'
import { useHealthcare } from './store'

const list = z.array(appointmentSchema)
const reasons = ['The time does not suit me', 'I booked by mistake', 'I found another doctor', 'I feel better', 'Something else'] as const

export function AppointmentsPage({ isInFront }: { isInFront: boolean }) {
  const { back, open } = useHealthcare()
  const [today] = useState(() => dateOf(Date.now()))
  const { data, error, reload } = useLoad(useCallback(() => api('/healthcare/appointments?limit=100', list), []), isInFront ? 30_000 : 0)
  // What is still to come first, then the history.
  const sorted = data && [...data.filter(({ status }) => isOpen(status)).reverse(), ...data.filter(({ status }) => !isOpen(status))]
  return (
    <>
      <Header onBack={back} title="My appointments" />
      {!sorted ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <ScrollView contentContainerStyle={box.content} refreshControl={<RefreshControl onRefresh={() => void reload()} refreshing={false} />}>
          {sorted.length === 0 && <Notice body="Book a doctor and the appointment shows here." title="No appointments yet" />}
          {sorted.map((one) => (
            <Press accessibilityLabel={`Appointment with ${one.doctor.name}, ${describe(one.status)}`} key={one.id} onPress={() => open({ id: one.id, name: 'appointment' })} style={box.card}>
              <View style={box.between}>
                <Words style={text.strong}>{one.doctor.name}</Words>
                <Words style={text.small}>#{one.number}</Words>
              </View>
              <Words>{showWhen(one.startAt, today)} · {one.place.name}</Words>
              <Words>For {one.patient.name}</Words>
              <View style={box.row}><StatusPill label={describe(one.status)} tone={toneOf(one.status)} /></View>
            </Press>
          ))}
        </ScrollView>
      )}
    </>
  )
}

export function AppointmentPage({ id, isInFront, problem = '' }: { id: string; isInFront: boolean; problem?: string | undefined }) {
  const { back, user } = useHealthcare()
  const { busy, error, run } = useAction(problem)
  const modes = usePaymentModes()
  const [today] = useState(() => dateOf(Date.now()))
  const [cancelling, setCancelling] = useState(false)
  const { data, error: loadError, reload } = useLoad(useCallback(() => api(`/healthcare/appointments/${id}`, appointmentSchema), [id]), isInFront ? 10_000 : 0)
  if (!data) return <><Header onBack={back} title="Appointment" />{loadError ? <Failed error={loadError} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, doctor, place, patient } = data
  const note = cancelNote(data, rupees)
  const mustPay = status === 'awaiting_payment'
  const pay = (way: () => Promise<unknown>) => void run(way).then(reload)
  return (
    <>
      <Header onBack={back} right={<IconButton icon={icons.phone} label={`Call ${place.name}`} onPress={() => call(`+91${place.phone}`)} />} title={`Appointment #${data.number}`} />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <View style={box.row}><StatusPill label={describe(status)} tone={toneOf(status)} /></View>
          <Words style={text.strong}>{showWhen(data.startAt, today)}</Words>
          <Words>{doctor.name}, {doctor.qualification}</Words>
          <Words>For {patient.name}, {patient.age} years</Words>
          {data.reason !== '' && <Words>{data.reason}</Words>}
        </View>
        <View style={box.card}>
          <Words style={text.strong}>{place.name}</Words>
          <Words>{place.addressLine}</Words>
          <TextLink label="Show on the map" onPress={() => openMap(place.location)} />
        </View>
        <View style={box.card}>
          <View style={box.between}><Words>Consultation fee</Words><Words style={text.strong}>{rupees(data.feePaise)}</Words></View>
          {data.paidPaise > 0 && <View style={box.between}><Words>Paid</Words><Words>{rupees(data.paidPaise)}</Words></View>}
          {data.refundPaise > 0 && <View style={box.between}><Words>Back in your wallet</Words><Words>{rupees(data.refundPaise)}</Words></View>}
          {data.duePaise > 0 && <View style={box.between}><Words>{mustPay ? 'To pay now' : 'To pay at the clinic'}</Words><Words>{rupees(data.duePaise)}</Words></View>}
        </View>
        {status === 'completed' && !data.isReviewed && <Review id={id} onDone={reload} />}
        {note !== '' && (
          <>
            <Words style={text.small}>{note}</Words>
            <Button label="Cancel appointment" onPress={() => setCancelling(true)} tone="danger" />
          </>
        )}
      </ScrollView>
      {mustPay && (
        <Footer problem={error}>
          {data.answerBy && <Words style={text.small}>This time is kept for you until {showWhen(data.answerBy, today)}.</Words>}
          {modes.online && <Button busy={busy} label={`Pay ${rupees(data.duePaise)} online`} onPress={() => pay(() => payOnline(id, user.phone))} />}
          {modes.wallet && <Button busy={busy} label="Pay from my wallet" onPress={() => pay(() => payFromBalance(id))} tone="plain" />}
        </Footer>
      )}
      {cancelling && (
        <CancelSheet
          label="Cancel appointment"
          onCancel={async (reason) => {
            await api(`/healthcare/appointments/${id}/cancel`, appointmentSchema, { body: { reason }, method: 'POST' })
            await reload()
          }}
          onClose={() => setCancelling(false)}
          reasons={reasons}
        />
      )}
    </>
  )
}

function Review({ id, onDone }: { id: string; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const send = () =>
    run(async () => {
      await api(`/healthcare/appointments/${id}/review`, z.null(), { body: { comment, rating }, method: 'POST' })
      await onDone()
    })
  return (
    <View style={box.card}>
      <Words style={text.strong}>How was your visit?</Words>
      <View style={box.row}>
        {[1, 2, 3, 4, 5].map((stars) => <Chip key={stars} label={`${stars} ★`} on={stars === rating} onPress={() => setRating(stars)} />)}
      </View>
      <Field label="Comment (optional)" maxLength={1000} multiline onChangeText={setComment} value={comment} />
      <Words style={text.small}>Everyone can read this. Please do not write about your illness.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} disabled={!rating} label="Send feedback" onPress={() => void send()} />
    </View>
  )
}
