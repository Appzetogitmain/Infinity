import { useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { accessNames, accessMethods, claimInputSchema, sittingSchema } from '@shared/contracts/pet-care/sitting'
import type { AccessMethod, SittingClaim, SittingDto, SittingKind, SittingState, SittingVisit } from '@shared/contracts/pet-care/sitting'
import { api } from '../../api'
import type { User } from '../../auth'
import { problemsOf, showClock, showTime, stayWords, toPaise } from './model'
import { Btn, Field, Photos, Pick, Sheet, TextLink, Words, k, text } from './parts'
import { canPickPhoto, pickPhoto } from './photo'
import { whyOf } from './why'

/* Words and small pieces of the sitting pages. */

export const kindWords: Record<SittingKind, string> = { visit: 'Short visits', day: 'Whole days', overnight: 'Nights' }
const units: Record<SittingKind, string> = { visit: 'visit', day: 'day', overnight: 'night' }
/** "3 visits", "1 night" */
export const countWords = (count: number, kind: SittingKind) => `${count} ${units[kind]}${count === 1 ? '' : 's'}`
export const oneOf = (kind: SittingKind) => `one ${units[kind]}`

type Look = { label: string; tone: 'live' | 'done' | 'off' }
export const sittingWords: Record<SittingState, Look> = { ...stayWords, checked_in: { label: 'Sitter is there', tone: 'live' }, ready_for_pickup: { label: 'Please check', tone: 'live' } }
export const sittingSteps = ['Asked', 'Accepted', 'Paid', 'In care', 'You check', 'Finished'] as const
export const visitWords: Record<SittingVisit['state'], Look> = {
  planned: { label: 'Planned', tone: 'live' }, going_on: { label: 'There now', tone: 'live' }, done: { label: 'Done', tone: 'done' }, missed: { label: 'Did not happen', tone: 'off' },
  kept: { label: 'Cancelled late', tone: 'off' }, off: { label: 'Cancelled', tone: 'off' },
}
export const claimWords: Record<SittingClaim['status'], string> = {
  open: 'Waits for an answer', agreed: 'Agreed', refused: 'Not agreed', paid: 'Paid', settled: 'Settled by our team', closed: 'Closed by our team',
}
/** "Mon 4 Jan, 9:00 am to 10:00 am" */
export const visitTime = ({ from, to }: Pick<SittingVisit, 'from' | 'to'>) => {
  const [first, last] = [showTime(from), showTime(to)]
  return `${first} to ${first.split(',')[0] === last.split(',')[0] ? showClock(to) : last}`
}
export const namesOf = ({ pets }: Pick<SittingDto, 'pets'>) => pets.map(({ name }) => name).join(' and ')

export const accessOptions = accessMethods.map((one) => [one, accessNames[one]] as const)
export const secretLabel: Record<AccessMethod, string> = { door_code: 'Door code', key: 'About the key (optional)', someone_home: 'Who opens the door? (optional)' }
export const SECRET_NOTE = 'It is kept locked. Only your sitter can open it, shortly before a visit until its end, and you see each time they did.'

/** The way into the home. */
export function AccessFields({ method, secret, error, onMethod, onSecret }: { method: AccessMethod; secret: string; error: string; onMethod: (method: AccessMethod) => void; onSecret: (secret: string) => void }) {
  return (
    <>
      <Pick label="How does the sitter get in?" onPick={onMethod} options={accessOptions} value={method} />
      <Field autoCapitalize="none" autoCorrect={false} error={error} label={secretLabel[method]} maxLength={300} onChangeText={onSecret} value={secret} />
      <Words style={text.small}>{SECRET_NOTE}{method === 'key' ? ' Give the key by hand. Both of you confirm when it was given and when it is back.' : ''}</Words>
    </>
  )
}

/** A sheet that sends something and shows why it was refused. */
export function SendSheet({ title, label, ready = true, tone = 'accent', onSend, onClose, children }: {
  title: string; label: string; ready?: boolean; tone?: 'accent' | 'danger'; onSend: () => Promise<unknown>; onClose: () => void; children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async () => {
    setBusy(true)
    setError('')
    try {
      await onSend()
      onClose()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!ready} label={label} onPress={() => void send()} tone={tone} />} onClose={onClose} title={title}>
      {children}
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

export function AccessSheet({ path, method: now, onClose, onDone }: { path: string; method: AccessMethod; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [method, setMethod] = useState(now)
  const [secret, setSecret] = useState('')
  return (
    <SendSheet label="Save" onClose={onClose} onSend={() => api(`${path}/access`, sittingSchema, { body: { method, secret }, method: 'PUT' }).then(onDone)} ready={method !== 'door_code' || secret.trim() !== ''} title="Change the way in">
      <AccessFields error="" method={method} onMethod={setMethod} onSecret={setSecret} secret={secret} />
    </SendSheet>
  )
}

const MAX_PHOTOS = 6
/** Something broke. Our team settles it with the sitter. */
export function ClaimSheet({ path, user, sitters, onClose, onDone }: { path: string; user: User; sitters: readonly { id: string; name: string }[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [sitterId, setSitterId] = useState(sitters.at(-1)?.id)
  const [photos, setPhotos] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const add = async (camera: boolean) => {
    setAdding(true)
    setErrors({})
    try {
      const picked = await pickPhoto(camera, user)
      if (picked) setPhotos((now) => [...now, picked])
    } catch (e) {
      setErrors({ photos: whyOf(e) })
    }
    setAdding(false)
  }
  const send = async () => {
    const checked = claimInputSchema.safeParse({ amountPaise: toPaise(amount) ?? 0, kind: 'damage', note, photos, sitterId: sitterId ?? null })
    if (!checked.success) {
      setErrors(problemsOf(checked.error.issues))
      throw new Error('Please correct the fields above.')
    }
    setErrors({})
    await api(`${path}/claims`, sittingSchema, { body: checked.data, method: 'POST' })
    await onDone()
  }
  return (
    <SendSheet label="Send" onClose={onClose} onSend={send} ready={!adding && canPickPhoto} title="Something broke or is missing">
      {sitters.length > 1 && <Pick label="Which sitter?" onPick={setSitterId} options={sitters.map(({ id, name }) => [id, name] as const)} value={sitterId} />}
      <Field error={errors.note ?? ''} label="What happened?" maxLength={1000} multiline onChangeText={setNote} value={note} />
      <Field error={errors.amountPaise ?? ''} keyboardType="number-pad" label="What does it cost? (₹)" maxLength={6} onChangeText={setAmount} value={amount} />
      <Photos photos={photos} />
      {adding && <Words>Adding the photo…</Words>}
      {canPickPhoto && !adding && photos.length < MAX_PHOTOS && (
        <View style={styles.links}>
          <TextLink label="Take a photo" onPress={() => void add(true)} />
          <TextLink label="Choose from the gallery" onPress={() => void add(false)} />
          {photos.length > 0 && <TextLink label="Remove the last one" onPress={() => setPhotos((now) => now.slice(0, -1))} tint={k.danger} />}
        </View>
      )}
      {!canPickPhoto && <Words>This phone cannot add photos here. Please use "Report a problem", and our team calls you.</Words>}
      {errors.photos ? <Words style={text.error}>{errors.photos}</Words> : null}
      <Words style={text.small}>The sitter answers, and our team decides. Money goes back to your wallet.</Words>
    </SendSheet>
  )
}

const styles = StyleSheet.create({ links: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 } })
