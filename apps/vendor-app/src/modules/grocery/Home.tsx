import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import { acceptingSchema, LOW_STOCK, ownedStoreSchema, storeSummarySchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { BellRing, Bike, CircleCheck, ClipboardList, Clock, IndianRupee, PackageCheck, PackageOpen, PackageX, TriangleAlert } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import type { z } from 'zod'
import { api } from '../../api'
import { Count, Kpi, Kpis, SalesHero, StatusCard, TrendCard } from '../../dashboard'
import type { Range } from '../../dashboard'
import { colors, fs } from '../../theme'
import { Box, Fill, Link, Row, Strong, Text } from '../../ui'
import { messageOf } from '../../useLoad'
import { useLive } from './live'
import { rupees, showDay, stageOf } from './model'
import type { Stage } from './model'
import { OrderCard } from './OrderCard'
import { useInsights } from './useInsights'
import type { Move } from './useOrders'

const pipeline = [['new', 'New', BellRing, '#DC2626', '#FDECEC'], ['packing', 'Packing', PackageOpen, '#B45309', '#FEF3C7'], ['ready', 'Ready', PackageCheck, '#047857', '#DCFCE7'], ['out', 'On the way', Bike, '#1D4ED8', '#DBEAFE']] as const

/** "2026-12-24" → "Thu" */
const weekdayOf = (day: string) => new Date(`${day}T00:00:00`).toDateString().slice(0, 3)

/** Home, as a dashboard: taking orders or not, new orders, today's numbers, the graph of the last days, the pipeline and what runs short. */
export function Home({ store, orders, error, onStoreChanged, onMove, onOpen, onStage, onStock, onReport }: {
  store: OwnedStoreDto
  /** The orders that are not finished. */
  orders: GroceryOrderDto[]
  error: string | undefined
  onStoreChanged: () => Promise<void>
  onMove: Move
  onOpen: (id: string, refuse?: boolean) => void
  onStage: (stage: Stage) => void
  onStock: (stock: 'low' | 'out') => void
  onReport: () => void
}) {
  const [range, setRange] = useState<Range>('week')
  const insights = useInsights(store.id, range)
  const days = insights.data?.days
  const path = `/grocery/partner/stores/${store.id}/summary`
  const load = useCallback(() => api(path, storeSummarySchema), [path])
  const { data: day, error: failed, reload } = useLive(load, 15_000)
  const waiting = orders.filter((order) => order.status === 'created')
  const count = (stage: Stage) => orders.filter((order) => stageOf(order.status) === stage).length
  // The numbers follow at once when an order is moved from here.
  const move: Move = async (order, change) => {
    const answer = await onMove(order, change)
    void reload()
    return answer
  }

  return (
    <>
      <OnlineCard onChanged={onStoreChanged} store={store} />
      {(error ?? failed) && <Text tone="danger">{error ?? failed}</Text>}
      {waiting.slice(0, 3).map((order) => (
        <OrderCard key={order.id} onMove={move} onOpen={(refuse) => onOpen(order.id, refuse)} order={order} />
      ))}
      {waiting.length > 3 && <Link label={`${waiting.length - 3} more new orders waiting`} onPress={() => onStage('new')} />}

      <SalesHero
        earned={days ? days.at(-1)?.sharePaise ?? 0 : undefined}
        money={rupees}
        sales={day?.salesTodayPaise}
        yesterday={days?.at(-2)?.salesPaise}
      />
      <Kpis>
        <Kpi icon={ClipboardList} label="Orders today" tone="blue" note={days?.at(-2) ? `${days.at(-2)!.orders} yesterday` : 'Today so far'} value={day?.ordersToday} />
        <Kpi icon={CircleCheck} label="Delivered" tone="green" note="Delivered today" value={day?.deliveredToday} />
        <Kpi icon={Clock} label="Waiting for you" note={waiting.length ? 'Answer them now' : 'All answered'} tone="orange" value={waiting.length} />
        <Kpi format={rupees} icon={IndianRupee} label="Average order" money tone="violet" note="Today's delivered" value={day ? (day.deliveredToday ? Math.round(day.salesTodayPaise / day.deliveredToday) : 0) : undefined} />
      </Kpis>

      <TrendCard
        money={rupees}
        note={insights.data?.isPartial ? 'Only your newest orders are counted.' : insights.error}
        onMore={onReport}
        onRange={setRange}
        points={days?.map((each) => ({ earnedPaise: each.sharePaise, key: each.day, label: range === 'week' ? weekdayOf(each.day) : showDay(each.day), orders: each.orders, salesPaise: each.salesPaise }))}
        range={range}
      />

      <Box>
        <Row>
          <Fill>
            <Strong>Order management</Strong>
          </Fill>
          <Link label="View all orders" onPress={() => onStage('new')} />
        </Row>
        <View style={styles.stages}>
          {pipeline.map(([stage, label, Icon, fg, bg]) => (
            <Pressable accessibilityLabel={`${label}, ${count(stage)}`} accessibilityRole="button" key={stage} onPress={() => onStage(stage)} style={styles.stage}>
              <View style={[styles.round, { backgroundColor: bg }]}>
                <Icon color={fg} size={16} />
              </View>
              <Count style={[styles.stageNum, { color: fg }]} value={count(stage)} />
              <NativeText numberOfLines={2} style={styles.stageLabel}>{label}</NativeText>
            </Pressable>
          ))}
        </View>
      </Box>

      <Box>
        <Strong>Stock alerts</Strong>
        {day && day.products === 0 && <Text tone="muted">You have no products yet. Add them under Products.</Text>}
        {day && day.products > 0 && day.outOfStock + day.lowStock === 0 && <Text tone="muted">Nothing is running short.</Text>}
        {day && day.outOfStock > 0 && (
          <Alert bg={colors.dangerSoft} icon={PackageX} onPress={() => onStock('out')} text={`${day.outOfStock} ${day.outOfStock === 1 ? 'product is' : 'products are'} out of stock`} tint={colors.danger} />
        )}
        {day && day.lowStock > 0 && (
          <Alert bg={colors.warningSoft} icon={TriangleAlert} onPress={() => onStock('low')} text={`${day.lowStock} ${day.lowStock === 1 ? 'product is' : 'products are'} low on stock (${LOW_STOCK} or fewer left)`} tint={colors.warning} />
        )}
      </Box>
    </>
  )
}

/** The switch for taking orders. It moves at once and moves back when the server refuses. */
function OnlineCard({ store, onChanged }: { store: OwnedStoreDto; onChanged: () => Promise<void> }) {
  const [wanted, setWanted] = useState<boolean>()
  const [error, setError] = useState('')
  const isOn = wanted ?? store.isAcceptingOrders
  const isWaiting = !store.isActive

  const save = async (body: z.infer<typeof acceptingSchema>) => {
    setWanted(body.isAcceptingOrders)
    setError('')
    try {
      await api(`/grocery/partner/stores/${store.id}/accepting`, ownedStoreSchema, { body, method: 'PATCH' })
    } catch (e) {
      setError(messageOf(e))
    }
    await onChanged()
    setWanted(undefined)
  }
  return (
    <>
      <StatusCard
        disabled={isWaiting || wanted !== undefined}
        onPress={() => void save({ isAcceptingOrders: !isOn })}
        state={isWaiting ? 'waiting' : isOn ? 'on' : 'off'}
        sub={isWaiting ? 'Customers see your store once an admin switches it on.' : !isOn ? 'Tap the button to take orders' : store.isOpen ? 'Customers can see your store' : store.closedReason}
        title={isWaiting ? 'Waiting for approval' : isOn ? 'Accepting orders' : 'Store offline'}
      />
      {error !== '' && <Text tone="danger">{error}</Text>}
    </>
  )
}

function Alert({ icon: Icon, text, tint, bg, onPress }: { icon: LucideIcon; text: string; tint: string; bg: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.alert, { backgroundColor: bg }]}>
      <Icon color={tint} size={18} />
      <NativeText style={[styles.alertText, { color: tint }]}>{text}</NativeText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  round: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  stages: { flexDirection: 'row', gap: 8 },
  stage: { alignItems: 'center', backgroundColor: '#F7F7FB', borderRadius: 14, flex: 1, gap: 4, paddingVertical: 10 },
  stageNum: { fontSize: fs.title, fontWeight: '700' },
  stageLabel: { color: colors.textSecondary, fontSize: fs.meta, textAlign: 'center' },
  alert: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 10, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
  alertText: { flex: 1, fontSize: fs.body, fontWeight: '600' },
})
