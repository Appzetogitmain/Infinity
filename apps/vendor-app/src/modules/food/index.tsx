import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, Pressable, StyleSheet, View } from 'react-native'
import { ownedRestaurantSchema, ownerMenuSchema } from '@shared/contracts/food'
import type { ItemDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { Boxes, Compass, Hammer, House, ShoppingBag, Store } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { api } from '../../api'
import { colors } from '../../theme'
import { Box, Button, Choices, Empty, Failed, Loading, Page, Strong, Tabs, Text, Toasts, useNow, useSay } from '../../ui'
import { messageOf, useLoad } from '../../useLoad'
import { Home } from './Home'
import type { SaveShop } from './Home'
import { ItemForm } from './ItemForm'
import { Menu } from './Menu'
import { mergeOrders } from './model'
import type { OrderTab } from './model'
import { OrderAlert } from './OrderAlert'
import { OrderPage, Orders } from './Orders'
import { Register } from './Register'
import { Settings } from './Settings'
import { loadHistory, useOrders } from './useOrders'

const listSchema = z.array(ownedRestaurantSchema)
const fetchMine = () => api('/food/partner/restaurants', listSchema)
const tabs = [['home', 'Home', House], ['inventory', 'Inventory', Boxes], ['orders', 'Orders', ShoppingBag], ['outlets', 'Outlets', Store], ['explore', 'Explore', Compass]] as const
type Tab = (typeof tabs)[number][0]
/** Pages that Home links to and that are not built yet. */
const soon = { analytics: 'Analytics', offers: 'Offers', reports: 'Reports', reviews: 'Reviews' } as const
/** A page over the tabs. */
export type Sheet = { name: 'order'; id: string } | { name: 'soon'; page: keyof typeof soon } | { name: 'item'; item?: ItemDto } | { name: 'register'; shop?: OwnedRestaurantDto }

/** Food & Dining (M02) for restaurant owners. */
export function Food({ phone, account }: { phone: string; account: ReactNode }) {
  const { data: shops, error, reload, change } = useLoad(fetchMine, 60_000)
  const [shopId, setShopId] = useState<string>()
  const [sheet, setSheet] = useState<Sheet>()
  const close = useCallback(() => setSheet(undefined), [])

  useEffect(() => {
    if (!sheet) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => button.remove()
  }, [sheet, close])

  if (!shops) {
    return (
      <Page title="Infinity Vendor">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }

  const saved = async (id?: string) => {
    await reload()
    if (id) setShopId(id)
    close()
  }
  const shop = shops.find(({ id }) => id === shopId) ?? shops[0]
  if (!shop) return <Register onDone={saved} phone={phone}>{account}</Register>
  if (sheet?.name === 'register') return <Register onBack={close} onDone={saved} phone={phone} shop={sheet.shop} />
  if (sheet?.name === 'item') return <ItemForm item={sheet.item} onBack={close} shopId={shop.id} />

  if (shop.status !== 'approved') {
    return (
      <Page title={shop.name}>
        {shops.length > 1 && (
          <Choices label="Restaurant" onPress={setShopId} options={shops.map(({ id, name }) => [id, name] as const)} value={shop.id} />
        )}
        <Box>
          <Strong>{shop.status === 'pending' ? 'We are checking your restaurant' : 'Your restaurant was not accepted'}</Strong>
          {shop.status === 'rejected' && <Text tone="danger">{shop.rejectionReason}</Text>}
          <Text tone="muted">
            {shop.status === 'pending' ? 'You get orders when an admin approves it.' : 'Correct the details and send them again.'}
          </Text>
        </Box>
        <Button label="Change the details" onPress={() => setSheet({ name: 'register', shop })} />
        <Button label="Check again" onPress={() => void reload()} />
        {account}
      </Page>
    )
  }
  return (
    <Toasts>
      <Approved
        account={account}
        key={shop.id}
        onChoose={setShopId}
        onClose={close}
        onSheet={setSheet}
        onShown={(shown) => change((all) => all.map((one) => (one.id === shop.id ? { ...one, ...shown } : one)))}
        reload={reload}
        sheet={sheet}
        shop={shop}
        shops={shops}
      />
    </Toasts>
  )
}

function Approved({ shop, shops, sheet, account, reload, onShown, onChoose, onSheet, onClose }: {
  shop: OwnedRestaurantDto
  shops: OwnedRestaurantDto[]
  sheet: Sheet | undefined
  account: ReactNode
  reload: () => Promise<void>
  /** Shows a change to the restaurant before the server has answered. */
  onShown: (shown: Partial<OwnedRestaurantDto>) => void
  onChoose: (id: string) => void
  onSheet: (sheet: Sheet) => void
  onClose: () => void
}) {
  const { bottom } = useSafeAreaInsets()
  const say = useSay()
  const now = useNow()
  const [tab, setTab] = useState<Tab>('home')
  const [orderTab, setOrderTab] = useState<OrderTab>('new')
  const [closed, setClosed] = useState<readonly string[]>([]) // new orders whose alert was closed
  const base = `/food/partner/restaurants/${shop.id}`

  // Loaded here and not on the pages, so that a new order rings on every tab. It does not ring over the dish and restaurant forms.
  const live = useOrders(shop.id, say)
  const fetchHistory = useCallback(() => loadHistory(shop.id), [shop.id])
  const { data: history, reload: reloadHistory } = useLoad(fetchHistory, 5 * 60_000)
  const fetchMenu = useCallback(() => api(`${base}/menu`, ownerMenuSchema), [base])
  const { data: menu, reload: reloadMenu } = useLoad(fetchMenu, 5 * 60_000)
  const orders = mergeOrders(live.orders ?? [], history?.orders ?? [])
  const waiting = orders.filter(({ status }) => status === 'created')
  const queue = waiting.filter(({ id }) => !closed.includes(id)).reverse() // the longest wait first

  const save: SaveShop = async (body, shown) => {
    if (shown) onShown(shown)
    let message = ''
    try {
      await api(base, ownedRestaurantSchema, { body, method: 'PATCH' })
    } catch (e) {
      message = messageOf(e)
    }
    await reload() // also takes back what was shown when the server refused
    return message
  }
  const open = (id: string) => {
    setClosed((ids) => [...ids, id])
    onSheet({ id, name: 'order' })
  }
  const choose = (next: Tab) => {
    if (next === 'home') void reloadMenu() // it may have changed on the Inventory page
    setTab(next)
  }

  const page =
    sheet?.name === 'order' ? (
      <OrderPage live={live} onBack={onClose} order={orders.find(({ id }) => id === sheet.id)} />
    ) : sheet?.name === 'soon' ? (
      <Page flush onBack={onClose} title={soon[sheet.page]}>
        <Empty icon={Hammer}>This page is not ready yet. We are still building it.</Empty>
      </Page>
    ) : tab === 'home' ? (
      <Home
        history={history}
        live={live}
        menu={menu}
        now={now}
        onGo={(to) => (to === 'orders' || to === 'inventory' ? choose(to) : onSheet({ name: 'soon', page: to }))}
        onOpen={open}
        onRefresh={() => Promise.all([reload(), live.reload(), reloadHistory(), reloadMenu()])}
        onSave={save}
        orders={orders}
        shop={shop}
      />
    ) : tab === 'orders' ? (
      <Orders
        isComplete={history?.isComplete ?? false}
        live={live}
        now={now}
        onOnline={() => void save({ isAcceptingOrders: true }).then((message) => message && say(message))}
        onOpen={open}
        onTab={setOrderTab}
        orders={orders}
        shop={shop}
        tab={orderTab}
      />
    ) : (
      <Page flush key={tab} title={tabs.find(([id]) => id === tab)![1]}>
        {tab === 'inventory' ? (
          <Menu onOpen={(item) => onSheet({ item, name: 'item' })} shopId={shop.id} />
        ) : tab === 'outlets' ? (
          <>
            {shops.map((other) => (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: other.id === shop.id }} key={other.id} onPress={() => onChoose(other.id)}>
                <Box>
                  <Strong>{other.name}</Strong>
                  <Text tone="muted">{[other.addressLine, other.area, other.city].filter(Boolean).join(', ')}</Text>
                  <Text tone={other.id === shop.id ? 'success' : 'muted'}>{other.id === shop.id ? 'Open now on this phone' : 'Tap to switch'}</Text>
                </Box>
              </Pressable>
            ))}
            <Button label="Add another restaurant" onPress={() => onSheet({ name: 'register' })} />
          </>
        ) : (
          <Settings onChanged={reload} shop={shop}>
            {account}
          </Settings>
        )}
      </Page>
    )

  return (
    <View style={styles.shell}>
      <View style={styles.fill}>
        {page}
      </View>
      {!shop.isActive && (
        <View style={styles.off}>
          <Text tone="danger">An admin has switched this restaurant off. Customers cannot see it.</Text>
        </View>
      )}
      <View style={[styles.bar, { paddingBottom: Math.max(bottom, 10) }]}>
        <Tabs
          badges={{ orders: waiting.length }}
          onChange={(next) => {
            onClose()
            choose(next)
          }}
          tabs={tabs}
          value={tab}
        />
      </View>
      {/* It lies over the top of the page, where an open order has its back button. */}
      {sheet?.name !== 'order' && (
        <OrderAlert
          isBusy={queue[0] !== undefined && live.busy.has(queue[0].id)}
          onAccept={(order) => void live.move(order, 'confirmed')}
          onClose={({ id }) => setClosed((ids) => [...ids, id])}
          onView={({ id }) => open(id)}
          queue={queue}
          vibrate
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  shell: { backgroundColor: colors.bg, flex: 1 },
  fill: { flex: 1 },
  bar: { paddingHorizontal: 16, paddingTop: 6 },
  off: { paddingHorizontal: 16, paddingTop: 8 },
})
