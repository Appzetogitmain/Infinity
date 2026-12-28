import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { sizeNames, speciesNames } from '@shared/contracts/pet-care'
import { reportListingSchema, reportReasons } from '@shared/contracts/pet-care/adoption'
import type { AdoptionAnimal, ApplicationState, ReportReason, YesNo } from '@shared/contracts/pet-care/adoption'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { ageOf } from './model'
import { Btn, Field, Photo, Pick, Press, Sheet, TextLink, Words, icons, k, text } from './parts'
import { canPickPhoto, pickPhoto } from './photo'
import { whyOf } from './why'

/* The words and small pieces that the pages of an adoption have in common. */

type Tone = 'live' | 'done' | 'off'
export const applicationWords: Record<ApplicationState, { label: string; tone: Tone }> = {
  submitted: { label: 'Waiting for the shelter', tone: 'live' }, screening: { label: 'The shelter checks it', tone: 'live' }, meeting: { label: 'Meeting planned', tone: 'live' },
  approved: { label: 'Approved', tone: 'live' }, adopted: { label: 'Adopted', tone: 'done' }, rejected: { label: 'Not possible', tone: 'off' }, withdrawn: { label: 'Withdrawn', tone: 'off' },
}
export const applicationSteps = ['Sent', 'The shelter checks it', 'You meet', 'Agreement', 'Home'] as const
const order: readonly ApplicationState[] = ['submitted', 'screening', 'meeting', 'approved', 'adopted']
/** -1: it ended on the way. */
export const applicationStep = (status: ApplicationState) => order.indexOf(status)

export const honestWords: Record<YesNo, string> = { yes: 'Yes', no: 'No', unknown: 'Not known' }
export const temperNames: Record<AdoptionAnimal['temperament'], string> = { friendly: 'Friendly', calm: 'Calm', playful: 'Playful', nervous: 'Nervous', aggressive: 'Aggressive' }
export const reportWords: Record<ReportReason, string> = { money: 'They ask for money', wrong_animal: 'The animal is not as described', bad_treatment: 'The animal is treated badly', other: 'Something else' }

type Who = Pick<AdoptionAnimal, 'species' | 'breed' | 'sex' | 'birthMonth' | 'size'>
/** "Dog, Indie · Male · about 2 years · Medium" */
export const animalLine = ({ species, breed, sex, birthMonth, size }: Who) =>
  [breed ? `${speciesNames[species]}, ${breed}` : speciesNames[species], sex === 'unknown' ? '' : sex === 'male' ? 'Male' : 'Female', `about ${ageOf(`${birthMonth}-01`)}`, sizeNames[size]].filter(Boolean).join(' · ')

/** Takes or chooses photos and keeps them on the server. */
export function AddPhotos({ label, photos, max, user, error, onChange, onBusy }: {
  label: string; photos: readonly string[]; max: number; user: User; error?: string | undefined; onChange: (photos: string[]) => void; onBusy: (busy: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const pick = async (camera: boolean) => {
    setBusy(true)
    onBusy(true)
    setProblem('')
    try {
      const path = await pickPhoto(camera, user)
      if (path && photos.includes(path)) setProblem('This photo is there already.')
      else if (path) onChange([...photos, path])
    } catch (e) {
      setProblem(whyOf(e))
    }
    setBusy(false)
    onBusy(false)
  }
  const wrong = problem || error
  return (
    <View style={styles.photos}>
      <Words style={text.strong}>{label}</Words>
      {photos.length > 0 && (
        <ScrollView contentContainerStyle={styles.rail} horizontal showsHorizontalScrollIndicator={false}>
          {photos.map((photo, i) => (
            <Press accessibilityLabel={`Remove photo ${i + 1}`} key={photo} onPress={() => onChange(photos.filter((one) => one !== photo))} style={styles.one}>
              <Photo icon={icons.paw} style={styles.photo} uri={photo} />
              <Words style={styles.remove}>Remove</Words>
            </Press>
          ))}
        </ScrollView>
      )}
      {!canPickPhoto ? <Words>This phone cannot add a photo here yet.</Words> : busy ? <Words>Adding the photo…</Words> : photos.length < max && (
        <View style={styles.links}>
          <TextLink label="Take a photo" onPress={() => void pick(true)} />
          <TextLink label="Choose from the gallery" onPress={() => void pick(false)} />
        </View>
      )}
      {wrong ? <Words style={text.error}>{wrong}</Words> : null}
    </View>
  )
}

const reasons = reportReasons.map((one) => [one, reportWords[one]] as const)
export function ReportSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason>()
  const [note, setNote] = useState('')
  const [state, setState] = useState<'busy' | 'sent'>()
  const [error, setError] = useState('')
  const send = async () => {
    const checked = reportListingSchema.safeParse({ note, reason })
    if (!checked.success) return setError(checked.error.issues[0]!.message)
    setState('busy')
    setError('')
    try {
      await api(`/pet-care/adoption/animals/${id}/report`, z.null(), { body: checked.data, method: 'POST' })
      setState('sent')
    } catch (e) {
      setError(whyOf(e))
      setState(undefined)
    }
  }
  if (state === 'sent') return <Sheet footer={<Btn label="Close" onPress={onClose} />} onClose={onClose} title="Thank you"><Words>Our team looks at it. The shelter does not learn who reported it.</Words></Sheet>
  return (
    <Sheet footer={<Btn busy={state === 'busy'} disabled={!reason} label="Send to our team" onPress={() => void send()} tone="danger" />} onClose={onClose} title="What is wrong?">
      <Pick label="Reason" onPick={setReason} options={reasons} value={reason} />
      <Field label={reason === 'other' ? 'What happened' : 'What happened (optional)'} maxLength={500} multiline onChangeText={setNote} value={note} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  one: { alignItems: 'center', gap: 4 },
  photo: { borderRadius: 14, height: 84, width: 84 },
  photos: { gap: 10 },
  rail: { gap: 10 },
  remove: { color: k.danger, fontSize: 12, fontWeight: '600' },
})
