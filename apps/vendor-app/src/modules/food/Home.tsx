import { useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { ownedRestaurantSchema } from '@shared/contracts/food'
import type { FoodOrderDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { BellRing, ChefHat, CircleCheck, CirclePause, ClipboardList, Clock, IndianRupee, Package, Play, Truck } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import type { z } from 'zod'
import type { updateRestaurantSchema } from '@shared/contracts/food'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Choices, Fill, Link, Row, Strong, Text, Toggle } from '../../ui'
import { messageOf } from '../../useLoad'
import { rupees, showDate, stageOf, stages, today } from './model'
import type { Stage } from './model'
import { OrderCard, StageChip } from './OrderCard'

const breaks = [['15', '15 min'], ['30', '30 min'], ['60', '1 hour'], ['120', '2 hours']] as const

/** What an owner needs, in order: taking orders or not, new orders, today's numbers, the pipeline and the latest orders. */
export function Home({ shop, orders, error, onShopChanged, onOrdersChanged, onOpen, onAllOrders }: {
  shop: OwnedRestaurantDto
  orders: FoodOrderDto[]
  error: string | undefined
  onShopChanged: () => Promise<void>
  onOrdersChanged: () => Promise<void>
  onOpen: (id: string) => void
  onAllOrders: () => void
}) {
  const waiting = orders.filter((order) => order.status === 'created')
  const count = (stage: Stage) => orders.filter((order) => stageOf(order.status) === stage).length
  const day = today(orders)
  return (
    <>
      <OnlineCard onChanged={onShopChanged} shop={shop} />
      {error && <Text tone="danger">{error}</Text>}
      {waiting.slice(0, 3).map((order) => (
        <OrderCard key={order.id} onChanged={onOrdersChanged} onOpen={() => onOpen(order.id)} order={order} shopId={shop.id} />
      ))}

      <NativeText style={styles.blockTitle}>Today&apos;s business</NativeText>
      <View style={styles.grid}>
        <Figure icon={ClipboardList} label="Orders" value={String(day.orders)} />
        <Figure icon={IndianRupee} label="Sales" value={rupees(day.salesPaise)} />
        <Figure bg={colors.warningSoft} icon={Clock} label="Pending" tint={colors.warning} value={String(waiting.length)} />
        <Figure icon={CircleCheck} label="Completed" value={String(day.completed)} />
      </View>

      <Box>
        <Row>
          <Fill>
            <Strong>Order management</Strong>
          </Fill>
          <Link label="View all orders" onPress={onAllOrders} />
        </Row>
        <View style={styles.stages}>
          {([['new', BellRing], ['preparing', ChefHat], ['ready', Package], ['out', Truck]] as const).map(([stage, Icon]) => (
            <Pressable accessibilityLabel={`${stages[stage].label}, ${count(stage)}`} accessibilityRole="button" key={stage} onPress={onAllOrders} style={styles.stage}>
              <View style={[styles.stageIcon, { backgroundColor: stages[stage].bg }]}>
                <Icon color={stages[stage].fg} size={16} />
              </View>
              <NativeText style={[styles.stageNum, { color: stages[stage].fg }]}>{count(stage)}</NativeText>
              <NativeText numberOfLines={2} style={styles.stageLabel}>{stages[stage].label}</NativeText>
            </Pressable>
          ))}
        </View>
      </Box>

      <Box>
        <Strong>Recent orders</Strong>
        {orders.length === 0 && <Text tone="muted">No orders yet. New orders show up here.</Text>}
        {orders.slice(0, 5).map((order) => (
          <Pressable accessibilityRole="button" key={order.id} onPress={() => onOpen(order.id)} style={styles.recent}>
            <Fill>
              <Strong>#{order.number}</Strong>
              <NativeText style={styles.sub}>{showDate(order.createdAt)}</NativeText>
            </Fill>
            <View style={styles.recentRight}>
              <Strong>{rupees(order.bill.itemsPaise)}</Strong>
              <StageChip state={order.status} />
            </View>
          </Pressable>
        ))}
      </Box>
    </>
  )
}

function OnlineCard({ shop, onChanged }: { shop: OwnedRestaurantDto; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [error, setError] = useState('')
  const isPaused = shop.pausedUntil !== null && new Date(shop.pausedUntil) > new Date()
  const isOn = shop.isAcceptingOrders
  const save = async (body: z.infer<typeof updateRestaurantSchema>) => {
    setBusy(true)
    setError('')
    try {
      await api(`/food/partner/restaurants/${shop.id}`, ownedRestaurantSchema, { body, method: 'PATCH' })
    } catch (e) {
      setError(messageOf(e))
    }
    await onChanged()
    setChoosing(false)
    setBusy(false)
  }
  const tone = isPaused ? { bg: colors.warningSoft, edge: '#F59E0B', fg: colors.warning } : isOn ? { bg: colors.soft, edge: colors.line, fg: colors.deep } : { bg: colors.surfaceLight, edge: colors.border, fg: colors.textSecondary }
  const Icon = isPaused ? CirclePause : CircleCheck
  return (
    <View style={[styles.online, { backgroundColor: tone.bg, borderColor: tone.edge }]}>
      <Row>
        <View style={[styles.beacon, { backgroundColor: isPaused ? '#F59E0B' : isOn ? colors.success : colors.textMuted }]}>
          <Icon color={colors.white} size={18} />
        </View>
        <Fill>
          <NativeText style={[styles.onlineTitle, { color: tone.fg }]}>{isPaused ? 'Orders paused' : isOn ? 'Accepting orders' : 'Outlet offline'}</NativeText>
          <NativeText style={[styles.sub, { color: tone.fg }]}>
            {isPaused ? `Back at ${showDate(shop.pausedUntil!)}` : !isOn ? 'Switch on to open' : shop.isOpen ? 'Your outlet is visible to customers' : shop.closedReason}
          </NativeText>
        </Fill>
        {isPaused ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save({ pauseMinutes: 0 })} style={styles.resume}>
            <Play color={colors.white} fill={colors.white} size={14} />
            <NativeText style={styles.resumeText}>Resume</NativeText>
          </Pressable>
        ) : (
          <Toggle disabled={busy} label="Take orders" onChange={(isAcceptingOrders) => void save({ isAcceptingOrders })} value={isOn} />
        )}
      </Row>
      {isOn && !isPaused && (choosing ? (
        <Choices label="Pause orders for" onPress={(minutes) => void save({ pauseMinutes: Number(minutes) })} options={breaks} value={undefined} />
      ) : (
        <Link label="Pause orders" onPress={() => setChoosing(true)} />
      ))}
      {error !== '' && <Text tone="danger">{error}</Text>}
    </View>
  )
}

function Figure({ icon: Icon, value, label, tint = colors.primary, bg = colors.soft }: { icon: LucideIcon; value: string; label: string; tint?: string; bg?: string }) {
  return (
    <View style={styles.figure}>
      <View style={[styles.figureIcon, { backgroundColor: bg }]}>
        <Icon color={tint} size={16} />
      </View>
      <Fill>
        <NativeText numberOfLines={1} style={styles.figureValue}>{value}</NativeText>
        <NativeText style={styles.sub}>{label}</NativeText>
      </Fill>
    </View>
  )
}

const styles = StyleSheet.create({
  online: { borderRadius: 18, borderWidth: 1, gap: 8, padding: 14 },
  beacon: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  onlineTitle: { fontSize: fs.card, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  resume: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 19, flexDirection: 'row', gap: 6, height: 38, paddingHorizontal: 16 },
  resumeText: { color: colors.white, fontSize: fs.body, fontWeight: '600' },
  blockTitle: { color: colors.deep, fontSize: fs.card, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexBasis: '47%', flexDirection: 'row', flexGrow: 1, gap: 10, padding: 12 },
  figureIcon: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  figureValue: { color: colors.text, fontSize: fs.title, fontWeight: '700' },
  stages: { flexDirection: 'row', gap: 8 },
  stage: { alignItems: 'center', backgroundColor: '#F7FBF9', borderRadius: 14, flex: 1, gap: 4, paddingVertical: 10 },
  stageIcon: { alignItems: 'center', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  stageNum: { fontSize: fs.title, fontWeight: '700' },
  stageLabel: { color: colors.textSecondary, fontSize: fs.meta, textAlign: 'center' },
  recent: { alignItems: 'center', borderTopColor: colors.surfaceLight, borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingTop: 8 },
  recentRight: { alignItems: 'flex-end', gap: 4 },
})
