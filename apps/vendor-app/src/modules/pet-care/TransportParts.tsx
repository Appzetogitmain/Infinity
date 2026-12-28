import type { WalkState } from '@shared/contracts/pet-care'
import { sizeNames } from '@shared/contracts/pet-care'
import { crateCheckNames, crateChecks } from '@shared/contracts/pet-care/transport'
import type { CrateCheck, TripDto, TripOffer } from '@shared/contracts/pet-care/transport'
import { useState } from 'react'
import { Button, Input, Sheet, Text } from '../../ui'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { rupees, showTime } from './model'
import { Check, PhotoField } from './parts'

export const tripWords: Record<WalkState, string> = {
  requested: 'New', assigned: 'You take it', pet_received: 'Pet is with you', in_progress: 'On the way', incident: 'Problem reported', returned: 'Finished',
  unfilled: 'Nobody took it', cancelled: 'Cancelled',
}
export const crateWords = ({ crateSize, isOwnCarrier }: Pick<TripDto, 'crateSize' | 'isOwnCarrier'>) => `${isOwnCarrier ? 'Own carrier of the owner' : 'Your crate'}: ${sizeNames[crateSize]}`
export const wayWords = ({ meters, minutes }: Pick<TripOffer, 'meters' | 'minutes'>) => `About ${(meters / 1000).toFixed(1)} km, ${minutes} min`
export const whenWords = ({ isPlanned, startsAt }: Pick<TripOffer, 'isPlanned' | 'startsAt'>) => (isPlanned ? showTime(startsAt) : 'As soon as possible')

const nothing = Object.fromEntries(crateChecks.map((name) => [name, false])) as Record<CrateCheck, boolean>
/** Before the pet goes in: every check of the crate and the air, a photo, and the code of the owner or of the other driver. */
export function LoadSheet({ pet, codeOf, onClose, onSend }: SheetProps & { pet: string; codeOf: string }) {
  const [checks, setChecks] = useState(nothing)
  const [code, setCode] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  const isChecked = crateChecks.every((name) => checks[name])
  const save = () =>
    send({ ...checks, code, isChecked, photo: photos[0] }, {
      ...(isChecked ? {} : { checks: 'Check everything first. If something is not right, do not take the pet.' }),
      ...(photos[0] ? {} : { photo: `Take a photo of ${pet} in the crate.` }),
      ...(/^\d{4}$/.test(code) ? {} : { code: 'Enter the 4-digit code.' }),
    })
  return (
    <Sheet onClose={onClose} title={`Take ${pet} with you`}>
      {crateChecks.map((name) => <Check key={name} label={crateCheckNames[name]} onChange={(value) => setChecks((now) => ({ ...now, [name]: value }))} value={checks[name]} />)}
      {problem('checks')}
      <PhotoField cameraOnly label={`Photo of ${pet} in the crate`} max={1} onChange={setPhotos} photos={photos} />
      {problem('photo')}
      <Input keyboardType="number-pad" label={`Code that ${codeOf} reads to you`} maxLength={4} onChangeText={(text) => setCode(text.replace(/\D/g, ''))} value={code} />
      {problem('code', 'all')}
      <Button busy={busy} label={`${pet} is with me`} onPress={save} />
    </Sheet>
  )
}

/** The receiver has the pet, or the owner when it was brought back. */
export function GiveOverSheet({ pet, codeOf, onClose, onSend }: SheetProps & { pet: string; codeOf: string }) {
  const [code, setCode] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [note, setNote] = useState('')
  const { busy, problem, send } = useSend(onSend, onClose)
  const save = () =>
    send({ code, note, photo: photos[0] }, {
      ...(photos[0] ? {} : { photo: `Take a photo of ${pet}.` }), ...(/^\d{4}$/.test(code) ? {} : { code: 'Enter the 4-digit code.' }),
    })
  return (
    <Sheet onClose={onClose} title={`Hand ${pet} over`}>
      <Input keyboardType="number-pad" label={`Code that ${codeOf} reads to you`} maxLength={4} onChangeText={(text) => setCode(text.replace(/\D/g, ''))} value={code} />
      {problem('code')}
      <PhotoField cameraOnly label={`Photo of ${pet} at the handover`} max={1} onChange={setPhotos} photos={photos} />
      {problem('photo')}
      <Input label="How the trip was (optional)" maxLength={500} multiline onChangeText={setNote} value={note} />
      <Text size="caption" tone="muted">No code? Call our team with &quot;Report a problem&quot;. Only they can end the trip without it.</Text>
      {problem('all')}
      <Button busy={busy} label={`${codeOf} has ${pet}`} onPress={save} />
    </Sheet>
  )
}

export function CashSheet({ paise, onClose, onSend }: SheetProps & { paise: number }) {
  const { busy, problem, send } = useSend(onSend, onClose)
  return (
    <Sheet onClose={onClose} title={`Did you get ${rupees(paise)}?`}>
      <Text tone="muted">Say yes only when the money is in your hand.</Text>
      {problem('all')}
      <Button busy={busy} label={`Yes, I got ${rupees(paise)} in cash`} onPress={() => send({ amountPaise: paise })} />
    </Sheet>
  )
}
