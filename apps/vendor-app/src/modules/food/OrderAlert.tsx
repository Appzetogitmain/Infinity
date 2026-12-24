import { useEffect } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, Vibration, View } from 'react-native'
import type { FoodOrderDto } from '@shared/contracts/food'
import { BellRing, ChefHat, Eye, X } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, fs, headerColors, shadow } from '../../theme'
import { Gradient, useNow } from '../../ui'
import { firstName, itemCount, itemSummary, rupees, waited } from './model'

/** Buzz, pause, buzz, a longer pause. Repeats until the order is answered, opened or closed. */
const PATTERN = [0, 700, 400, 700, 1600]

/**
 * A new order, over the top of whatever page is open: its number, dishes and amount, with Accept and View.
 * The phone vibrates until the owner answers, opens or closes it. With several new orders the oldest is shown first.
 * The API gives no time limit for answering, so this shows how long the order has waited and not a countdown.
 */
export function OrderAlert({ queue, vibrate, isBusy, onAccept, onView, onClose }: {
  /** New orders nobody has answered or closed, the one that has waited longest first. */
  queue: FoodOrderDto[]
  vibrate: boolean
  isBusy: boolean
  onAccept: (order: FoodOrderDto) => void
  onView: (order: FoodOrderDto) => void
  onClose: (order: FoodOrderDto) => void
}) {
  const order = queue[0]
  if (!order) return null
  return <Card isBusy={isBusy} more={queue.length - 1} onAccept={onAccept} onClose={onClose} onView={onView} order={order} vibrate={vibrate} />
}

function Card({ order, more, vibrate, isBusy, onAccept, onView, onClose }: {
  order: FoodOrderDto
  more: number
  vibrate: boolean
  isBusy: boolean
  onAccept: (order: FoodOrderDto) => void
  onView: (order: FoodOrderDto) => void
  onClose: (order: FoodOrderDto) => void
}) {
  const { top } = useSafeAreaInsets()
  const now = useNow(1000)
  const count = itemCount(order)

  // This card is on screen only while an order waits, so leaving the screen also stops the phone.
  useEffect(() => {
    if (!vibrate) return
    Vibration.vibrate(PATTERN, true)
    return () => Vibration.cancel()
  }, [vibrate])

  return (
    <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={[styles.card, { paddingTop: top + 10 }]}>
      <Gradient />
      <View style={styles.row}>
        <View style={styles.bell}>
          <BellRing color={colors.deep} size={20} />
        </View>
        <View style={styles.fill}>
          <NativeText style={styles.title}>New order #{order.number}</NativeText>
          <NativeText style={styles.sub}>
            {firstName(order.customer.name)} · {count} {count === 1 ? 'item' : 'items'} · waiting {waited(now - Date.parse(order.createdAt))}
          </NativeText>
        </View>
        <NativeText style={styles.amount}>{rupees(order.bill.itemsPaise)}</NativeText>
        <Pressable accessibilityLabel="Close this alert" accessibilityRole="button" hitSlop={10} onPress={() => onClose(order)} style={styles.close}>
          <X color={colors.white} size={18} />
        </Pressable>
      </View>
      <NativeText numberOfLines={2} style={styles.items}>{itemSummary(order, 3)}</NativeText>
      {order.note !== '' && <NativeText numberOfLines={1} style={styles.items}>Note: {order.note}</NativeText>}
      <View style={styles.buttons}>
        <Pressable accessibilityLabel={`View order ${order.number}`} accessibilityRole="button" onPress={() => onView(order)} style={[styles.button, styles.view]}>
          <Eye color={colors.white} size={16} />
          <NativeText style={styles.viewText}>View</NativeText>
        </Pressable>
        <Pressable
          accessibilityLabel={`Accept order ${order.number}`}
          accessibilityRole="button"
          accessibilityState={{ busy: isBusy, disabled: isBusy }}
          disabled={isBusy}
          onPress={() => onAccept(order)}
          style={[styles.button, styles.accept, isBusy && styles.dim]}
        >
          {isBusy ? <ActivityIndicator color={colors.deep} size="small" /> : <ChefHat color={colors.deep} size={16} />}
          <NativeText style={styles.acceptText}>Accept</NativeText>
        </Pressable>
      </View>
      {more > 0 && <NativeText style={styles.more}>{more} more new {more === 1 ? 'order is' : 'orders are'} waiting</NativeText>}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: headerColors[0],
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    gap: 8,
    left: 0,
    overflow: 'hidden',
    paddingBottom: 14,
    paddingHorizontal: 16,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 30,
    ...shadow,
  },
  fill: { flex: 1 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  bell: { alignItems: 'center', backgroundColor: colors.white, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  title: { color: colors.white, fontSize: fs.section, fontWeight: '700' },
  sub: { color: 'rgba(255,255,255,0.85)', fontSize: fs.label, fontWeight: '600' },
  amount: { color: colors.white, fontSize: fs.amount, fontWeight: '700' },
  close: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  items: { color: 'rgba(255,255,255,0.92)', fontSize: fs.secondary },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 2 },
  button: { alignItems: 'center', borderRadius: 22, flex: 1, flexDirection: 'row', gap: 8, height: 44, justifyContent: 'center' },
  view: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.3)', borderWidth: 1 },
  viewText: { color: colors.white, fontSize: fs.body, fontWeight: '600' },
  accept: { backgroundColor: colors.white, flex: 1.6 },
  acceptText: { color: colors.deep, fontSize: fs.body, fontWeight: '700' },
  dim: { opacity: 0.6 },
  more: { color: 'rgba(255,255,255,0.85)', fontSize: fs.label, fontWeight: '600', textAlign: 'center' },
})
