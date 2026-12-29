import { useCallback, useState } from 'react'
import { Alert, FlatList, Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodOrderSchema, menuSchema, reviewSchema } from '@shared/contracts/food'
import type { FoodOrderDto, FoodState } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Appear, Icon, Label } from '../../ui'
import { BookingList, useTables } from './Booking'
import { BillCard } from './Cart'
import { mapLink } from './Dining'
import { describePayment, describeStatus, isCancelled, isLive, reorder, rupees, showDate, stepOf, stepsOf } from './model'
import { box, Btn, CancelSheet, Chip, Chips, f, Failed, FoodMark, Header, IconButton, icons, Notice, Press, SectionTitle, SkeletonList, StatusPill, text, TextLink, Tile, Timeline, Words } from './parts'
import { Rate } from './Rate'
import { useFood } from './store'
import { messageOf, useLoad } from '../../kit/useLoad'

const PAGE = 20
const listSchema = z.array(foodOrderSchema)
const fetchPage = (before = '') =>
  api(`/food/orders?limit=${PAGE}${before && `&before=${encodeURIComponent(before)}`}`, listSchema)
const fetchFirst = () => fetchPage()

const groups = {
  All: () => true,
  Active: isLive,
  Completed: (status: FoodState) => status === 'delivered',
  Cancelled: isCancelled,
}
type Group = keyof typeof groups

const tabs = ['Orders', 'Bookings'] as const

/** What the customer ordered for home, and the tables they booked with their bills. */
export function Orders({ title = 'Orders', onBack, onOrder }: { title?: string; onBack: () => void; onOrder?: () => void }) {
  const tables = useTables(true)
  const [tab, setTab] = useState<(typeof tabs)[number]>('Orders')
  return (
    <>
      <Header onBack={onBack} title={title} />
      <View style={styles.top}>
        <View accessibilityRole="tablist" style={styles.tabs}>
          {tabs.map((name) => (
            <Press accessibilityRole="tab" accessibilityState={{ selected: name === tab }} key={name} onPress={() => setTab(name)} style={[styles.tab, name === tab && styles.tabOn]}>
              <Label style={[styles.tabText, name === tab && styles.tabTextOn]}>{name}</Label>
            </Press>
          ))}
        </View>
      </View>
      {tab === 'Bookings' ? <BookingList tables={tables} /> : <FoodOrders onOrder={onOrder} />}
    </>
  )
}

function FoodOrders({ onOrder }: { onOrder: (() => void) | undefined }) {
  const { open, tabSpace } = useFood()
  const { bottom } = useSafeAreaInsets()
  const { data: first, error, reload } = useLoad(fetchFirst, 30_000, 'food:orders')
  const [older, setOlder] = useState<FoodOrderDto[]>([])
  const [ended, setEnded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [group, setGroup] = useState<Group>('All')

  const seen = new Set(first?.map(({ id }) => id))
  const orders = [...(first ?? []), ...older.filter(({ id }) => !seen.has(id))]
  const hasMore = !ended && (first?.length ?? 0) === PAGE

  const loadMore = async () => {
    if (!hasMore || loading) return
    setLoading(true)
    try {
      const next = await fetchPage(orders.at(-1)?.createdAt)
      setOlder((now) => [...now, ...next])
      setEnded(next.length < PAGE)
    } catch (e) {
      Alert.alert('Could not load more orders', messageOf(e))
    }
    setLoading(false)
  }
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  const shown = orders.filter((order) => groups[group](order.status))

  return (
    <>
      <View style={styles.rail}>
        <Chips>
          {(Object.keys(groups) as Group[]).map((name) => (
            <Chip key={name} label={name} on={name === group} onPress={() => setGroup(name)} />
          ))}
        </Chips>
      </View>
      <FlatList
        ListEmptyComponent={
          first ? (
            orders.length ? (
              <Notice icon={icons.receipt} title={`No ${group.toLowerCase()} orders`} />
            ) : (
              <Notice action={onOrder && { label: 'Order now', onPress: onOrder }} icon={icons.receipt} title="No food orders yet" />
            )
          ) : error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : (
            <SkeletonList heights={[132, 132, 132]} />
          )
        }
        ListFooterComponent={
          hasMore ? (
            <View style={styles.more}>
              <Chip label={loading ? 'Loading...' : 'Show older orders'} onPress={() => void loadMore()} />
            </View>
          ) : undefined
        }
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + 24 }]}
        data={shown}
        keyExtractor={(order) => order.id}
        refreshControl={
          <RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />
        }
        renderItem={({ item: order, index }) => {
          const live = isLive(order.status)
          const count = order.lines.reduce((sum, line) => sum + line.quantity, 0)
          return (
            <Appear delay={Math.min(index, 5) * 40}>
              <Press onPress={() => open({ name: 'order', id: order.id })} style={styles.card}>
                <View style={box.between}>
                  <View style={styles.kind}>
                    <Icon size={12} source={icons.utensils} tint={f.sub} />
                    <Label style={styles.kindText}>{order.isTakeaway ? 'TAKEAWAY' : 'FOOD'} · {order.number}</Label>
                  </View>
                  <StatusPill
                    label={live ? (stepsOf(order.isTakeaway)[stepOf(order.status, order.isTakeaway)] ?? 'Active') : isCancelled(order.status) ? 'Cancelled' : order.isTakeaway ? 'Collected' : 'Delivered'}
                    tone={live ? 'live' : isCancelled(order.status) ? 'off' : 'done'}
                  />
                </View>
                <View style={box.row}>
                  <Tile icon={icons.store} size={52} />
                  <View style={box.fill}>
                    <Label adjustsFontSizeToFit={false} style={styles.shop}>
                      {order.restaurant.name}
                    </Label>
                    <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.dishes}>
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
                    <View style={styles.right}>
                      <Icon size={13} source={icons.chevron} tint={live ? f.white : f.red} />
                    </View>
                  </View>
                </View>
              </Press>
            </Appear>
          )
        }}
        showsVerticalScrollIndicator={false}
      />
    </>
  )
}

/** One order: where it is, the code for the door, who brings it, and the bill. */
export function OrderPage({ id }: { id: string }) {
  const { back } = useFood()
  const [done, setDone] = useState(false)
  const load = useCallback(async () => {
    const order = await api(`/food/orders/${id}`, foodOrderSchema)
    setDone(!isLive(order.status))
    return order
  }, [id])
  const { data: order, error, reload } = useLoad(load, done ? 0 : 10_000)

  return (
    <>
      <Header onBack={back} title={order ? `Order ${order.number}` : 'Order'} />
      {order ? (
        <Details error={error} onChanged={reload} order={order} />
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <SkeletonList heights={[130, 150, 220]} />
      )}
    </>
  )
}

const call = (phone: string) => void Linking.openURL(`tel:${phone}`).catch(() => Alert.alert('Call this number', phone))

function Details({ order, error, onChanged }: { order: FoodOrderDto; error: string | undefined; onChanged: () => Promise<void> }) {
  const { add, reset } = useFood()
  const { bottom } = useSafeAreaInsets()
  const [cancelling, setCancelling] = useState(false)
  const [busy, setBusy] = useState(false)
  const { isTakeaway } = order
  const steps = stepsOf(isTakeaway)
  const step = stepOf(order.status, isTakeaway)
  const payment = describePayment(order)
  const live = isLive(order.status)
  const reason = order.events.at(-1)?.reason

  const again = async () => {
    setBusy(true)
    try {
      const menu = await api(`/food/restaurants/${order.restaurant.id}`, menuSchema)
      const { lines, missing } = reorder(order, menu)
      if (lines.length === 0) {
        Alert.alert('Not available now', 'None of these dishes can be ordered right now.')
      } else {
        add(menu.restaurant, lines, () => {
          reset({ name: 'cart' })
          if (missing.length > 0) Alert.alert('Some dishes are not available', `Left out: ${missing.join(', ')}.`)
        })
      }
    } catch (e) {
      Alert.alert('Could not order again', messageOf(e))
    }
    setBusy(false)
  }

  const tone = live ? f.red : isCancelled(order.status) ? f.text : f.success
  const total = order.lines.reduce((sum, line) => sum + line.quantity, 0)

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {error && <Words style={text.error}>{error} Showing the last known status.</Words>}
      <View accessibilityLiveRegion="polite" style={[styles.hero, { backgroundColor: tone }]}>
        <View style={box.row}>
          <View style={styles.heroIcon}>
            <Icon size={18} source={live ? icons.clock : isCancelled(order.status) ? icons.close : icons.check} tint={f.white} />
          </View>
          <Label style={styles.heroLabel}>Status</Label>
        </View>
        <Words style={styles.heroTitle}>{describeStatus(order.status, isTakeaway)}</Words>
        <Words style={styles.heroText}>
          {isCancelled(order.status) && reason ? reason : `${order.restaurant.name} · ${total} ${total === 1 ? 'item' : 'items'}`}
        </Words>
        {step >= 0 && (
          <View style={styles.bars}>
            {steps.map((name, i) => (
              <View key={name} style={[styles.bar, i <= step && styles.barDone]} />
            ))}
          </View>
        )}
      </View>

      {order.status === 'delivered' && (
        <Rate
          onChanged={onChanged}
          onSend={(said) => api(`/food/orders/${order.id}/review`, reviewSchema, { body: said, method: 'POST' })}
          question={`How was your order from ${order.restaurant.name}?`}
          review={order.review}
        />
      )}

      {live && order.deliveryOtp && (
        <View accessible style={styles.otp}>
          <Label style={styles.otpLabel}>Delivery code</Label>
          <Label accessibilityLabel={order.deliveryOtp.split('').join(' ')} style={styles.otpCode}>
            {order.deliveryOtp}
          </Label>
          <Words style={styles.otpText}>Tell it to the delivery partner only when you have your food.</Words>
        </View>
      )}

      {live && isTakeaway && (
        <View accessible style={styles.otp}>
          <Label style={styles.otpLabel}>Order number</Label>
          <Label accessibilityLabel={order.number.split('').join(' ')} style={styles.number}>
            {order.number}
          </Label>
          <Words style={styles.otpText}>
            {order.paymentStatus === 'paid'
              ? 'Say it at the restaurant to get your food. It is already paid.'
              : `Say it at the restaurant to get your food, and pay ${rupees(order.bill.totalPaise)} there.`}
          </Words>
        </View>
      )}

      {order.driver && live && (
        <View style={[styles.card, box.row]}>
          <View style={styles.initial}>
            <Label style={styles.initialText}>{order.driver.name.trim().charAt(0).toUpperCase() || 'D'}</Label>
          </View>
          <View style={box.fill}>
            <Label style={text.small}>Delivery partner</Label>
            <Label adjustsFontSizeToFit={false} style={styles.strong}>
              {order.driver.name}
            </Label>
            {order.driver.vehicleNumber !== '' && <Label style={text.small}>{order.driver.vehicleNumber}</Label>}
          </View>
          <Press accessibilityLabel={`Call ${order.driver.name}`} onPress={() => call(order.driver?.phone ?? '')} style={styles.call}>
            <Icon size={18} source={icons.phone} tint={f.white} />
          </Press>
        </View>
      )}

      {step >= 0 && (
        <>
          <SectionTitle title="Progress" />
          <View style={styles.card}>
            <Timeline names={steps} step={step} />
          </View>
        </>
      )}

      <SectionTitle title={`Items (${total})`} />
      <View style={styles.card}>
        <View style={box.row}>
          <Tile icon={icons.store} size={36} />
          <View style={box.fill}>
            <Words style={styles.strong}>{order.restaurant.name}</Words>
            <Words style={text.small}>{order.restaurant.address}</Words>
          </View>
          {live && (
            <IconButton icon={icons.phone} label="Call the restaurant" onPress={() => call(order.restaurant.phone)} tint={f.red} />
          )}
        </View>
        {order.lines.map((line, i) => (
          <View key={i} style={styles.line}>
            <FoodMark type={line.foodType} />
            <View style={box.fill}>
              <Words style={styles.lineName}>
                {line.quantity} × {line.name}
                {line.variantName && ` (${line.variantName})`}
              </Words>
              {line.addons.length > 0 && <Words style={text.small}>{line.addons.map((a) => a.name).join(', ')}</Words>}
            </View>
            <Label style={styles.lineName}>
              {rupees(line.quantity * (line.pricePaise + line.addons.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0)))}
            </Label>
          </View>
        ))}
        {order.note !== '' && <Words>Note: {order.note}</Words>}
      </View>

      <SectionTitle title={isTakeaway ? 'Collect from' : 'Delivery address'} />
      <View style={[styles.card, box.row]}>
        <Tile icon={icons.pin} size={36} />
        <View style={box.fill}>
          <Words style={styles.strong}>
            {[order.address.line, order.address.landmark, `${order.address.city} ${order.address.pincode}`].filter(Boolean).join(', ')}
          </Words>
          <Words style={text.small}>Ordered {showDate(order.createdAt)}</Words>
        </View>
        {live && isTakeaway && (
          <TextLink
            label="Directions"
            onPress={() => void Linking.openURL(mapLink(order.restaurant)).catch(() => Alert.alert('Could not open the map', order.restaurant.address))}
          />
        )}
      </View>

      <SectionTitle title="Bill details" />
      <BillCard bill={order.bill} total={live && order.paymentStatus === 'due' ? 'To pay' : 'Total'} />
      <View style={[styles.card, box.row]}>
        <Tile icon={icons.wallet} size={36} />
        <View style={box.fill}>
          <Label style={styles.strong}>{payment.way}</Label>
          <Label style={text.small}>{payment.state}</Label>
        </View>
      </View>

      {!live && <Btn busy={busy} icon={icons.bag} label="Order again" onPress={() => void again()} />}
      {order.next.includes('cancelled_by_customer') && (
        <Press onPress={() => setCancelling(true)} style={styles.cancel}>
          <Label style={styles.cancelText}>Cancel order</Label>
        </Press>
      )}
      {cancelling && (
        <CancelSheet
          label="Cancel order"
          onCancel={(why) =>
            api(`/food/orders/${order.id}/cancel`, foodOrderSchema, { body: { reason: why }, method: 'POST' }).finally(onChanged)
          }
          onClose={() => setCancelling(false)}
          reasons={reasons}
        />
      )}
    </ScrollView>
  )
}

const reasons = ['I ordered by mistake', 'I want to change my order', 'It is taking too long', 'Something else']

const styles = StyleSheet.create({
  more: { alignItems: 'center', paddingVertical: 8 },
  top: { gap: 10, paddingBottom: 10, paddingHorizontal: 16 },
  tabs: { backgroundColor: f.chip, borderColor: f.line, borderRadius: 24, borderWidth: 1, flexDirection: 'row', height: 46, padding: 4 },
  tab: { alignItems: 'center', borderColor: 'transparent', borderRadius: 20, borderWidth: 1.5, flex: 1, justifyContent: 'center' },
  tabOn: { backgroundColor: f.white, borderColor: f.red },
  tabText: { color: f.sub, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: f.text, fontWeight: '700' },
  rail: { paddingBottom: 10, paddingHorizontal: 16 },
  content: { gap: 12, padding: 16, paddingTop: 4 },
  card: {
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 20,
    borderWidth: 1,
    boxShadow: '0px 4px 10px #0000000F',
    gap: 10,
    padding: 14,
  },
  right: { transform: [{ rotate: '-90deg' }] },
  strong: { color: f.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },

  kind: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  kindText: { color: f.sub, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  shop: { color: f.text, fontSize: 16, fontWeight: '700' },
  dishes: { color: f.sub, fontSize: 12, lineHeight: 17, marginTop: 3 },
  rule: { backgroundColor: f.line, height: 1, marginVertical: 2 },
  date: { color: f.sub, fontSize: 12, fontWeight: '500' },
  amount: { color: f.text, fontSize: 17, fontWeight: '800' },
  go: {
    alignItems: 'center',
    backgroundColor: f.tint,
    borderRadius: 18,
    flexDirection: 'row',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 14,
  },
  goLive: { backgroundColor: f.red },
  goText: { color: f.red, fontSize: 13, fontWeight: '700' },
  goTextLive: { color: f.white },

  hero: { borderRadius: 22, padding: 16 },
  heroIcon: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF38',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  heroLabel: { color: f.white, fontSize: 12, fontWeight: '600' },
  heroTitle: { color: f.white, fontSize: 21, fontWeight: '700', lineHeight: 27, marginTop: 10 },
  heroText: { color: '#FFFFFFE6', fontSize: 13, marginTop: 2 },
  bars: { flexDirection: 'row', gap: 4, marginTop: 14 },
  bar: { backgroundColor: '#FFFFFF4D', borderRadius: 2, flex: 1, height: 4 },
  barDone: { backgroundColor: f.white },

  otp: {
    alignItems: 'center',
    backgroundColor: '#FFF9D9',
    borderColor: f.gold,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  otpLabel: { color: f.sub, fontSize: 12 },
  otpCode: { color: f.text, fontSize: 32, fontWeight: '700', letterSpacing: 8 },
  number: { color: f.text, fontSize: 26, fontWeight: '700', letterSpacing: 3 },
  otpText: { fontSize: 12, textAlign: 'center' },

  initial: {
    alignItems: 'center',
    backgroundColor: f.red,
    borderRadius: 23,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  initialText: { color: f.white, fontSize: 20, fontWeight: '700' },
  call: {
    alignItems: 'center',
    backgroundColor: f.success,
    borderRadius: 21,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },

  line: { alignItems: 'center', borderTopColor: f.line, borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingTop: 10 },
  lineName: { color: f.text, fontSize: 14, fontWeight: '600' },

  cancel: {
    alignItems: 'center',
    backgroundColor: f.dangerTint,
    borderRadius: 25,
    height: 50,
    justifyContent: 'center',
    marginTop: 6,
  },
  cancelText: { color: f.danger, fontSize: 15, fontWeight: '600' },
})
