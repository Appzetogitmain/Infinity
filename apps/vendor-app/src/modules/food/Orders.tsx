import { useState } from 'react'
import type { ReactNode } from 'react'
import { Alert, Linking, Pressable, Share, StyleSheet, Text as NativeText, View } from 'react-native'
import type { FoodOrderDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { Bike, Check, ChefHat, CircleAlert, Clock, Phone, Power, Printer, Receipt, ShoppingBag, StickyNote, User, UtensilsCrossed } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { colors, fs } from '../../theme'
import { Box, Button, Empty, Failed, Fill, Link, Loading, Page, Row, SearchBox, Strong, Tag, Text, VegMark } from '../../ui'
import {
  actions, actionsFor, cancelReason, describe, firstName, itemCount, lineTotal, orderTabs, pickupLine, rupees, showDate, showTime, stageOf, stages, tabOf, timeline,
} from './model'
import type { OrderTab } from './model'
import { OrderActions, OrderCard, StageChip, useReject } from './OrderCard'
import { HISTORY_DAYS } from './useOrders'
import type { LiveOrders } from './useOrders'

const STEP = 30
const emptyText: Record<OrderTab, string> = {
  new: 'No new orders. A new order shows up here, and at the top of every page, within seconds.',
  preparing: 'Nothing is being prepared. Accepted orders show up here.',
  ready: 'No order is waiting for pickup.',
  past: 'No past orders in the last 30 days.',
}

/** Orders in four tabs on the top bar, each with its count: New, Preparing, Ready and Past. The next step is on every card. */
export function Orders({ shop, orders, live, isComplete, tab, now, onTab, onOpen, onOnline }: {
  shop: OwnedRestaurantDto
  /** The live orders and those of the last 30 days, newest first. */
  orders: FoodOrderDto[]
  live: LiveOrders
  /** False when older days are missing from `orders`. */
  isComplete: boolean
  tab: OrderTab
  now: number
  onTab: (tab: OrderTab) => void
  onOpen: (id: string) => void
  onOnline: () => void
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(STEP)
  const reject = useReject(live)
  const count = (id: OrderTab) => orders.filter((order) => tabOf(order.status) === id).length
  const q = query.trim().toLowerCase()
  const inTab = orders.filter((order) => tabOf(order.status) === tab && `${order.number} ${order.customer.name}`.toLowerCase().includes(q))
  // The kitchen works on the order that has waited longest first. Past orders stay newest first.
  const shown = tab === 'past' ? inTab : [...inTab].reverse()

  return (
    <Page
      flush
      onRefresh={live.reload}
      overlay={reject.sheet}
      tail={
        <View accessibilityRole="tablist" style={styles.tabs}>
          {orderTabs.map(([id, label]) => {
            const on = id === tab
            const n = count(id)
            return (
              <Pressable
                accessibilityLabel={`${label}, ${n}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                key={id}
                onPress={() => {
                  onTab(id)
                  setLimit(STEP)
                }}
                style={[styles.tab, on && styles.tabOn]}
              >
                <NativeText numberOfLines={1} style={[styles.tabText, on && styles.tabTextOn]}>{label}</NativeText>
                <View style={[styles.count, on && styles.countOn, id === 'new' && n > 0 && styles.countNew]}>
                  <NativeText style={[styles.countText, (on || (id === 'new' && n > 0)) && styles.countTextOn]}>{n > 99 ? '99+' : n}</NativeText>
                </View>
              </Pressable>
            )
          })}
        </View>
      }
      title="Orders"
    >
      <SearchBox label="Search order number or customer" onChange={setQuery} value={query} />
      {live.error && <Text tone="danger">{live.error}</Text>}
      {!live.orders && !live.error && <Loading />}
      {live.orders && shown.length === 0 && (
        <>
          <Empty icon={tab === 'new' ? ShoppingBag : ChefHat}>{q ? 'No order matches. Try another number or name.' : emptyText[tab]}</Empty>
          {tab === 'new' && !q && !shop.isAcceptingOrders && <Button icon={Power} label="Start taking orders" onPress={onOnline} />}
        </>
      )}
      {shown.slice(0, limit).map((order) => (
        <OrderCard key={order.id} live={live} now={now} onOpen={() => onOpen(order.id)} onReject={() => reject.ask(order)} order={order} />
      ))}
      {shown.length > limit && <Button label={`Show ${Math.min(STEP, shown.length - limit)} more`} onPress={() => setLimit(limit + STEP)} tone="soft" />}
      {tab === 'past' && shown.length > 0 && shown.length <= limit && (
        <Text size="caption" tone="muted">
          {isComplete ? `These are the orders of the last ${HISTORY_DAYS} days.` : 'These are your latest 500 orders. Older ones are not shown here.'}
        </Text>
      )}
    </Page>
  )
}

/** A titled white card, the same look as the cards on Home. */
function Block({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <Box>
      <Row>
        <View style={styles.blockIcon}>
          <Icon color={colors.primary} size={15} />
        </View>
        <Strong>{title}</Strong>
      </Row>
      {children}
    </Box>
  )
}

const Money = ({ label, paise, bold = false }: { label: string; paise: number; bold?: boolean }) => (
  <Row>
    <Fill>
      <NativeText style={[styles.billLabel, bold && styles.billBold]}>{label}</NativeText>
    </Fill>
    <NativeText style={[styles.billValue, bold && styles.billBold]}>{rupees(paise)}</NativeText>
  </Row>
)

const payWords: Record<string, string> = { cash: 'Cash on delivery' }

/**
 * One order in full: its stage and the steps it has been through, the customer, the delivery partner, every dish with its
 * size and add-ons, the note, the bill, and each event with its time. The next thing to do stays at the bottom.
 * The order is read from the live list, so a change shows here at once.
 */
export function OrderPage({ order, live, onBack }: { order: FoodOrderDto | undefined; live: LiveOrders; onBack: () => void }) {
  const reject = useReject(live)
  if (!order) {
    return (
      <Page flush onBack={onBack} title="Order">
        {live.orders ? <Empty icon={ShoppingBag}>This order is no longer in your list.</Empty> : live.error ? <Failed error={live.error} onRetry={() => void live.reload()} /> : <Loading />}
      </Page>
    )
  }
  const { status, bill, driver } = order
  const stage = stageOf(status)
  const isBusy = live.busy.has(order.id)
  const isCancelled = stage === 'cancelled'
  const at = timeline.findIndex(([id]) => id === stage)
  const count = itemCount(order)
  const second = actionsFor(order)[1]
  const canCancel = order.next.includes('cancelled_by_restaurant') && status !== 'created'

  // No printer is connected, so the kitchen slip goes out through the phone's share sheet.
  const share = () => {
    const lines = [
      `Order #${order.number}`,
      `Customer: ${firstName(order.customer.name)}`,
      '',
      ...order.lines.flatMap((line) => [
        `${line.quantity} x ${line.name}${line.variantName ? ` (${line.variantName})` : ''}`,
        ...line.addons.map((addon) => `   + ${addon.quantity} x ${addon.name}`),
      ]),
      ...(order.note ? ['', `Note: ${order.note}`] : []),
      order.sendCutlery ? 'Send cutlery' : 'No cutlery',
    ]
    void Share.share({ message: lines.join('\n') }).catch(() => Alert.alert('Could not share', 'Sharing is not available on this phone.'))
  }

  return (
    <Page
      bar={
        stage === 'delivered' ? undefined : (
          <View style={styles.bar}>
            <OrderActions isBusy={isBusy} onMove={(to) => void live.move(order, to)} onReject={() => reject.ask(order)} order={order} />
            {(second || canCancel) && (
              <View style={styles.links}>
                {second ? <Link disabled={isBusy} label={actions[second] ?? ''} onPress={() => void live.move(order, second)} /> : <View />}
                {canCancel && <Link danger disabled={isBusy} label="Cancel the order" onPress={() => reject.ask(order)} />}
              </View>
            )}
          </View>
        )
      }
      flush
      onBack={onBack}
      overlay={reject.sheet}
      title={`Order #${order.number}`}
    >
      <Box>
        <Row>
          <Fill>
            <StageChip state={status} />
          </Fill>
          <NativeText style={styles.sub}>{showDate(order.createdAt)}</NativeText>
        </Row>
        <NativeText style={styles.heroAmount}>{rupees(bill.itemsPaise)}</NativeText>
        <NativeText style={styles.sub}>
          {count} {count === 1 ? 'item' : 'items'} · {payWords[order.paymentMethod] ?? order.paymentMethod}
        </NativeText>
        {isCancelled ? (
          <View style={styles.cancelBox}>
            <CircleAlert color={stages.cancelled.fg} size={16} />
            <NativeText style={styles.cancelText}>
              {describe(status)}
              {cancelReason(order) ? `: ${cancelReason(order)}` : ''}
            </NativeText>
          </View>
        ) : (
          <View accessibilityLabel={`Stage: ${stages[stage].label}`} accessible style={styles.steps}>
            {timeline.map(([id, label], i) => {
              const isDone = stage === 'delivered' || i < at
              const isNow = stage !== 'delivered' && i === at
              return (
                <View key={id} style={styles.step}>
                  <View style={styles.stepTrack}>
                    <View style={[styles.stepLine, i === 0 && styles.hide, (isDone || isNow) && styles.lineOn]} />
                    <View style={[styles.stepDot, (isDone || isNow) && styles.dotOn, isNow && styles.dotNow]}>
                      {isDone && <Check color={colors.white} size={11} strokeWidth={3.5} />}
                    </View>
                    <View style={[styles.stepLine, i === timeline.length - 1 && styles.hide, isDone && styles.lineOn]} />
                  </View>
                  <NativeText numberOfLines={2} style={[styles.stepLabel, isNow && styles.stepLabelNow]}>{label}</NativeText>
                </View>
              )
            })}
          </View>
        )}
      </Box>

      <Block icon={User} title="Customer">
        <Row>
          <View style={styles.avatar}>
            <NativeText style={styles.avatarText}>{firstName(order.customer.name).slice(0, 1).toUpperCase()}</NativeText>
          </View>
          <Fill>
            <Strong>{firstName(order.customer.name)}</Strong>
            <NativeText style={styles.sub}>{order.distanceKm.toFixed(1)} km away · {order.sendCutlery ? 'wants cutlery' : 'no cutlery needed'}</NativeText>
          </Fill>
          {order.paymentStatus === 'paid' ? <Tag label="Paid" tone="success" /> : order.paymentStatus === 'due' ? <Tag label="Pays on delivery" tone="warning" /> : null}
        </Row>
      </Block>

      {(driver || stage === 'ready' || stage === 'out' || stage === 'preparing') && (
        <Block icon={Bike} title="Delivery partner">
          {driver && (
            <Row>
              <View style={[styles.avatar, { backgroundColor: colors.infoSoft }]}>
                <Bike color={colors.info} size={18} />
              </View>
              <Fill>
                <Strong>{driver.name}</Strong>
                {driver.vehicleNumber !== '' && <NativeText style={styles.sub}>{driver.vehicleNumber}</NativeText>}
              </Fill>
              <Pressable
                accessibilityLabel={`Call ${driver.name}`}
                accessibilityRole="button"
                onPress={() => void Linking.openURL(`tel:${driver.phone}`).catch(() => Alert.alert('Call this number', driver.phone))}
                style={styles.call}
              >
                <Phone color={colors.white} size={15} />
              </Pressable>
            </Row>
          )}
          <NativeText style={styles.sub}>{pickupLine(order)}</NativeText>
        </Block>
      )}

      <Block icon={UtensilsCrossed} title={`Items (${count})`}>
        {order.lines.map((line, i) => (
          <View key={i} style={[styles.item, i > 0 && styles.itemLine]}>
            <View style={styles.itemMark}>
              <VegMark type={line.foodType} />
            </View>
            <Fill>
              <NativeText style={styles.itemName}>{line.name}</NativeText>
              <NativeText style={styles.sub}>
                {line.quantity} × {rupees(line.pricePaise)}
                {line.variantName ? ` · ${line.variantName}` : ''}
              </NativeText>
              {line.addons.map((addon, j) => (
                <NativeText key={j} style={styles.addon}>
                  + {addon.quantity} × {addon.name} ({rupees(addon.pricePaise)})
                </NativeText>
              ))}
            </Fill>
            <NativeText style={styles.itemTotal}>{rupees(lineTotal(line))}</NativeText>
          </View>
        ))}
      </Block>

      {order.note !== '' && (
        <Block icon={StickyNote} title="Note from the customer">
          <NativeText style={styles.noteText}>“{order.note}”</NativeText>
        </Block>
      )}

      <Block icon={Receipt} title="Bill">
        <Money label="Item total" paise={bill.itemsPaise} />
        {bill.packagingPaise > 0 && <Money label="Packaging" paise={bill.packagingPaise} />}
        {bill.gstPaise > 0 && <Money label="GST on food" paise={bill.gstPaise} />}
        {bill.discountPaise > 0 && <Money label="Coupon, paid by Infinity" paise={-bill.discountPaise} />}
        <View style={styles.rule} />
        <Money bold label="The customer pays, with delivery and fees" paise={bill.totalPaise} />
        {order.restaurantPaise !== null ? (
          <View style={styles.earn}>
            <NativeText style={styles.earnLabel}>You get, after commission</NativeText>
            <NativeText style={styles.earnValue}>{rupees(order.restaurantPaise)}</NativeText>
          </View>
        ) : (
          !isCancelled && <NativeText style={styles.sub}>What you get after commission shows here once the order is delivered.</NativeText>
        )}
      </Block>

      <Block icon={Clock} title="What happened">
        {order.events.length === 0 && <NativeText style={styles.sub}>Ordered {showDate(order.createdAt)}</NativeText>}
        {order.events.map((event, i) => (
          <View key={i} style={styles.event}>
            <View style={styles.eventDot} />
            <Fill>
              <NativeText style={styles.itemName}>{describe(event.status)}</NativeText>
              {event.reason ? <NativeText style={styles.sub}>{event.reason}</NativeText> : null}
            </Fill>
            <NativeText style={styles.sub}>{showTime(event.at)}</NativeText>
          </View>
        ))}
      </Block>

      <Button icon={Printer} label="Share the kitchen slip" onPress={share} tone="soft" />
    </Page>
  )
}

const styles = StyleSheet.create({
  tabs: { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 22, flexDirection: 'row', padding: 4 },
  tab: { alignItems: 'center', borderRadius: 18, flex: 1, flexDirection: 'row', gap: 5, height: 36, justifyContent: 'center', paddingHorizontal: 2 },
  tabOn: { backgroundColor: colors.white },
  tabText: { color: 'rgba(255,255,255,0.92)', flexShrink: 1, fontSize: fs.secondary, fontWeight: '600' },
  tabTextOn: { color: colors.deep },
  count: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 4 },
  countOn: { backgroundColor: colors.deep },
  countNew: { backgroundColor: colors.danger },
  countText: { color: 'rgba(255,255,255,0.92)', fontSize: fs.meta, fontWeight: '700' },
  countTextOn: { color: colors.white },
  bar: { gap: 4, paddingBottom: 4 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  blockIcon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  heroAmount: { color: colors.text, fontSize: 26, fontWeight: '700' },
  cancelBox: { alignItems: 'center', backgroundColor: stages.cancelled.bg, borderRadius: 14, flexDirection: 'row', gap: 8, marginTop: 4, padding: 12 },
  cancelText: { color: colors.textSecondary, flex: 1, fontSize: fs.secondary, fontWeight: '600' },
  steps: { flexDirection: 'row', marginTop: 6 },
  step: { alignItems: 'center', flex: 1, gap: 6 },
  stepTrack: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row' },
  stepLine: { backgroundColor: colors.border, flex: 1, height: 2 },
  lineOn: { backgroundColor: colors.primary },
  hide: { opacity: 0 },
  stepDot: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 10, borderWidth: 2, height: 20, justifyContent: 'center', width: 20 },
  dotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dotNow: { borderColor: colors.line, borderWidth: 4, height: 24, width: 24, borderRadius: 12 },
  stepLabel: { color: colors.textSecondary, fontSize: fs.meta, textAlign: 'center' },
  stepLabelNow: { color: colors.deep, fontWeight: '700' },
  avatar: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  avatarText: { color: colors.primary, fontSize: fs.section, fontWeight: '700' },
  call: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  item: { flexDirection: 'row', gap: 10, paddingTop: 2 },
  itemLine: { borderTopColor: colors.surfaceLight, borderTopWidth: 1, paddingTop: 10 },
  itemMark: { paddingTop: 3 },
  itemName: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  itemTotal: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  addon: { color: colors.textSecondary, fontSize: fs.label, marginTop: 1 },
  noteText: { color: colors.text, fontSize: fs.body, fontStyle: 'italic' },
  billLabel: { color: colors.textSecondary, fontSize: fs.body },
  billValue: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  billBold: { color: colors.text, fontWeight: '700' },
  rule: { backgroundColor: colors.surfaceLight, height: 1 },
  earn: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 14, flexDirection: 'row', justifyContent: 'space-between', padding: 12 },
  earnLabel: { color: colors.deep, fontSize: fs.secondary, fontWeight: '600' },
  earnValue: { color: colors.deep, fontSize: fs.section, fontWeight: '700' },
  event: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  eventDot: { backgroundColor: colors.primary, borderRadius: 4, height: 8, width: 8 },
})
