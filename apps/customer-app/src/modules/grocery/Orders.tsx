import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Animated, Easing, FlatList, Linking, RefreshControl, ScrollView, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { groceryOrderSchema, reviewSchema } from '@shared/contracts/grocery'
import type { GroceryOrderDto, GroceryState } from '@shared/contracts/grocery'
import { z } from 'zod'
import { api } from '../../api'
import { rupees, showDate } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { BillCard } from './Cart'
import { describeStatus, isCancelled, isLive, reorder, stepOf, steps } from './model'
import { Arrow, Bone, Btn, Chip, Failed, Field, Header, Notice, Press, SectionHead, Sheet, Stars, StatusPill, Tile, Timeline, Words, box, g, icons, text } from './parts'
import { fetchShelf, forgetShelves } from './shelves'
import { useGrocery } from './store'

/** The latest 100. */
const fetchOrders = () => api('/grocery/orders?limit=100', z.array(groceryOrderSchema))

const groups = {
  'All status': () => true,
  Active: isLive,
  Completed: (status: GroceryState) => status === 'delivered',
  Cancelled: isCancelled,
}
type Group = keyof typeof groups
const countItems = (order: GroceryOrderDto) => order.lines.reduce((sum, line) => sum + line.quantity, 0)

export function Orders() {
  const { back, open, tabSpace } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const { data: orders, error, reload } = useLoad(fetchOrders, 30_000, 'grocery:orders')
  const [group, setGroup] = useState<Group>('All status')
  const [refreshing, setRefreshing] = useState(false)
  const shown = (orders ?? []).filter((order) => groups[group](order.status))
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  return (
    <View style={box.page}>
      <Header onBack={back} title="Grocery Orders" />
      <View>
        <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false}>
          {(Object.keys(groups) as Group[]).map((name) => (
            <Chip key={name} label={name} on={name === group} onPress={() => setGroup(name)} />
          ))}
        </ScrollView>
      </View>
      <FlatList
        ListEmptyComponent={
          orders ? (
            orders.length ? (
              <Notice icon={icons.receipt} title={`No ${group === 'All status' ? '' : `${group.toLowerCase()} `}orders`} />
            ) : (
              <Notice action={{ label: 'Order now', onPress: back }} icon={icons.package} title="No grocery orders yet" />
            )
          ) : error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : (
            <View accessibilityLabel="Loading" accessible style={styles.loading}>
              {[0, 1, 2].map((i) => (
                <Bone height={132} key={i} radius={20} />
              ))}
            </View>
          )
        }
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + 24 }]}
        data={shown}
        keyExtractor={(order) => order.id}
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={g.green} />}
        renderItem={({ item: order, index }) => {
          const live = isLive(order.status)
          const count = countItems(order)
          return (
            <Appear delay={Math.min(index, 5) * 40}>
              <Press onPress={() => open({ name: 'order', id: order.id })} style={[box.card, styles.order]}>
                <View style={box.between}>
                  <View style={styles.kind}>
                    <Icon size={12} source={icons.basket} tint={g.sub} />
                    <Label style={styles.kindText}>GROCERY · {order.number}</Label>
                  </View>
                  <StatusPill
                    label={live ? (steps[stepOf(order.status)] ?? 'Active') : isCancelled(order.status) ? 'Cancelled' : 'Delivered'}
                    tone={live ? 'live' : isCancelled(order.status) ? 'off' : 'done'}
                  />
                </View>
                <View style={box.row}>
                  <Tile icon={icons.store} size={52} />
                  <View style={box.fill}>
                    <Label adjustsFontSizeToFit={false} style={styles.store}>
                      {order.store.name}
                    </Label>
                    <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.products}>
                      {order.lines.map((line) => `${line.quantity}× ${line.name}`).join(', ')}
                    </Label>
                  </View>
                </View>
                <View style={styles.rule} />
                <View style={box.between}>
                  <View>
                    <Label style={styles.date}>{showDate(order.createdAt)}</Label>
                    <Label style={styles.amount}>
                      {rupees(order.bill.totalPaise)}
                      <Label style={styles.date}>
                        {' '}
                        · {count} {count === 1 ? 'item' : 'items'}
                      </Label>
                    </Label>
                  </View>
                  <View style={[styles.go, live && styles.goLive]}>
                    <Label style={[styles.goText, live && styles.goTextLive]}>{live ? 'Track order' : 'View details'}</Label>
                    <Arrow size={13} tint={live ? g.white : g.dark} to="right" />
                  </View>
                </View>
              </Press>
            </Appear>
          )
        }}
        showsVerticalScrollIndicator={false}
      />
    </View>
  )
}

export function OrderPage({ id }: { id: string }) {
  const { back } = useGrocery()
  const [done, setDone] = useState(false)
  const load = useCallback(async () => {
    const order = await api(`/grocery/orders/${id}`, groceryOrderSchema)
    setDone(!isLive(order.status))
    return order
  }, [id])
  const { data: order, error, reload } = useLoad(load, done ? 0 : 10_000)
  return (
    <View style={box.page}>
      <Header onBack={back} title={order ? (isLive(order.status) ? 'Track order' : 'Order details') : 'Order'} />
      {order ? (
        <Details error={error} onChanged={reload} order={order} />
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <View accessibilityLabel="Loading" accessible style={styles.loading}>
          <Bone height={120} radius={22} />
          <Bone height={150} radius={22} />
        </View>
      )}
    </View>
  )
}

const reasons = ['I ordered by mistake', 'I want to change my order', 'It is taking too long', 'Something else']

function Details({ order, error, onChanged }: { order: GroceryOrderDto; error: string | undefined; onChanged: () => Promise<void> }) {
  const { add, reset } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const [cancelling, setCancelling] = useState(false)
  const [busy, setBusy] = useState(false)
  const live = isLive(order.status)
  const off = isCancelled(order.status)
  const step = stepOf(order.status)
  const reason = order.events.at(-1)?.reason
  const count = countItems(order)

  const again = async () => {
    setBusy(true)
    try {
      forgetShelves() // today's prices and stock
      const { store, products } = await fetchShelf(order.store.id)
      const { lines, missing } = reorder(order, products)
      if (lines.length === 0) {
        Alert.alert('Not available now', 'None of these products can be ordered right now.')
      } else {
        add(store, lines, () => {
          reset({ name: 'cart' })
          if (missing.length > 0) Alert.alert('Some products are not available', `Left out: ${missing.join(', ')}.`)
        })
      }
    } catch (e) {
      Alert.alert('Could not order again', messageOf(e))
    }
    setBusy(false)
  }
  const call = () => void Linking.openURL(`tel:${order.store.phone}`).catch(() => Alert.alert('Call this number', order.store.phone))

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]} showsVerticalScrollIndicator={false}>
      {error && <Words style={text.error}>{error} Showing the last known status.</Words>}
      <View accessibilityLiveRegion="polite" style={[styles.hero, { backgroundColor: live ? g.green : off ? g.danger : g.dark }]}>
        <View style={box.row}>
          <View style={styles.heroIcon}>
            <Icon size={18} source={live ? icons.clock : off ? icons.close : icons.check} tint={g.white} />
          </View>
          <Label style={styles.heroLabel}>Status</Label>
        </View>
        <Words style={styles.heroTitle}>{describeStatus(order.status)}</Words>
        <Words style={styles.heroText}>{off && reason ? reason : `${order.store.name} · ${count} ${count === 1 ? 'item' : 'items'}`}</Words>
        {step >= 0 && (
          <View style={styles.bars}>
            {steps.map((name, i) => (
              <View key={name} style={[styles.bar, i <= step && styles.barDone]} />
            ))}
          </View>
        )}
      </View>

      {live && order.deliveryOtp && (
        <View accessible style={styles.otp}>
          <Label style={text.small}>Delivery code</Label>
          <Label accessibilityLabel={order.deliveryOtp.split('').join(' ')} style={styles.otpCode}>
            {order.deliveryOtp}
          </Label>
          <Words style={styles.otpText}>Tell it to the delivery partner only when you have your groceries.</Words>
        </View>
      )}

      {order.status === 'delivered' && <Rate onChanged={onChanged} order={order} />}

      {step >= 0 && (
        <>
          <SectionHead title="Progress" />
          <View style={box.card}>
            <Timeline names={steps} step={step} />
          </View>
        </>
      )}

      <SectionHead title={`Items (${count})`} />
      <View style={box.card}>
        <View style={box.row}>
          <Tile icon={icons.store} size={36} />
          <View style={box.fill}>
            <Words style={text.strong}>{order.store.name}</Words>
            <Words style={text.small}>{order.store.address}</Words>
          </View>
          {live && (
            <Press accessibilityLabel="Call the store" onPress={call} style={styles.call}>
              <Icon size={18} source={icons.phone} tint={g.white} />
            </Press>
          )}
        </View>
        {order.lines.map((line) => (
          <View key={line.packId} style={styles.line}>
            <View style={box.fill}>
              <Words style={styles.lineName}>
                {line.quantity} × {line.name}
              </Words>
              <Words style={text.small}>{line.packLabel}</Words>
            </View>
            <Label style={styles.lineName}>{rupees(line.quantity * line.pricePaise)}</Label>
          </View>
        ))}
        {order.note !== '' && <Words>Note: {order.note}</Words>}
      </View>

      <SectionHead title="Delivery address" />
      <View style={[box.card, box.row]}>
        <Tile icon={icons.pin} size={36} />
        <View style={box.fill}>
          <Words style={text.strong}>
            {[order.address.line, order.address.landmark, `${order.address.city} ${order.address.pincode}`].filter(Boolean).join(', ')}
          </Words>
          <Words style={text.small}>Ordered {showDate(order.createdAt)}</Words>
        </View>
      </View>

      <SectionHead title="Bill details" />
      <BillCard bill={order.bill} total={live ? 'To Pay' : 'Total'} />
      <View style={[box.card, box.row]}>
        <Tile icon={icons.wallet} size={36} />
        <View style={box.fill}>
          <Label style={text.strong}>Cash</Label>
          <Label style={text.small}>{order.paymentStatus === 'paid' ? 'Paid in cash' : live ? 'Pay on delivery' : 'Nothing to pay'}</Label>
        </View>
      </View>

      {!live && <Btn busy={busy} label="Reorder" onPress={() => void again()} />}
      {order.next.includes('cancelled_by_customer') && <Btn label="Cancel order" onPress={() => setCancelling(true)} tone="danger" />}
      {cancelling && (
        <CancelSheet
          onCancel={(why) =>
            api(`/grocery/orders/${order.id}/cancel`, groceryOrderSchema, { body: { reason: why }, method: 'POST' }).finally(onChanged)
          }
          onClose={() => setCancelling(false)}
        />
      )}
    </ScrollView>
  )
}

/** Asks once how a delivered order was. After that it shows what the customer said. */
function Rate({ order, onChanged }: { order: GroceryOrderDto; onChanged: () => Promise<void> }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  // Kept here too, so the card does not ask again when the order cannot be read again.
  const [sent, setSent] = useState<GroceryOrderDto['review']>(null)
  const review = order.review ?? sent

  const submit = async () => {
    setBusy(true)
    setProblem('')
    try {
      const said = { comment: comment.trim(), rating }
      await api(`/grocery/orders/${order.id}/review`, reviewSchema, { body: said, method: 'POST' })
      forgetShelves() // the store shows its new rating the next time it opens
      setSent(said)
      await onChanged()
    } catch (e) {
      setProblem(messageOf(e))
    }
    setBusy(false)
  }

  if (review) {
    return (
      <View style={box.card}>
        <Label style={text.strong}>Your rating</Label>
        <Stars size={22} value={review.rating} />
        {review.comment !== '' && <Words>{review.comment}</Words>}
      </View>
    )
  }
  return (
    <View style={box.card}>
      <Label style={text.strong}>Rate your experience</Label>
      <Words style={text.small}>How was your order from {order.store.name}?</Words>
      <Stars onPick={setRating} size={34} value={rating} />
      {rating > 0 && (
        <>
          <Field
            label="Add a comment (optional)"
            maxLength={500}
            multiline
            onChangeText={setComment}
            placeholder="What did you like, and what not?"
            value={comment}
          />
          {problem !== '' && (
            <View accessibilityLiveRegion="polite">
              <Words style={text.error}>{problem}</Words>
            </View>
          )}
          <Btn busy={busy} label="Submit" onPress={() => void submit()} />
        </>
      )}
    </View>
  )
}

/** Asks why before the order is cancelled. `onCancel` throws when the server refuses. */
function CancelSheet({ onClose, onCancel }: { onClose: () => void; onCancel: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cancel = async () => {
    setBusy(true)
    try {
      await onCancel(reason)
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!reason} label="Cancel order" onPress={() => void cancel()} />} onClose={onClose} title="Why are you cancelling?">
      <View accessibilityRole="radiogroup">
        {reasons.map((name) => (
          <Press accessibilityRole="radio" accessibilityState={{ checked: name === reason }} key={name} onPress={() => setReason(name)} style={styles.reason}>
            <View style={[styles.ring, name === reason && styles.ringOn]}>{name === reason && <View style={styles.dot} />}</View>
            <Words style={styles.reasonName}>{name}</Words>
          </Press>
        ))}
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const paper = Array.from({ length: 22 }, (_, i) => ({
  left: ((i * 37) % 100) / 100,
  shade: [g.green, g.gold, g.bright, '#FF7AB6', '#5CC8FF'][i % 5],
  size: 6 + (i % 4) * 2,
  speed: 0.6 + ((i * 13) % 7) / 10,
  turn: i % 2 ? 1 : -1,
}))

/** Shown once, right after the order is placed. */
export function Placed({ id }: { id: string }) {
  const { back, reset } = useGrocery()
  const { top, bottom } = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  const load = useCallback(() => api(`/grocery/orders/${id}`, groceryOrderSchema), [id])
  const { data: order } = useLoad(load)
  const pop = useAnimatedValue(0)
  const fall = useAnimatedValue(0)
  const pieces = useMemo(() => paper, [])

  useEffect(() => {
    Animated.spring(pop, { friction: 5, tension: 70, toValue: 1, useNativeDriver: true }).start()
    Animated.timing(fall, { duration: 2600, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }).start()
  }, [fall, pop])

  return (
    <View style={[box.page, styles.placed, { paddingBottom: bottom + 16, paddingTop: top + 40 }]}>
      <View style={styles.wash} />
      {pieces.map(({ left, shade, size, speed, turn }, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={[
            styles.paper,
            {
              backgroundColor: shade,
              height: size * 1.6,
              left: left * width,
              opacity: fall.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [-40, height * speed] }) },
                { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${turn * 540}deg`] }) },
              ],
              width: size,
            },
          ]}
        />
      ))}
      <View style={styles.middle}>
        <Animated.View style={[styles.halo, { transform: [{ scale: pop }] }]}>
          <View style={styles.haloRing}>
            <View style={styles.haloTick}>
              <Icon size={44} source={icons.check} tint={g.white} />
            </View>
          </View>
        </Animated.View>
        <Label accessibilityRole="header" style={styles.placedTitle}>
          Order placed!
        </Label>
        <Words style={styles.placedHint}>{order ? `${order.store.name} has received your order.` : 'The store has received your order.'}</Words>
        {order ? (
          <View style={[box.card, styles.summary]}>
            {order.lines.slice(0, 4).map((line) => (
              <View key={line.packId} style={box.between}>
                <Words style={styles.rowText}>
                  {line.quantity} × {line.name}
                </Words>
                <Words style={styles.rowText}>{rupees(line.quantity * line.pricePaise)}</Words>
              </View>
            ))}
            {order.lines.length > 4 && <Words>+ {order.lines.length - 4} more</Words>}
            <View style={styles.dashes} />
            <View style={box.between}>
              <Words>Delivering to</Words>
              <Label adjustsFontSizeToFit={false} style={styles.value}>
                {order.address.line}
              </Label>
            </View>
            <View style={box.between}>
              <Words>Order ID</Words>
              <Label style={styles.value}>{order.number}</Label>
            </View>
            <View style={box.between}>
              <Words>Payment</Words>
              <Label style={styles.value}>Cash on delivery</Label>
            </View>
            <View style={styles.dashes} />
            <View style={box.between}>
              <Label style={styles.totalName}>Total</Label>
              <Label style={styles.totalAmount}>{rupees(order.bill.totalPaise)}</Label>
            </View>
          </View>
        ) : (
          <Bone height={190} radius={22} style={styles.summary} />
        )}
      </View>
      <Btn label="Track order" onPress={() => reset({ name: 'order', id })} />
      <View style={styles.gap} />
      <Btn label="Back to groceries" onPress={back} tone="plain" />
    </View>
  )
}

const styles = StyleSheet.create({
  content: { gap: 12, padding: 16, paddingTop: 4 },
  loading: { gap: 12, padding: 16 },
  order: { borderRadius: 20 },
  kind: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  kindText: { color: g.sub, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  store: { color: g.text, fontSize: 16, fontWeight: '700' },
  products: { color: g.sub, fontSize: 12, lineHeight: 17, marginTop: 3 },
  rule: { backgroundColor: g.lineLight, height: 1, marginVertical: 2 },
  date: { color: g.sub, fontSize: 12, fontWeight: '500' },
  amount: { color: g.text, fontSize: 17, fontWeight: '800' },
  go: { alignItems: 'center', backgroundColor: g.tint, borderRadius: 18, flexDirection: 'row', gap: 4, minHeight: 36, paddingHorizontal: 14 },
  goLive: { backgroundColor: g.green },
  goText: { color: g.dark, fontSize: 13, fontWeight: '700' },
  goTextLive: { color: g.white },

  hero: { borderRadius: 22, padding: 16 },
  heroIcon: { alignItems: 'center', backgroundColor: '#FFFFFF38', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  heroLabel: { color: g.white, fontSize: 12, fontWeight: '600' },
  heroTitle: { color: g.white, fontSize: 22, fontWeight: '700', lineHeight: 28, marginTop: 10 },
  heroText: { color: '#FFFFFFE6', fontSize: 13, marginTop: 2 },
  bars: { flexDirection: 'row', gap: 4, marginTop: 14 },
  bar: { backgroundColor: '#FFFFFF4D', borderRadius: 2, flex: 1, height: 4 },
  barDone: { backgroundColor: g.white },
  otp: { alignItems: 'center', backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderRadius: 16, borderWidth: 1, padding: 14 },
  otpCode: { color: g.text, fontSize: 32, fontWeight: '700', letterSpacing: 8 },
  otpText: { fontSize: 12, textAlign: 'center' },
  call: { alignItems: 'center', backgroundColor: g.green, borderRadius: 21, height: 42, justifyContent: 'center', width: 42 },
  line: { alignItems: 'center', borderTopColor: g.lineLight, borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingTop: 10 },
  lineName: { color: g.text, fontSize: 14, fontWeight: '600' },

  reason: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 },
  reasonName: { color: g.text, flex: 1, fontSize: 14 },
  ring: { alignItems: 'center', borderColor: g.line, borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 },
  ringOn: { borderColor: g.green },
  dot: { backgroundColor: g.green, borderRadius: 5, height: 10, width: 10 },

  placed: { paddingHorizontal: 16 },
  wash: { backgroundColor: g.tint, height: '45%', left: 0, position: 'absolute', right: 0, top: 0 },
  paper: { borderRadius: 2, position: 'absolute', top: 0 },
  middle: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 8 },
  halo: { alignItems: 'center', backgroundColor: '#DCFCE7', borderRadius: 84, height: 168, justifyContent: 'center', width: 168 },
  haloRing: {
    alignItems: 'center',
    backgroundColor: g.tint,
    borderColor: g.green,
    borderRadius: 64,
    borderWidth: 1,
    height: 128,
    justifyContent: 'center',
    width: 128,
  },
  haloTick: { alignItems: 'center', backgroundColor: g.green, borderRadius: 44, height: 88, justifyContent: 'center', width: 88 },
  placedTitle: { color: g.text, fontSize: 24, fontWeight: '700', marginTop: 28 },
  placedHint: { fontSize: 14, lineHeight: 20, marginTop: 8, textAlign: 'center' },
  summary: { alignSelf: 'stretch', gap: 8, marginTop: 28, padding: 16 },
  rowText: { color: g.text, flexShrink: 1, fontSize: 14 },
  value: { color: g.text, flexShrink: 1, fontSize: 14, fontWeight: '600', maxWidth: '60%' },
  dashes: { borderColor: g.line, borderStyle: 'dashed', borderTopWidth: 1, marginVertical: 4 },
  totalName: { color: g.text, fontSize: 16, fontWeight: '600' },
  totalAmount: { color: g.green, fontSize: 22, fontWeight: '800' },
  gap: { height: 8 },
})
