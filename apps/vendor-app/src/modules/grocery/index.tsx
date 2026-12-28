import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { ProductDto } from '@shared/contracts/grocery'
import { ownedStoreSchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { BellRing, Boxes, House, Menu, ShoppingBag, Store, LogOut } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { api } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { colors, fs, shadow } from '../../theme'
import { Box, Button, Choices, Failed, Link, Loading, Page, Sheet as BottomSheet, Strong, Tabs, Text, Toasts } from '../../ui'
import { useRing } from '../../useRing'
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

/** Grocery & Daily Needs (M03) for the seller: the owner of a store. */
export function GroceryPartner(props: PartnerModuleProps) {
  return (
    <Toasts>
      <Seller {...props} />
    </Toasts>
  )
}

/** Finds the seller's store and shows what fits where it stands: the form, the wait for approval, or the shop. */
function Seller({ user, onLogout, onServices, prefill }: PartnerModuleProps) {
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
      <Link label="My services" onPress={onServices} />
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
  if (!store) return <StoreForm onDone={saved} ownerName={user.name} phone={user.phone} prefill={prefill}>{account}</StoreForm>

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
      key={store.id}
      onChoose={setStoreId}
      onClose={close}
      onLogout={onLogout}
      onSaved={saved}
      onServices={onServices}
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

function Shop({ store, stores, sheet, user, start, reload, onChoose, onSheet, onClose, onSaved, onLogout, onServices }: {
  store: OwnedStoreDto
  stores: OwnedStoreDto[]
  sheet: Sheet | undefined
  user: { phone: string; name: string }
  start: Tab
  reload: () => Promise<void>
  onChoose: (id: string) => void
  onSheet: (sheet: Sheet) => void
  onClose: () => void
  onSaved: (id: string) => Promise<void>
  onLogout: () => void
  onServices: () => void
}) {
  const [tab, setTab] = useState<Tab>(start)
  const [isLeaving, setLeaving] = useState(false)
  const [stage, setStage] = useState<Stage>('new')
  const [stock, setStock] = useState<StockFilter>('all')
  /** New orders whose alert was stopped or opened. */
  const [quiet, setQuiet] = useState<readonly string[]>([])
  const [alertError, setAlertError] = useState('')
  const withPast = tab === 'orders' && stage === 'past'
  // Loaded here, whichever page is open, so that a new order always rings.
  const { orders, patches, error, isLoading, isLoadingPast, move, resend } = useOrders(store.id, withPast)
  const { top } = useSafeAreaInsets()
  const waiting = orders.filter(({ status }) => status === 'created')
  const ringing = waiting.filter(({ id }) => !quiet.includes(id))
  // Rings and vibrates until the order is answered, opened or the alert is stopped.
  useRing(ringing.length > 0, RING)

  const open = (id: string, refuse = false) => {
    setQuiet((now) => [...now, id])
    onSheet({ id, name: 'order', refuse })
  }
  /** The page that is open over the tabs. */
  const over = (open: Sheet) => {
    if (open.name === 'order') {
      return <OrderPage id={open.id} key={open.id} onBack={onClose} onMove={move} onResend={resend} patch={patches[open.id]} refuse={open.refuse} storeId={store.id} />
    }
    if (open.name === 'product') return <ProductForm onBack={onClose} product={open.product} storeId={store.id} />
    if (open.name === 'store') return <StoreForm onBack={onClose} onDone={onSaved} ownerName={user.name} phone={user.phone} store={open.store} />
    if (open.name === 'reviews') return <ReviewsPage onBack={onClose} onStoreChanged={reload} store={store} />
    if (open.name === 'insights') return <InsightsPage onBack={onClose} store={store} />
    if (open.name === 'earnings') return <EarningsPage onBack={onClose} store={store} />
    if (open.name === 'support') return <SupportPages onBack={onClose} store={store} />
    if (open.name === 'storefront') return <StorefrontScreen onBack={onClose} store={store} />
    if (open.name === 'bulk') return <BulkUploadScreen onBack={onClose} store={store} />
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

  // The alert is over every page, so the ringing can be stopped from wherever the seller is.
  if (sheet) {
    return (
      <View style={styles.fill}>
        {over(sheet)}
        {alert && <View style={[styles.floating, { top: top + 8 }]}>{alert}</View>}
      </View>
    )
  }
  return (
    <Page
      bar={<Tabs badges={{ orders: waiting.length }} onChange={setTab} tabs={tabs} value={tab} />}
      key={tab}
      overlay={
        isLeaving ? (
          <BottomSheet onClose={() => setLeaving(false)} title="Log out of this phone?">
            <Text tone="muted">New orders will not show on this phone until you log in again.</Text>
            <Button icon={LogOut} label="Log out" onPress={onLogout} tone="danger" />
            <Link label="Stay logged in" onPress={() => setLeaving(false)} />
          </BottomSheet>
        ) : undefined
      }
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
          onReport={() => onSheet({ name: 'insights' })}
          onStoreChanged={reload}
          orders={orders}
          store={store}
        />
      ) : tab === 'orders' ? (
        <Orders error={error} isLoading={stage === 'past' ? isLoadingPast : isLoading} onMove={move} onOpen={open} onResend={resend} orders={orders} stage={stage} />
      ) : tab === 'products' ? (
        <Products onOpen={(product) => onSheet({ name: 'product', product })} onStock={setStock} stock={stock} storeId={store.id} />
      ) : tab === 'more' ? (
        <More onServices={onServices} onLogout={() => setLeaving(true)} onOpen={(name) => onSheet({ name })} store={store} user={user} />
      ) : (
        <StorePage onAdd={() => onSheet({ name: 'store' })} onChoose={onChoose} onEdit={() => onSheet({ name: 'store', store })} store={store} stores={stores} />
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
  floating: { left: 12, position: 'absolute', right: 12, zIndex: 30, ...shadow },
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
