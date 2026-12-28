import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { askReturnSchema, fits, kindOfCategory, productPageSchema, returnReasonNames, returnReasons, safetyReportInputSchema, shopOrderSchema, shopReviewSchema } from '@shared/contracts/pet-care/shop'
import type { AskReturn, ReturnReason, SafetyReportInput, ShopOrderDto, ShopReview } from '@shared/contracts/pet-care/shop'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { PhotoAdd, variantWords } from './ShopParts'
import { problemsOf } from './model'
import { Btn, Check, Field, Option, Pick, Sheet, Stars, Words, box, icons, text } from './parts'
import { whyOf } from './why'

/* What can be done with an order after it arrived. */

type Props = { order: ShopOrderDto; onClose: () => void; onDone: () => Promise<unknown> }
type OrderLine = ShopOrderDto['lines'][number]

function usePost(order: ShopOrderDto, onDone: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** True when it was saved. */
  const post = async (step: 'return' | 'safety' | 'review', body: object) => {
    setBusy(true)
    setError('')
    try {
      await api(`/pet-care/shop/orders/${order.id}/${step}`, shopOrderSchema, { body, method: 'POST' })
      await onDone()
      return true
    } catch (e) {
      setError(whyOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, post, setError }
}
const LinePick = ({ lines, value, onPick }: { lines: OrderLine[]; value: string; onPick: (id: string) => void }) =>
  lines.length > 1 ? <Pick label="Which product?" onPick={onPick} options={lines.map((line) => [line.id, variantWords(line.name, line.variant)] as const)} value={value} /> : lines[0] ? <Words style={text.strong}>{variantWords(lines[0].name, lines[0].variant)}</Words> : null

const reasonOptions = returnReasons.map((one) => [one, returnReasonNames[one]] as const)
const kindOptions = [['exchange', 'Another size'], ['return', 'My money back']] as const
const isFaultOfSeller = (reason: ReturnReason) => reason === 'damaged' || reason === 'wrong_item'

export function ReturnSheet({ order, user, onClose, onDone }: Props & { user: User }) {
  const lines = order.lines.filter(({ id }) => order.returnableLineIds.includes(id))
  const [lineId, setLineId] = useState(lines[0]?.id ?? '')
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState<ReturnReason>()
  const [kind, setKind] = useState<AskReturn['kind']>('return')
  const [offerId, setOfferId] = useState('')
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [isUnused, setUnused] = useState(false)
  const [isLoadingPhoto, setLoadingPhoto] = useState(false)
  const { busy, error, post, setError } = usePost(order, onDone)
  const line = lines.find(({ id }) => id === lineId)
  const isFood = line !== undefined && kindOfCategory(line.category) === 'food'
  const isExchange = reason === 'wrong_size' && !isFood && kind === 'exchange'
  const send = async () => {
    if (!reason) return setError('Choose the reason.')
    if (!isUnused && !isFaultOfSeller(reason)) return setError(isFood ? 'Only a sealed pack can come back.' : 'Only a clean and unused product can come back.')
    if (isFaultOfSeller(reason) && !photos.length) return setError('Add a photo that shows it.')
    const checked = askReturnSchema.safeParse({ isUnused, kind: isExchange ? 'exchange' : 'return', lineId, note, offerId: isExchange ? offerId || null : null, photos, quantity, reason })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? 'Please check the fields above.')
    if (await post('return', checked.data)) onClose()
  }
  if (!line) return <Sheet onClose={onClose} title="Return or exchange"><Words>Nothing in this order can come back any more.</Words></Sheet>
  return (
    <Sheet footer={<Btn busy={busy} disabled={isLoadingPhoto} label={isExchange ? 'Ask for the exchange' : 'Ask for the return'} onPress={() => void send()} />} onClose={onClose} title="Return or exchange">
      <LinePick lines={lines} onPick={(id) => {
        setLineId(id)
        setQuantity(1)
        setOfferId('')
      }} value={lineId} />
      {line.quantity > 1 && <Pick label="How many?" onPick={(count) => {
        setQuantity(Number(count))
        setOfferId('')
      }} options={Array.from({ length: line.quantity }, (_, i) => [String(i + 1), String(i + 1)] as const)} value={String(quantity)} />}
      <Pick label="Why?" onPick={(next) => {
        setReason(next)
        setKind(next === 'wrong_size' ? 'exchange' : 'return')
        setError('')
      }} options={reasonOptions} value={reason} />
      {reason === 'wrong_size' && !isFood && <Pick label="What would you like?" onPick={setKind} options={kindOptions} value={kind} />}
      {isExchange && <OtherSizes line={line} onPick={setOfferId} order={order} quantity={quantity} value={offerId} />}
      <Check label={isFood ? 'The pack is still sealed' : 'It is clean and unused'} on={isUnused} onChange={setUnused} />
      <Field label="What the seller should know (optional)" maxLength={500} multiline onChangeText={setNote} value={note} />
      <PhotoAdd label={reason && isFaultOfSeller(reason) ? 'Add a photo that shows what is wrong.' : 'Photos (optional)'} onBusy={setLoadingPhoto} onChange={setPhotos} photos={photos} user={user} />
      {reason && (
        <View style={box.card}>
          <Words style={text.strong}>Who pays for the delivery</Words>
          <Words>{isFaultOfSeller(reason) ? 'The seller, because it is not your mistake. You also get back what you paid for the delivery.' : `You pay to send it back, and the first delivery is not given back.${isExchange ? ' The seller pays to send you the other size.' : ''}`}</Words>
        </View>
      )}
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

/** The other variants that this seller has. A dearer one cannot be chosen, because nothing more can be paid for an order that has arrived. */
function OtherSizes({ order, line, quantity, value, onPick }: { order: ShopOrderDto; line: OrderLine; quantity: number; value: string; onPick: (offerId: string) => void }) {
  const load = useCallback(() => api(`/pet-care/shop/products/${line.productId}?petId=${order.pet.id}`, productPageSchema), [line.productId, order.pet.id])
  const { data, error, isLoading, reload } = useLoad(load)
  if (error && !isLoading && !data) return <><Words style={text.error}>{error}</Words><Btn label="Try again" onPress={() => void reload()} tone="plain" /></>
  if (!data || isLoading) return <Words>Looking for the other sizes…</Words>
  const others = data.product.variants.flatMap((variant) => {
    const offer = data.offers.find(({ variantId }) => variantId === variant.id)?.offers.find(({ seller }) => seller.id === order.seller.id)
    return variant.id !== line.variantId && offer && offer.available >= quantity && offer.pricePaise <= line.pricePaise ? [{ offer, variant }] : []
  })
  if (!others.length) return <Words>{order.seller.name} has no other size for the same price or less right now. Choose your money back, and order the other size.</Words>
  return (
    <View accessibilityRole="radiogroup">
      <Words>If the other size costs less, you get the difference back.</Words>
      {others.map(({ offer, variant }) => (
        <Option key={offer.id} label={variant.id === data.suggestion?.variantId ? `${variant.name}, fits ${order.pet.name} best` : variant.name} on={offer.id === value} onPress={() => onPick(offer.id)} price={rupees(offer.pricePaise)} role="radio" />
      ))}
    </View>
  )
}

const safetyOptions: readonly (readonly [SafetyReportInput['kind'], string])[] = [['ill', 'My pet got ill'], ['broke', 'It broke'], ['other', 'Something else']]
/** Goes to our team, which looks at the batch and at the other orders with it. */
export function SafetySheet({ order, user, onClose, onDone, onVets }: Props & { user: User; onVets: () => void }) {
  const [lineId, setLineId] = useState(order.lines[0]?.id ?? '')
  const [kind, setKind] = useState<SafetyReportInput['kind']>()
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [isSent, setSent] = useState(false)
  const [isLoadingPhoto, setLoadingPhoto] = useState(false)
  const { busy, error, post, setError } = usePost(order, onDone)
  const send = async () => {
    if (!kind) return setError('Choose what happened.')
    const checked = safetyReportInputSchema.safeParse({ kind, lineId, note, photos })
    if (!checked.success) return setError(Object.values(problemsOf(checked.error.issues))[0] ?? 'Please check the fields above.')
    if (await post('safety', checked.data)) setSent(true)
  }
  if (isSent) {
    return (
      <Sheet footer={kind === 'ill' ? <Btn icon={icons.phone} label="Find a vet now" onPress={onVets} tone="danger" /> : <Btn label="Close" onPress={onClose} />} onClose={onClose} title="Our team has your report">
        <Words>We look at this product, its batch, and the other orders with it.</Words>
        {kind === 'ill'
          ? <Words>Stop giving it to {order.pet.name} and keep the pack. Please call a vet, and tell them what it ate and when. We cannot say what is wrong with your pet.</Words>
          : <Words>Take it away from {order.pet.name}, and look for small parts that came off. Keep all of it for the seller.</Words>}
      </Sheet>
    )
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={isLoadingPhoto} label="Send to our team" onPress={() => void send()} tone="danger" />} onClose={onClose} title="What happened?">
      <LinePick lines={order.lines} onPick={setLineId} value={lineId} />
      <Pick label="Kind of problem" onPick={(next) => {
        setKind(next)
        setError('')
      }} options={safetyOptions} value={kind} />
      {kind === 'ill' && <Words style={text.error}>If it is serious, call a vet first and send this later.</Words>}
      <Field label="What happened, and when" maxLength={1000} multiline onChangeText={setNote} value={note} />
      <PhotoAdd label="Photos of the product and the pack (optional)" onBusy={setLoadingPhoto} onChange={setPhotos} photos={photos} user={user} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

export const fitWords: Record<(typeof fits)[number], string> = { large: 'It was too large', right: 'It fits', small: 'It was too small' }
const fitOptions = fits.map((one) => [one, fitWords[one]] as const)
export function FitReviewSheet({ order, onClose, onDone }: Props) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [fit, setFit] = useState<NonNullable<ShopReview['fit']>>()
  const { busy, error, post } = usePost(order, onDone)
  const hasSize = order.lines.some(({ category }) => category === 'collar' || category === 'bed')
  const send = async () => {
    if (await post('review', shopReviewSchema.parse({ comment, fit: fit ?? null, rating }))) onClose()
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!rating} label="Send" onPress={() => void send()} />} onClose={onClose} title={`How was ${order.seller.name}?`}>
      <Stars onPick={setRating} size={34} value={rating} />
      {hasSize && <Pick label={`How does it fit ${order.pet.name}?`} onPick={setFit} options={fitOptions} value={fit} />}
      <Field label="Tell others about it (optional)" maxLength={500} multiline onChangeText={setComment} value={comment} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}
