import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, Pressable, StyleSheet, Text as NativeText, Vibration, View } from 'react-native'
import type { ProductDto } from '@shared/contracts/grocery'
import { ownedStoreSchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { BellRing, Boxes, House, Menu, ShoppingBag, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Button, Choices, Failed, Loading, Page, Strong, Tabs, Text } from '../../ui'
import { EarningsPage } from './Earnings'
import { BulkUploadScreen, StorefrontScreen, StoresScreen } from './extra'
import { Home } from './Home'
import { InsightsPage } from './Insights'
import { useLive } from './live'
import { rupees, unitsIn } from './model'
import type { Stage } from './model'
import { More } from './More'
import type { MorePage } from './More'
import { OrderPage, Orders, stageOptions } from './Orders'
import { ProductForm } from './ProductForm'
import { Products } from './Products'
import type { StockFilter } from './Products'
import { ReviewsPage } from './Reviews'
import { StoreForm } from './StoreForm'
import { StorePage } from './StorePage'
import { SupportPages } from './Support'
import { useOrders } from './useOrders'

const listSchema = z.array(ownedStoreSchema)
const fetchMine = () => api('/grocery/partner/stores', listSchema)
const tabs = [['home', 'Home', House], ['orders', 'Orders', ShoppingBag], ['products', 'Products', Boxes], ['store', 'Store', Store], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
type Sheet =
  | { name: 'order'; id: string; refuse: boolean }
  | { name: 'product'; product?: ProductDto | undefined }
  | { name: 'store'; store?: OwnedStoreDto | undefined }
  | { name: MorePage }
/** Long, short, long, and again: a new order must not be missed in a noisy shop. */
const RING = [0, 800, 500, 800, 500]
const RING_FOR = 60_000

/** Grocery & Daily Needs (M03) for the seller: the owner of a store. */
export function GroceryPartner({ user, onLogout }: { user: { phone: string; name: string }; onLogout: () => void }) {
  const { data: stores, error, reload } = useLive(fetchMine, 60_000)
  const [storeId, setStoreId] = useState<string>()
  const [sheet, setSheet] = useState<Sheet>()
  /** Stores the seller opened to add products while they wait for approval. */
  const [entered, setEntered] = useState<readonly string[]>([])
  const close = useCallback(() => setSheet(undefined), [])

  useEffect(() => {
    if (!sheet) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => button.remove()
  }, [sheet, close])

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="Log out" onPress={onLogout} />
    </Box>
  )
  if (!stores) {
    return (
      <Page title="Infinity Vendor">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }

  const saved = async (id: string) => {
    await reload()
    setStoreId(id)
    close()
  }
  const store = stores.find(({ id }) => id === storeId) ?? stores[0]
  if (!store) return <StoreForm onDone={saved} ownerName={user.name} phone={user.phone}>{account}</StoreForm>

  if (!store.isActive && !entered.includes(store.id)) {
    if (sheet?.name === 'store') return <StoreForm onBack={close} onDone={saved} ownerName={user.name} phone={user.phone} store={sheet.store} />
    return (
      <Page title={store.name}>
        {stores.length > 1 && <Choices label="Store" onPress={setStoreId} options={stores.map(({ id, name }) => [id, name] as const)} value={store.id} />}
        <Box>
          <Strong>Application received</Strong>
          <Text tone="muted">We are reviewing your store. Customers can order from you once an admin switches it on.</Text>
        </Box>
        <Button label="Add your products while you wait" onPress={() => setEntered([...entered, store.id])} />
        <Button label="Change the details" onPress={() => setSheet({ name: 'store', store })} />
        <Button label="Check again" onPress={() => void reload()} />
        {account}
      </Page>
    )
  }
  return (
    <Shop
      account={account}
      key={store.id}
      onChoose={setStoreId}
      onClose={close}
      onSaved={saved}
      onSheet={setSheet}
      reload={reload}
      sheet={sheet}
      start={store.isActive ? 'home' : 'products'}
      store={store}
      stores={stores}
      user={user}
    />
  )
}

function Shop({ store, stores, sheet, account, user, start, reload, onChoose, onSheet, onClose, onSaved }: {
  store: OwnedStoreDto
  stores: OwnedStoreDto[]
  sheet: Sheet | undefined
  account: ReactNode
  user: { phone: string; name: string }
  start: Tab
  reload: () => Promise<void>
  onChoose: (id: string) => void
  onSheet: (sheet: Sheet) => void
  onClose: () => void
  onSaved: (id: string) => Promise<void>
}) {
  const [tab, setTab] = useState<Tab>(start)
  const [stage, setStage] = useState<Stage>('new')
  const [stock, setStock] = useState<StockFilter>('all')
  /** New orders whose alert was stopped or opened. */
  const [quiet, setQuiet] = useState<readonly string[]>([])
  const [alertError, setAlertError] = useState('')
  const withPast = tab === 'orders' && stage === 'past'
  // Loaded here, whichever page is open, so that a new order always rings.
  const { orders, patches, error, isLoading, isLoadingPast, move } = useOrders(store.id, withPast)
  const waiting = orders.filter(({ status }) => status === 'created')
  const ringing = waiting.filter(({ id }) => !quiet.includes(id))
  const ringKey = ringing.map(({ id }) => id).join()

  // Vibrates until the order is answered, opened or the alert is stopped, and for a minute at most.
  useEffect(() => {
    if (!ringKey) return
    Vibration.vibrate(RING, true)
    const limit = setTimeout(() => Vibration.cancel(), RING_FOR)
    return () => {
      clearTimeout(limit)
      Vibration.cancel()
    }
  }, [ringKey])

  const open = (id: string, refuse = false) => {
    setQuiet((now) => [...now, id])
    onSheet({ id, name: 'order', refuse })
  }
  if (sheet?.name === 'order') {
    return <OrderPage id={sheet.id} key={sheet.id} onBack={onClose} onMove={move} patch={patches[sheet.id]} refuse={sheet.refuse} storeId={store.id} />
  }
  if (sheet?.name === 'product') return <ProductForm onBack={onClose} product={sheet.product} storeId={store.id} />
  if (sheet?.name === 'store') return <StoreForm onBack={onClose} onDone={onSaved} ownerName={user.name} phone={user.phone} store={sheet.store} />
  if (sheet?.name === 'reviews') return <ReviewsPage onBack={onClose} onStoreChanged={reload} store={store} />
  if (sheet?.name === 'insights') return <InsightsPage onBack={onClose} store={store} />
  if (sheet?.name === 'earnings') return <EarningsPage onBack={onClose} store={store} />
  if (sheet?.name === 'support') return <SupportPages onBack={onClose} store={store} />
  if (sheet?.name === 'storefront') return <StorefrontScreen onBack={onClose} store={store} />
  if (sheet?.name === 'bulk') return <BulkUploadScreen onBack={onClose} store={store} />
  if (sheet?.name === 'stores') {
    const choose = (id: string) => {
      onChoose(id)
      onClose()
    }
    return <StoresScreen onBack={onClose} onChoose={choose} onStoresChanged={reload} store={store} />
  }

  const first = ringing[0]
  const alert = first && (
    <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.alert}>
      <View style={styles.alertTop}>
        <BellRing color={colors.danger} size={20} />
        <View style={styles.fill}>
          <NativeText style={styles.alertTitle}>New order!</NativeText>
          <NativeText numberOfLines={1} style={styles.alertSub}>
            #{first.number} · {unitsIn(first)} {unitsIn(first) === 1 ? 'item' : 'items'} · {rupees(first.bill.totalPaise)} · {first.customer.name}
          </NativeText>
          {ringing.length > 1 && <NativeText style={styles.alertSub}>{ringing.length - 1} more new {ringing.length === 2 ? 'order' : 'orders'} waiting</NativeText>}
          {alertError !== '' && <NativeText style={styles.alertError}>{alertError}</NativeText>}
        </View>
      </View>
      <View style={styles.alertButtons}>
        <Pressable accessibilityRole="button" onPress={() => setQuiet((now) => [...now, ...ringing.map(({ id }) => id)])} style={styles.alertButton}>
          <NativeText style={styles.alertButtonText}>Stop ringing</NativeText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => open(first.id)} style={styles.alertButton}>
          <NativeText style={styles.alertButtonText}>View order</NativeText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void move(first, { to: 'confirmed' }).then(setAlertError)} style={[styles.alertButton, styles.alertMain]}>
          <NativeText style={[styles.alertButtonText, styles.alertMainText]}>Accept order</NativeText>
        </Pressable>
      </View>
    </View>
  )

  return (
    <Page
      bar={<Tabs badges={{ orders: waiting.length }} onChange={setTab} tabs={tabs} value={tab} />}
      key={tab}
      tail={
        <>
          {alert}
          {tab === 'orders' && <Choices dark label="Show" onPress={setStage} options={stageOptions(orders)} value={stage} />}
        </>
      }
      title={tabs.find(([id]) => id === tab)![1]}
      {...(tab === 'home'
        ? {
            header: (
              <View style={styles.brand}>
                <View style={styles.logo}>
                  <NativeText style={styles.logoText}>{store.name.slice(0, 1).toUpperCase()}</NativeText>
                </View>
                <View style={styles.fill}>
                  <NativeText numberOfLines={1} style={styles.name}>{store.name}</NativeText>
                  <View style={styles.status}>
                    <NativeText style={styles.sub}>{store.area || store.city}</NativeText>
                    <View style={[styles.dot, { backgroundColor: store.isOpen ? '#4ADE80' : '#94A3B8' }]} />
                    <NativeText style={styles.sub}>{store.isOpen ? 'Online' : 'Offline'}</NativeText>
                  </View>
                </View>
              </View>
            ),
          }
        : {})}
    >
      {!store.isActive && tab !== 'home' && <Text tone="danger">This store is waiting for approval. Customers cannot see it yet.</Text>}
      {tab === 'home' ? (
        <Home
          error={error}
          onMove={move}
          onOpen={open}
          onStage={(next) => { setStage(next); setTab('orders') }}
          onStock={(next) => { setStock(next); setTab('products') }}
          onStoreChanged={reload}
          orders={orders}
          store={store}
        />
      ) : tab === 'orders' ? (
        <Orders error={error} isLoading={stage === 'past' ? isLoadingPast : isLoading} onMove={move} onOpen={open} orders={orders} stage={stage} />
      ) : tab === 'products' ? (
        <Products onOpen={(product) => onSheet({ name: 'product', product })} onStock={setStock} stock={stock} storeId={store.id} />
      ) : tab === 'more' ? (
        <More onOpen={(name) => onSheet({ name })} store={store} />
      ) : (
        <StorePage onAdd={() => onSheet({ name: 'store' })} onChoose={onChoose} onEdit={() => onSheet({ name: 'store', store })} store={store} stores={stores}>
          {account}
        </StorePage>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  brand: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 56 },
  logo: { alignItems: 'center', backgroundColor: colors.primary, borderColor: 'rgba(255,255,255,0.85)', borderRadius: 16, borderWidth: 2, height: 52, justifyContent: 'center', width: 52 },
  logoText: { color: colors.white, fontSize: fs.title, fontWeight: '700' },
  name: { color: colors.white, fontSize: fs.section, fontWeight: '600' },
  status: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  dot: { borderRadius: 3, height: 6, width: 6 },
  sub: { color: 'rgba(255,255,255,0.82)', fontSize: fs.label, fontWeight: '600' },
  alert: { backgroundColor: colors.white, borderColor: '#F3B1B1', borderRadius: 18, borderWidth: 1, gap: 10, padding: 12 },
  alertTop: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  alertTitle: { color: colors.danger, fontSize: fs.card, fontWeight: '700' },
  alertSub: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  alertError: { color: colors.danger, fontSize: fs.label },
  alertButtons: { flexDirection: 'row', gap: 8 },
  alertButton: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 18, flex: 1, height: 36, justifyContent: 'center' },
  alertButtonText: { color: colors.text, fontSize: fs.secondary, fontWeight: '600' },
  alertMain: { backgroundColor: colors.primary },
  alertMainText: { color: colors.white },
})
