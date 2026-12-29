import { useCallback } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { boardSchema, ownShopSchema } from '@shared/contracts/laundry/partner'
import type { Board, OwnShop } from '@shared/contracts/laundry/partner'
import { IndianRupee, ScanLine, UserPlus, Wallet } from 'lucide-react-native'
import { api } from '../../api'
import { Kpi, Kpis, StatusCard } from '../../dashboard'
import { colors, fs } from '../../theme'
import { Box, Button, Card, Failed, Heading, Loading, MenuRow, Page, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { rupees } from './model'
import { OrderRow, useAct } from './parts'
import type { Shop } from './parts'
import type { Group } from './Work'

export function useBoard(shop: Shop) {
  const load = useCallback(() => api(`${shop.path}/board`, boardSchema), [shop.path])
  return useLoad(load, 15_000, `laundry:board:${shop.id}`)
}
type Tile = readonly [Group | 'calendar' | 'claims' | 'subscribers', string, number]
const tilesOf = ({ awaiting, claims, fittings, late, out, pending, pickups, processing, ready, received, subscribers, visits }: Board['counts']): Tile[] => [
  ['new', 'New', pending], ['pickup', 'Coming in', pickups], ['received', 'To inspect', received], ['approval', 'Approval', awaiting], ['processing', 'In work', processing], ['ready', 'Ready', ready], ['out', 'Out', out], ['late', 'Late', late], ['calendar', 'Visits and fittings today', visits + fittings],
  ['subscribers', 'Subscribers', subscribers], ['claims', 'Complaints', claims],
]

/** The shift at a glance. What is late comes first, then new orders, then the rest. A number opens its list. */
export function Home({ shop, tabs, board, onGroup, onOrder, onPage, onWalkIn, onChanged, children }: {
  shop: Shop
  tabs: ReactNode
  board: ReturnType<typeof useBoard>
  onGroup: (group: Group) => void
  onOrder: (id: string) => void
  onPage: (page: 'calendar' | 'claims' | 'subscribers' | 'rates' | 'services') => void
  onWalkIn: () => void
  onChanged: (shop: OwnShop) => Promise<unknown>
  children?: ReactNode
}) {
  const { data, error, reload } = board
  const { act, busy } = useAct()
  const isStopped = shop.approvalStatus === 'suspended'
  const open = (id: Tile[0]) => (id === 'calendar' || id === 'claims' || id === 'subscribers' ? onPage(id) : onGroup(id))
  const tiles = data ? tilesOf(data.counts).filter(([id, , count]) => count > 0 || !['late', 'calendar', 'subscribers', 'claims', 'out'].includes(id)) : []
  return (
    <Page onRefresh={reload} tabs={tabs} title={shop.name}>
      <StatusCard
        disabled={busy || isStopped || !shop.may('manage')}
        onPress={() => void act(async () => onChanged(await api(`${shop.path}/open`, ownShopSchema, { body: { isOn: !shop.isActive }, method: 'POST' })))}
        state={isStopped ? 'waiting' : shop.isActive ? 'on' : 'off'}
        sub={isStopped ? shop.rejectionReason || 'Stopped by our team' : shop.isActive ? `${shop.openTime} to ${shop.closeTime}` : 'Orders that you have go on'}
        title={isStopped ? 'New orders are stopped' : shop.isActive ? 'You take new orders' : 'You take no new orders'}
      />
      {children}
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
        <>
          {data.counts.late > 0 && <Box alert onPress={() => onGroup('late')}><Strong>{`${data.counts.late} ${data.counts.late === 1 ? 'order is' : 'orders are'} late`}</Strong><Text tone="danger">Finish them first, or tell the customer a new time.</Text></Box>}
          {data.counts.pending > 0 && shop.may('counter') && <Box alert><Strong>{`${data.counts.pending} new ${data.counts.pending === 1 ? 'order waits' : 'orders wait'} for your answer`}</Strong><Button label="Answer now" onPress={() => onGroup('new')} /></Box>}
          <View style={styles.tiles}>
            {tiles.map(([id, label, count]) => (
              <Pressable accessibilityLabel={`${label}: ${count}`} accessibilityRole="button" key={id} onPress={() => open(id)} style={({ pressed }) => [styles.tile, id === 'late' && count > 0 && styles.bad, pressed && styles.pressed]}>
                <NativeText style={styles.count}>{count}</NativeText><NativeText style={styles.label}>{label}</NativeText>
              </Pressable>
            ))}
          </View>
          {data.money && <Kpis><Kpi format={rupees} icon={IndianRupee} label="Orders today" money note="App and counter" value={data.money.todayPaise} /><Kpi format={rupees} icon={Wallet} label="Payout" money note="Infinity owes you" value={Math.max(0, data.money.duePaise)} /></Kpis>}
          {shop.may('counter') && (
            <Card title="At the counter">
              <MenuRow icon={UserPlus} onPress={onWalkIn} sub="Bill, bags and receipt in one go" title="New order at the counter" /><MenuRow icon={ScanLine} onPress={() => onGroup('pickup')} sub="A rider or a customer is here" title="Take bags in" />
            </Card>
          )}
          {data.next.length > 0 && <Heading>Due first</Heading>}
          {data.next.map((order) => <OrderRow key={order.id} onOpen={onOrder} order={order} />)}
        </>
      )}
    </Page>
  )
}
const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 16, borderWidth: 1, flexBasis: '30%', flexGrow: 1, gap: 2, padding: 12 },
  bad: { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
  pressed: { opacity: 0.55 },
  count: { color: colors.text, fontSize: fs.title, fontWeight: '700' },
  label: { color: colors.textSecondary, fontSize: fs.secondary },
})
