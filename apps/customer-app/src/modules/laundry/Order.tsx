import { useCallback, useState } from 'react'
import { Alert, Image, Linking, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native'
import { bookableIds, daysSchema, orderSchema, preferenceNames, quantityText, services, shopPageSchema, stageNames, stateNames } from '@shared/contracts/laundry'
import type { OrderDto, Window } from '@shared/contracts/laundry'
import { api, photoUrl } from '../../api'
import { rupees, showDate } from '../../kit/format'
import { fetchWallet, payFromBalance, payOnline } from '../../kit/pay'
import { BillCard, CancelSheet, Chip, Chips, CodeCard, Failed, Field, Header, IconButton, Notice, Option, Sheet, SkeletonList, Steps, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, Icon, Label, color, themed } from '../../ui'
import { codeNow, dayOf, dayText, describe, hoursText, lastOf, stepNames, stepNow, timesOf, windowText } from './model'
import { Tag } from './parts'
import { QuoteCard } from './Quote'
import { ClaimCard, ReportSheet } from './Report'
import { useAction, useLaundry } from './store'

const holderNames = { customer: 'with you', rider: 'with the rider', shop: 'in the shop' } as const
const cancelReasons = ['My plans changed', 'I chose another shop', 'The time does not suit me', 'I booked by mistake']
const backReasons = ['I need it back now', 'I changed my mind', 'It takes too long', 'I gave the wrong items']

export function OrderPage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back } = useLaundry()
  const load = useCallback(() => api(`/laundry/orders/${id}`, orderSchema), [id])
  const { data, error, reload } = useLoad(load, isInFront ? 10_000 : 0, `laundry-order-${id}`)
  if (!data) return <View style={box.fill}><Header onBack={back} title="Your order" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[130, 90, 160, 160]} />}</View>
  return <Loaded order={data} reload={reload} />
}

function Loaded({ order, reload }: { order: OrderDto; reload: () => Promise<void> }) {
  const { back, open, pickCart } = useLaundry()
  const { busy, error, run } = useAction()
  const [sheet, setSheet] = useState<'cancel' | 'back' | 'move' | 'report' | 'rate' | 'pickup' | 'return'>()
  const [today] = useState(() => dayOf(Date.now()))
  const { body, title } = describe(order)
  const code = codeNow(order)
  const quote = order.quotes[0]
  const task = lastOf(order.tasks, ({ status }) => ['assigned', 'arrived', 'carrying'].includes(status))
  const canSplit = order.kind === 'collect' && !order.hasSplitConsent && order.items.length > 1 && ['confirmed', 'processing', 'quality_check'].includes(order.status)
  const isOver = ['completed', 'returned', 'cancelled', 'declined', 'expired'].includes(order.status)
  const isFailed = ['declined', 'expired', 'cancelled'].includes(order.status)
  const service = order.items.find((item) => bookableIds.includes(item.service))?.service

  const send = async (path: string, change?: object) => {
    await api(`/laundry/orders/${order.id}${path}`, orderSchema, { body: change ?? {}, method: 'POST' })
    await reload()
  }
  const again = () =>
    void run(async () => {
      // Prices, services and free times are those of now, not those of the old order.
      const shop = await api(`/laundry/shops/${order.shop.id}`, shopPageSchema)
      const lines = order.items.flatMap(({ accepted, declared, rateId }) => {
        const rate = shop.rates.find((one) => one.id === rateId)
        return rate ? [{ quantity: declared || accepted || 1000, rate }] : []
      })
      if (!lines.length) throw new Error('The shop does not sell this any more. Look at its new prices.')
      if (lines.length < order.items.length) Alert.alert('Some items are left out', 'The shop does not sell them any more.')
      pickCart({ isFirm: order.isFirm, kind: order.kind, lines, shopId: shop.id, shopName: shop.name })
      open({ name: 'cart' })
    })
  const share = () => void Share.share({ message: receiptOf(order) }).catch(() => {})

  return (
    <View style={box.fill}>
      <Header onBack={back} right={<IconButton icon={icons.phone} label={`Call ${order.shop.name}`} onPress={() => void Linking.openURL(`tel:+91${order.shop.phone}`)} />} title={`Order #${order.number}`} />
      <ScrollView contentContainerStyle={box.content} refreshControl={<RefreshControl colors={[color.purple]} onRefresh={() => void reload()} refreshing={false} tintColor={color.purple} />}>
        <View style={box.card}>
          <Words style={text.small}>{order.shop.name}</Words>
          <View style={box.between}><Words style={[text.title, box.fill]}>{title}</Words>{order.isLate && <Tag label="Late" tone="warn" />}</View>
          <Words>{body}</Words>
          <Steps names={stepNames(order.kind)} step={stepNow(order)} />
          {order.status === 'delivered' && order.can.claim && <TextLink label="Report a problem" onPress={() => setSheet('report')} />}
          {!isOver && order.status !== 'delivered' && (
            timesOf(order, today).map((line) => <Words key={line} style={text.small}>{line}</Words>)
          )}
          {order.rewashOf !== '' && <Words style={text.small}>{`Free repeat of order #${order.rewashOf}`}</Words>}
        </View>
        {error !== '' && <Words style={text.error}>{error}</Words>}
        {code && <CodeCard {...code} />}
        {order.can.answer && quote && <QuoteCard busy={busy} onAnswer={(answer, note) => run(() => send(`/quotes/${quote.version}`, { answer, note }))} order={order} quote={quote} today={today} />}
        {order.can.pay && <PayBox key={order.duePaise} onPaid={reload} order={order} />}

        {task?.rider && (
          <View style={[box.card, box.row]}>
            <Icon size={24} source={icons.bike} tint={color.purple} />
            <View style={box.fill}>
              <Words style={text.strong}>{task.rider.name}</Words>
              <Words style={text.small}>{task.leg === 'pickup' ? (task.status === 'carrying' ? 'Brings your bags to the shop' : task.status === 'arrived' ? 'Is at your door' : 'Comes to collect') : task.status === 'carrying' ? 'Brings your bags to you' : 'Collects your bags at the shop'}</Words>
              {task.rider.location && <TextLink label="See where the rider is" onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${task.rider?.location?.latitude},${task.rider?.location?.longitude}`)} />}
            </View>
            {task.rider.phone !== '' && <IconButton icon={icons.phone} label="Call the rider" onPress={() => void Linking.openURL(`tel:+91${task.rider?.phone}`)} />}
          </View>
        )}
        {task?.failReason ? <Words style={text.error}>{`The rider could not deliver: ${task.failReason}. Your bags go back to the shop.`}</Words> : null}

        <View style={box.card}>
          <Words style={text.strong}>{order.kind === 'visit' ? 'The work' : 'Your items'}</Words>
          {order.items.map((item) => (
            <View key={item.id} style={styles.line}>
              <View style={box.between}>
                <Words style={[text.strong, box.fill]}>{item.name}</Words>
                <Tag label={!item.isAccepted ? 'Comes back as it was' : isFailed ? stateNames[order.status] : item.isRework && item.stage !== 'packed' ? 'Being done again' : stageNames[item.stage]} tone={!item.isAccepted ? 'warn' : item.stage === 'packed' ? 'good' : 'plain'} />
              </View>
              <Words style={text.small}>{[services[item.service].name, quantityText(item.accepted ?? item.declared, item.unit), item.tag && `tag ${item.tag}`, item.linePaise > 0 && rupees(item.linePaise)].filter(Boolean).join(' · ')}</Words>
              {(item.refusal || item.condition) !== '' && <Words style={text.small}>{item.refusal || `Seen before the work: ${item.condition}`}</Words>}
              {item.missing > 0 && <Words style={text.error}>{`${item.missing} not found. We are looking for it.`}</Words>}
              {item.photos.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false}>{item.photos.map((path) => <Image accessibilityLabel={`Photo of ${item.name}`} key={path} source={{ uri: photoUrl(path) }} style={styles.photo} />)}</ScrollView>}
            </View>
          ))}
          {canSplit && <TextLink label="Bring me what is ready first" onPress={() => Alert.alert('Two deliveries?', 'You get what is ready first, and the rest later. There is no second fee.', [{ style: 'cancel', text: 'No' }, { onPress: () => void run(() => send('/split')), text: 'Yes' }])} />}
          {order.hasSplitConsent && !isOver && <Words style={text.small}>You agreed to get it in two parts.</Words>}
        </View>
        {order.bagList.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Your bags</Words>
            {(order.bagList.some(({ kind }) => kind === 'out') ? order.bagList.filter(({ kind }) => kind === 'out') : order.bagList).map((bag) => (
              <View key={bag.code} style={box.between}><Label style={text.strong}>{bag.code}</Label><Words style={bag.isMissing ? text.error : undefined}>{bag.isMissing ? 'We are looking for it' : holderNames[bag.holder]}</Words></View>
            ))}
          </View>
        )}
        {order.appointments.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Fittings</Words>
            {order.appointments.map((one) => <Words key={one.id}>{`${one.kind === 'fitting' ? 'Fitting' : 'Measuring'}, ${windowText(one.startAt, today)}, ${one.place === 'home' ? 'at your home' : 'in the shop'}${one.status === 'planned' ? '' : ` · ${one.status}`}${one.notes ? `\n${one.notes}` : ''}`}</Words>)}
          </View>
        )}

        {order.found.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>We found something of yours</Words>
            {order.found.map((one) => <View key={one.at}><Words>{one.name}</Words>{one.photos.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false}>{one.photos.map((path) => <Image accessibilityLabel={one.name} key={path} source={{ uri: photoUrl(path) }} style={styles.photo} />)}</ScrollView>}</View>)}
            <Words style={text.small}>{order.status === 'delivered' || isOver ? 'It came back in your bags. Tell us at once if it is not there.' : 'It was in your laundry. The shop keeps it safe and puts it in your bags.'}</Words>
          </View>
        )}
        <View style={box.card}>
          <Words style={text.strong}>Details</Words>
          {factsOf(order).map(([name, value]) => <View key={name}><Words style={text.small}>{name}</Words><Words>{value}</Words></View>)}
          {order.can.pickupAddress && <TextLink label={order.kind === 'visit' ? 'Change the address' : 'Change where we collect it'} onPress={() => setSheet('pickup')} />}
          {order.can.returnAddress && <TextLink label="Change where we bring it back" onPress={() => setSheet('return')} />}
          {order.photos.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false}>{order.photos.map((path) => <Image accessibilityLabel="Your photo" key={path} source={{ uri: photoUrl(path) }} style={styles.photo} />)}</ScrollView>}
        </View>
        {/* While a new price waits for an answer, only that price is shown. */}
        {!order.can.answer && <BillCard
          isOld={isFailed}
          lines={[['Service', order.bill.servicePaise], [order.kind === 'visit' ? 'Visit' : 'Pickup', order.bill.pickupPaise], ['Return', order.bill.returnPaise], ['Platform fee', order.bill.platformPaise], ['Coupon', -order.bill.discountPaise]]}
          total={order.quotes.some(({ status }) => status === 'approved') || isOver ? 'Final price' : 'Estimate'}
          totalPaise={order.bill.totalPaise}
        />}
        {(order.paidPaise > 0 || order.coveredPaise > 0 || order.spentPaise > 0) && (
          <View style={box.card}>
            {order.coveredPaise > 0 && <Words>{`Your plan paid ${rupees(order.coveredPaise)}`}</Words>}
            {order.spentPaise > 0 && <Words>{`Spent for you: ${rupees(order.spentPaise)} of at most ${rupees(order.spendLimitPaise)}`}</Words>}
            {order.paidPaise > 0 && <Words>{`Paid ${rupees(order.paidPaise)}`}</Words>}
            {order.refundPaise > 0 && <Words>{`${rupees(order.refundPaise)} went back to your wallet`}</Words>}
            {order.duePaise > 0 && <Words style={text.strong}>{`${rupees(order.duePaise)} still to pay`}</Words>}
          </View>
        )}
        {order.claims.map((claim) => <ClaimCard claim={claim} key={claim.id} onDone={reload} />)}

        <View style={box.card}>
          <Words style={text.strong}>What happened</Words>
          {order.events.map((event, i) => <Words key={`${event.at}-${i}`} style={text.small}>{`${showDate(event.at)}  ${stateNames[event.status]}${event.reason ? `: ${event.reason}` : ''}`}</Words>)}
        </View>

        <View style={styles.actions}>
          {order.can.review && <Button icon={icons.star} label="Rate this order" onPress={() => setSheet('rate')} />}
          {(isOver || order.status === 'delivered') && service && !isFailed && <Button busy={busy} label="Order again" onPress={again} />}
          {isFailed && <Button icon={icons.store} label="Find another shop" onPress={() => open({ name: 'shops', ...(service ? { service } : {}), title: 'Shops near you' })} />}
          {order.can.move && <TextLink label="Change the time" onPress={() => setSheet('move')} />}
          {order.can.claim && order.status !== 'delivered' && <TextLink label="Report a problem" onPress={() => setSheet('report')} />}
          <TextLink label="Share the receipt" onPress={share} />
          {order.can.cancel && <TextLink label="Cancel the order" onPress={() => setSheet('cancel')} tint={color.error} />}
          {order.can.askBack && <TextLink label="Get it back without cleaning" onPress={() => setSheet('back')} tint={color.error} />}
          {['processing', 'quality_check'].includes(order.status) && <Words style={text.small}>The work has started, so it cannot be cancelled here. Call the shop if something changed.</Words>}
        </View>
      </ScrollView>
      {sheet === 'cancel' && <CancelSheet label={order.paidPaise > 0 ? `Cancel, ${rupees(order.cancelRefundPaise)} back` : 'Cancel the order'} onCancel={(reason) => send('/cancel', { reason })} onClose={() => setSheet(undefined)} reasons={cancelReasons} />}
      {sheet === 'back' && <CancelSheet label={order.tripFeePaise ? `Bring it back for ${rupees(order.tripFeePaise)}` : 'Bring it back'} onCancel={(reason) => send('/ask-back', { reason })} onClose={() => setSheet(undefined)} reasons={backReasons} />}
      {sheet === 'move' && <MoveSheet onClose={() => setSheet(undefined)} onMove={(start) => send('/move', { start })} orderId={order.id} today={today} />}
      {(sheet === 'pickup' || sheet === 'return') && <AddressSheet leg={sheet} now={(sheet === 'pickup' ? order.pickupAddress : order.returnAddress)?.line ?? ''} onClose={() => setSheet(undefined)} onSave={(address) => send('/address', { address, leg: sheet })} />}
      {sheet === 'report' && <ReportSheet onClose={() => setSheet(undefined)} onDone={reload} order={order} />}
      {sheet === 'rate' && <RateSheet onClose={() => setSheet(undefined)} onRate={(stars, words) => send('/review', { stars, text: words })} />}
    </View>
  )
}

/** Nothing is taken twice: after a problem the order is read again, and only what the server says is asked for. */
function PayBox({ order, onPaid }: { order: OrderDto; onPaid: () => Promise<void> }) {
  const { user } = useLaundry()
  const { busy, error, run } = useAction()
  const { data: wallet } = useLoad(fetchWallet)
  const [way, setWay] = useState<'online' | 'wallet'>('online')
  const [isOpen, setOpen] = useState(order.payBy === 'online')
  const balance = wallet?.balancePaise ?? 0
  const pay = () =>
    void run(async () => {
      try {
        await (way === 'wallet' ? payFromBalance(order.id) : payOnline(order.id, user.phone))
      } finally {
        await onPaid()
      }
    })
  if (!isOpen) return <View style={box.card}><Words>{`${rupees(order.duePaise)} in cash ${order.kind === 'visit' ? 'after the work' : 'when it is back'}.`}</Words><TextLink label="Pay in the app instead" onPress={() => setOpen(true)} /></View>
  const isEarly = ['pending', 'accepted', 'arrived', 'collected', 'received'].includes(order.status)
  return (
    <View accessibilityRole="radiogroup" style={box.card}>
      <Words style={text.strong}>{isEarly ? 'Pay the estimate now (optional)' : `${rupees(order.duePaise)} to pay`}</Words>
      {isEarly && <Words style={text.small}>You can also wait for the final price. What is too much goes back to your wallet.</Words>}
      <Option label="UPI, card or net banking" on={way === 'online'} onPress={() => setWay('online')} role="radio" />
      {balance >= order.duePaise && <Option label="Infinity wallet" on={way === 'wallet'} onPress={() => setWay('wallet')} price={rupees(balance)} role="radio" />}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} icon={icons.wallet} label={`Pay ${rupees(order.duePaise)}`} onPress={pay} />
    </View>
  )
}

function MoveSheet({ orderId, today, onMove, onClose }: { orderId: string; today: string; onMove: (start: Window) => Promise<void>; onClose: () => void }) {
  const load = useCallback(() => api(`/laundry/orders/${orderId}/windows`, daysSchema), [orderId])
  const { data, error: failed, reload } = useLoad(load)
  const { busy, error, run } = useAction()
  const [start, setStart] = useState<Window>()
  const free = data?.filter(({ hours }) => hours.length) ?? []
  const save = () => void run(() => onMove(start!)).then((worked) => (worked ? onClose() : reload()))
  return (
    <Sheet footer={<Button busy={busy} disabled={!start} label="Save the new time" onPress={save} />} onClose={onClose} title="Choose a new time">
      {!data ? (failed ? <Words style={text.error}>{failed}</Words> : <SkeletonList heights={[40, 40]} />) : !free.length ? <Notice icon={icons.clock} title="No free time in the next days" /> : (
        <>
          <Chips>{free.map(({ day, hours }) => <Chip key={day} label={dayText(day, today)} on={start?.day === day} onPress={() => setStart({ day, hour: hours[0]! })} />)}</Chips>
          {start && <Chips>{free.find(({ day }) => day === start.day)?.hours.map((hour) => <Chip key={hour} label={hoursText(hour)} on={start.hour === hour} onPress={() => setStart({ day: start.day, hour })} />)}</Chips>}
        </>
      )}
      <Words>You keep the old time until the new one is saved. The return moves with it.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

/** One of the saved addresses. The server says when the shop does not go there. */
function AddressSheet({ leg, now, onSave, onClose }: { leg: 'pickup' | 'return'; now: string; onSave: (address: object) => Promise<void>; onClose: () => void }) {
  const { book, open } = useLaundry()
  const { busy, error, run } = useAction()
  const all = book ? [...(book.here ? [book.here] : []), ...book.addresses] : []
  const [id, setId] = useState<string>()
  const chosen = all.find((one) => one.id === id)
  const save = () => {
    if (!chosen) return
    const { city, label, landmark, line, location, pincode } = chosen
    void run(() => onSave({ city, label, landmark, line, location, pincode })).then((worked) => worked && onClose())
  }
  return (
    <Sheet footer={<Button busy={busy} disabled={!chosen} label="Save the address" onPress={save} />} onClose={onClose} title={leg === 'pickup' ? 'Where should we come?' : 'Where should we bring it?'}>
      <View accessibilityRole="radiogroup">{all.map((one) => <Option key={one.id} label={[one.label, one.line, one.city].filter(Boolean).join(', ')} on={one.id === id || (!id && one.line === now)} onPress={() => setId(one.id)} role="radio" />)}</View>
      <TextLink label="Add another address" onPress={() => { onClose(); open({ name: 'new-address' }) }} />
      <Words style={text.small}>Your price stays the same. The shop and the rider are told.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

function RateSheet({ onRate, onClose }: { onRate: (stars: number, words: string) => Promise<void>; onClose: () => void }) {
  const { busy, error, run } = useAction()
  const [stars, setStars] = useState(0)
  const [words, setWords] = useState('')
  return (
    <Sheet footer={<Button busy={busy} disabled={!stars} label="Send" onPress={() => void run(() => onRate(stars, words.trim())).then((worked) => worked && onClose())} />} onClose={onClose} title="How was it?">
      <View accessibilityRole="radiogroup" style={styles.stars}>
        {[1, 2, 3, 4, 5].map((one) => (
          <Pressable accessibilityLabel={`${one} ${one === 1 ? 'star' : 'stars'}`} accessibilityRole="radio" accessibilityState={{ checked: stars === one }} key={one} onPress={() => setStars(one)}><Icon size={38} source={icons.star} tint={one <= stars ? '#FFB400' : color.line} /></Pressable>
        ))}
      </View>
      <Field label="Tell others about it (optional)" maxLength={500} multiline onChangeText={setWords} value={words} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const placeText = ({ city, landmark, line }: NonNullable<OrderDto['pickupAddress']>) => [line, landmark, city].filter(Boolean).join(', ')
/** What was agreed when it was booked: where, and how it should be done. */
function factsOf({ bags, kind, note, pickupAddress, pickupBy, preferences, returnAddress, returnBy, shop }: OrderDto) {
  const from = pickupAddress ? placeText(pickupAddress) : ''
  const to = returnAddress ? placeText(returnAddress) : ''
  const facts: [string, string][] = kind === 'visit' ? [['Visit at', from]] : [
    ['Collect from', pickupBy === 'counter' ? 'You bring it to the shop' : from], ['Bring back to', returnBy === 'counter' ? 'You fetch it at the shop' : to === from ? 'The same address' : to], ['Bags', String(bags)],
  ]
  return [['Shop', [shop.name, shop.address].filter(Boolean).join(', ')], ...facts, ['You asked for', preferences.map((id) => preferenceNames[id]).join(', ')], ['Your note', note]].filter(([, value]) => value) as [string, string][]
}

/** The receipt as text, so the phone can send, save or print it. */
export function receiptOf(order: OrderDto) {
  const { bill } = order
  const lines: [string, string][] = [
    ['Order', `#${order.number}`], ['Date', showDate(order.createdAt)], ...order.items.filter(({ isAccepted }) => isAccepted).map((item): [string, string] => [`${item.name}, ${quantityText(item.accepted ?? item.declared, item.unit)}`, rupees(item.linePaise)]),
    ...(order.preferencePaise ? [['Extra wishes', rupees(order.preferencePaise)] as [string, string]] : []), ...(bill.pickupPaise ? [['Pickup', rupees(bill.pickupPaise)] as [string, string]] : []), ...(bill.returnPaise ? [['Return', rupees(bill.returnPaise)] as [string, string]] : []),
    ...(bill.platformPaise ? [['Platform fee', rupees(bill.platformPaise)] as [string, string]] : []), ...(bill.discountPaise ? [['Coupon', rupees(-bill.discountPaise)] as [string, string]] : []), ['Total', rupees(bill.totalPaise)], ['Paid', rupees(order.paidPaise)],
    ...(order.refundPaise ? [['Given back', rupees(order.refundPaise)] as [string, string]] : []), ['Still to pay', rupees(order.duePaise)],
  ]
  return [order.shop.name, order.shop.address, '', ...lines.map(([name, value]) => `${name}: ${value}`)].join('\n')
}

const styles = themed(() => ({
  line: { borderTopColor: color.line, borderTopWidth: 1, gap: 3, paddingTop: 8 },
  photo: { borderRadius: 12, height: 74, marginRight: 8, width: 74 },
  actions: { gap: 14, paddingBottom: 12 },
  stars: { flexDirection: 'row', gap: 10, justifyContent: 'center', paddingVertical: 8 },
}))
