import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, Pressable, StyleSheet, Text as NativeText, Vibration, View } from 'react-native'
import { foodOrderSchema, ownedRestaurantSchema } from '@shared/contracts/food'
import type { ItemDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { Boxes, Compass, House, ShoppingBag, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Button, Choices, Failed, Loading, Page, Strong, Tabs, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { Home } from './Home'
import { ItemForm } from './ItemForm'
import { Menu } from './Menu'
import { filters, OrderPage, Orders } from './Orders'
import type { Filter } from './Orders'
import { Register } from './Register'
import { Settings } from './Settings'

const listSchema = z.array(ownedRestaurantSchema)
const fetchMine = () => api('/food/partner/restaurants', listSchema)
const tabs = [['home', 'Home', House], ['inventory', 'Inventory', Boxes], ['orders', 'Orders', ShoppingBag], ['outlets', 'Outlets', Store], ['explore', 'Explore', Compass]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
export type Sheet = { name: 'order'; id: string } | { name: 'item'; item?: ItemDto } | { name: 'register'; shop?: OwnedRestaurantDto }

/** Food & Dining (M02) for restaurant owners. */
export function Food({ phone, account }: { phone: string; account: ReactNode }) {
  const { data: shops, error, reload } = useLoad(fetchMine, 60_000)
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
    <Approved
      account={account}
      key={shop.id}
      onChoose={setShopId}
      onClose={close}
      onSheet={setSheet}
      reload={reload}
      sheet={sheet}
      shop={shop}
      shops={shops}
    />
  )
}

const ordersSchema = z.array(foodOrderSchema)

function Approved({ shop, shops, sheet, account, reload, onChoose, onSheet, onClose }: {
  shop: OwnedRestaurantDto
  shops: OwnedRestaurantDto[]
  sheet: Sheet | undefined
  account: ReactNode
  reload: () => Promise<void>
  onChoose: (id: string) => void
  onSheet: (sheet: Sheet) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<Tab>('home')
  const [filter, setFilter] = useState<Filter>('all')
  const load = useCallback(() => api(`/food/partner/restaurants/${shop.id}/orders?limit=100`, ordersSchema), [shop.id])
  const { data: orders = [], error, reload: reloadOrders } = useLoad(load, 10_000)
  const seen = useRef(new Set<string>())
  const waiting = orders.filter(({ status }) => status === 'created')

  // Vibrates once for each new order, whichever tab is open.
  useEffect(() => {
    const fresh = orders.filter(({ id, status }) => status === 'created' && !seen.current.has(id))
    if (fresh.length) Vibration.vibrate([0, 500, 200, 500])
    for (const { id } of fresh) seen.current.add(id)
  }, [orders])

  if (sheet?.name === 'order') return <OrderPage id={sheet.id} onBack={() => { onClose(); void reloadOrders() }} shopId={shop.id} />

  const open = (id: string) => onSheet({ id, name: 'order' })
  return (
    <Page
      bar={<Tabs badges={{ orders: waiting.length }} onChange={setTab} tabs={tabs} value={tab} />}
      key={tab}
      title={tabs.find(([id]) => id === tab)![1]}
      {...(tab === 'home'
        ? {
            header: (
              <View style={styles.brand}>
                <View style={styles.logo}>
                  <NativeText style={styles.logoText}>{shop.name.slice(0, 1).toUpperCase()}</NativeText>
                </View>
                <View style={styles.brandText}>
                  <NativeText numberOfLines={1} style={styles.name}>{shop.name}</NativeText>
                  <View style={styles.status}>
                    <NativeText style={styles.sub}>{shop.area || shop.city}</NativeText>
                    <View style={[styles.dot, { backgroundColor: shop.isOpen ? '#4ADE80' : '#94A3B8' }]} />
                    <NativeText style={styles.sub}>{shop.isOpen ? 'Online' : 'Offline'}</NativeText>
                  </View>
                </View>
              </View>
            ),
          }
        : {})}
      {...(tab === 'orders' ? { tail: <Choices dark label="Show" onPress={setFilter} options={filters} value={filter} /> } : {})}
    >
      {!shop.isActive && <Text tone="danger">An admin has switched this restaurant off. Customers cannot see it.</Text>}
      {tab === 'home' ? (
        <Home error={error} onAllOrders={() => setTab('orders')} onOpen={open} onOrdersChanged={reloadOrders} onShopChanged={reload} orders={orders} shop={shop} />
      ) : tab === 'inventory' ? (
        <Menu onOpen={(item) => onSheet({ item, name: 'item' })} shopId={shop.id} />
      ) : tab === 'orders' ? (
        <Orders error={error} filter={filter} onChanged={reloadOrders} onOpen={open} orders={orders} shop={shop} />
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
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 56 },
  brandText: { flex: 1 },
  logo: { alignItems: 'center', backgroundColor: colors.primary, borderColor: 'rgba(255,255,255,0.85)', borderRadius: 16, borderWidth: 2, height: 52, justifyContent: 'center', width: 52 },
  logoText: { color: colors.white, fontSize: fs.title, fontWeight: '700' },
  name: { color: colors.white, fontSize: fs.section, fontWeight: '600' },
  status: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  dot: { borderRadius: 3, height: 6, width: 6 },
  sub: { color: 'rgba(255,255,255,0.82)', fontSize: fs.label, fontWeight: '600' },
})
