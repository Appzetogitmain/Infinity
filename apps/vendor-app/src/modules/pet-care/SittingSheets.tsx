import { useCallback, useState } from 'react'
import type { ClaimKind, SittingDto, SittingVisit } from '@shared/contracts/pet-care/sitting'
import { sitterChoiceSchema } from '@shared/contracts/pet-care/sitting'
import { UserRound } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { locate } from '../../location'
import { Box, Button, Choices, Failed, Fill, Input, Link, Loading, Row, Sheet, Strong, Text, Thumb } from '../../ui'
import { useLoad } from '../../useLoad'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { rupees, toPaise } from './model'
import { PhotoField } from './parts'

/* The sheets of a sitting. `onSend` throws when the server refuses, and the sheet shows why. */

/** At the door. Without a location the owner is asked in their app whether the sitter is there. */
export function ArriveSheet({ needsCode, onClose, onSend }: SheetProps & { needsCode: boolean }) {
  const [code, setCode] = useState('')
  const { busy, problem, send } = useSend(async () => {
    const location = await locate().catch(() => null)
    await onSend({ code: needsCode ? code : null, location })
  }, onClose)
  return (
    <Sheet onClose={onClose} title="You are at the door">
      <Text tone="muted">Your phone checks that you are at the address. When it finds no location, the owner can confirm in their app that you are there.</Text>
      {needsCode && <Input keyboardType="number-pad" label="Code of the owner" maxLength={4} onChangeText={setCode} value={code} />}
      {needsCode && <Text size="caption" tone="muted">Only at your first visit. Call the owner and let them read it to you.</Text>}
      {problem('code', 'all')}
      <Button busy={busy} label="Start the visit" onPress={() => send({}, needsCode && !/^\d{4}$/.test(code) ? { code: 'Enter the 4 digits the owner reads to you.' } : {})} />
    </Sheet>
  )
}

/** Every task that was not ticked needs a reason, and the owner gets a photo. */
export function FinishSheet({ visit, onTasks, onClose, onSend }: SheetProps & { visit: SittingVisit; onTasks: (tasks: { isDone: boolean; reason: string }[]) => Promise<unknown> }) {
  const [reasons, setReasons] = useState(() => visit.tasks.map(({ reason }) => reason))
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(async (body) => {
    await onTasks(visit.tasks.map(({ isDone }, i) => ({ isDone, reason: isDone ? '' : (reasons[i] ?? '') })))
    await onSend(body)
  }, onClose)
  const isOpen = visit.tasks.some(({ isDone }, i) => !isDone && (reasons[i] ?? '').trim().length < 3)
  return (
    <Sheet onClose={onClose} title="End the visit">
      {visit.tasks.map(({ name, isDone }, i) => isDone ? null : (
        <Input key={name} label={`Why not done: ${name}?`} maxLength={300} onChangeText={(value) => setReasons((now) => now.map((one, at) => (at === i ? value : one)))} value={reasons[i] ?? ''} />
      ))}
      {problem('tasks')}
      <Input label="How was the visit?" maxLength={1000} multiline onChangeText={setNote} value={note} />
      {problem('note')}
      <PhotoField cameraOnly label="Photos for the owner, at least one" onChange={setPhotos} photos={photos} />
      {problem('photos', 'all')}
      <Button busy={busy} label="Send it to the owner" onPress={() => send({ note, photos }, {
        ...(isOpen ? { tasks: 'Write why each of these was not done, or go back and tick it.' } : {}),
        ...(note.trim().length >= 3 ? {} : { note: 'Write how the visit was.' }),
        ...(photos.length ? {} : { photos: 'Add a photo.' }),
      })} />
    </Sheet>
  )
}

const claimKinds = [['vet', 'I paid a vet'], ['damage', 'Something broke']] as const
export function ClaimSheet({ limitPaise, onClose, onSend }: SheetProps & { limitPaise: number }) {
  const [kind, setKind] = useState<ClaimKind>('vet')
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const { busy, problem, send } = useSend(onSend, onClose)
  const amountPaise = toPaise(amount)
  return (
    <Sheet onClose={onClose} title="Vet bill or damage">
      <Choices label="What is it?" onPress={setKind} options={claimKinds} value={kind} />
      <Text tone="muted">{kind === 'vet' ? `Up to ${rupees(limitPaise)} in all goes on the bill of the owner at once. For more, the owner is asked. You get back what they pay, without commission.` : 'The owner sees it and answers. Our team then decides if something is given back out of your pay.'}</Text>
      <Input label="What happened?" maxLength={1000} multiline onChangeText={setNote} value={note} />
      {problem('note')}
      <Input keyboardType="decimal-pad" label="Amount (₹)" maxLength={8} onChangeText={setAmount} value={amount} />
      {problem('amountPaise')}
      <PhotoField label={kind === 'vet' ? 'Photo of the receipt' : 'Photo of what broke'} onChange={setPhotos} photos={photos} />
      {problem('photos', 'all')}
      <Button busy={busy} label="Send" onPress={() => send({ amountPaise, kind, note, photos }, {
        ...(note.trim().length >= 3 ? {} : { note: 'Write what happened.' }), ...(amountPaise ? {} : { amountPaise: 'Enter the amount in rupees.' }), ...(photos.length ? {} : { photos: 'Add a photo.' }),
      })} />
    </Sheet>
  )
}

const choicesSchema = z.array(sitterChoiceSchema)
/** Another checked sitter for the visits that are left. They are asked first, then the owner. */
export function ReplaceSheet({ at, sitting, onClose, onSend, onStop }: SheetProps & { at: string; sitting: SittingDto; onStop: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState(sitting.stopped?.reason ?? '')
  const [phone, setPhone] = useState('')
  const [sitterId, setSitterId] = useState('')
  const asked = phone.length === 10 ? phone : ''
  const load = useCallback(() => api(`${at}/find-sitters`, choicesSchema, { body: { phone: asked }, method: 'POST' }), [at, asked])
  const { data, error, isLoading, reload } = useLoad(load)
  const { busy, problem, send } = useSend(onSend, onClose)
  const stop = useSend(() => onStop(reason), onClose)
  const noReason: Record<string, string> = reason.trim().length >= 3 ? {} : { reason: 'Tell the owner why you cannot come.' }
  return (
    <Sheet onClose={onClose} title="You cannot go on">
      <Text tone="muted">Choose another checked sitter for the visits that are left. When they agree, the owner is asked. Until the owner says yes, it is still your sitting.</Text>
      <Input label="Why?" maxLength={300} multiline onChangeText={setReason} value={reason} />
      {problem('reason')}
      {stop.problem('reason', 'all')}
      <Input keyboardType="number-pad" label="Phone of a sitter you know (optional)" maxLength={10} onChangeText={(value) => setPhone(value.replace(/\D/g, ''))} value={phone} />
      {isLoading ? <Loading /> : error && !data ? <Failed error={error} onRetry={() => void reload()} /> : !data?.length ? (
        <Text>{asked ? 'No checked sitter with this number is free for these visits.' : 'No checked sitter near this home is free for these visits.'} Tell the owner and our team below, so that they can help.</Text>
      ) : data.map((one) => (
        <Box alert={one.id === sitterId} key={one.id} onPress={() => setSitterId(one.id)}>
          <Row>
            <Thumb icon={UserRound} image={one.image && photoUrl(one.image)} size={44} />
            <Fill>
              <Strong>{one.name}{one.id === sitterId ? ' (chosen)' : ''}</Strong>
              <Text size="caption" tone="muted">{[one.area || one.city, `${one.distanceKm} km`, one.ratingCount ? `${one.rating} of 5 stars` : 'New here'].join(' · ')}</Text>
            </Fill>
          </Row>
        </Box>
      ))}
      {problem('sitterId', 'all')}
      <Button busy={busy} label="Ask this sitter" onPress={() => send({ reason, sitterId }, { ...noReason, ...(data?.some(({ id }) => id === sitterId) ? {} : { sitterId: 'Choose a sitter first.' }) })} />
      <Link label="I know nobody, tell the owner" onPress={() => stop.send({}, noReason)} />
    </Sheet>
  )
}
