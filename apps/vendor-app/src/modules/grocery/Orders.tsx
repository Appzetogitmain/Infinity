import { useCallback, useState } from 'react'
import { Linking, StyleSheet, Text as NativeText, View } from 'react-native'
import { groceryOrderSchema } from '@shared/contracts/grocery'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import type { StoreStatus } from '@shared/contracts/grocery/partner'
import { ShoppingBag } from 'lucide-react-native'
import { api } from '../../api'
import { Resend, RiderRow } from '../../Rider'
import { isUnfinished, needsRider } from '../../riderModel'
import { colors, fs } from '../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Strong, Text } from '../../ui'
import { useLive } from './live'
import { actions, describe, riderLine, rupees, showDate, stageOf, stages, stepsFor, timeline, unitsIn } from './model'
import type { Stage } from './model'
import { OrderCard } from './OrderCard'
import { REFRESH } from './useOrders'
import type { Move, Resend as SendAgain } from './useOrders'

/** The chips of the top bar, with how many orders wait in each. Past orders are not counted: there are too many. */
export const stageOptions = (orders: GroceryOrderDto[]) =>
  stages.map(([id, label]) => {
    const count = id === 'past' ? 0 : orders.filter((order) => stageOf(order.status) === id).length
    return [id, count ? `${label} (${count})` : label] as const
  })

const empty: Record<Stage, string> = {
  new: 'No new orders. They show up here the moment they arrive.',
  packing: 'Nothing to pack right now.',
  ready: 'No packed orders are waiting.',
  out: 'No order is on the way.',
  past: 'No finished orders yet.',
}

/** The orders of one stage, narrowed by the search box. */
export function Orders({ orders, stage, error, isLoading, onMove, onOpen, onResend }: {
  orders: GroceryOrderDto[]
  stage: Stage
  error: string | undefined
  /** The orders of this stage were not loaded yet. */
  isLoading: boolean
  onMove: Move
  onOpen: (id: string, refuse?: boolean) => void
  onResend: SendAgain
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = orders.filter(
    (order) => stageOf(order.status) === stage && `${order.number} ${order.customer.name}`.toLowerCase().includes(q)
  )
  return (
    <>
      <Input label="Search order number or customer" onChangeText={setQuery} value={query} />
      {error && <Text tone="danger">{error}</Text>}
      {shown.length === 0 && (isLoading ? <Loading /> : <Empty icon={ShoppingBag}>{q ? 'No order matches.' : empty[stage]}</Empty>)}
      {shown.map((order) => (
        <OrderCard key={order.id} onMove={onMove} onOpen={(refuse) => onOpen(order.id, refuse)} onResend={onResend} order={order} />
      ))}
    </>
  )
}

/** One order. `patch` is a change that is shown before the server has answered. */
export function OrderPage({ storeId, id, patch, refuse = false, onMove, onResend, onBack }: {
  storeId: string
  id: string
  patch: GroceryOrderDto | undefined
  /** Opens with the reasons for declining. */
  refuse?: boolean
  onMove: Move
  onResend: SendAgain
  onBack: () => void
}) {
  const path = `/grocery/partner/stores/${storeId}/orders/${id}`
  const load = useCallback(() => api(path, groceryOrderSchema), [path])
  const { data, error, reload } = useLive(load, REFRESH)
  const order = patch ?? data
  return (
    <Page onBack={onBack} title={order ? `Order ${order.number}` : 'Order'}>
      {order ? <Details onChanged={reload} onMove={onMove} onResend={onResend} order={order} refuse={refuse} /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      {order && error && <Text tone="danger">{error}</Text>}
    </Page>
  )
}

const reasons = ['Item out of stock', 'Too many orders', 'Closing soon'].map((text) => [text, text] as const)

function Details({ order, refuse, onMove, onResend, onChanged }: { order: GroceryOrderDto; refuse: boolean; onMove: Move; onResend: SendAgain; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refusing, setRefusing] = useState(refuse)
  const [reason, setReason] = useState('')
  const [code, setCode] = useState('')
  const { status, bill, address, customer } = order
  const isCancelled = status.startsWith('cancelled')
  const canCancel = order.next.includes('cancelled_by_restaurant')
  const steps = stepsFor(order).filter((step) => step !== 'delivered')
  const count = unitsIn(order)

  const move = async (change: StoreStatus) => {
    setBusy(true)
    setError('')
    const failed = await onMove(order, change)
    setError(failed)
    if (!failed) {
      setRefusing(false)
      setCode('')
    }
    await onChanged()
    setBusy(false)
  }
  const resend = async () => {
    try {
      await onResend(order)
    } finally {
      await onChanged()
    }
  }
  const call = () => void Linking.openURL(`tel:${customer.phone}`).catch(() => setError(`Call ${customer.phone}`))
  const cancelLabel = status === 'created' ? 'Decline the order' : 'Cancel the order'

  return (
    <>
      <Text size="title" tone={status === 'delivered' ? 'success' : isCancelled ? 'danger' : 'body'}>{describe(status).label}</Text>
      {isCancelled && order.events.at(-1)?.reason ? <Text>{order.events.at(-1)?.reason}</Text> : null}

      {error !== '' && <Text tone="danger">{error}</Text>}
      {!refusing &&
        steps.map((step, i) =>
          i === 0 ? (
            <Button disabled={busy} key={step} label={actions[step]} onPress={() => void move({ to: step })} />
          ) : (
            <Link disabled={busy} key={step} label={step === 'ready_for_pickup' ? 'It is packed already' : actions[step]} onPress={() => void move({ to: step })} />
          )
        )}
      {!refusing && order.next.includes('delivered') && (
        <Box>
          <Strong>Delivery code</Strong>
          <Text tone="muted">Ask the customer for the 4-digit code in their app when you hand over the order.</Text>
          {order.paymentStatus === 'due' && <Text>Collect {rupees(bill.totalPaise)} in cash first.</Text>}
          <Input
            keyboardType="number-pad"
            label="The customer's 4-digit code"
            maxLength={4}
            onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
            value={code}
          />
          <Button disabled={busy || code.length !== 4} label={actions.delivered} onPress={() => void move({ otp: code, to: 'delivered' })} />
        </Box>
      )}
      {canCancel &&
        (refusing ? (
          <Box>
            <Strong>{status === 'created' ? 'Decline this order?' : 'Cancel this order?'}</Strong>
            <Choices label="Why?" onPress={setReason} options={reasons} value={reason} />
            <Input label="Reason the customer sees" maxLength={300} onChangeText={setReason} value={reason} />
            <Button disabled={busy || reason.trim().length < 3} label={cancelLabel} onPress={() => void move({ reason: reason.trim(), to: 'cancelled_by_restaurant' })} />
            <Link label="Keep the order" onPress={() => setRefusing(false)} />
          </Box>
        ) : (
          <Link danger disabled={busy} label={cancelLabel} onPress={() => setRefusing(true)} />
        ))}

      {(needsRider(order) || (order.driver && isUnfinished(status))) && (
        <Box>
          <Text size="caption" tone="muted">Delivery partner</Text>
          {order.driver ? (
            <RiderRow driver={order.driver} note={riderLine(status)} />
          ) : (
            <>
              <Text tone="muted">No delivery partner has taken it yet.{order.next.includes('picked_up') ? ' You can also deliver it yourself.' : ''}</Text>
              <Resend askedAt={order.askedAt} onResend={resend} />
            </>
          )}
        </Box>
      )}

      <Box>
        <Text size="caption" tone="muted">Items ({count})</Text>
        {order.lines.map((line) => (
          <Row key={line.packId}>
            <Fill>
              <Strong>{line.quantity} × {line.name}</Strong>
              <Text size="caption" tone="muted">{line.packLabel} · {rupees(line.pricePaise)} each</Text>
            </Fill>
            <Text>{rupees(line.quantity * line.pricePaise)}</Text>
          </Row>
        ))}
        {order.note !== '' && <Text tone="danger">Note: {order.note}</Text>}
      </Box>

      <Box>
        <Text size="caption" tone="muted">Deliver to</Text>
        <Strong>{customer.name}</Strong>
        <Text>{[address.line, address.landmark, address.city, address.pincode].filter(Boolean).join(', ')}</Text>
        <Text size="caption" tone="muted">{order.distanceKm} km from your store</Text>
        {!isCancelled && status !== 'delivered' && <Link label={`Call +91 ${customer.phone}`} onPress={call} />}
      </Box>

      <Box>
        <Money label="Item total" paise={bill.itemsPaise} />
        {bill.gstPaise > 0 && <Money label="GST" paise={bill.gstPaise} />}
        <Money label="Delivery" paise={bill.deliveryPaise} />
        {bill.platformFeePaise + bill.platformFeeGstPaise > 0 && <Money label="Platform fee and taxes" paise={bill.platformFeePaise + bill.platformFeeGstPaise} />}
        {bill.discountPaise > 0 && <Money label={`Coupon ${bill.couponCode}`} paise={-bill.discountPaise} />}
        {bill.roundOffPaise !== 0 && <Money label="Round off" paise={bill.roundOffPaise} />}
        <Money label="Order amount" paise={bill.totalPaise} strong />
        <Text size="caption" tone="muted">
          {order.paymentMethod === 'cash' ? 'Cash on delivery' : order.paymentMethod} · {order.paymentStatus === 'paid' ? 'paid' : order.paymentStatus === 'due' ? 'to collect' : 'nothing to collect'}
        </Text>
      </Box>

      <Box>
        {timeline(order).map((step) => (
          <View key={step.label} style={styles.step}>
            <View style={[styles.dot, step.at ? styles.dotOn : null]} />
            <Fill>
              <NativeText style={[styles.stepLabel, !step.at && styles.stepLater]}>{step.label}</NativeText>
            </Fill>
            {step.at && <NativeText style={styles.stepTime}>{showDate(step.at)}</NativeText>}
          </View>
        ))}
      </Box>
    </>
  )
}

const Money = ({ label, paise, strong = false }: { label: string; paise: number; strong?: boolean }) => (
  <Row>
    <Fill>{strong ? <Strong>{label}</Strong> : <Text>{label}</Text>}</Fill>
    {strong ? <Strong>{rupees(paise)}</Strong> : <Text>{rupees(paise)}</Text>}
  </Row>
)

const styles = StyleSheet.create({
  step: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 24 },
  dot: { backgroundColor: colors.border, borderRadius: 5, height: 10, width: 10 },
  dotOn: { backgroundColor: colors.accent },
  stepLabel: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  stepLater: { color: colors.textMuted, fontWeight: '400' },
  stepTime: { color: colors.textSecondary, fontSize: fs.label },
})
