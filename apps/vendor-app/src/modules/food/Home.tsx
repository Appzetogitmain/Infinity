import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { FoodOrderDto, OwnedRestaurantDto, ownerMenuSchema, updateRestaurantSchema } from '@shared/contracts/food'
import {
  BarChart3, BellRing, ChefHat, CircleCheck, CirclePause, ClipboardList, Clock, IndianRupee, Package, PackageX, Play, ShieldAlert, ShoppingBag, Star, Tag as TagIcon,
  Timer, TrendingUp, Truck, UtensilsCrossed, XCircle,
} from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import type { z } from 'zod'
import { colors, fs } from '../../theme'
import { Button, Card, Fill, Heading, Link, Page, Row, Sheet, Text, Toggle } from '../../ui'
import { useBusy } from '../../useLoad'
import { Bars } from './charts'
import { byDay, firstName, itemSummary, rupees, showTime, stageOf, stages, startOfDay, summarize, today, topDishes, waited } from './model'
import type { Stage } from './model'
import { StageChip, useReject } from './OrderCard'
import { PAGE } from './useOrders'
import type { History, LiveOrders } from './useOrders'

export type ShopChange = z.infer<typeof updateRestaurantSchema>
/** Saves a change to the restaurant. `shown` is put on screen at once and taken back when the server refuses. Gives the error, or ''. */
export type SaveShop = (body: ShopChange, shown?: Partial<OwnedRestaurantDto>) => Promise<string>
export type OwnerMenu = z.infer<typeof ownerMenuSchema>
export type Go = 'orders' | 'inventory' | 'reviews' | 'reports' | 'analytics' | 'offers'

const breaks = [[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours']] as const
const MAX_NEW = 2
const SLOW_MS = 3 * 60_000

/**
 * Home. What an owner needs, in this order: taking orders or not, orders that wait for an answer, today's numbers,
 * the order pipeline, the latest orders, earnings, stock, performance and four shortcuts.
 * Every number is counted on the phone from the orders the server returned.
 */
export function Home({ shop, orders, live, history, menu, now, onSave, onGo, onOpen, onRefresh }: {
  shop: OwnedRestaurantDto
  /** The live orders and those of the last 30 days, newest first. */
  orders: FoodOrderDto[]
  live: LiveOrders
  history: History | undefined
  menu: OwnerMenu | undefined
  now: number
  onSave: SaveShop
  onGo: (to: Go) => void
  onOpen: (orderId: string) => void
  onRefresh: () => Promise<unknown>
}) {
  const reject = useReject(live)
  const [isPausing, setPausing] = useState(false)
  const [busy, run] = useBusy()
  const [error, setError] = useState('')
  const save: SaveShop = async (body, shown) => {
    let message = ''
    await run(async () => {
      message = await onSave(body, shown)
      setError(message)
    })
    return message
  }

  const isLoading = !live.orders
  const waiting = orders.filter((order) => order.status === 'created').reverse() // the longest wait first
  const count = (stage: Stage) => orders.filter((order) => stageOf(order.status) === stage).length
  const day = today(orders, new Date(now))
  // With 100 or more orders in one answer and all of them from today, there may be more than the app has read.
  const isCapped = !history?.isComplete && (live.orders?.length ?? 0) >= PAGE && live.orders?.at(-1) !== undefined && new Date(live.orders.at(-1)!.createdAt) >= startOfDay(new Date(now))
  const week = byDay(orders, 7, new Date(now))
  const month = summarize(orders)
  const best = topDishes(orders, 5)
  const off = menu?.items.filter((item) => !item.isAvailable) ?? []
  const soldOutBest = best.filter((dish) => off.some((item) => item.name === dish.name))
  const pending = (menu?.items.filter((item) => item.approvalStatus === 'pending' || item.pendingEdit).length ?? 0)

  return (
    <Page
      flush
      header={
        <View style={styles.brand}>
          <View style={styles.logo}>
            <NativeText style={styles.logoText}>{shop.name.slice(0, 1).toUpperCase()}</NativeText>
          </View>
          <View style={styles.fill}>
            <NativeText numberOfLines={1} style={styles.name}>{shop.name}</NativeText>
            <View style={styles.status}>
              <NativeText numberOfLines={1} style={styles.headSub}>{shop.area || shop.city}</NativeText>
              <View style={[styles.dot, { backgroundColor: shop.isOpen ? '#4ADE80' : colors.textMuted }]} />
              <NativeText style={styles.headSub}>{shop.isOpen ? 'Online' : 'Offline'}</NativeText>
            </View>
          </View>
          <Pressable accessibilityLabel={shop.ratingCount ? `Rating ${shop.rating}, ${shop.ratingCount} reviews` : 'Reviews'} accessibilityRole="button" onPress={() => onGo('reviews')} style={styles.rating}>
            <Star color={colors.amber} fill={colors.amber} size={13} />
            <NativeText style={styles.ratingText}>{shop.ratingCount ? shop.rating.toFixed(1) : 'New'}</NativeText>
          </Pressable>
        </View>
      }
      onRefresh={onRefresh}
      overlay={
        reject.sheet ??
        (isPausing && (
          <Sheet onClose={() => setPausing(false)} title="Take a break">
            <Text tone="muted">Customers cannot order until the break ends. It opens again by itself.</Text>
            {breaks.map(([minutes, label]) => (
              <Button
                key={minutes}
                label={label}
                onPress={() => {
                  setPausing(false)
                  void save({ pauseMinutes: minutes }, { pausedUntil: new Date(Date.now() + minutes * 60_000).toISOString() })
                }}
                tone="soft"
              />
            ))}
            <Link label="Cancel" onPress={() => setPausing(false)} />
          </Sheet>
        ))
      }
      title={shop.name}
    >
      <OnlineCard busy={busy} now={now} onPause={() => setPausing(true)} onSave={save} shop={shop} />
      {error !== '' && <Text tone="danger">{error}</Text>}
      {live.error && <Text tone="danger">{live.error}</Text>}

      {/* Orders that wait for an answer, and what else needs the owner. */}
      {waiting.length > 0 && (
        <View style={styles.alertCard}>
          <Row>
            <ShoppingBag color={colors.danger} size={18} />
            <Fill>
              <NativeText style={styles.cardTitle}>{waiting.length} new {waiting.length === 1 ? 'order' : 'orders'}</NativeText>
            </Fill>
            {waiting.length > MAX_NEW && <Link label="View all" onPress={() => onGo('orders')} />}
          </Row>
          {waiting.slice(0, MAX_NEW).map((order) => {
            const wait = now - Date.parse(order.createdAt)
            const isBusy = live.busy.has(order.id)
            const who = firstName(order.customer.name)
            return (
              <View key={order.id} style={styles.newOrder}>
                <Pressable accessibilityLabel={`Order ${order.number} from ${who}. Open details`} accessibilityRole="button" onPress={() => onOpen(order.id)} style={styles.row}>
                  <Fill>
                    <NativeText numberOfLines={1} style={styles.strong}>#{order.number} · {who}</NativeText>
                    <NativeText numberOfLines={1} style={styles.sub}>{itemSummary(order, 2)}</NativeText>
                    <NativeText style={[styles.sub, wait > SLOW_MS && styles.slow]}>Waiting {waited(wait)}</NativeText>
                  </Fill>
                  <NativeText style={styles.amount}>{rupees(order.bill.itemsPaise)}</NativeText>
                </Pressable>
                <View style={styles.pair}>
                  <Pressable accessibilityLabel={`Decline order ${order.number}`} accessibilityRole="button" accessibilityState={{ disabled: isBusy }} disabled={isBusy} onPress={() => reject.ask(order)} style={[styles.act, styles.decline, isBusy && styles.dim]}>
                    <NativeText style={styles.declineText}>Decline</NativeText>
                  </Pressable>
                  <Pressable accessibilityLabel={`Accept order ${order.number}`} accessibilityRole="button" accessibilityState={{ busy: isBusy, disabled: isBusy }} disabled={isBusy} onPress={() => void live.move(order, 'confirmed')} style={[styles.act, styles.accept, isBusy && styles.dim]}>
                    {isBusy ? <ActivityIndicator color={colors.white} size="small" /> : <NativeText style={styles.acceptText}>Accept</NativeText>}
                  </Pressable>
                </View>
              </View>
            )
          })}
        </View>
      )}
      {!shop.isActive && <Notice icon={ShieldAlert} sub="Customers cannot see it. Contact support to switch it on again." tint={colors.danger} title="An admin has switched this restaurant off" />}
      {soldOutBest.length > 0 && (
        <Notice action="Open stock" icon={PackageX} onPress={() => onGo('inventory')} sub={soldOutBest.map((dish) => dish.name).join(', ')} tint={colors.warning} title={`${soldOutBest.length} best ${soldOutBest.length === 1 ? 'seller is' : 'sellers are'} out of stock`} />
      )}

      <Heading>{isCapped ? `Today's business (your latest ${PAGE} orders)` : "Today's business"}</Heading>
      <View style={styles.grid}>
        <Figure icon={ClipboardList} isLoading={isLoading} label="Orders" value={String(day.orders)} />
        <Figure icon={IndianRupee} isLoading={isLoading} label="Sales, delivered" value={rupees(day.salesPaise)} />
        <Figure bg={colors.warningSoft} icon={Clock} isLoading={isLoading} label="Waiting for you" tint={colors.warning} value={String(waiting.length)} />
        <Figure icon={CircleCheck} isLoading={isLoading} label="Completed" value={String(day.completed)} />
      </View>

      <Card action="View all orders" onAction={() => onGo('orders')} title="Order management">
        <View style={styles.stages}>
          {([['new', BellRing, 'New orders'], ['preparing', ChefHat, 'Preparing'], ['ready', Package, 'Ready'], ['out', Truck, 'On the way']] as const).map(([stage, Icon, label]) => (
            <Pressable accessibilityLabel={`${label}, ${count(stage)}`} accessibilityRole="button" key={stage} onPress={() => onGo('orders')} style={styles.stage}>
              <View style={[styles.stageIcon, { backgroundColor: stages[stage].bg }]}>
                <Icon color={stages[stage].fg} size={16} />
              </View>
              <NativeText style={[styles.stageNum, { color: stages[stage].fg }]}>{isLoading ? '–' : count(stage)}</NativeText>
              <NativeText numberOfLines={2} style={styles.stageLabel}>{label}</NativeText>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card action="View all orders" onAction={() => onGo('orders')} title="Recent orders">
        {!isLoading && orders.length === 0 && <NativeText style={styles.sub}>No orders yet. New orders show up here.</NativeText>}
        {orders.slice(0, 5).map((order, i) => (
          <Pressable accessibilityLabel={`Order ${order.number}. Open details`} accessibilityRole="button" key={order.id} onPress={() => onOpen(order.id)} style={[styles.recent, i > 0 && styles.recentLine]}>
            <Fill>
              <NativeText style={styles.strong}>#{order.number}</NativeText>
              <NativeText numberOfLines={1} style={styles.sub}>{itemSummary(order, 2)} · {showTime(order.createdAt)}</NativeText>
            </Fill>
            <View style={styles.recentRight}>
              <NativeText style={styles.strong}>{rupees(order.bill.itemsPaise)}</NativeText>
              <StageChip state={order.status} />
            </View>
          </Pressable>
        ))}
      </Card>

      <Card action="Reports" onAction={() => onGo('reports')} title="What you earned">
        <View style={styles.cells}>
          <Cell label="Today" value={rupees(day.earnedPaise)} />
          <Cell label="Last 7 days" value={rupees(week.reduce((sum, each) => sum + each.earnedPaise, 0))} />
          <Cell label={history && !history.isComplete ? 'Latest 500 orders' : 'Last 30 days'} value={history ? rupees(month.earnedPaise) : '–'} />
        </View>
        <Row>
          <TrendingUp color={colors.primary} size={14} />
          <NativeText style={styles.sub}>Last 7 days, after commission, for delivered orders</NativeText>
        </Row>
        <Bars data={week.map(({ key, label, earnedPaise }) => ({ key, label, value: earnedPaise }))} format={rupees} title="What you earned on each of the last 7 days" />
      </Card>

      <Card title="Menu and inventory">
        <Pressable
          accessibilityLabel="Update inventory"
          accessibilityRole="button"
          onPress={() => onGo('inventory')}
          style={[styles.stock, off.length > 0 && styles.stockAlert]}
        >
          {off.length > 0 ? <PackageX color={colors.warning} size={18} /> : <CircleCheck color={colors.primary} size={18} />}
          <NativeText numberOfLines={2} style={[styles.stockText, off.length > 0 && { color: colors.warning }]}>
            {!menu ? 'Loading your menu…' : off.length > 0 ? `${off.length} ${off.length === 1 ? 'item is' : 'items are'} out of stock` : menu.items.length ? 'All items are in stock' : 'Add your first dish'}
          </NativeText>
          <NativeText style={[styles.stockGo, off.length > 0 && { color: colors.warning }]}>Update</NativeText>
        </Pressable>
        <View style={styles.cells}>
          <Cell label="Items available" value={menu ? `${menu.items.length - off.length}/${menu.items.length}` : '–'} />
          <Cell label="Waiting for approval" value={menu ? String(pending) : '–'} />
          <Cell label={best[0] ? `Best seller (${best[0].quantity} sold)` : 'Best seller'} value={best[0]?.name ?? '–'} wide />
        </View>
      </Card>

      <Card action="Analytics" onAction={() => onGo('analytics')} title="Performance">
        <View style={styles.perf}>
          <Tile bg={colors.warningSoft} icon={Star} label="Rating" tint={colors.warning} value={shop.ratingCount ? `${shop.rating.toFixed(1)} ★` : '–'} />
          <Tile icon={ClipboardList} label="Reviews" value={String(shop.ratingCount)} />
          <Tile icon={CircleCheck} label="Accepted" value={history && month.acceptRate !== null ? `${month.acceptRate}%` : '–'} />
          <Tile icon={Timer} label="Prep time" value={history && month.prepMinutes !== null ? `${month.prepMinutes} min` : '–'} />
          <Tile bg={colors.dangerSoft} icon={XCircle} label="Cancelled" tint={colors.danger} value={history && month.cancelRate !== null ? `${month.cancelRate}%` : '–'} />
        </View>
        <NativeText style={styles.sub}>
          Rating from customer reviews. The rest is counted from your {history && !history.isComplete ? 'latest 500 orders' : 'orders of the last 30 days'}.
        </NativeText>
      </Card>

      <Heading>Quick actions</Heading>
      <View style={styles.quick}>
        {([['Menu', UtensilsCrossed, 'inventory'], ['Offers', TagIcon, 'offers'], ['Reports', BarChart3, 'reports'], ['Reviews', Star, 'reviews']] as const).map(([label, Icon, to]) => (
          <Pressable accessibilityLabel={label} accessibilityRole="button" key={label} onPress={() => onGo(to)} style={styles.quickTile}>
            <View style={styles.quickIcon}>
              <Icon color={colors.primary} size={18} />
            </View>
            <NativeText numberOfLines={1} style={styles.quickText}>{label}</NativeText>
          </Pressable>
        ))}
      </View>
    </Page>
  )
}

/** The open or closed switch, and a break that ends by itself. The switch moves at once and goes back if the server refuses. */
function OnlineCard({ shop, now, busy, onSave, onPause }: { shop: OwnedRestaurantDto; now: number; busy: boolean; onSave: SaveShop; onPause: () => void }) {
  const isOn = shop.isAcceptingOrders
  const isPaused = isOn && shop.pausedUntil !== null && Date.parse(shop.pausedUntil) > now
  const tone = isPaused
    ? { bg: colors.warningSoft, edge: colors.amber, fg: colors.warning }
    : isOn
      ? { bg: colors.soft, edge: colors.line, fg: colors.deep }
      : { bg: colors.surfaceLight, edge: colors.border, fg: colors.textSecondary }
  const Icon = isPaused ? CirclePause : CircleCheck
  const resume = () => void onSave({ pauseMinutes: 0 }, { pausedUntil: null })
  return (
    <View style={[styles.online, { backgroundColor: tone.bg, borderColor: tone.edge }]}>
      <Row>
        <View style={[styles.beacon, { backgroundColor: isPaused ? colors.amber : isOn ? colors.success : colors.textMuted }]}>
          <Icon color={colors.white} size={18} />
        </View>
        <Fill>
          <NativeText style={[styles.onlineTitle, { color: tone.fg }]}>{isPaused ? 'Orders paused' : isOn ? 'Accepting orders' : 'Outlet offline'}</NativeText>
          <NativeText numberOfLines={2} style={[styles.sub, { color: tone.fg }]}>
            {isPaused ? `Back at ${showTime(shop.pausedUntil!)}` : !isOn ? 'Switch on to open' : shop.isOpen ? 'Your outlet is visible to customers' : shop.closedReason || 'Closed right now'}
          </NativeText>
        </Fill>
        {isPaused ? (
          <Pressable accessibilityLabel="Resume orders now" accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={resume} style={[styles.resume, busy && styles.dim]}>
            <Play color={colors.white} fill={colors.white} size={14} />
            <NativeText style={styles.resumeText}>Resume</NativeText>
          </Pressable>
        ) : (
          <Toggle disabled={busy} label="Take orders" onChange={(isAcceptingOrders) => void onSave({ isAcceptingOrders }, { isAcceptingOrders })} value={isOn} />
        )}
      </Row>
      {isOn && !isPaused && (
        <Pressable accessibilityLabel="Take a break" accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPause} style={styles.pill}>
          <CirclePause color={colors.textSecondary} size={14} />
          <NativeText style={styles.pillText}>Take a break</NativeText>
        </Pressable>
      )}
    </View>
  )
}

function Notice({ icon: Icon, title, sub, tint, action, onPress }: { icon: LucideIcon; title: string; sub: string; tint: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.notice}>
      <Icon color={tint} size={18} />
      <Fill>
        <NativeText numberOfLines={2} style={styles.strong}>{title}</NativeText>
        <NativeText numberOfLines={2} style={styles.sub}>{sub}</NativeText>
      </Fill>
      {action && onPress && <Link label={action} onPress={onPress} />}
    </View>
  )
}

function Figure({ icon: Icon, value, label, isLoading, tint = colors.primary, bg = colors.soft }: { icon: LucideIcon; value: string; label: string; isLoading: boolean; tint?: string; bg?: string }) {
  return (
    <View accessibilityLabel={`${label}: ${isLoading ? 'loading' : value}`} accessible style={styles.figure}>
      <View style={[styles.figureIcon, { backgroundColor: bg }]}>
        <Icon color={tint} size={16} />
      </View>
      <Fill>
        <NativeText numberOfLines={1} style={styles.figureValue}>{isLoading ? '–' : value}</NativeText>
        <NativeText numberOfLines={1} style={styles.sub}>{label}</NativeText>
      </Fill>
    </View>
  )
}

const Cell = ({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) => (
  <View style={[styles.cell, wide && styles.cellWide]}>
    <NativeText numberOfLines={1} style={styles.cellValue}>{value}</NativeText>
    <NativeText numberOfLines={2} style={styles.sub}>{label}</NativeText>
  </View>
)

function Tile({ icon: Icon, value, label, tint = colors.primary, bg = colors.soft }: { icon: LucideIcon; value: string; label: string; tint?: string; bg?: string }) {
  return (
    <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.perfTile}>
      <View style={[styles.perfIcon, { backgroundColor: bg }]}>
        <Icon color={tint} size={14} />
      </View>
      <NativeText numberOfLines={1} style={styles.perfValue}>{value}</NativeText>
      <NativeText numberOfLines={1} style={styles.perfLabel}>{label}</NativeText>
    </View>
  )
}

const tile = '#F7FBF9'
const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 56 },
  logo: { alignItems: 'center', backgroundColor: colors.primary, borderColor: 'rgba(255,255,255,0.85)', borderRadius: 16, borderWidth: 2, height: 52, justifyContent: 'center', width: 52 },
  logoText: { color: colors.white, fontSize: fs.title, fontWeight: '700' },
  name: { color: colors.white, fontSize: fs.section, fontWeight: '600' },
  status: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  dot: { borderRadius: 3, height: 6, width: 6 },
  headSub: { color: 'rgba(255,255,255,0.82)', flexShrink: 1, fontSize: fs.label, fontWeight: '600' },
  rating: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.2)', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 5, height: 32, paddingHorizontal: 10 },
  ratingText: { color: colors.white, fontSize: fs.secondary, fontWeight: '700' },
  online: { borderRadius: 18, borderWidth: 1, gap: 10, padding: 14 },
  beacon: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  onlineTitle: { fontSize: fs.card, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  slow: { color: colors.danger, fontWeight: '700' },
  strong: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  resume: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 19, flexDirection: 'row', gap: 6, height: 38, paddingHorizontal: 16 },
  resumeText: { color: colors.white, fontSize: fs.body, fontWeight: '600' },
  pill: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.7)', borderColor: '#CBD5E1', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 6, height: 32, paddingHorizontal: 12 },
  pillText: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  alertCard: { backgroundColor: colors.surface, borderColor: colors.danger, borderRadius: 20, borderWidth: 1, gap: 10, padding: 14 },
  cardTitle: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  newOrder: { borderTopColor: colors.surfaceLight, borderTopWidth: 1, gap: 10, paddingTop: 10 },
  amount: { color: colors.text, fontSize: fs.section, fontWeight: '700' },
  pair: { flexDirection: 'row', gap: 10 },
  act: { alignItems: 'center', borderRadius: 20, flex: 1, height: 40, justifyContent: 'center' },
  decline: { backgroundColor: colors.dangerSoft, borderColor: '#F5B5B5', borderWidth: 1 },
  declineText: { color: colors.danger, fontSize: fs.secondary, fontWeight: '600' },
  accept: { backgroundColor: colors.primary, flex: 1.6 },
  acceptText: { color: colors.white, fontSize: fs.secondary, fontWeight: '600' },
  dim: { opacity: 0.55 },
  notice: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flexBasis: '47%', flexDirection: 'row', flexGrow: 1, gap: 10, padding: 12 },
  figureIcon: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  figureValue: { color: colors.text, fontSize: fs.title, fontWeight: '700' },
  stages: { flexDirection: 'row', gap: 8 },
  stage: { alignItems: 'center', backgroundColor: tile, borderRadius: 14, flex: 1, gap: 4, paddingHorizontal: 2, paddingVertical: 10 },
  stageIcon: { alignItems: 'center', borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  stageNum: { fontSize: fs.title, fontWeight: '700' },
  stageLabel: { color: colors.textSecondary, fontSize: fs.meta, textAlign: 'center' },
  recent: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  recentLine: { borderTopColor: colors.surfaceLight, borderTopWidth: 1, paddingTop: 8 },
  recentRight: { alignItems: 'flex-end', gap: 4 },
  cells: { flexDirection: 'row', gap: 8 },
  cell: { backgroundColor: tile, borderRadius: 14, flex: 1, gap: 2, padding: 10 },
  cellWide: { flex: 1.6 },
  cellValue: { color: colors.text, fontSize: fs.section, fontWeight: '700' },
  stock: { alignItems: 'center', backgroundColor: colors.soft, borderColor: colors.line, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 },
  stockAlert: { backgroundColor: colors.warningSoft, borderColor: colors.amber },
  stockText: { color: colors.deep, flex: 1, fontSize: fs.secondary, fontWeight: '600' },
  stockGo: { color: colors.primary, fontSize: fs.secondary, fontWeight: '700' },
  perf: { flexDirection: 'row', gap: 6 },
  perfTile: { alignItems: 'center', backgroundColor: tile, borderRadius: 14, flex: 1, gap: 3, paddingHorizontal: 2, paddingVertical: 10 },
  perfIcon: { alignItems: 'center', borderRadius: 13, height: 26, justifyContent: 'center', width: 26 },
  perfValue: { color: colors.text, fontSize: fs.body, fontWeight: '700' },
  perfLabel: { color: colors.textSecondary, fontSize: fs.meta },
  quick: { flexDirection: 'row', gap: 10 },
  quickTile: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, flex: 1, gap: 6, paddingVertical: 12 },
  quickIcon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  quickText: { color: colors.text, fontSize: fs.label, fontWeight: '600' },
})
