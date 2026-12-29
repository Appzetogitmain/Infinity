import { useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { FoodOrderDto, FoodState } from '@shared/contracts/food'
import { Bike, ChefHat, ChevronRight, CircleAlert, CircleCheck, PackageCheck, ShoppingBag, User, XCircle } from 'lucide-react-native'
import { Resend, RiderRow } from '../../Rider'
import { isUnfinished, needsRider } from '../../riderModel'
import { colors, fs } from '../../theme'
import { Box, Button, Choices, Fill, Input, Link, Row, Sheet, Tag, Text } from '../../ui'
import { actions, actionsFor, cancelReason, describe, firstName, handOverQuestion, itemCount, itemSummary, pickupLine, rupees, showDate, stageOf, stages, waited } from './model'
import type { LiveOrders } from './useOrders'

export function StageChip({ state }: { state: FoodState }) {
  const { label, fg, bg } = stages[stageOf(state)]
  return (
    <View style={[styles.stage, { backgroundColor: bg }]}>
      <View style={[styles.dot, { backgroundColor: fg }]} />
      <NativeText style={[styles.stageText, { color: fg }]}>{label}</NativeText>
    </View>
  )
}

/** A line that says where the order stands when the kitchen has nothing to do. */
function Note({ state, text }: { state: FoodState; text: string }) {
  const { fg, bg } = stages[stageOf(state)]
  const Icon = state === 'delivered' ? CircleCheck : state.startsWith('cancelled') ? CircleAlert : Bike
  return (
    <View style={[styles.note, { backgroundColor: bg }]}>
      <Icon color={fg} size={15} />
      <NativeText numberOfLines={2} style={[styles.noteText, { color: fg }]}>{text}</NativeText>
    </View>
  )
}

/** What to do next with an order: the buttons of its stage, or a line that says who has it now. */
export function OrderActions({ order, isBusy, onMove, onReject }: { order: FoodOrderDto; isBusy: boolean; onMove: (to: FoodState) => void; onReject: () => void }) {
  const { status } = order
  const next = actionsFor(order)[0]
  if (next) {
    const Icon = next === 'delivered' ? ShoppingBag : next === 'ready_for_pickup' ? PackageCheck : ChefHat
    const press = () => {
      if (next !== 'delivered') return onMove(next)
      Alert.alert(`Order #${order.number} delivered?`, handOverQuestion(order), [
        { style: 'cancel', text: 'Not yet' },
        { onPress: () => onMove(next), text: 'Yes, delivered' },
      ])
    }
    return (
      <View style={styles.pair}>
        {status === 'created' && (
          <Pressable accessibilityLabel={`Decline order ${order.number}`} accessibilityRole="button" accessibilityState={{ disabled: isBusy }} disabled={isBusy} onPress={onReject} style={[styles.button, styles.decline, isBusy && styles.dim]}>
            <XCircle color={colors.danger} size={15} />
            <NativeText style={styles.declineText}>Decline</NativeText>
          </Pressable>
        )}
        <Pressable
          accessibilityLabel={`${actions[next]}, order ${order.number}`}
          accessibilityRole="button"
          accessibilityState={{ busy: isBusy, disabled: isBusy }}
          disabled={isBusy}
          onPress={press}
          style={[styles.button, styles.main, isBusy && styles.dim]}
        >
          {isBusy ? <ActivityIndicator color={colors.white} size="small" /> : <Icon color={colors.white} size={15} />}
          <NativeText style={styles.mainText}>{actions[next]}</NativeText>
        </Pressable>
      </View>
    )
  }
  if (status === 'delivered') return <Note state={status} text={order.isTakeaway ? 'Collected by the customer.' : 'Handed over and delivered.'} />
  if (status.startsWith('cancelled')) return <Note state={status} text={`${describe(status)}${cancelReason(order) ? `: ${cancelReason(order)}` : ''}`} />
  return <Note state={status} text={pickupLine(order)} />
}

/** An order as a compact card: stage and time, number and amount, who and what, then what to do next. Tap it for the full order. */
export function OrderCard({ order, live, now, onOpen, onReject }: { order: FoodOrderDto; live: LiveOrders; now: number; onOpen: () => void; onReject: () => void }) {
  const count = itemCount(order)
  const isNew = order.status === 'created'
  return (
    <Box alert={isNew}>
      <Pressable accessibilityLabel={`Order ${order.number}, ${stages[stageOf(order.status)].label}. Open details`} accessibilityRole="button" onPress={onOpen} style={styles.body}>
        <Row>
          <StageChip state={order.status} />
          <Fill>{order.isTakeaway && <Tag label="Takeaway" tone="info" />}</Fill>
          <NativeText style={[styles.meta, isNew && styles.waiting]}>
            {isNew ? `Waiting ${waited(now - Date.parse(order.createdAt))}` : showDate(order.createdAt)}
          </NativeText>
        </Row>
        <Row>
          <Fill>
            <NativeText style={styles.number}>#{order.number}</NativeText>
            <View style={styles.who}>
              <User color={colors.textSecondary} size={12} />
              <NativeText numberOfLines={1} style={styles.meta}>{firstName(order.customer.name)} · {count} {count === 1 ? 'item' : 'items'}</NativeText>
            </View>
          </Fill>
          <NativeText style={styles.amount}>{rupees(order.bill.itemsPaise)}</NativeText>
        </Row>
        <View style={styles.items}>
          <NativeText numberOfLines={2} style={styles.names}>{itemSummary(order)}</NativeText>
          <ChevronRight color={colors.textMuted} size={16} />
        </View>
        {order.note !== '' && <NativeText numberOfLines={2} style={styles.request}>Note: {order.note}</NativeText>}
      </Pressable>
      <OrderActions isBusy={live.busy.has(order.id)} onMove={(to) => void live.move(order, to)} onReject={onReject} order={order} />
      {order.driver && isUnfinished(order.status) && <RiderRow driver={order.driver} />}
      {!order.isTakeaway && needsRider(order) && <Resend askedAt={order.askedAt} onResend={() => live.resend(order)} />}
    </Box>
  )
}

const reasons = ['A dish is not available', 'The kitchen is too busy', 'We are closing soon'].map((text) => [text, text] as const)

/** Declining cancels the customer's order, so one stray tap must not do it: the owner gives the reason first. */
function RejectSheet({ order, onClose, onSend }: { order: FoodOrderDto; onClose: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const isNew = order.status === 'created'
  return (
    <Sheet onClose={onClose} title={`${isNew ? 'Decline' : 'Cancel'} order #${order.number}?`}>
      <Text tone="muted">The customer is told at once and sees your reason.</Text>
      <Choices label="Why?" onPress={setReason} options={reasons} value={reason} />
      <Input label="Reason the customer sees" maxLength={300} onChangeText={setReason} value={reason} />
      <Button disabled={reason.trim().length < 3} icon={XCircle} label={isNew ? 'Decline the order' : 'Cancel the order'} onPress={() => onSend(reason.trim())} tone="danger" />
      <Link label="Keep the order" onPress={onClose} />
    </Sheet>
  )
}

/** `ask(order)` opens the sheet with the reasons. Put `sheet` in the page's `overlay`. */
export function useReject(live: LiveOrders) {
  const [order, setOrder] = useState<FoodOrderDto>()
  const sheet = order && (
    <RejectSheet
      key={order.id}
      onClose={() => setOrder(undefined)}
      onSend={(reason) => {
        setOrder(undefined)
        void live.move(order, 'cancelled_by_restaurant', reason)
      }}
      order={order}
    />
  )
  return { ask: setOrder, sheet }
}

const styles = StyleSheet.create({
  body: { gap: 10 },
  stage: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: 12, flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { borderRadius: 3, height: 6, width: 6 },
  stageText: { fontSize: fs.label, fontWeight: '600' },
  meta: { color: colors.textSecondary, flexShrink: 1, fontSize: fs.label, fontWeight: '600' },
  waiting: { color: colors.danger },
  who: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 },
  number: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  amount: { color: colors.text, fontSize: fs.section, fontWeight: '600' },
  items: { alignItems: 'center', borderTopColor: colors.surfaceLight, borderTopWidth: 1, flexDirection: 'row', gap: 8, paddingTop: 10 },
  names: { color: colors.textSecondary, flex: 1, fontSize: fs.label },
  request: { color: colors.warning, fontSize: fs.label, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: 10 },
  button: { alignItems: 'center', borderRadius: 20, flex: 1, flexDirection: 'row', gap: 6, height: 40, justifyContent: 'center' },
  main: { backgroundColor: colors.primary, flex: 1.6 },
  mainText: { color: colors.white, fontSize: fs.secondary, fontWeight: '600' },
  decline: { backgroundColor: colors.dangerSoft, borderColor: '#F5B5B5', borderWidth: 1 },
  declineText: { color: colors.danger, fontSize: fs.secondary, fontWeight: '600' },
  dim: { opacity: 0.55 },
  note: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 9 },
  noteText: { flex: 1, fontSize: fs.label, fontWeight: '600' },
})
