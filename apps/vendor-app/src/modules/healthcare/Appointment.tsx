import { useState } from 'react'
import { Linking } from 'react-native'
import { appointmentSchema, bookedForNames, genderNames, isOnline, modeNames } from '@shared/contracts/healthcare'
import type { AppointmentDto, PartnerStep } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { Box, Button, Choices, Fill, Input, Link, Row, Sheet, Strong, Tag, Text } from '../../ui'
import { canJoin, customerNote, dateOf, rupees, showDay, showTime, statusNames, stepsFor, toneOf } from './model'
import { Avatar, useAct } from './parts'
import { SharedRecords } from './SharedRecords'

const labels: Record<PartnerStep['to'], string> = {
  arrived: 'Arrived', cancelled: 'Cancel', completed: 'Finish visit', confirmed: 'Accept', declined: 'Reject', no_show: 'Did not come',
}
const payments = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']] as const

/** One appointment with its next steps. `ask` opens a sheet, which belongs to the page and not to the card. */
export function AppointmentCard({ one, now, busy, hasRecords, hasChat, onCall, onPatient, onStep, onAsk }: {
  one: AppointmentDto
  now: number
  busy: boolean
  /** The server keeps medical records, so patients may have shared some. */
  hasRecords: boolean
  /** The server has chat consultations switched on. */
  hasChat: boolean
  /** Opens the call or the chat. */
  onCall: (one: AppointmentDto) => void
  /** Opens what the patient told, and the prescription. */
  onPatient: (one: AppointmentDto) => void
  onStep: (one: AppointmentDto, step: PartnerStep) => void
  onAsk: (one: AppointmentDto, to: Asked['to']) => void
}) {
  const steps = stepsFor(one, now)
  const marks = [one.isFollowUp ? 'Follow-up' : '', one.patient.bookedFor && one.patient.bookedFor !== 'self' ? `Booked for: ${bookedForNames[one.patient.bookedFor].toLowerCase()}` : '', one.isArrivalChecked ? 'Code checked' : ''].filter(Boolean).join(', ')
  const press = (to: PartnerStep['to']) => {
    if (to === 'declined' || to === 'cancelled' || (to === 'completed' && one.duePaise > 0)) return onAsk(one, to)
    if (to === 'completed') return onStep(one, { paidBy: null, to })
    if (to === 'arrived' && one.hasArrivalCode) return onAsk(one, to)
    onStep(one, { to })
  }
  return (
    <Box alert={one.status === 'requested'}>
      <Row>
        <Avatar name={one.patient.name} size={46} />
        <Fill>
          <Strong>{one.patient.name}, {one.patient.age}{one.patient.gender ? `, ${genderNames[one.patient.gender]}` : ''}</Strong>
          <Text size="caption" tone="muted">{showDay(dateOf(one.startAt), dateOf(now))}, {showTime(one.startAt)}</Text>
        </Fill>
        <Tag label={statusNames[one.status]} tone={toneOf(one.status)} />
      </Row>
      <Row>
        <Fill>
          <Text>{one.title}</Text>
          <Text size="caption" tone="muted">{modeNames[one.mode]}, #{one.number}</Text>
          {marks ? <Text size="caption" tone="muted">{marks}</Text> : null}
          {one.customer ? <Text size="caption" tone={one.customer.missed ? 'danger' : 'muted'}>{customerNote(one.customer)}</Text> : null}
        </Fill>
        <Link label="Call" onPress={() => void Linking.openURL(`tel:+91${one.patient.phone}`).catch(() => {})} />
      </Row>
      {one.address ? (
        <Row>
          <Fill><Text>{[one.address.line, one.address.landmark, `${one.address.city} ${one.address.pincode}`].filter(Boolean).join(', ')}</Text></Fill>
          <Link label="Map" onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${one.address!.location.latitude},${one.address!.location.longitude}`).catch(() => {})} />
        </Row>
      ) : null}
      <Text tone="muted">{rupees(one.feePaise)}{one.couponPaise > 0 ? ` after a coupon of ${rupees(one.couponPaise)}, which Infinity pays to you` : ''} · {one.duePaise > 0 ? `${rupees(one.duePaise)} to collect` : one.paidPaise > 0 ? 'Paid' : 'Nothing to pay'}</Text>
      {one.reason ? <Text tone="muted">{one.reason}</Text> : null}
      {isOnline(one.mode) && one.call ? (
        canJoin(one.call, now) ? <Button label={one.mode === 'chat' ? 'Open the chat' : 'Join the call'} onPress={() => onCall(one)} /> : <Text tone="muted">You can join 10 minutes before the start.</Text>
      ) : null}
      {hasChat && one.mode === 'chat' && one.status === 'completed' ? <Link label="Read the chat" onPress={() => onCall(one)} /> : null}
      {hasRecords && ['requested', 'confirmed', 'arrived', 'completed'].includes(one.status) ? (
        <>
          <Link label={one.hasPrescription ? 'Patient details and prescription' : one.hasIntake ? 'Patient details (written by the patient)' : 'Patient details, write a prescription'} onPress={() => onPatient(one)} />
          <SharedRecords one={one} />
        </>
      ) : null}
      {steps.length > 0 && (
        <Row>
          {steps.map((to, i) => (
            <Fill key={to}><Button busy={busy} label={to === 'arrived' && one.mode === 'home' ? 'Visit has started' : labels[to]} onPress={() => press(to)} tone={to === 'declined' || to === 'cancelled' ? 'danger' : i ? 'soft' : 'primary'} /></Fill>
          ))}
        </Row>
      )}
    </Box>
  )
}

export type Asked = { one: AppointmentDto; to: 'declined' | 'cancelled' | 'completed' | 'arrived' }
/** Asks why, how the patient paid, or for the code of the patient. */
export function StepSheet({ asked: { one, to }, busy, onClose, onStep }: { asked: Asked; busy: boolean; onClose: () => void; onStep: (one: AppointmentDto, step: PartnerStep) => void }) {
  const [reason, setReason] = useState('')
  const [paidBy, setPaidBy] = useState<(typeof payments)[number][0]>()
  const [code, setCode] = useState('')
  if (to === 'arrived') {
    return (
      <Sheet onClose={onClose} title="Code of the patient">
        <Text tone="muted">The patient finds 4 digits in the app, on the page of this appointment. The right code shows that the real patient is here.</Text>
        <Input keyboardType="number-pad" label="Code" maxLength={4} onChangeText={(typed) => setCode(typed.replace(/\D/g, ''))} value={code} />
        <Button busy={busy} disabled={code.length !== 4} label="Check and start" onPress={() => onStep(one, { code, to })} />
        <Link disabled={busy} label="The patient has no code" onPress={() => onStep(one, { to })} />
      </Sheet>
    )
  }
  if (to === 'completed') {
    return (
      <Sheet onClose={onClose} title={`Collect ${rupees(one.duePaise)}`}>
        <Choices label="How did the patient pay?" onPress={setPaidBy} options={payments} value={paidBy} />
        <Button busy={busy} disabled={!paidBy} label="Finish visit" onPress={() => onStep(one, { paidBy: paidBy ?? null, to })} />
      </Sheet>
    )
  }
  return (
    <Sheet onClose={onClose} title={to === 'declined' ? 'Reject this appointment?' : 'Cancel this appointment?'}>
      <Text tone="muted">The patient gets back everything that was paid.</Text>
      <Input label="Reason. The patient sees it." maxLength={300} multiline onChangeText={setReason} value={reason} />
      <Button busy={busy} disabled={reason.trim().length < 3} label={labels[to]} onPress={() => onStep(one, { reason: reason.trim(), to })} tone="danger" />
    </Sheet>
  )
}

export const sendStep = (one: AppointmentDto, step: PartnerStep) =>
  api(`/healthcare/partner/places/${one.place.id}/appointments/${one.id}/status`, appointmentSchema, { body: step, method: 'POST' })

/** The state of the steps on one page. */
export function useSteps(onDone: () => Promise<unknown>) {
  const { act, busy } = useAct()
  const [asked, setAsked] = useState<Asked>()
  const onStep = (one: AppointmentDto, step: PartnerStep) =>
    void act(() => sendStep(one, step), `${statusNames[step.to]}.`).then((worked) => {
      if (worked) setAsked(undefined)
      // The customer may have cancelled it in the meantime.
      void onDone()
    })
  return { asked, busy, close: () => setAsked(undefined), onAsk: (one: AppointmentDto, to: Asked['to']) => setAsked({ one, to }), onStep }
}
