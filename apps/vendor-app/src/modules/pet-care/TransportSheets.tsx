import { useState } from 'react'
import { tripProblemKinds } from '@shared/contracts/pet-care/transport'
import type { TripProblemKind } from '@shared/contracts/pet-care/transport'
import { TriangleAlert } from 'lucide-react-native'
import { locate } from '../../location'
import { Button, Choices, Input, Sheet, Text } from '../../ui'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { Check } from './parts'

/** The rule that has no exception. It is confirmed at each start. */
export function StartSheet({ pet, onClose, onSend }: SheetProps & { pet: string }) {
  const [isNeverAlone, setConfirmed] = useState(false)
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="Before you drive">
      <Text>A parked vehicle gets deadly hot in minutes. Never leave {pet} alone in it, not even for a short stop.</Text>
      <Check label={`I never leave ${pet} alone in a parked vehicle`} onChange={setConfirmed} value={isNeverAlone} />
      {problem('isNeverAlone', 'all')}
      <Button busy={busy} label="Start driving" onPress={() => send({ isNeverAlone }, isNeverAlone ? {} : { isNeverAlone: 'Confirm this first.' })} />
    </Sheet>
  )
}

const newId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
export function EventSheet({ onClose, onSend }: SheetProps) {
  // Made once, so a second try after a bad network is the same stop.
  const [{ id, at }] = useState(() => ({ at: new Date().toISOString(), id: newId() }))
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title="Why did you stop?">
      <Input label="Reason" maxLength={300} onChangeText={setNote} placeholder="Fuel, toll or traffic" value={note} />
      {problem('note', 'all')}
      <Button busy={busy} label="Save" onPress={() => send({ at, id, kind: 'stop', note }, note.trim().length < 3 ? { note: 'Write why you stopped.' } : {})} />
    </Sheet>
  )
}

const kindWords: Record<TripProblemKind, string> = {
  unwell: 'Pet is unwell', vehicle: 'Vehicle or AC failed', lost_pet: 'Pet is lost', bite: 'Bite', conflict: 'Conflict', other: 'Something else',
}
/** Our team sees it at once. The place is sent when the phone knows it, but the report never waits long for it. */
export function TripProblemSheet({ isWithPet, onClose, onSend }: SheetProps & { isWithPet: boolean }) {
  const [kind, setKind] = useState<TripProblemKind>()
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(async (body) => {
    const location = await Promise.race([locate().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 5_000))])
    await onSend({ ...body, location })
  }, onClose)
  return (
    <Sheet onClose={onClose} title="What happened?">
      <Text tone="muted">Stop at a safe place first. Our team sees this at once.</Text>
      <Choices label="What happened" onPress={setKind} options={tripProblemKinds.map((one) => [one, kindWords[one]] as const)} value={kind} />
      {problem('kind')}
      {kind === 'vehicle' && isWithPet && <Text>Take the pet out of the heat and give it water. After this you can ask another driver to come.</Text>}
      <Input label="What our team should know" maxLength={1000} multiline onChangeText={setNote} value={note} />
      {problem('all')}
      <Button busy={busy} icon={TriangleAlert} label="Send to our team" onPress={() => send({ kind, note }, kind ? {} : { kind: 'Choose what happened.' })} tone="danger" />
    </Sheet>
  )
}
