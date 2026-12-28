import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { shopOrderSchema } from '@shared/contracts/pet-care/shop'
import type { ShopOrderDto } from '@shared/contracts/pet-care/shop'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { shopStep, shopSteps, variantWords, wordsOf } from './ShopParts'
import type { Basket } from './ShopParts'
import { FitReviewSheet, ReturnSheet, SafetySheet, fitWords } from './ShopSheets'
import { showDay, showTime, today } from './model'
import { Body, Btn, CancelSheet, Failed, Header, Line, Loading, Notice, Photo, Photos, Press, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet } from './sheets'

const ordersSchema = z.array(shopOrderSchema)
const loadOrders = () => api('/pet-care/shop/orders', ordersSchema)
const inWords = (at: string) => showTime(at).replace(/^T/, 't')
const cancelReasons = ['I ordered by mistake', 'I found it elsewhere', 'It takes too long', 'My plans changed', 'Another reason'] as const

export function Orders({ onBack, onOpen }: { onBack: () => void; onOpen: (id: string) => void }) {
  const { data, error, reload } = useLoad(loadOrders, 15_000, 'pet-care/shop/orders')
  return (
    <>
      <Header onBack={onBack} title="My orders" />
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
        <Body>
          {data.length === 0 && <Notice action={{ label: 'Look in the shop', onPress: onBack }} body="Food and accessories you order show here." icon={icons.bag} title="No orders yet" />}
          {data.map((order) => <OrderRow key={order.id} onPress={() => onOpen(order.id)} order={order} />)}
        </Body>
      )}
    </>
  )
}

function OrderRow({ order, onPress }: { order: ShopOrderDto; onPress: () => void }) {
  const { label, tone } = wordsOf(order)
  const title = order.lines.map(({ name }) => name).join(', ')
  const ask = order.canPayOnline && order.payBy ? `Pay ${rupees(order.duePaise)} before ${inWords(order.payBy)}` : ''
  return (
    <Press accessibilityLabel={`${title}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{title}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{order.seller.name} · {showDay(today(new Date(order.createdAt)))} · {rupees(order.totalPaise)}</Words>
      {order.lines.some(({ isStopped }) => isStopped) && <Words style={text.error}>Do not use this product. Open the order to see why.</Words>}
      {ask !== '' && <Words style={styles.ask}>{ask}</Words>}
    </Press>
  )
}

/** One order: paying, following it, and what can be done after it arrived. */
export function Order({ id, isNew, user, onBack, onChanged, onAgain, onVets }: {
  id: string
  /** Just ordered, so the payment opens at once. */
  isNew: boolean
  user: User
  onBack: () => void
  onChanged: () => Promise<unknown>
  onAgain: (basket: Basket) => void
  onVets: () => void
}) {
  const path = `/pet-care/shop/orders/${id}`
  const load = useCallback(() => api(path, shopOrderSchema), [path])
  const { data: order, error, reload } = useLoad(load, 15_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'return' | 'safety' | 'review' | undefined>(isNew ? 'pay' : undefined)
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  if (!order) return <><Header onBack={onBack} title="Your order" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, seller, pet } = order
  const { label, tone } = wordsOf(order)
  const step = shopStep(order)
  const stopped = order.lines.filter(({ isStopped }) => isStopped)
  const hasArrived = order.deliveredAt !== null
  const again = () => onAgain({ lines: order.lines.map((line) => ({ isRead: false, name: variantWords(line.name, line.variant), offerId: line.offerId, quantity: line.quantity })), petId: pet.id, seller: { id: seller.id, name: seller.name } })
  return (
    <>
      <Header onBack={onBack} title={`Order for ${pet.name}`} />
      <Body>
        {stopped.length > 0 && (
          <View accessibilityRole="alert" style={styles.danger}>
            <Words style={[text.strong, { color: k.danger }]}>Do not use this product</Words>
            {stopped.map((line) => <Words key={line.id} style={{ color: k.text }}>{variantWords(line.name, line.variant)}{line.batches.length ? `, batch ${line.batches.map(({ code }) => code).join(', ')}` : ''}</Words>)}
            <Words>Our team stopped it because it may not be safe. Keep it away from {pet.name}, and keep the pack.</Words>
            <TextLink label="My pet is not well: find a vet" onPress={onVets} tint={k.danger} />
          </View>
        )}
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>From {seller.name}</Words>
            <StatusPill label={label} tone={tone} />
          </View>
          {order.canPayOnline && order.payBy && <Words>Pay before {inWords(order.payBy)}. The products are kept for you until then.</Words>}
          {status === 'placed' && order.packBy && <Words>The seller packs it before {inWords(order.packBy)}. If not, you get your money back.</Words>}
          {order.cancelReason !== '' && <Words>{order.cancelReason}</Words>}
          {step >= 0 && <Timeline names={shopSteps} step={step} />}
          {order.carrier !== '' && <Line name="Brought by" value={order.carrier} />}
          {order.trackingNumber !== '' && <Line name="Tracking number" value={order.trackingNumber} />}
          {order.deliveredAt && <Line name="Delivered" value={showTime(order.deliveredAt)} />}
          {order.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(order.duePaise)}`} onPress={() => setSheet('pay')} />}
        </View>
        {order.return && <ReturnCard order={order} />}

        <View style={box.card}>
          {order.lines.map((line) => (
            <View key={line.id} style={styles.line}>
              <Photo icon={icons.bag} style={styles.photo} uri={line.image} />
              <View style={styles.words}>
                <Words style={text.strong}>{line.name}</Words>
                <Words>{[line.variant, `${line.quantity} × ${rupees(line.pricePaise)}`].filter(Boolean).join(' · ')}</Words>
                {line.batches.map((batch) => batch.expiresOn && <Words key={batch.code} style={text.small}>Good until {showDay(batch.expiresOn)}, batch {batch.code}</Words>)}
              </View>
            </View>
          ))}
          <Line name="Delivery" value={order.deliveryPaise ? rupees(order.deliveryPaise) : 'Free'} />
          <MoneyLines money={{ ...order, duePaise: order.canPayOnline ? order.duePaise : 0, paidCashPaise: 0, paidOnlinePaise: order.paidPaise }} />
        </View>
        {status !== 'awaiting_payment' && <Btn icon={icons.bag} label="Buy again" onPress={again} tone="plain" />}

        {order.returnUntil && order.returnableLineIds.length > 0 && !order.return && (
          <View style={box.card}>
            <Words style={text.strong}>Something is not right?</Words>
            <Words>You can send something back until {showDay(order.returnUntil)}, once for this order. An accessory of the wrong size can be exchanged.</Words>
            <Btn label="Return or exchange" onPress={() => setSheet('return')} tone="plain" />
          </View>
        )}
        {(status === 'delivered' || status === 'completed') && !order.review && <Btn icon={icons.star} label="Rate this order" onPress={() => setSheet('review')} />}
        {order.review && (
          <View style={box.card}>
            <Words style={text.strong}>Your review</Words>
            <Stars value={order.review.rating} />
            {order.review.fit && <Words>{fitWords[order.review.fit]}</Words>}
            {order.review.comment !== '' && <Words>{order.review.comment}</Words>}
          </View>
        )}

        <View style={box.card}>
          <Words style={text.strong}>Delivery address</Words>
          <Words>{[order.address.line, order.address.landmark, `${order.address.city} ${order.address.pincode}`].filter(Boolean).join(', ')}</Words>
        </View>
        {order.vetNote && <View style={box.card}><Words style={text.strong}>Vet's note</Words><Words>From {order.vetNote.vetName}, valid until {showDay(order.vetNote.validUntil)}</Words></View>}
        <View style={box.card}>
          <Words style={text.strong}>{seller.name}</Words>
          <Words>{seller.city}</Words>
          {seller.phone !== '' && <Btn icon={icons.phone} label="Call the seller" onPress={() => void Linking.openURL(`tel:+91${seller.phone}`).catch(() => undefined)} tone="plain" />}
        </View>
        {order.canCancel && <CancelNote paidPaise={order.paidPaise} refundPaise={order.paidPaise} />}
        {order.canCancel && <Btn label="Cancel this order" onPress={() => setSheet('cancel')} tone="danger" />}
        {hasArrived && <Btn label="My pet got ill, or it broke" onPress={() => setSheet('safety')} tone="danger" />}
      </Body>
      {sheet === 'pay' && order.canPayOnline && <PaySheet duePaise={order.duePaise} isOnlineOnly onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel order" onCancel={async (reason) => {
          await api(`${path}/cancel`, shopOrderSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={cancelReasons} />
      )}
      {sheet === 'return' && <ReturnSheet onClose={close} onDone={refresh} order={order} user={user} />}
      {sheet === 'review' && <FitReviewSheet onClose={close} onDone={refresh} order={order} />}
      {sheet === 'safety' && (
        <SafetySheet onClose={close} onDone={refresh} onVets={() => {
          close()
          onVets()
        }} order={order} user={user} />
      )}
    </>
  )
}

/** Where a return or an exchange stands, and what the seller answered. */
function ReturnCard({ order: { return: back, lines, seller } }: { order: ShopOrderDto }) {
  if (!back) return null
  const line = lines.find(({ id }) => id === back.lineId)
  const isExchange = back.kind === 'exchange'
  const words = {
    approved: `${seller.name} agreed. Send it back to them now. ${isExchange ? 'The other size is sent when it is there.' : 'Your money comes back when it is there.'}`,
    received: isExchange ? 'It is back at the seller, and the other size is on its way.' : 'It is back at the seller.',
    rejected: `${seller.name} did not agree.`,
    timed_out: `This return has ended. ${isExchange ? 'The other size is not sent. ' : ''}You got the money back.`,
    requested: `${seller.name} answers here within 3 days. Keep it until then.`,
  }[back.status]
  return (
    <View style={[box.card, { borderColor: back.status === 'rejected' ? k.danger : k.accent }]}>
      <Words style={text.strong}>{isExchange ? 'Your exchange' : 'Your return'}</Words>
      {line && <Words>{back.quantity} × {variantWords(line.name, line.variant)}{back.wanted ? `, for ${back.wanted}` : ''}</Words>}
      <Words>{words}</Words>
      {back.answer !== '' && <Words style={{ color: k.text }}>{back.status === 'timed_out' ? '' : 'The seller says: '}{back.answer}</Words>}
      {back.carrier !== '' && <Line name="The new one comes with" value={back.carrier} />}
      {back.trackingNumber !== '' && <Line name="Tracking number" value={back.trackingNumber} />}
      {back.refundPaise > 0 && <Line name={back.status === 'received' || back.status === 'timed_out' ? 'Given back' : 'You get back'} strong value={rupees(back.refundPaise)} />}
      <Photos photos={back.photos} />
    </View>
  )
}

const styles = StyleSheet.create({
  ask: { color: k.dark, fontWeight: '700' },
  danger: { backgroundColor: k.dangerTint, borderColor: k.danger, borderRadius: 22, borderWidth: 1, gap: 8, padding: 14 },
  line: { flexDirection: 'row', gap: 12 },
  photo: { borderRadius: 14, height: 56, width: 56 },
  words: { flex: 1, gap: 2 },
})
