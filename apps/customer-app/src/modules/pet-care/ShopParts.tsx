import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { shopSettings, uploadVetNoteSchema, vetNoteSchema } from '@shared/contracts/pet-care/shop'
import type { OfferDto, ProductWarning, ShopOrderDto, ShopOrderState, VetNoteDto } from '@shared/contracts/pet-care/shop'
import type { User } from '../../auth'
import { addDays, maskDate, problemsOf, showDay, toDay, today } from './model'
import { Btn, Field, Photo, Photos, Sheet, TextLink, Words, box, icons, k, text } from './parts'
import { canPickPhoto, choosePhoto, pickPhoto, sendPhoto } from './photo'
import { whyOf } from './why'

/** What will be ordered: from one seller, for one pet. `isRead`: the owner read the allergy warning of this line. */
export type BasketLine = { offerId: string; name: string; quantity: number; isRead: boolean }
export type Basket = { petId: string; seller: { id: string; name: string }; lines: BasketLine[] }

const shopWords: Record<ShopOrderState, { label: string; tone: 'live' | 'done' | 'off' }> = {
  awaiting_payment: { label: 'Please pay', tone: 'live' },
  placed: { label: 'Paid', tone: 'live' },
  packed: { label: 'Packed', tone: 'live' },
  shipped: { label: 'On the way', tone: 'live' },
  delivered: { label: 'Delivered', tone: 'done' },
  return_requested: { label: 'Return asked', tone: 'live' },
  returned: { label: 'Returned', tone: 'done' },
  completed: { label: 'Finished', tone: 'done' },
  rejected: { label: 'Seller could not send it', tone: 'off' },
  cancelled: { label: 'Cancelled', tone: 'off' },
}
/** The server takes a moment after the payment to pass the order on to the seller. */
export const wordsOf = ({ status, paidPaise }: Pick<ShopOrderDto, 'status' | 'paidPaise'>) => shopWords[status === 'awaiting_payment' && paidPaise > 0 ? 'placed' : status]
export const shopSteps = ['Ordered', 'Paid', 'Packed', 'On the way', 'Delivered'] as const
const shopOrder: readonly ShopOrderState[] = ['awaiting_payment', 'placed', 'packed', 'shipped', 'delivered', 'completed']
/** -1: it ended on the way. One more than the last step: everything is done. */
export const shopStep = ({ status, paidPaise, deliveredAt }: Pick<ShopOrderDto, 'status' | 'paidPaise' | 'deliveredAt'>) => {
  // One that never arrived went back to the seller on the way.
  if (status === 'returned' && !deliveredAt) return -1
  if (status === 'awaiting_payment' && paidPaise > 0) return shopOrder.indexOf('placed')
  return shopOrder.indexOf(status === 'return_requested' || status === 'returned' ? 'completed' : status)
}

export const dayWords = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`
export const variantWords = (name: string, variant: string) => [name, variant].filter(Boolean).join(', ')

const { soonDays } = shopSettings.parse({})
/** The date on the pack. It stands out when it ends soon. */
export const Expiry = ({ expiresOn }: Pick<OfferDto, 'expiresOn'>) =>
  expiresOn === null ? null : expiresOn < addDays(today(), soonDays)
    ? <Words style={styles.soon}>Use it soon: good until {showDay(expiresOn)}</Words>
    : <Words>Good until {showDay(expiresOn)}</Words>

const titles: Record<ProductWarning['kind'], string> = {
  allergy: 'Allergy warning', choking: 'Choking warning', prescription: "Needs a vet's note", expires_soon: 'Ends soon', size: 'Check the size',
}
/** The allergy first, because it can hurt this pet. */
export const Warnings = ({ warnings }: { warnings: readonly ProductWarning[] }) => (
  <>
    {[...warnings].sort((a, b) => Number(b.kind === 'allergy') - Number(a.kind === 'allergy')).map((warning) => (
      <View accessibilityRole="alert" key={`${warning.kind}${warning.text}`} style={[styles.warn, (warning.kind === 'allergy' || warning.kind === 'choking') && styles.danger]}>
        <Words style={[text.strong, warning.kind === 'allergy' && { color: k.danger }]}>{titles[warning.kind]}</Words>
        <Words>{warning.text}</Words>
      </View>
    ))}
  </>
)
/** The same in one short line each, for a list. */
export const WarningLines = ({ warnings }: { warnings: readonly ProductWarning[] }) => (
  <>{warnings.map((warning) => <Words key={`${warning.kind}${warning.text}`} style={warning.kind === 'allergy' || warning.kind === 'choking' ? text.error : styles.soon}>{warning.text}</Words>)}</>
)

/** Up to six photos, kept on the server at once. */
export function PhotoAdd({ label, photos, user, onChange, onBusy }: { label: string; photos: readonly string[]; user: User; onChange: (photos: string[]) => void; onBusy: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const add = async (camera: boolean) => {
    setBusy(true)
    onBusy(true)
    setError('')
    try {
      const photo = await pickPhoto(camera, user)
      if (photo && !photos.includes(photo)) onChange([...photos, photo])
    } catch (e) {
      setError(whyOf(e))
    }
    setBusy(false)
    onBusy(false)
  }
  if (!canPickPhoto) return null
  return (
    <>
      <Words>{label}</Words>
      <Photos photos={photos} />
      {photos.length > 0 && !busy && <TextLink label="Remove the last photo" onPress={() => onChange(photos.slice(0, -1))} tint={k.danger} />}
      {photos.length < 6 && <CameraOrGallery busy={busy} onPick={(camera) => void add(camera)} />}
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </>
  )
}

const CameraOrGallery = ({ busy, onPick }: { busy: boolean; onPick: (camera: boolean) => void }) => (
  <View style={box.row}>
    <View style={box.fill}><Btn busy={busy} icon={icons.camera} label="Camera" onPress={() => onPick(true)} tone="plain" /></View>
    <View style={box.fill}><Btn busy={busy} icon={icons.gallery} label="Gallery" onPress={() => onPick(false)} tone="plain" /></View>
  </View>
)

/** A prescription diet is sold only with a note of the vet. This shows the one that is valid, or asks for it. */
export function NoteCard({ note, pet, user, onSaved }: { note: VetNoteDto | null; pet: { id: string; name: string }; user: User; onSaved: () => Promise<unknown> }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <View style={[box.card, !note && { borderColor: k.accent }]}>
      <Words style={text.strong}>{note ? "The vet's note is here" : "This food needs a vet's note"}</Words>
      <Words>{note ? `From ${note.vetName}, valid until ${showDay(note.validUntil)}.` : `It is a special diet. Send a photo of the note that the vet wrote for ${pet.name}. Only the seller and our team see it.`}</Words>
      {note ? <TextLink label="Send a newer note" onPress={() => setOpen(true)} /> : <Btn icon={icons.camera} label="Add the note" onPress={() => setOpen(true)} />}
      {isOpen && <NoteSheet onClose={() => setOpen(false)} onSaved={onSaved} pet={pet} user={user} />}
    </View>
  )
}

function NoteSheet({ pet, user, onClose, onSaved }: { pet: { id: string; name: string }; user: User; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [uri, setUri] = useState('')
  const [vetName, setVetName] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const choose = async (camera: boolean) => {
    setErrors((now) => ({ ...now, all: '', file: '' }))
    try {
      const picked = await choosePhoto(camera)
      if (picked) setUri(picked)
    } catch (e) {
      setErrors((now) => ({ ...now, file: whyOf(e) }))
    }
  }
  const save = async () => {
    const day = toDay(validUntil)
    const checked = uploadVetNoteSchema.safeParse({ petId: pet.id, validUntil: day, vetName })
    const wrong = {
      ...(checked.success ? {} : problemsOf(checked.error.issues)),
      ...(!day ? { validUntil: 'Write the day as day/month/year.' } : day < today() ? { validUntil: 'This note is not valid any more. Ask the vet for a new one.' } : {}),
      ...(uri ? {} : { file: 'Add a photo of the note.' }),
    }
    if (!checked.success || Object.keys(wrong).length) return setErrors(wrong)
    setBusy(true)
    setErrors({})
    try {
      await sendPhoto('/pet-care/shop/vet-notes', vetNoteSchema, uri, user, checked.data)
      await onSaved()
      onClose()
    } catch (e) {
      setErrors({ all: whyOf(e) })
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!canPickPhoto} label="Send the note" onPress={() => void save()} />} onClose={onClose} title={`Vet's note for ${pet.name}`}>
      {canPickPhoto ? <Words>The whole paper must be sharp, with the name of the food, the signature and the date.</Words> : <Words>Only the Android app can send a photo so far.</Words>}
      {uri !== '' && <Photo icon={icons.receipt} style={styles.note} uri={uri} />}
      {canPickPhoto && <CameraOrGallery busy={busy} onPick={(camera) => void choose(camera)} />}
      {errors.file ? <Words style={text.error}>{errors.file}</Words> : null}
      <Field error={errors.vetName ?? ''} label="Name of the vet or clinic" maxLength={120} onChangeText={(next) => {
        setVetName(next)
        setErrors((now) => ({ ...now, vetName: '' }))
      }} value={vetName} />
      <Field error={errors.validUntil ?? ''} keyboardType="number-pad" label="Valid until" maxLength={10} onChangeText={(next) => {
        setValidUntil(maskDate(next))
        setErrors((now) => ({ ...now, validUntil: '' }))
      }} placeholder="DD/MM/YYYY" value={validUntil} />
      {errors.all ? <Words style={text.error}>{errors.all}</Words> : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  danger: { backgroundColor: k.dangerTint },
  note: { borderRadius: 18, height: 200, width: '100%' },
  soon: { color: k.amber, fontWeight: '600' },
  warn: { backgroundColor: k.tint, borderRadius: 18, gap: 4, padding: 14 },
})
