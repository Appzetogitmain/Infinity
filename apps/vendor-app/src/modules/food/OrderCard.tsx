import { useState } from 'react'
import { Alert, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { foodOrderSchema } from '@shared/contracts/food'
import type { FoodOrderDto, FoodState } from '@shared/contracts/food'
import { ChefHat, ChevronRight, PackageCheck, XCircle } from 'lucide-react-native'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Fill, Row } from '../../ui'
import { messageOf } from '../../useLoad'
import { actions, actionsFor, rupees, showDate, stageOf, stages } from './model'

/** Moves an order to its next step from a list. Refusing needs a reason, so that happens on the order's own page. */
export function NextStep({ order, shopId, onChanged, onOpen }: { order: FoodOrderDto; shopId: string; onChanged: () => Promise<void>; onOpen: () => void }) {
  const [busy, setBusy] = useState(false)
  const next = actionsFor(order)[0]
  if (!next) return null

  const move = async (to: FoodState) => {
    setBusy(true)
    try {
      await api(`/food/partner/restaurants/${shopId}/orders/${order.id}/status`, foodOrderSchema, { body: { to }, method: 'POST' })
    } catch (e) {
      Alert.alert('Could not change the order', messageOf(e))
    }
    await onChanged()
    setBusy(false)
  }
  const Icon = next === 'ready_for_pickup' ? PackageCheck : ChefHat
  return (
    <View style={styles.pair}>
      {order.status === 'created' && (
        <Pressable accessibilityRole="button" onPress={onOpen} style={[styles.button, styles.decline]}>
          <XCircle color={colors.danger} size={15} />
          <NativeText style={styles.declineText}>Decline</NativeText>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void move(next)} style={[styles.button, styles.main, busy && styles.dim]}>
        <Icon color={colors.white} size={15} />
        <NativeText style={styles.mainText}>{actions[next]}</NativeText>
      </Pressable>
    </View>
  )
}

export function StageChip({ state }: { state: FoodState }) {
  const { label, fg, bg } = stages[stageOf(state)]
  return (
    <View style={[styles.stage, { backgroundColor: bg }]}>
      <View style={[styles.dot, { backgroundColor: fg }]} />
      <NativeText style={[styles.stageText, { color: fg }]}>{label}</NativeText>
    </View>
  )
}

/** An order as a compact card: stage and time, number and amount, what was ordered, then what to do next. */
export function OrderCard({ order, shopId, onChanged, onOpen }: { order: FoodOrderDto; shopId: string; onChanged: () => Promise<void>; onOpen: () => void }) {
  const count = order.lines.reduce((sum, line) => sum + line.quantity, 0)
  return (
    <Box alert={order.status === 'created'}>
      <Pressable accessibilityLabel={`Order ${order.number}. Open details`} accessibilityRole="button" onPress={onOpen} style={styles.body}>
        <Row>
          <Fill>
            <StageChip state={order.status} />
          </Fill>
          <NativeText style={styles.meta}>{showDate(order.createdAt)}</NativeText>
        </Row>
        <Row>
          <Fill>
            <NativeText style={styles.number}>#{order.number}</NativeText>
            <NativeText style={styles.meta}>{order.customer.name} · {count} {count === 1 ? 'item' : 'items'}</NativeText>
          </Fill>
          <NativeText style={styles.amount}>{rupees(order.bill.itemsPaise)}</NativeText>
        </Row>
        <View style={styles.items}>
          <NativeText numberOfLines={2} style={styles.names}>{order.lines.map((line) => `${line.quantity}x ${line.name}`).join(', ')}</NativeText>
          <ChevronRight color={colors.textMuted} size={16} />
        </View>
      </Pressable>
      <NextStep onChanged={onChanged} onOpen={onOpen} order={order} shopId={shopId} />
    </Box>
  )
}

const styles = StyleSheet.create({
  body: { gap: 10 },
  stage: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: 12, flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { borderRadius: 3, height: 6, width: 6 },
  stageText: { fontSize: fs.label, fontWeight: '600' },
  meta: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  number: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  amount: { color: colors.text, fontSize: fs.section, fontWeight: '600' },
  items: { alignItems: 'center', borderTopColor: colors.surfaceLight, borderTopWidth: 1, flexDirection: 'row', gap: 8, paddingTop: 10 },
  names: { color: colors.textSecondary, flex: 1, fontSize: fs.label },
  pair: { flexDirection: 'row', gap: 10 },
  button: { alignItems: 'center', borderRadius: 20, flex: 1, flexDirection: 'row', gap: 6, height: 40, justifyContent: 'center' },
  main: { backgroundColor: colors.primary, flex: 1.6 },
  mainText: { color: colors.white, fontSize: fs.secondary, fontWeight: '600' },
  decline: { backgroundColor: colors.dangerSoft, borderColor: '#F5B5B5', borderWidth: 1 },
  declineText: { color: colors.danger, fontSize: fs.secondary, fontWeight: '600' },
  dim: { opacity: 0.55 },
})
