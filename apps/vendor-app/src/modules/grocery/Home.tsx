import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import { acceptingSchema, LOW_STOCK, ownedStoreSchema, storeSummarySchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { BellRing, Bike, CircleCheck, ClipboardList, Clock, Hourglass, IndianRupee, PackageCheck, PackageOpen, PackageX, TriangleAlert } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import type { z } from 'zod'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Fill, Link, Row, Strong, Text, Toggle } from '../../ui'
import { messageOf } from '../../useLoad'
import { useLive } from './live'
import { rupees, stageOf } from './model'
import type { Stage } from './model'
import { OrderCard } from './OrderCard'
import type { Move } from './useOrders'

const pipeline = [['new', 'New', BellRing, '#DC2626', '#FDECEC'], ['packing', 'Packing', PackageOpen, '#B45309', '#FEF3C7'], ['ready', 'Ready', PackageCheck, '#047857', '#DCFCE7'], ['out', 'On the way', Bike, '#1D4ED8', '#DBEAFE']] as const

/** What a seller needs, in order: taking orders or not, new orders, today's numbers, the pipeline and what runs short. */
export function Home({ store, orders, error, onStoreChanged, onMove, onOpen, onStage, onStock }: {
  store: OwnedStoreDto
  /** The orders that are not finished. */
  orders: GroceryOrderDto[]
  error: string | undefined
  onStoreChanged: () => Promise<void>
  onMove: Move
  onOpen: (id: string, refuse?: boolean) => void
  onStage: (stage: Stage) => void
  onStock: (stock: 'low' | 'out') => void
}) {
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

      <NativeText style={styles.blockTitle}>Today&apos;s business</NativeText>
      <View style={styles.grid}>
        <Figure icon={ClipboardList} label="Orders" value={day ? String(day.ordersToday) : '–'} />
        <Figure icon={IndianRupee} label="Sales" value={day ? rupees(day.salesTodayPaise) : '–'} />
        <Figure bg={colors.warningSoft} icon={Clock} label="Waiting" tint={colors.warning} value={String(waiting.length)} />
        <Figure icon={CircleCheck} label="Delivered" value={day ? String(day.deliveredToday) : '–'} />
      </View>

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
              <NativeText style={[styles.stageNum, { color: fg }]}>{count(stage)}</NativeText>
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
  const tone = isWaiting ? { bg: colors.warningSoft, edge: '#F59E0B', fg: colors.warning } : isOn ? { bg: colors.soft, edge: colors.line, fg: colors.deep } : { bg: colors.surfaceLight, edge: colors.border, fg: colors.textSecondary }
  const Icon = isWaiting ? Hourglass : CircleCheck
  return (
    <View style={[styles.online, { backgroundColor: tone.bg, borderColor: tone.edge }]}>
      <Row>
        <View style={[styles.round, { backgroundColor: isWaiting ? '#F59E0B' : isOn ? colors.success : colors.textMuted }]}>
          <Icon color={colors.white} size={18} />
        </View>
        <Fill>
          <NativeText style={[styles.onlineTitle, { color: tone.fg }]}>{isWaiting ? 'Waiting for approval' : isOn ? 'Accepting orders' : 'Store offline'}</NativeText>
          <NativeText style={[styles.sub, { color: tone.fg }]}>
            {isWaiting ? 'Customers see your store once an admin switches it on.' : !isOn ? 'Switch on to take orders' : store.isOpen ? 'Your store is visible to customers' : store.closedReason}
          </NativeText>
        </Fill>
        <Toggle disabled={isWaiting || wanted !== undefined} label="Take orders" onChange={(isAcceptingOrders) => void save({ isAcceptingOrders })} value={isOn} />
      </Row>
      {error !== '' && <Text tone="danger">{error}</Text>}
    </View>
  )
}

function Figure({ icon: Icon, value, label, tint = colors.primary, bg = colors.soft }: { icon: LucideIcon; value: string; label: string; tint?: string; bg?: string }) {
  return (
    <View style={styles.figure}>
      <View style={[styles.round, { backgroundColor: bg }]}>
        <Icon color={tint} size={16} />
      </View>
      <Fill>
        <NativeText numberOfLines={1} style={styles.figureValue}>{value}</NativeText>
        <NativeText style={styles.sub}>{label}</NativeText>
      </Fill>
    </View>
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
  online: { borderRadius: 18, borderWidth: 1, gap: 8, padding: 14 },
  round: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  onlineTitle: { fontSize: fs.card, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  blockTitle: { color: colors.deep, fontSize: fs.card, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexBasis: '47%', flexDirection: 'row', flexGrow: 1, gap: 10, padding: 12 },
  figureValue: { color: colors.text, fontSize: fs.title, fontWeight: '700' },
  stages: { flexDirection: 'row', gap: 8 },
  stage: { alignItems: 'center', backgroundColor: '#F7FBF9', borderRadius: 14, flex: 1, gap: 4, paddingVertical: 10 },
  stageNum: { fontSize: fs.title, fontWeight: '700' },
  stageLabel: { color: colors.textSecondary, fontSize: fs.meta, textAlign: 'center' },
  alert: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 10, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
  alertText: { flex: 1, fontSize: fs.body, fontWeight: '600' },
})
