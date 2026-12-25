import { useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { GroceryOrderDto, GroceryState } from '@shared/contracts/grocery'
import { Bike, ChevronRight, KeyRound, PackageCheck, PackageOpen, ThumbsUp, XCircle } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { Resend, RiderRow } from '../../Rider'
import { isUnfinished, needsRider } from '../../riderModel'
import { colors, fs } from '../../theme'
import { Box, Fill, Row, Text } from '../../ui'
import { actions, ago, describe, riderLine, rupees, stepsFor, unitsIn } from './model'
import type { Step } from './model'
import type { Move, Resend as SendAgain } from './useOrders'

const icons: Record<Step, LucideIcon> = {
  confirmed: ThumbsUp,
  preparing: PackageOpen,
  ready_for_pickup: PackageCheck,
  picked_up: Bike,
  delivered: KeyRound,
}

export function StageChip({ state }: { state: GroceryState }) {
  const { label, fg, bg } = describe(state)
  return (
    <View style={[styles.stage, { backgroundColor: bg }]}>
      <View style={[styles.dot, { backgroundColor: fg }]} />
      <NativeText style={[styles.stageText, { color: fg }]}>{label}</NativeText>
    </View>
  )
}

/**
 * Moves an order to its next step from a list. The new step shows at once: `onMove` takes it back when the
 * server refuses. Declining needs a reason and delivering needs the customer's code, so both open the order.
 */
function NextStep({ order, onMove, onOpen }: { order: GroceryOrderDto; onMove: Move; onOpen: (refuse?: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const step = stepsFor(order)[0]
  if (!step) return error ? <Text tone="danger">{error}</Text> : null

  const press = async () => {
    if (step === 'delivered') return onOpen()
    setBusy(true)
    setError('')
    setError(await onMove(order, { to: step }))
    setBusy(false)
  }
  const Icon = icons[step]
  return (
    <>
      <View style={styles.pair}>
        {order.status === 'created' && (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onOpen(true)} style={[styles.button, styles.decline]}>
            <XCircle color={colors.danger} size={15} />
            <NativeText style={styles.declineText}>Decline</NativeText>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityState={{ busy }} disabled={busy} onPress={() => void press()} style={[styles.button, styles.main, busy && styles.dim]}>
          <Icon color={colors.white} size={15} />
          <NativeText style={styles.mainText}>{step === 'delivered' ? 'Enter delivery code' : actions[step]}</NativeText>
        </Pressable>
      </View>
      {error !== '' && <Text tone="danger">{error}</Text>}
    </>
  )
}

/** An order as a compact card: stage and time, number and amount, what was ordered, then what to do next. */
export function OrderCard({ order, onMove, onOpen, onResend }: {
  order: GroceryOrderDto
  onMove: Move
  onOpen: (refuse?: boolean) => void
  /** Left out where only new orders are listed. */
  onResend?: SendAgain
}) {
  const count = unitsIn(order)
  return (
    <Box alert={order.status === 'created'}>
      <Pressable accessibilityLabel={`Order ${order.number}. Open details`} accessibilityRole="button" onPress={() => onOpen()} style={styles.body}>
        <Row>
          <Fill>
            <StageChip state={order.status} />
          </Fill>
          <NativeText style={styles.meta}>{ago(order.createdAt)}</NativeText>
        </Row>
        <Row>
          <Fill>
            <NativeText style={styles.number}>#{order.number}</NativeText>
            <NativeText style={styles.meta}>{order.customer.name} · {count} {count === 1 ? 'item' : 'items'}</NativeText>
          </Fill>
          <View style={styles.right}>
            <NativeText style={styles.amount}>{rupees(order.bill.totalPaise)}</NativeText>
            <NativeText style={styles.meta}>{order.paymentStatus === 'paid' ? 'Paid' : order.paymentMethod === 'cash' ? 'Cash on delivery' : order.paymentMethod}</NativeText>
          </View>
        </Row>
        <View style={styles.items}>
          <NativeText numberOfLines={2} style={styles.names}>
            {order.lines.map((line) => `${line.quantity}x ${line.name} (${line.packLabel})`).join(', ')}
          </NativeText>
          <ChevronRight color={colors.textMuted} size={16} />
        </View>
        {order.note !== '' && <NativeText numberOfLines={2} style={styles.note}>Note: {order.note}</NativeText>}
      </Pressable>
      <NextStep onMove={onMove} onOpen={onOpen} order={order} />
      {order.driver && isUnfinished(order.status) && <RiderRow driver={order.driver} note={riderLine(order.status)} />}
      {onResend && needsRider(order) && <Resend askedAt={order.askedAt} onResend={() => onResend(order)} />}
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
  right: { alignItems: 'flex-end' },
  amount: { color: colors.text, fontSize: fs.section, fontWeight: '600' },
  items: { alignItems: 'center', borderTopColor: colors.surfaceLight, borderTopWidth: 1, flexDirection: 'row', gap: 8, paddingTop: 10 },
  names: { color: colors.textSecondary, flex: 1, fontSize: fs.label },
  note: { color: colors.danger, fontSize: fs.label, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: 10 },
  button: { alignItems: 'center', borderRadius: 20, flex: 1, flexDirection: 'row', gap: 6, height: 40, justifyContent: 'center' },
  main: { backgroundColor: colors.primary, flex: 1.6 },
  mainText: { color: colors.white, fontSize: fs.secondary, fontWeight: '600' },
  decline: { backgroundColor: colors.dangerSoft, borderColor: '#F5B5B5', borderWidth: 1 },
  declineText: { color: colors.danger, fontSize: fs.secondary, fontWeight: '600' },
  dim: { opacity: 0.55 },
})
