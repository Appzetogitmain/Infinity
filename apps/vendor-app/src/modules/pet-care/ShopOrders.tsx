import { useCallback, useState } from 'react'
import { Image, StyleSheet } from 'react-native'
import { errorSchema } from '@shared/contracts/http'
import { answerReturnSchema, kindOfCategory, returnReasonNames, shipOrderSchema, shopOrderSchema } from '@shared/contracts/pet-care/shop'
import type { AnswerReturn, ShopOrderDto, ShopOrderState } from '@shared/contracts/pet-care/shop'
import { speciesNames } from '@shared/contracts/pet-care'
import { FileHeart, Package, PackageCheck, ShoppingBag, Truck } from 'lucide-react-native'
import { api, photoUrl } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, Thumb, useNow, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { useSend } from './Bookings'
import type { SheetProps } from './Bookings'
import { rupees, showDay, showTime, timeLeft, today } from './model'
import { Check, Customer, Line, Photos, WordsSheet } from './parts'
import { apiBase, savedToken } from './upload'
import { whyOf } from './why'

const stateWords: Record<ShopOrderState, string> = {
  awaiting_payment: 'Waits for the payment', placed: 'New', packed: 'To ship', shipped: 'On the way', delivered: 'Delivered', return_requested: 'Return',
  returned: 'Returned', completed: 'Finished', rejected: 'Rejected', cancelled: 'Cancelled',
}
const toneOf = (status: ShopOrderState) =>
  status === 'placed' || status === 'return_requested' ? 'warning' : status === 'delivered' || status === 'completed' ? 'success' : status === 'packed' || status === 'shipped' ? 'info' : status === 'rejected' || status === 'cancelled' ? 'danger' : 'neutral'

const filters = [['new', 'New'], ['ship', 'To ship'], ['way', 'On the way'], ['returns', 'Returns'], ['done', 'Done']] as const
export type OrderFilter = (typeof filters)[number][0]
/** An unpaid order is in no list: there is nothing to do until it is paid. */
const listOf: Record<ShopOrderState, OrderFilter | undefined> = {
  awaiting_payment: undefined, placed: 'new', packed: 'ship', shipped: 'way', return_requested: 'returns', delivered: 'done', returned: 'done', completed: 'done', rejected: 'done', cancelled: 'done',
}
const emptyWords: Record<OrderFilter, string> = {
  done: 'Delivered and ended orders show here.', new: 'No new orders. Paid orders show here at once.', returns: 'Nobody wants to send something back.', ship: 'Nothing waits for the carrier.', way: 'Nothing is on the way.',
}
const countOf = ({ lines }: ShopOrderDto) => lines.reduce((sum, { quantity }) => sum + quantity, 0)

export function ShopOrders({ orders, error, filter, onFilter, onOpen, onRetry }: { orders: ShopOrderDto[] | undefined; error: string | undefined; filter: OrderFilter; onFilter: (filter: OrderFilter) => void; onOpen: (id: string) => void; onRetry: () => void }) {
  const now = useNow()
  if (!orders) return error ? <Failed error={error} onRetry={onRetry} /> : <Loading />
  const inList = (id: OrderFilter) => orders.filter(({ status }) => listOf[status] === id)
  const shown = inList(filter)
  // The one that has waited longest is packed first.
  if (filter === 'new' || filter === 'ship') shown.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <>
      <Choices inBar label="Show" onPress={onFilter} options={filters.map(([id, name]) => [id, id !== 'done' && inList(id).length ? `${name} (${inList(id).length})` : name] as const)} value={filter} />
      {error ? <Text tone="danger">{error}</Text> : null}
      {shown.length === 0 && <Empty icon={ShoppingBag}>{emptyWords[filter]}</Empty>}
      {shown.map((order) => (
        <Box alert={order.status === 'placed' || order.return?.status === 'requested'} key={order.id} onPress={() => onOpen(order.id)}>
          <Row>
            <Fill><Strong>{order.customer.name || 'Customer'}</Strong></Fill>
            <Tag label={stateWords[order.status]} tone={toneOf(order.status)} />
          </Row>
          <Text>{order.lines.map((line) => `${line.quantity} × ${[line.name, line.variant].filter(Boolean).join(', ')}`).join('\n')}</Text>
          <Text size="caption" tone="muted">{showTime(order.createdAt)} · {rupees(order.totalPaise)}{order.vetNote ? " · with a vet's note" : ''}</Text>
          {order.status === 'placed' && order.packBy && <Text size="caption" tone="danger">Pack it: {timeLeft(order.packBy, now)}</Text>}
          {order.return?.status === 'requested' && <Text size="caption" tone="danger">Your answer is needed</Text>}
        </Box>
      ))}
    </>
  )
}

type Open = 'cameBack' | 'pack' | 'reject' | 'ship' | 'cancel' | 'note' | 'refuse' | 'received'

/** One order, with only the steps that can be taken now. */
export function ShopOrderPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/shop/orders/${id}`
  const load = useCallback(() => api(at, shopOrderSchema), [at])
  const { data: order, error, reload } = useLoad(load, 15_000)
  const [open, setOpen] = useState<Open>()
  const [busy, run] = useBusy()
  const say = useSay()
  const now = useNow()
  const close = useCallback(() => setOpen(undefined), [])
  const act = async (step: string, body: object = {}) => {
    await api(`${at}/${step}`, shopOrderSchema, { body, method: 'POST' })
    await Promise.all([reload(), onChanged()])
  }
  const tap = (step: string, body: object = {}) => void run(() => act(step, body).catch((e: unknown) => say(whyOf(e))))
  const answer = (body: Partial<AnswerReturn>) => act('answer-return', answerReturnSchema.parse(body))

  if (!order) return <Page onBack={onBack} title="Order">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status, vetNote, return: back } = order
  const isPacking = status === 'placed'
  const isStopped = (isPacking || status === 'packed') && order.lines.some((line) => line.isStopped)
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open === 'pack' ? <PackSheet at={at} onClose={close} onSend={(body) => act('pack', body)} order={order} />
        : open === 'reject' ? <WordsSheet about="The customer reads this and gets all the money back." button="Reject the order" danger label="Why can you not send it?" onClose={close} onSend={(reason) => act('reject', { reason })} title="Reject this order?" />
        : open === 'cancel' ? <WordsSheet about="The customer reads this and gets all the money back." button="Cancel the order" danger label="Why?" onClose={close} onSend={(reason) => act('cancel', { reason })} title="Cancel this order?" />
        : open === 'cameBack' ? <WordsSheet about="Only when the parcel is with you again. The customer reads this and gets all the money back. The products go back into your stock, except food." button="It is back with me" danger label="Why was it not delivered?" onClose={close} onSend={(reason) => act('came-back', { reason })} title="It came back undelivered?" />
        : open === 'ship' ? <ShipSheet onClose={close} onSend={(body) => act('ship', body)} />
        : open === 'note' ? <Sheet onClose={close} title="Vet's note"><VetNote at={at} /></Sheet>
        : open === 'refuse' ? <WordsSheet about="The customer reads this and gets no money back." button="Refuse" danger label="Why do you not take it back?" onClose={close} onSend={(words) => answer({ action: 'reject', answer: words })} title="Refuse the return?" />
        : open === 'received' && back ? <ReceivedSheet back={back} onClose={close} onSend={(body) => answer({ ...body, action: 'received' })} />
        : undefined
      }
      title={`Order of ${order.customer.name || 'a customer'}`}
    >
      <Box alert={isPacking || back?.status === 'requested'}>
        <Row>
          <Fill><Strong>{showTime(order.createdAt)}</Strong></Fill>
          <Tag label={stateWords[status]} tone={toneOf(status)} />
        </Row>
        {order.cancelReason ? <Text tone="muted">{order.cancelReason}</Text> : null}
        {status === 'awaiting_payment' && <Text>The customer is paying. Do not pack it yet.</Text>}
        {isPacking && order.packBy && <Text tone="danger">{timeLeft(order.packBy, now)} to pack it. After that the customer gets the money back.</Text>}
        {isStopped && <Text tone="danger">Our team stopped a batch of this order. Do not send it. {isPacking ? 'Reject' : 'Cancel'} the order, so that the customer gets the money back.</Text>}
        {isPacking && !isStopped && <Button icon={Package} label="Pack it" onPress={() => setOpen('pack')} />}
        {isPacking && <Button label="I cannot send it" onPress={() => setOpen('reject')} tone="danger" />}
        {status === 'packed' && !isStopped && <Button icon={Truck} label="Give it to the carrier" onPress={() => setOpen('ship')} />}
        {order.carrier ? <Line name="Carrier" value={order.carrier} /> : null}
        {order.trackingNumber ? <Line name="Tracking number" value={order.trackingNumber} /> : null}
        {order.shippedAt && <Line name="Sent" value={showTime(order.shippedAt)} />}
        {order.deliveredAt && <Line name="Delivered" value={showTime(order.deliveredAt)} />}
        {status === 'shipped' && <Button busy={busy} icon={PackageCheck} label="It was delivered" onPress={() => tap('delivered')} />}
        {status === 'shipped' && <Button label="It came back undelivered" onPress={() => setOpen('cameBack')} tone="soft" />}
      </Box>

      {back && (
        <Box alert={back.status === 'requested'}>
          <Row>
            <Fill><Strong>{back.kind === 'exchange' ? 'Wants an exchange' : 'Wants to send it back'}</Strong></Fill>
            <Tag label={{ approved: 'You agreed', received: 'It is back', rejected: 'Refused', requested: 'Answer it', timed_out: 'You did not answer in time' }[back.status]} tone={back.status === 'requested' ? 'warning' : back.status === 'rejected' || back.status === 'timed_out' ? 'danger' : 'success'} />
          </Row>
          <Text>{back.quantity} × {nameOf(order, back.lineId)}</Text>
          {back.wanted ? <Text>Wants instead: {back.wanted}</Text> : null}
          <Text>{returnReasonNames[back.reason]}</Text>
          {back.note ? <Text tone="muted">{back.note}</Text> : null}
          <Photos photos={back.photos} />
          {back.answer ? <Text tone="muted">{back.status === 'timed_out' ? 'You did not say in time whether it came back, so the customer got the money.' : `You wrote: ${back.answer}`}</Text> : null}
          {back.carrier ? <Line name="Sent with" value={back.carrier} /> : null}
          {back.trackingNumber ? <Line name="Tracking number" value={back.trackingNumber} /> : null}
          {back.refundPaise > 0 && <Line name={back.status === 'received' || back.status === 'timed_out' ? 'Given back' : 'The customer gets back'} strong value={rupees(back.refundPaise)} />}
          {status === 'return_requested' && back.status === 'requested' && (
            <>
              <Button busy={busy} label={back.kind === 'exchange' ? 'Agree to the exchange' : 'Agree to the return'} onPress={() => void run(() => answer({ action: 'approve' }).catch((e: unknown) => say(whyOf(e))))} />
              <Button label="Refuse" onPress={() => setOpen('refuse')} tone="danger" />
            </>
          )}
          {status === 'return_requested' && back.status === 'approved' && (
            <>
              <Text>Wait until it is with you, and look at it.</Text>
              <Button icon={PackageCheck} label="It is back with me" onPress={() => setOpen('received')} />
              <Link danger label="It did not come back, or it was used" onPress={() => setOpen('refuse')} />
            </>
          )}
        </Box>
      )}

      <Heading>What to pack</Heading>
      <Lines order={order} />
      {vetNote && (
        <Box>
          <Strong>Vet's note</Strong>
          <Text>From {vetNote.vetName}, valid until {showDay(vetNote.validUntil)}</Text>
          {vetNote.validUntil < today() && <Text tone="danger">This note is not valid any more.</Text>}
          <Button icon={FileHeart} label="Look at the note" onPress={() => setOpen('note')} tone="soft" />
        </Box>
      )}
      <Text size="caption" tone="muted">For {order.pet.name}, {speciesNames[order.pet.species].toLowerCase()}</Text>
      {order.customer.phone ? <Customer address={order.address} customer={order.customer} /> : (
        <Box>
          <Strong>{order.customer.name || 'Customer'}</Strong>
          <Text>{order.address.city} {order.address.pincode}</Text>
          {isPacking && <Text size="caption" tone="muted">You see the phone number and the whole address once it is packed.</Text>}
        </Box>
      )}
      <Heading>Bill</Heading>
      <Box>
        <Line name="Products" value={rupees(order.itemsPaise)} />
        <Line name="Delivery" value={order.deliveryPaise ? rupees(order.deliveryPaise) : 'Free'} />
        <Line name="Total" strong value={rupees(order.totalPaise)} />
        {order.paidPaise > 0 && <Line name="Paid online" value={rupees(order.paidPaise)} />}
        {order.refundPaise > 0 && <Line name="Given back" value={rupees(order.refundPaise)} />}
      </Box>
      {order.review && <Box><Strong>{order.review.rating} of 5 stars</Strong>{order.review.fit && <Text>{{ large: 'Too large', right: 'It fits', small: 'Too small' }[order.review.fit]}</Text>}{order.review.comment ? <Text>{order.review.comment}</Text> : null}</Box>}
      {status === 'packed' && <Link danger label="Cancel this order" onPress={() => setOpen('cancel')} />}
    </Page>
  )
}

const nameOf = ({ lines }: ShopOrderDto, lineId: string) => {
  const line = lines.find(({ id }) => id === lineId)
  return line ? [line.name, line.variant].filter(Boolean).join(', ') : 'Product'
}

/** What to take from the shelf, from which batch. */
const Lines = ({ order }: { order: ShopOrderDto }) => (
  <Box>
    {order.lines.map((line) => (
      <Row key={line.id}>
        <Thumb icon={ShoppingBag} image={line.image && photoUrl(line.image)} size={48} />
        <Fill>
          <Strong>{line.quantity} × {line.name}</Strong>
          {line.variant ? <Text>{line.variant}</Text> : null}
          {line.batches.map((batch) => <Text key={batch.code} size="caption" tone="muted">Batch {batch.code}: take {batch.quantity}{batch.expiresOn ? `, good until ${showDay(batch.expiresOn)}` : ''}</Text>)}
          {line.isStopped && <Text size="caption" tone="danger">Our team stopped this batch. Do not send it.</Text>}
        </Fill>
      </Row>
    ))}
    <Text size="caption" tone="muted">{countOf(order)} {countOf(order) === 1 ? 'piece' : 'pieces'} in all</Text>
  </Box>
)

function PackSheet({ order, at, onClose, onSend }: SheetProps & { order: ShopOrderDto; at: string }) {
  const [isChecked, setChecked] = useState(false)
  const [isVetNoteChecked, setNoteChecked] = useState(false)
  const { busy, problem, send } = useSend(onSend, onClose)
  const hasFood = order.lines.some(({ category }) => kindOfCategory(category) === 'food')
  return (
    <Sheet onClose={onClose} title="Pack the order">
      <Lines order={order} />
      <Check label={hasFood ? 'I checked the product, the size and the date on the pack' : 'I checked the product, the size and the colour'} onChange={setChecked} value={isChecked} />
      {problem('isChecked')}
      {order.vetNote && (
        <>
          <VetNote at={at} />
          <Check label={`I checked the vet's note for ${order.pet.name}`} onChange={setNoteChecked} value={isVetNoteChecked} />
          {problem('isVetNoteChecked')}
        </>
      )}
      <Text size="caption" tone="muted">Something is missing? Never send another size or colour. Close this and reject the order.</Text>
      {problem('all')}
      <Button busy={busy} label="It is packed" onPress={() => send({ isChecked, isVetNoteChecked }, {
        ...(isChecked ? {} : { isChecked: 'Check what is in the parcel first.' }),
        ...(order.vetNote && !isVetNoteChecked ? { isVetNoteChecked: "Look at the vet's note first." } : {}),
      })} />
    </Sheet>
  )
}

function CarrierFields({ carrier, tracking, onCarrier, onTracking }: { carrier: string; tracking: string; onCarrier: (value: string) => void; onTracking: (value: string) => void }) {
  return (
    <>
      <Input label="Who brings it" maxLength={60} onChangeText={onCarrier} placeholder="Name of the carrier, or your own rider" value={carrier} />
      <Input autoCapitalize="characters" autoCorrect={false} label="Tracking number (if there is one)" maxLength={60} onChangeText={onTracking} value={tracking} />
    </>
  )
}
const wrongCarrier = (carrier: string): Record<string, string> => (carrier.trim().length < 2 ? { carrier: 'Enter who brings it.' } : {})

function ShipSheet({ onClose, onSend }: SheetProps) {
  const [carrier, setCarrier] = useState('')
  const [tracking, setTracking] = useState('')
  const { busy, problem, send } = useSend((body) => onSend(shipOrderSchema.parse(body)), onClose)
  return (
    <Sheet onClose={onClose} title="It is on the way">
      <CarrierFields carrier={carrier} onCarrier={setCarrier} onTracking={setTracking} tracking={tracking} />
      {problem('carrier', 'all')}
      <Text size="caption" tone="muted">The customer sees this and cannot cancel any more.</Text>
      <Button busy={busy} icon={Truck} label="Send it" onPress={() => send({ carrier, trackingNumber: tracking }, wrongCarrier(carrier))} />
    </Sheet>
  )
}

/** The money goes back, or the other size goes out. */
function ReceivedSheet({ back, onClose, onSend }: SheetProps & { back: NonNullable<ShopOrderDto['return']> }) {
  const [carrier, setCarrier] = useState('')
  const [tracking, setTracking] = useState('')
  const [isLookedAt, setLookedAt] = useState(false)
  const { busy, problem, send } = useSend(onSend, onClose)
  const isExchange = back.kind === 'exchange'
  return (
    <Sheet onClose={onClose} title="It is back with you?">
      <Text>{isExchange ? `Now send ${back.wanted || 'the other size'} to the customer.` : back.refundPaise > 0 ? `The customer gets ${rupees(back.refundPaise)} back at once.` : 'The customer gets the money back at once.'}</Text>
      <Check label="I have it, and I looked at it" onChange={setLookedAt} value={isLookedAt} />
      {problem('isLookedAt')}
      {isExchange && <CarrierFields carrier={carrier} onCarrier={setCarrier} onTracking={setTracking} tracking={tracking} />}
      {problem('carrier', 'all')}
      <Button busy={busy} label={isExchange ? 'The other size is sent' : 'Give the money back'} onPress={() => send(isExchange ? { carrier, trackingNumber: tracking } : {}, {
        ...(isLookedAt ? {} : { isLookedAt: 'Look at the product first.' }),
        ...(isExchange ? wrongCarrier(carrier) : {}),
      })} />
    </Sheet>
  )
}

/** Reads the private note with the sign-in of the partner. A picture cannot send that by itself, so it is loaded here. */
async function readNote(at: string) {
  const response = await fetch(`${apiBase()}${at}/vet-note`, { headers: { Authorization: `Bearer ${await savedToken()}` } }).catch((error: unknown) => {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  })
  if (!response.ok) {
    const failure = errorSchema.safeParse(await response.json().catch(() => undefined))
    throw new Error(failure.data?.message ?? 'The note could not be opened. Please try again.')
  }
  const file = await response.blob()
  const picture = await new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(new Error('The note could not be opened. Please try again.'))
    reader.readAsDataURL(file)
  })
  return { isPicture: picture.startsWith('data:image/'), picture }
}
function VetNote({ at }: { at: string }) {
  const load = useCallback(() => readNote(at), [at])
  const { data, error, reload } = useLoad(load)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  if (!data.isPicture) return <Text>This note is not a photo, so the app cannot show it. Please ask our team for it before you pack.</Text>
  return <Image accessibilityLabel="Vet's note" resizeMode="contain" source={{ uri: data.picture }} style={styles.note} />
}

const styles = StyleSheet.create({ note: { height: 420, width: '100%' } })
