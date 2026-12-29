import { useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import type { FoodOrderDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { CircleCheck, ClipboardList, IndianRupee, Receipt, Star, Timer, Wallet, XCircle } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { colors, fs } from '../../theme'
import { Card, Fill, Loading, Page, Row, Segment, Stars, Text } from '../../ui'
import { Bars, ShareBar } from './charts'
import { busyHours, byDay, inLastDays, payments, rupees, summarize, topDishes } from './model'
import { HISTORY_DAYS } from './useOrders'
import type { History } from './useOrders'

const periods = [['1', 'Today'], ['7', '7 days'], [String(HISTORY_DAYS), `${HISTORY_DAYS} days`]] as const
const payWords: Record<string, string> = { cash: 'Cash on delivery', wallet: 'Paid from wallet' }
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Insights: orders and sales by day, the dishes that sell best, the busiest hours and how the kitchen did.
 * Every number is counted on the phone from the past orders the server returned, for today, 7 days or 30 days.
 */
export function Insights({ shop, orders, history, error, now, onBack, onRefresh, onReviews }: {
  shop: OwnedRestaurantDto
  /** The live orders and those of the last 30 days, newest first. */
  orders: FoodOrderDto[]
  /** Undefined until the past orders are read. */
  history: History | undefined
  error: string | undefined
  now: number
  onBack: () => void
  onRefresh: () => Promise<unknown>
  onReviews: () => void
}) {
  const [period, setPeriod] = useState<string>('7')
  const days = Number(period)
  const at = new Date(now)
  const list = inLastDays(orders, days, at)
  const byDays = byDay(list, days, at)
  const sum = summarize(list)
  const placed = sum.received - sum.cancelled
  const best = topDishes(list, 8)
  const hours = busyHours(list, 4)
  const paid = payments(list)
  const rate = (value: number | null) => (value === null ? '–' : `${value}%`)

  // Until the past orders are read, the numbers would count only the latest orders and look too small.
  if (!history && !error) {
    return (
      <Page onBack={onBack} title="Insights">
        <Loading />
      </Page>
    )
  }

  return (
    <Page onBack={onBack} onRefresh={onRefresh} title="Insights">
      <Segment onChange={setPeriod} options={periods} value={period} />
      {error && <Text size="caption" tone="danger">{error}</Text>}
      {!history && <Text size="caption" tone="muted">The past orders could not be read. These numbers count only your latest orders.</Text>}
      {history && !history.isComplete && days > 1 && (
        <Text size="caption" tone="muted">You have more than 500 orders in 30 days. The oldest days may be missing from these numbers.</Text>
      )}

      <View style={styles.grid}>
        <Figure icon={ClipboardList} label="Orders" value={String(placed)} />
        <Figure icon={IndianRupee} label="Sales, delivered" value={rupees(sum.salesPaise)} />
        <Figure icon={Wallet} label="You earned" value={rupees(sum.earnedPaise)} />
        <Figure icon={Receipt} label="Average order" value={sum.delivered ? rupees(sum.averagePaise) : '–'} />
      </View>
      <Text size="caption" tone="muted">Sales is the food of delivered orders. What you earned is after commission.</Text>

      {days > 1 && (
        <>
          <Card title="Orders by day">
            <Bars data={byDays.map((day) => ({ key: day.key, label: day.label, value: day.orders }))} format={(n) => count(n, 'order', 'orders')} title="Orders on each day" />
          </Card>
          <Card title="Sales by day">
            <Bars data={byDays.map((day) => ({ key: day.key, label: day.label, value: day.salesPaise }))} format={rupees} title="Sales of delivered orders on each day" />
          </Card>
        </>
      )}

      <Card title="Best-selling dishes">
        {best.length === 0 && <NativeText style={styles.none}>No delivered orders in this period yet.</NativeText>}
        {best.map((dish, i) => (
          <ShareBar key={`${dish.name}-${i}`} name={`${i + 1}. ${dish.name}`} percent={(dish.quantity / best[0]!.quantity) * 100} sub={rupees(dish.salesPaise)} value={`${dish.quantity} sold`} />
        ))}
      </Card>

      <Card title="Busiest hours">
        {hours.length === 0 && <NativeText style={styles.none}>No orders in this period yet.</NativeText>}
        {hours.map((hour) => (
          <ShareBar key={hour.hour} name={hour.label} percent={(hour.orders / hours[0]!.orders) * 100} value={count(hour.orders, 'order', 'orders')} />
        ))}
      </Card>

      <Card title="How the kitchen did">
        <View style={styles.grid}>
          <Figure icon={CircleCheck} label="Orders accepted" value={rate(sum.acceptRate)} />
          <Figure icon={Timer} label="Accept to ready" value={sum.prepMinutes === null ? '–' : `${sum.prepMinutes} min`} />
          <Figure bg={colors.dangerSoft} icon={XCircle} label="Cancelled" tint={colors.danger} value={rate(sum.cancelRate)} />
          <Figure icon={ClipboardList} label="Delivered" value={String(sum.delivered)} />
        </View>
        {sum.cancelled > 0 && (
          <NativeText style={styles.none}>
            Of {count(sum.cancelled, 'cancelled order', 'cancelled orders')}: {sum.cancelledByYou} by you, {sum.cancelledByCustomer} by customers, {sum.cancelled - sum.cancelledByYou - sum.cancelledByCustomer} by Infinity.
          </NativeText>
        )}
      </Card>

      <Card title="How customers paid">
        {paid.length === 0 && <NativeText style={styles.none}>No orders in this period yet.</NativeText>}
        {paid.map((way) => (
          <ShareBar key={way.method} name={payWords[way.method] ?? way.method} percent={way.percent} value={`${way.percent}%`} sub={count(way.orders, 'order', 'orders')} />
        ))}
      </Card>

      <Card action="Read the reviews" onAction={onReviews} title="Rating">
        <Row>
          <NativeText style={styles.rating}>{shop.ratingCount ? shop.rating.toFixed(1) : '–'}</NativeText>
          <Fill>
            <Stars value={shop.rating} />
            <NativeText style={styles.none}>{shop.ratingCount ? count(shop.ratingCount, 'review', 'reviews') : 'Not rated yet'}, from every review so far</NativeText>
          </Fill>
          <Star color={colors.amber} fill={colors.amber} size={20} />
        </Row>
      </Card>
    </Page>
  )
}

function Figure({ icon: Icon, value, label, tint = colors.accent, bg = colors.soft }: { icon: LucideIcon; value: string; label: string; tint?: string; bg?: string }) {
  return (
    <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.figure}>
      <View style={[styles.figureIcon, { backgroundColor: bg }]}>
        <Icon color={tint} size={16} />
      </View>
      <Fill>
        <NativeText numberOfLines={1} style={styles.figureValue}>{value}</NativeText>
        <NativeText numberOfLines={1} style={styles.figureLabel}>{label}</NativeText>
      </Fill>
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexBasis: '47%', flexDirection: 'row', flexGrow: 1, gap: 10, padding: 12 },
  figureIcon: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  figureValue: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
  figureLabel: { color: colors.textSecondary, fontSize: fs.label },
  none: { color: colors.textSecondary, fontSize: fs.label },
  rating: { color: colors.text, fontSize: 30, fontWeight: '700' },
})
