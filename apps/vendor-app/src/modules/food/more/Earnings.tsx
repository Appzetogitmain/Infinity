import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import { restaurantEarningsSchema } from '@shared/contracts/food'
import type { RestaurantEarnings, RestaurantPayout } from '@shared/contracts/food'
import { Banknote } from 'lucide-react-native'
import Svg, { Rect } from 'react-native-svg'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Card, Empty, Failed, Fill, Heading, Loading, Page, Row, Segment, Strong, Tag, Text, useNow } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { useBack } from '../back'
import { rupees } from '../model'
import { dayLabel, rangeOf, ranges, weekdayOf, when } from './shared'
import type { MoreProps, Range } from './shared'

type Day = RestaurantEarnings['days'][number]
/** The server sends at most this many payouts. */
const MOST_PAYOUTS = 200
const methods: Record<RestaurantPayout['method'], string> = { bank: 'Bank transfer', cash: 'Cash', upi: 'UPI' }

/**
 * What the restaurant earned, what Infinity paid it and what is still due, then the delivered orders of a
 * chosen period day by day, and every payout that was recorded. All of it is counted by the server.
 * Without `onBack` it is a tab, with `action` at the right end of its title.
 */
export function Earnings({ shop, onBack, action }: Pick<MoreProps, 'shop'> & Partial<MoreProps> & { action?: ReactNode }) {
  useBack(onBack)
  const now = useNow(60_000)
  const [range, setRange] = useState<Range>('week')
  const { from, to } = rangeOf(range, now)
  const load = useCallback(
    () => api(`/food/partner/restaurants/${shop.id}/earnings?from=${from}&to=${to}`, restaurantEarningsSchema),
    [shop.id, from, to]
  )
  const { data, error, reload } = useLoad(load, 60_000, `food.earnings.${shop.id}`)
  // While another period loads, the answer in hand is still for the period before. Its balance is right, its days are not.
  const period = data && data.from === from && data.to === to ? data : undefined

  return (
    <Page action={action} flush={!onBack} onBack={onBack} onRefresh={reload} title="Earnings">
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          <Box>
            <NativeText style={styles.label}>To be paid to you</NativeText>
            <NativeText style={styles.due}>{rupees(data.duePaise)}</NativeText>
            <View style={styles.pair}>
              <Figure label="Earned so far" value={rupees(data.earnedPaise)} />
              <Figure label="Paid to you" value={rupees(data.paidPaise)} />
            </View>
            {data.overpaidPaise > 0 && (
              <Text size="caption" tone="muted">
                You were paid {rupees(data.overpaidPaise)} more than you have earned so far. Your next orders count against it first.
              </Text>
            )}
            <Text size="caption" tone="muted">Counted from the delivered orders of {shop.name} since it opened here.</Text>
          </Box>

          <Segment onChange={setRange} options={ranges} value={range} />
          {period ? (
            <Period data={period} />
          ) : error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : (
            <Loading />
          )}
          {period && error ? <Text size="caption" tone="danger">{error}</Text> : null}

          <Heading>Payout history</Heading>
          {data.payouts.length === 0 ? (
            <Empty icon={Banknote}>No payouts recorded yet.</Empty>
          ) : (
            data.payouts.map((row) => <Payout key={row.id} row={row} />)
          )}
          {data.payouts.length >= MOST_PAYOUTS && <Text size="caption" tone="muted">These are the newest {MOST_PAYOUTS} entries.</Text>}
        </>
      )}
    </Page>
  )
}

const Figure = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.figure}>
    <NativeText style={styles.label}>{label}</NativeText>
    <NativeText style={styles.amount}>{value}</NativeText>
  </View>
)

function Period({ data: { days, totals } }: { data: RestaurantEarnings }) {
  const most = Math.max(0, ...days.map((day) => day.restaurantPaise))
  return (
    <>
      <Card title="In this period">
        <Line label="Orders delivered" value={String(totals.orders)} />
        <Line label="Food sold" value={rupees(totals.foodPaise)} />
        <Line label="Commission" value={rupees(-totals.commissionPaise)} />
        <Line bold label="Your share" value={rupees(totals.restaurantPaise)} />
        <Text size="caption" tone="muted">Your share is the food with its tax, less commission. An order counts on the day it is delivered.</Text>
      </Card>
      <Card title="Day by day">
        {totals.orders === 0 ? (
          <Text tone="muted">No delivered orders in this period.</Text>
        ) : (
          days.map((day) => <DayRow day={day} key={day.day} most={most} />)
        )}
      </Card>
    </>
  )
}

const Line = ({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) => (
  <View style={styles.line}>
    <NativeText style={[styles.lineLabel, bold && styles.lineBold]}>{label}</NativeText>
    <NativeText style={[styles.lineValue, bold && styles.lineBold]}>{value}</NativeText>
  </View>
)

/** One day: its orders, the restaurant's share, and a bar that compares it with the best day on screen. */
function DayRow({ day, most }: { day: Day; most: number }) {
  const orders = day.orders === 1 ? '1 order' : `${day.orders} orders`
  // A day with any share keeps a sliver of bar, so it never looks like a day without orders.
  const percent = most > 0 && day.restaurantPaise > 0 ? Math.max(2, Math.min(100, (day.restaurantPaise / most) * 100)) : 0
  return (
    <View accessibilityLabel={`${dayLabel(day.day)}: ${orders}, your share ${rupees(day.restaurantPaise)}`} accessible style={styles.day}>
      <View style={styles.dayTop}>
        <NativeText numberOfLines={1} style={styles.dayName}>{weekdayOf(day.day)} {dayLabel(day.day)}</NativeText>
        <NativeText style={styles.dayOrders}>{orders}</NativeText>
        <NativeText style={[styles.dayAmount, day.orders === 0 && styles.dayNone]}>{rupees(day.restaurantPaise)}</NativeText>
      </View>
      <View style={styles.track}>
        <Svg height={6} preserveAspectRatio="none" viewBox="0 0 100 6" width="100%">
          <Rect fill={colors.accent} height={6} width={percent} x={0} y={0} />
        </Svg>
      </View>
    </View>
  )
}

/** A row of the ledger. A wrong payout is never removed: a second row takes it back, and both stay. */
function Payout({ row }: { row: RestaurantPayout }) {
  const isCorrection = row.reversesId !== null
  return (
    <Box>
      <Row>
        <Fill>
          <Strong>{rupees(row.amountPaise)}</Strong>
          <Text size="caption" tone="muted">{when(row.createdAt)} · {methods[row.method]}</Text>
        </Fill>
        {isCorrection ? <Tag label="Correction" tone="warning" /> : row.isReversed ? <Tag label="Taken back" tone="danger" /> : <Tag label="Paid" tone="success" />}
      </Row>
      {isCorrection && <Text size="caption" tone="muted">This entry takes back an earlier payout that was recorded by mistake.</Text>}
      {row.isReversed && <Text size="caption" tone="muted">A later entry took this payout back, so it is not counted as paid.</Text>}
      {row.reference ? <Text size="caption" tone="muted">Reference: {row.reference}</Text> : null}
      {row.periodFrom && row.periodTo ? (
        <Text size="caption" tone="muted">For {dayLabel(row.periodFrom, true)} to {dayLabel(row.periodTo, true)}</Text>
      ) : null}
      {row.note ? <Text size="caption">{row.note}</Text> : null}
    </Box>
  )
}

const styles = StyleSheet.create({
  label: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  due: { color: colors.accent, fontSize: 30, fontWeight: '700' },
  pair: { borderColor: colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 12, paddingTop: 10 },
  figure: { flex: 1, gap: 2 },
  amount: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 26 },
  lineLabel: { color: colors.textSecondary, flex: 1, fontSize: fs.body },
  lineValue: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  lineBold: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  day: { gap: 4, paddingVertical: 4 },
  dayTop: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  dayName: { color: colors.text, flex: 1, fontSize: fs.body, fontWeight: '600' },
  dayOrders: { color: colors.textSecondary, fontSize: fs.secondary },
  dayAmount: { color: colors.text, fontSize: fs.body, fontWeight: '700', minWidth: 76, textAlign: 'right' },
  dayNone: { color: colors.textMuted },
  track: { backgroundColor: colors.surfaceLight, borderRadius: 3, height: 6, overflow: 'hidden' },
})
