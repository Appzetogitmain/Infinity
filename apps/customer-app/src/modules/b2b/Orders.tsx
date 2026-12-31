import { useCallback, useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { b2bOrderSchema, b2bOrdersSchema, b2bOrderStateNames, b2bReviewInputSchema, b2bTransferSchema, isSameState } from '@shared/contracts/b2b'
import type { B2bOrder, B2bPaymentMethod } from '@shared/contracts/b2b'
import { api } from '../../api'
import { rupees, showDate } from '../../kit/format'
import { fetchWallet, payFromBalance, payOnline } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { PayWays, firstWay } from './Cart'
import { UNDER_BAR } from './Home'
import { Bill, Btn, CancelSheet, Chip, Failed, Field, Header, Icon, Label, Line, Loading, Notice, Option, Press, Rail, StatusPill, Timeline, Words, box, color, count, icons, reasonOf, showAddress, showDay, text, toneOf, useAction } from './parts'
import { useB2b } from './store'

const fetchOrders = () => api('/b2b/orders', b2bOrdersSchema)
const isOver = ({ status }: B2bOrder) => status === 'delivered' || status === 'rejected' || status === 'cancelled'
const views = [['open', 'Running'], ['past', 'Finished']] as const

export function OrdersPage({ isInFront }: { isInFront: boolean }) {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchOrders)
  const [view, setView] = useState<'open' | 'past'>('open')
  useEffect(() => {
    if (isInFront) void reload()
  }, [isInFront, reload])
  const shown = data?.filter((order) => isOver(order) === (view === 'past'))
  return (
    <>
      <Header onBack={back} title="Purchase orders" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + UNDER_BAR }]}>
        <Rail>{views.map(([key, label]) => <Chip key={key} label={label} on={key === view} onPress={() => setView(key)} />)}</Rail>
        {!shown && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {shown?.length === 0 && <Notice icon={icons.receipt} title={view === 'open' ? 'No running orders' : 'No finished orders'} />}
        {shown?.map((order) => (
          <Press key={order.id} onPress={() => open({ id: order.id, name: 'order' })} style={box.card}>
            <View style={box.between}><Label style={text.strong}>{order.number}</Label><StatusPill label={b2bOrderStateNames[order.status]} tone={toneOf(order.status)} /></View>
            <Words>{order.bill.lines.map((line) => line.name).join(', ')}</Words>
            <View style={box.between}><Label style={text.small}>{`${order.supplier.name} · ${showDay(order.createdAt)}`}</Label><Label style={text.strong}>{rupees(order.bill.totalPaise)}</Label></View>
          </Press>
        ))}
      </ScrollView>
    </>
  )
}

const steps = ['placed', 'accepted', 'paid', 'packed', 'dispatched', 'arrived', 'delivered'] as const
const stepNames = ['Order sent', 'Accepted by supplier', 'Paid', 'Packed', 'Shipped', 'Delivered', 'You confirmed']
const reasons = ['Ordered by mistake', 'Found a better price', 'Need another quantity', 'Not needed any more']
const complaints = ['Nothing arrived', 'Goods are missing', 'Wrong goods', 'Goods are damaged']

export function OrderPage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const load = useCallback(() => api(`/b2b/orders/${id}`, b2bOrderSchema), [id])
  const { data: order, error, reload } = useLoad(load, isInFront ? 30_000 : 0)
  const [isCancelling, setCancelling] = useState(false)
  const [isComplaining, setComplaining] = useState(false)
  const { busy, error: problem, run } = useAction()
  if (!order) return <><Header onBack={back} title="Purchase order" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const post = async (path: string, body?: object) => {
    await api(`/b2b/orders/${id}/${path}`, b2bOrderSchema, { method: 'POST', ...(body ? { body } : {}) })
    await reload()
  }
  const received = () =>
    Alert.alert('Did you receive everything?', 'The supplier gets the money then. This cannot be undone.', [
      { style: 'cancel', text: 'Not yet' },
      { onPress: () => void run(() => post('received')), text: 'Yes, received' },
    ])
  const isEnded = order.status === 'rejected' || order.status === 'cancelled'
  return (
    <>
      <Header onBack={back} right={<StatusPill label={b2bOrderStateNames[order.status]} tone={toneOf(order.status)} />} title={order.number} />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {isEnded ? (
          <View style={box.card}>
            <Label style={text.strong}>{b2bOrderStateNames[order.status]}</Label>
            <Words>{order.cancelReason}</Words>
            {order.isPaid && <Words>{`${rupees(order.bill.totalPaise)} is back in your Infinity balance.`}</Words>}
          </View>
        ) : (
          <View style={box.card}><Timeline names={stepNames} step={order.status === 'problem' ? steps.indexOf('arrived') : steps.findIndex((step) => step === order.status)} /></View>
        )}
        {(order.status === 'arrived' || order.status === 'problem') && (
          <View style={[box.card, styles.pay]}>
            <Label style={text.strong}>{order.status === 'arrived' ? 'Did you receive the goods?' : 'You told us that the goods did not arrive'}</Label>
            {order.status === 'arrived'
              ? <Words>{`The supplier says that they are delivered.${order.confirmBy ? ` Please answer before ${showDate(order.confirmBy)}. After that the order is complete.` : ''}`}</Words>
              : <Words>{`${order.problem}. We look at it, and the supplier does not get the money until then.`}</Words>}
            <Btn busy={busy} label="Yes, I received them" onPress={received} />
            {order.status === 'arrived' && <Btn label="No, not received" onPress={() => setComplaining(true)} tone="danger" />}
          </View>
        )}
        {order.status === 'accepted' && <PayCard order={order} onChanged={reload} />}
        {order.dispatchedAt && !isEnded && (
          <View style={box.card}>
            <Label style={text.strong}>Transport</Label>
            <Line label="Sent with" value={order.transport} />
            {order.trackingNumber !== '' && <Line label="Tracking number" value={order.trackingNumber} />}
            <Line label="Shipped" value={showDate(order.dispatchedAt)} />
            {order.status === 'dispatched' && <Btn busy={busy} label="I received the goods" onPress={received} />}
          </View>
        )}
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {order.status === 'delivered' && <ReviewCard onSend={(body) => post('review', body)} order={order} />}
        <View style={box.card}>
          {order.bill.lines.map((line) => (
            <View key={line.productId ?? line.name}>
              <Label adjustsFontSizeToFit={false} style={text.strong}>{line.name}</Label>
              <Line label={`${count(line.quantity)} ${line.unit} x ${rupees(line.pricePaise)}`} value={rupees(line.amountPaise)} />
            </View>
          ))}
          <Bill bill={order.bill} />
          {order.invoiceNumber !== '' && <Btn icon={icons.receipt} label="GST invoice" onPress={() => open({ id, name: 'invoice' })} tone="plain" />}
        </View>
        <View style={box.card}>
          <Label style={text.strong}>{order.supplier.name}</Label>
          <Line label="Phone" value={order.supplier.phone} />
          <Line label="GST number" value={order.supplier.gstin} />
          <Label style={text.strong}>Deliver to</Label>
          <Words>{showAddress(order.deliverTo)}</Words>
          {order.poReference !== '' && <Line label="Your PO number" value={order.poReference} />}
          {order.note !== '' && <Words>{order.note}</Words>}
        </View>
        {(order.status === 'placed' || order.status === 'accepted') && order.transferStatus !== 'submitted' && <Btn label="Cancel order" onPress={() => setCancelling(true)} tone="danger" />}
        {(order.status === 'paid' || order.status === 'packed' || order.status === 'dispatched') && <Words style={text.small}>To cancel a paid order, please write to support from your profile.</Words>}
      </ScrollView>
      {isCancelling && <CancelSheet label="Cancel order" onCancel={(reason) => post('cancel', { reason })} onClose={() => setCancelling(false)} reasons={reasons} />}
      {isComplaining && <CancelSheet label="Not received" onCancel={(reason) => post('problem', { reason })} onClose={() => setComplaining(false)} reasons={complaints} title="What is wrong?" />}
    </>
  )
}

function PayCard({ order, onChanged }: { order: B2bOrder; onChanged: () => Promise<unknown> }) {
  const { config, user } = useB2b()
  const { data: wallet } = useLoad(fetchWallet)
  const { busy, error, run, setError } = useAction()
  const [chosen, setChosen] = useState<B2bPaymentMethod>()
  const [isFromBalance, setFromBalance] = useState(false)
  const [reference, setReference] = useState('')
  if (!config) return <Loading />
  if (order.transferStatus === 'submitted') {
    return (
      <View style={box.card}>
        <Label style={text.strong}>We are checking your bank transfer</Label>
        <Words>{`Reference ${order.transferReference}. The supplier packs it as soon as the money has arrived.`}</Words>
      </View>
    )
  }
  const totalPaise = order.bill.totalPaise
  const isOffered = order.paymentMethod === 'online' ? config.onlineEnabled : config.bankTransferEnabled
  const way = chosen ?? (isOffered ? order.paymentMethod : firstWay(config))
  const pay = async () => {
    await run(() => (isFromBalance ? payFromBalance(order.id) : payOnline(order.id, user.phone)))
    // Also after a problem: the payment may have reached the server.
    await onChanged()
  }
  const sendReference = async () => {
    const checked = b2bTransferSchema.safeParse({ reference })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? '')
    await run(() => api(`/b2b/orders/${order.id}/transfer`, b2bOrderSchema, { body: checked.data, method: 'POST' }))
    await onChanged()
  }
  return (
    <View style={[box.card, styles.pay]}>
      <Label style={text.strong}>{`Pay ${rupees(totalPaise)}`}</Label>
      {order.payBy && <Words>{`Please pay before ${showDate(order.payBy)}. After that the order is cancelled.`}</Words>}
      {order.transferStatus === 'rejected' && <Words style={text.error}>{`We did not find the transfer ${order.transferReference}. Please check the reference number.`}</Words>}
      <PayWays config={config} onChange={setChosen} value={way} />
      {way === 'online' && (wallet?.balancePaise ?? 0) >= totalPaise && (
        <Option label="Use my Infinity balance" on={isFromBalance} onPress={() => setFromBalance(!isFromBalance)} price={rupees(wallet?.balancePaise ?? 0)} role="checkbox" />
      )}
      {way === 'online' && <Btn busy={busy} label={isFromBalance ? 'Pay from balance' : 'Pay online'} onPress={() => void pay()} />}
      {way === 'bank_transfer' && (
        <>
          <View style={styles.bank}><Words style={styles.bankText}>{order.bankDetails}</Words></View>
          <Words style={text.small}>{`Send exactly ${rupees(totalPaise)} and write ${order.number} in the remarks. Then enter the reference number.`}</Words>
          <Field autoCapitalize="characters" label="UTR or reference number" maxLength={60} onChangeText={setReference} value={reference} />
          <Btn busy={busy} label="I have sent the money" onPress={() => void sendReference()} />
        </>
      )}
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </View>
  )
}

function ReviewCard({ order, onSend }: { order: B2bOrder; onSend: (body: object) => Promise<unknown> }) {
  const [rating, setRating] = useState(0)
  const [review, setReview] = useState('')
  const { busy, error, run } = useAction()
  if (order.rating !== null) return <View style={box.card}><Label style={text.strong}>{`You rated ${order.rating} of 5`}</Label>{order.review !== '' && <Words>{order.review}</Words>}</View>
  const checked = b2bReviewInputSchema.safeParse({ rating, review })
  return (
    <View style={box.card}>
      <Label style={text.strong}>{`How was ${order.supplier.name}?`}</Label>
      <View style={box.row}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Press accessibilityLabel={`${star} of 5`} accessibilityState={{ selected: star === rating }} hitSlop={4} key={star} onPress={() => setRating(star)}>
            <Icon size={30} source={icons.star} tint={star <= rating ? color.star : color.line} />
          </Press>
        ))}
      </View>
      {rating > 0 && <Field label="Your words (optional)" maxLength={500} multiline onChangeText={setReview} value={review} />}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {rating > 0 && <Btn busy={busy} label="Send rating" onPress={() => { if (checked.success) void run(() => onSend(checked.data)) }} />}
    </View>
  )
}

/** The tax invoice of the supplier, with everything GST asks for. */
export function InvoicePage({ id }: { id: string }) {
  const { back } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const { data: order, error, reload } = useLoad(useCallback(() => api(`/b2b/orders/${id}`, b2bOrderSchema), [id]))
  if (!order) return <><Header onBack={back} title="GST invoice" />{error ? <Failed error={reasonOf(error)} onRetry={() => void reload()} /> : <Loading />}</>
  const party = (title: string, { name, gstin, address }: B2bOrder['buyer']) => (
    <View style={styles.party}><Label style={text.small}>{title}</Label><Words style={text.strong}>{name}</Words><Words>{address}</Words><Words>{`GSTIN ${gstin}`}</Words></View>
  )
  return (
    <>
      <Header onBack={back} title="GST invoice" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <View style={box.card}>
          <Label style={styles.invoice}>Tax invoice</Label>
          {order.status === 'cancelled' && <Words style={text.error}>This order was cancelled.</Words>}
          <Line label="Invoice number" value={order.invoiceNumber} />
          {order.invoiceDate && <Line label="Date" value={showDay(order.invoiceDate)} />}
          <Line label="Order" value={order.number} />
          {order.poReference !== '' && <Line label="PO number of the buyer" value={order.poReference} />}
          {party('Sold by', order.supplier)}
          {party('Billed to', order.buyer)}
          <View style={styles.party}><Label style={text.small}>Delivered to, place of supply</Label><Words>{showAddress(order.deliverTo)}</Words></View>
          {order.bill.lines.map((line) => (
            <View key={line.productId ?? line.name} style={styles.party}>
              <Words style={text.strong}>{line.name}</Words>
              <Line label={`HSN ${line.hsn} · ${count(line.quantity)} ${line.unit} x ${rupees(line.pricePaise)}`} value={rupees(line.amountPaise)} />
              <Line label={`GST ${line.gstPercent}%`} value={rupees(line.gstPaise)} />
            </View>
          ))}
          <View style={styles.party} />
          <Bill bill={order.bill} tax={isSameState(order) ? 'halves' : 'igst'} />
        </View>
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  pay: { borderColor: color.brand, borderWidth: 1.5 },
  bank: { backgroundColor: color.field, borderRadius: 12, padding: 12 },
  bankText: { color: color.text, fontWeight: '600' },
  invoice: { color: color.text, fontSize: 20, fontWeight: '800' },
  party: { borderTopColor: color.line, borderTopWidth: 1, gap: 3, paddingTop: 10 },
})
