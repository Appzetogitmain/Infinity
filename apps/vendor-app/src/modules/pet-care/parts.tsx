import { useState } from 'react'
import type { ReactNode } from 'react'
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native'
import { uploadedFileSchema } from '@shared/contracts/files'
import type { Address } from '@shared/contracts/addresses'
import { incidentKinds, sizeNames, speciesNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { Camera, ImagePlus, MapPin, PawPrint, Phone, TriangleAlert, X } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { locate } from '../../location'
import { colors } from '../../theme'
import { Box, Button, Choices, Fill, Input, Row, Sheet, Strong, Tag, Text, Thumb, Toggle, useSay } from '../../ui'
import { useBusy } from '../../useLoad'
import { incidentWords, temperWords } from './model'
import { canPickFile, hasCamera, pickFile, sendFile } from './upload'
import { whyOf } from './why'

export const PHOTOS = 'image/jpeg,image/png,image/webp'

/** "Dog · Labrador · Large · 28.5 kg" */
const petWords = ({ species, breed, size, weightGrams }: Pick<PetDto, 'species' | 'breed' | 'size'> & { weightGrams?: number | null }) =>
  [speciesNames[species], breed, sizeNames[size], weightGrams ? `${weightGrams / 1000} kg` : ''].filter(Boolean).join(' · ')

type Card = Pick<PetDto, 'name' | 'species' | 'breed' | 'size' | 'photo'> & Partial<Pick<PetDto, 'weightGrams' | 'temperament' | 'behaviourNote'>>
/** Who the pet is, with what a stranger must know. */
export function PetLine({ pet, right }: { pet: Card; right?: ReactNode }) {
  const isRisky = pet.temperament === 'aggressive' || pet.temperament === 'nervous'
  return (
    <>
      <Row>
        <Thumb icon={PawPrint} image={pet.photo && photoUrl(pet.photo)} size={48} />
        <Fill>
          <Strong>{pet.name}</Strong>
          <Text size="caption" tone="muted">{petWords(pet)}</Text>
        </Fill>
        {right}
      </Row>
      {pet.temperament && (
        <Row>
          <Tag label={temperWords[pet.temperament]} tone={isRisky ? 'warning' : 'neutral'} />
          {pet.behaviourNote ? <Fill><Text size="caption">{pet.behaviourNote}</Text></Fill> : null}
        </Row>
      )}
    </>
  )
}

/** One line of a bill or of details. */
export const Line = ({ name, value, strong = false }: { name: string; value: string; strong?: boolean }) => (
  <Row>
    <Fill>{strong ? <Strong>{name}</Strong> : <Text tone="muted">{name}</Text>}</Fill>
    {strong ? <Strong>{value}</Strong> : <Text>{value}</Text>}
  </Row>
)

/** Something that was done or not. */
export const Check = ({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) => (
  <Row>
    <Fill><Text>{label}</Text></Fill>
    <Toggle label={label} onChange={onChange} value={value} />
  </Row>
)

/** The person to meet: call them, or find the way to them. `isNew`: not answered yet, so the phone number comes later. */
export function Customer({ customer, address, isNew = true }: { customer: { name: string; phone: string }; address: Address | null; isNew?: boolean }) {
  const say = useSay()
  const open = (url: string) => void Linking.openURL(url).catch(() => say('This phone cannot open it.'))
  return (
    <Box>
      <Strong>{customer.name || 'Customer'}</Strong>
      {customer.phone ? <Button icon={Phone} label={`Call ${customer.phone}`} onPress={() => open(`tel:+91${customer.phone}`)} tone="soft" /> : isNew && <Text size="caption" tone="muted">You see the phone number after you accept.</Text>}
      {address && (
        <>
          <Text>{[address.line, address.landmark, `${address.city} ${address.pincode}`].filter(Boolean).join(', ')}</Text>
          <Button
            icon={MapPin}
            label="Show the way"
            onPress={() => open(`https://www.google.com/maps/dir/?api=1&destination=${address.location.latitude},${address.location.longitude}`)}
            tone="soft"
          />
        </>
      )}
    </Box>
  )
}

export const Photos = ({ photos, onRemove }: { photos: readonly string[]; onRemove?: (photo: string) => void }) =>
  photos.length === 0 ? null : (
    <View style={styles.photos}>
      {photos.map((photo) => (
        <View key={photo}>
          <Image accessibilityLabel="Photo" source={{ uri: photoUrl(photo) }} style={styles.photo} />
          {onRemove && (
            <Pressable accessibilityLabel="Remove the photo" accessibilityRole="button" hitSlop={8} onPress={() => onRemove(photo)} style={styles.remove}>
              <X color={colors.white} size={14} />
            </Pressable>
          )}
        </View>
      ))}
    </View>
  )

/** Takes or chooses photos and keeps them on the server. `cameraOnly`: the photo shows how it is now. */
export function PhotoField({ label, photos, onChange, max = 6, cameraOnly = false }: { label: string; photos: readonly string[]; onChange: (photos: string[]) => void; max?: number; cameraOnly?: boolean }) {
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const pick = (camera: boolean) => {
    setError('')
    pickFile(PHOTOS, (file) =>
      void run(async () => {
        try {
          const { path } = await sendFile('/pet-care/partner/photo', uploadedFileSchema, file)
          onChange(max === 1 ? [path] : [...photos, path])
        } catch (e) {
          setError(whyOf(e))
        }
      }), { camera, onError: setError })
  }
  const isFull = max > 1 && photos.length >= max
  return (
    <>
      <Text size="caption" tone="muted">{label}</Text>
      <Photos onRemove={(photo) => onChange(photos.filter((one) => one !== photo))} photos={photos} />
      {!canPickFile && <Text size="caption" tone="danger">This phone cannot add a photo here yet.</Text>}
      {canPickFile && !isFull && hasCamera && <Button busy={busy} icon={Camera} label="Take a photo" onPress={() => pick(true)} tone="soft" />}
      {canPickFile && !isFull && !(hasCamera && cameraOnly) && <Button busy={busy} icon={ImagePlus} label={hasCamera ? 'From the gallery' : 'Choose a photo'} onPress={() => pick(false)} tone="soft" />}
      {error !== '' && <Text size="caption" tone="danger">{error}</Text>}
    </>
  )
}

const incidentOptions = incidentKinds.map((kind) => [kind, incidentWords[kind]] as const)
/** Calls our team about one booking or walk. The place is sent when the phone knows it, but the report never waits for it. */
export function ProblemSheet({ path, orderId, onClose, onSent }: { path: string; orderId: string; onClose: () => void; onSent: () => void }) {
  const say = useSay()
  const [kind, setKind] = useState<(typeof incidentKinds)[number]>()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const send = () =>
    run(async () => {
      if (!kind) return setError('Choose what happened.')
      const place = await Promise.race([locate().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 5_000))])
      try {
        await api(`${path}/incidents`, z.object({ id: z.uuid() }), { body: { kind, location: place, note, orderId }, method: 'POST' })
        say('Our team has your report and will call you.', 'success')
        onSent()
      } catch (e) {
        setError(whyOf(e))
      }
    })
  return (
    <Sheet onClose={onClose} title="Report a problem">
      <Text tone="muted">Make sure that you and the pet are safe first. Our team sees this at once.</Text>
      <Choices label="What happened" onPress={setKind} options={incidentOptions} value={kind} />
      <Input label="What our team should know" maxLength={1000} multiline onChangeText={setNote} value={note} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} icon={TriangleAlert} label="Send to our team" onPress={() => void send()} tone="danger" />
    </Sheet>
  )
}

/** Asks for a reason in words, or for another short text. `onSend` throws when the server refuses. */
export function WordsSheet({ title, about, label, button, danger = false, onClose, onSend }: {
  title: string; about: string; label: string; button: string; danger?: boolean; onClose: () => void; onSend: (words: string) => Promise<unknown>
}) {
  const [words, setWords] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const send = () =>
    run(async () => {
      try {
        await onSend(words.trim())
        onClose()
      } catch (e) {
        setError(whyOf(e))
      }
    })
  return (
    <Sheet onClose={onClose} title={title}>
      <Text tone="muted">{about}</Text>
      <Input label={label} maxLength={300} multiline onChangeText={setWords} value={words} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      <Button busy={busy} disabled={words.trim().length < 3} label={button} onPress={() => void send()} tone={danger ? 'danger' : 'primary'} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  photo: { backgroundColor: colors.surfaceLight, borderRadius: 12, height: 84, width: 84 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  remove: { alignItems: 'center', backgroundColor: colors.deep, borderRadius: 11, height: 22, justifyContent: 'center', position: 'absolute', right: 4, top: 4, width: 22 },
})
