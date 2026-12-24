import { useCallback, useState } from 'react'
import { Alert, FlatList, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodOrderSchema, menuSchema } from '@shared/contracts/food'
import type { FoodOrderDto } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Button, Icon, Label, color } from '../../ui'
import { BillCard } from './Cart'
import { Option } from './Customize'
import { describeStatus, isCancelled, isLive, reorder, rupees, showDate, stepOf, steps } from './model'
import { Chip, Failed, FoodMark, Header, IconButton, Loading, Notice, Sheet, TextLink, Words, box, icons, text } from './parts'
import { useFood } from './store'
import { messageOf, useLoad } from './useLoad'

const PAGE = 20
const listSchema = z.array(foodOrderSchema)
const fetchPage = (before = '') =>
  api(`/food/orders?limit=${PAGE}${before && `&before=${encodeURIComponent(before)}`}`, listSchema)
const fetchFirst = () => fetchPage()

export function Orders() {
  const { back, open } = useFood()
  const { bottom } = useSafeAreaInsets()
  const { data: first, error, reload } = useLoad(fetchFirst, 30_000)
  const [older, setOlder] = useState<FoodOrderDto[]>([])
  const [ended, setEnded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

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

  return (
    <>
      <Header onBack={back} title="Your orders" />
      <FlatList
        ListEmptyComponent={
          first ? (
            <Notice action={{ label: 'Find food', onPress: back }} icon={icons.receipt} title="No orders yet" />
          ) : error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : (
            <Loading />
          )
        }
        ListFooterComponent={
          hasMore ? (
            <View style={styles.more}>
              <Chip label={loading ? 'Loading...' : 'Show older orders'} onPress={() => void loadMore()} />
            </View>
          ) : undefined
        }
        contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}
        data={orders}
        keyExtractor={(order) => order.id}
        refreshControl={
          <RefreshControl colors={[color.purple]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={color.purple} />
        }
        renderItem={({ item: order }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => open({ name: 'order', id: order.id })}
            style={({ pressed }) => [box.card, pressed && styles.pressed]}
          >
            <View style={box.between}>
              <Label adjustsFontSizeToFit={false} style={[text.strong, box.fill]}>
                {order.restaurant.name}
              </Label>
              <Label style={text.strong}>{rupees(order.bill.totalPaise)}</Label>
            </View>
            <Words>{order.lines.map((line) => `${line.quantity} × ${line.name}`).join(', ')}</Words>
            <View style={box.between}>
              <Label style={[styles.status, isLive(order.status) && styles.liveStatus, isCancelled(order.status) && styles.offStatus]}>
                {isLive(order.status) ? steps[stepOf(order.status)] : isCancelled(order.status) ? 'Cancelled' : 'Delivered'}
              </Label>
              <Label style={text.small}>{showDate(order.createdAt)}</Label>
            </View>
          </Pressable>
        )}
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
        <Loading />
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
  const step = stepOf(order.status)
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

  return (
    <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
      {error && <Words style={text.error}>{error} Showing the last known status.</Words>}
      <View accessibilityLiveRegion="polite" style={box.card}>
        <Words style={[text.title, isCancelled(order.status) && styles.offStatus]}>{describeStatus(order.status)}</Words>
        {isCancelled(order.status) && reason ? <Words>{reason}</Words> : null}
        {step >= 0 && (
          <View style={styles.steps}>
            {steps.map((name, i) => (
              <View key={name} style={styles.step}>
                <View style={[styles.stepBar, i <= step && styles.stepDone]} />
                <Label style={[styles.stepName, i <= step && styles.stepNameDone]}>{name}</Label>
              </View>
            ))}
          </View>
        )}
      </View>

      {live && order.deliveryOtp && (
        <View style={[box.card, box.row, styles.otp]}>
          <View style={box.fill}>
            <Label style={styles.otpTitle}>Delivery code</Label>
            <Words style={styles.otpText}>Tell it to the delivery partner only when you have your food.</Words>
          </View>
          <Label accessibilityLabel={order.deliveryOtp.split('').join(' ')} style={styles.otpCode}>
            {order.deliveryOtp}
          </Label>
        </View>
      )}

      {order.driver && live && (
        <View style={[box.card, box.row]}>
          <Icon size={24} source={icons.bike} tint={color.purple} />
          <View style={box.fill}>
            <Label style={text.strong}>{order.driver.name}</Label>
            <Words>Delivery partner{order.driver.vehicleNumber && ` · ${order.driver.vehicleNumber}`}</Words>
          </View>
          <IconButton
            icon={icons.phone}
            label={`Call ${order.driver.name}`}
            onPress={() => call(order.driver?.phone ?? '')}
            tint={color.purple}
          />
        </View>
      )}

      <View style={box.card}>
        <View style={box.row}>
          <View style={box.fill}>
            <Words style={text.strong}>{order.restaurant.name}</Words>
            <Words style={text.small}>{order.restaurant.address}</Words>
          </View>
          {live && (
            <IconButton
              icon={icons.phone}
              label="Call the restaurant"
              onPress={() => call(order.restaurant.phone)}
              tint={color.purple}
            />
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

      <BillCard bill={order.bill} total={live ? 'To pay' : 'Total'} />

      <View style={box.card}>
        <Words style={text.strong}>Delivery address</Words>
        <Words>
          {[order.address.line, order.address.landmark, `${order.address.city} ${order.address.pincode}`].filter(Boolean).join(', ')}
        </Words>
        <Words style={text.small}>
          Ordered {showDate(order.createdAt)} · {order.paymentStatus === 'paid' ? 'Paid in cash' : live ? 'Pay cash on delivery' : 'Nothing to pay'}
        </Words>
      </View>

      {!live && <Button busy={busy} icon={icons.bag} label="Order again" onPress={() => void again()} />}
      {order.next.includes('cancelled_by_customer') && (
        <View style={styles.more}>
          <TextLink label="Cancel this order" onPress={() => setCancelling(true)} tint={color.error} />
        </View>
      )}
      {cancelling && <Cancel id={order.id} onChanged={onChanged} onClose={() => setCancelling(false)} />}
    </ScrollView>
  )
}

const reasons = ['I ordered by mistake', 'I want to change my order', 'It is taking too long', 'Something else']

function Cancel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cancel = async () => {
    setBusy(true)
    try {
      await api(`/food/orders/${id}/cancel`, foodOrderSchema, { body: { reason }, method: 'POST' })
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
    await onChanged()
  }
  return (
    <Sheet
      footer={<Button busy={busy} disabled={!reason} icon={icons.close} label="Cancel order" onPress={() => void cancel()} />}
      onClose={onClose}
      title="Why are you cancelling?"
    >
      <View accessibilityRole="radiogroup">
        {reasons.map((name) => (
          <Option key={name} label={name} on={name === reason} onPress={() => setReason(name)} role="radio" />
        ))}
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  more: { alignItems: 'center', paddingVertical: 8 },
  status: { color: '#0B7A4B', fontSize: 13, fontWeight: '700' },
  liveStatus: { color: color.purple },
  offStatus: { color: color.error },

  steps: { flexDirection: 'row', gap: 5, marginTop: 4 },
  step: { flex: 1, gap: 6 },
  stepBar: { backgroundColor: color.line, borderRadius: 3, height: 5 },
  stepDone: { backgroundColor: color.purple },
  stepName: { color: color.textMuted, fontSize: 10.5, textAlign: 'center' },
  stepNameDone: { color: color.purple, fontWeight: '700' },

  otp: { backgroundColor: color.purple, borderColor: color.purple },
  otpTitle: { color: color.white, fontSize: 15, fontWeight: '700' },
  otpText: { color: '#DCCFFF', fontSize: 12.5 },
  otpCode: { color: color.yellow, fontSize: 27, fontWeight: '800', letterSpacing: 4 },

  line: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  lineName: { color: color.text, fontSize: 14, fontWeight: '600' },
})
