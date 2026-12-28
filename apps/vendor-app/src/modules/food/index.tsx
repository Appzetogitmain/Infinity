import { useCallback, useMemo, useState } from 'react'
import type { FunctionComponent } from 'react'
import { StyleSheet, View } from 'react-native'
import { ownedRestaurantSchema, ownerMenuSchema } from '@shared/contracts/food'
import type { ItemDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { diningSchema, tableBookingSchema } from '@shared/contracts/food/dining'
import { ApiRequestError } from '@shared/contracts/http'
import { Armchair, House, ShoppingBag, UserRound, UtensilsCrossed, Wallet } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Choices, Failed, Link, Loading, MenuRow, Page, RoundButton, Shown, Strong, Tabs, Text, Toasts, useNow, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { useBack } from './back'
import { Details } from './dining/Details'
import { Locked } from './dining/Locked'
import { tablesIn } from './dining/model'
import type { Section } from './dining/model'
import { Side } from './dining/Side'
import type { SaveDining } from './dining/Side'
import { Tables } from './dining/Tables'
import { Home } from './Home'
import type { Go, SaveShop } from './Home'
import { Insights } from './Insights'
import { ItemForm } from './ItemForm'
import { Menu } from './Menu'
import { mergeOrders } from './model'
import type { OrderTab } from './model'
import { moneyScreens } from './money'
import { moreScreens } from './more'
import { Earnings } from './more/Earnings'
import { MoreMenu } from './MoreMenu'
import type { MoreTarget } from './MoreMenu'
import { offerScreens } from './offers'
import { PublicOffers } from './PublicOffers'
import { OrderAlert } from './OrderAlert'
import { OrderPage, Orders } from './Orders'
import { Register } from './Register'
import { Reviews } from './Reviews'
import { useSaved } from './saved'
import { Settings } from './Settings'
import { loadHistory, useOrders } from './useOrders'

const listSchema = z.array(ownedRestaurantSchema)
const fetchMine = () => api('/food/partner/restaurants', listSchema)
const tabs = [['home', 'Home', House], ['orders', 'Orders', ShoppingBag], ['dining', 'Dining', Armchair], ['menu', 'Menu', UtensilsCrossed], ['earnings', 'Earnings', Wallet]] as const
type Tab = (typeof tabs)[number][0]

/** How often the open app reads what changes slowly: the restaurant, the menu and the past orders. */
const SHOPS_MS = 60_000
const MENU_MS = 60_000
const HISTORY_MS = 5 * 60_000
/** Tables are booked at least half an hour ahead, so they need no reading every few seconds. */
const TABLES_MS = 20_000
const tablesSchema = z.array(tableBookingSchema)

/** A whole page with its own title and back button, shown from the More list. */
type MorePageProps = { shop: OwnedRestaurantDto; onBack: () => void; onChoose: (id: string) => void; onShopsChanged: () => Promise<void> }
type MorePage = { key: string; title: string; subtitle: string; icon: LucideIcon; Component: FunctionComponent<MorePageProps> }
/**
 * PLUG MORE PAGES IN HERE: each one gets a line in the More list, and on the page of a restaurant that waits for approval.
 * A page takes the restaurant and a way back, and can switch to another restaurant.
 *
 * The page for the owner's own coupons ("coupons") is left out: its API is not switched on, because the platform
 * pays for every coupon today, also for one that an owner would make. Take the filter away when that is decided.
 * Until then the list shows `PublicOffers`, which only reads.
 */
const morePages: readonly MorePage[] = [...moreScreens, ...moneyScreens, ...offerScreens.filter(({ key }) => key !== 'coupons')]
/** Earnings has its own tab once the restaurant is approved. */
const listedPages = morePages.filter(({ key }) => key !== 'earnings')

/** A page over the tabs. The tabs stay as they were underneath. */
type Over =
  | { name: 'order'; id: string }
  | { name: 'item'; item?: ItemDto | undefined; categoryId?: string | undefined }
  | { name: 'extra'; key: string }
  | { name: 'dining'; section: Section }
  | { name: MoreTarget; from?: 'insights' }

/** Food & Dining (M02) for restaurant owners. */
export function Food(props: PartnerModuleProps) {
  return (
    <Toasts>
      <Restaurants {...props} />
    </Toasts>
  )
}

/** Finds the partner's restaurant and shows what fits where it stands: the form, the wait for approval, or the app. */
function Restaurants({ user, onLogout, onServices, prefill }: PartnerModuleProps) {
  const { data: shops, error, reload, change } = useLoad(fetchMine, SHOPS_MS, 'food.shops')
  const [shopId, setShopId] = useSaved<string | undefined>('foodShop', undefined)
  /** The registration form, to correct a restaurant. Another one is added on the Outlets page. */
  const [form, setForm] = useState<{ shop: OwnedRestaurantDto }>()
  /** A plugged-in page opened while the restaurant waits for approval. */
  const [extraKey, setExtra] = useState<string>()
  const [isChecking, check] = useBusy()
  const closeForm = useCallback(() => setForm(undefined), [])
  const closeExtra = useCallback(() => setExtra(undefined), [])
  useBack(form ? closeForm : extraKey ? closeExtra : undefined)

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Link label="My services" onPress={onServices} />
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Box>
  )
  if (!shops) {
    return (
      <Page title="Infinity Vendor">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }

  const saved = async (id: string) => {
    await reload()
    setShopId(id)
    closeForm()
  }
  const shop = shops.find(({ id }) => id === shopId) ?? shops[0]
  if (!shop) return <Register onDone={saved} ownerName={user.name} phone={user.phone} prefill={prefill}>{account}</Register>
  if (form) return <Register onBack={closeForm} onDone={saved} ownerName={user.name} phone={user.phone} shop={form.shop} />

  if (shop.status !== 'approved') {
    const Extra = morePages.find(({ key }) => key === extraKey)?.Component
    if (Extra) {
      const choose = (id: string) => {
        setShopId(id)
        closeExtra()
      }
      return <Extra onBack={closeExtra} onChoose={choose} onShopsChanged={reload} shop={shop} />
    }
    const isPending = shop.status === 'pending'
    return (
      <Page onRefresh={reload} title={shop.name}>
        {shops.length > 1 && <Choices label="Restaurant" onPress={setShopId} options={shops.map(({ id, name }) => [id, name] as const)} value={shop.id} />}
        <Box>
          <Strong>{isPending ? 'We are checking your restaurant' : 'Your restaurant was not accepted'}</Strong>
          {!isPending && shop.rejectionReason !== '' && <Text tone="danger">{shop.rejectionReason}</Text>}
          <Text tone="muted">
            {isPending ? 'You get orders as soon as an admin approves it. This page checks by itself every minute.' : 'Correct the details and send them again.'}
          </Text>
        </Box>
        <Button label={isPending ? 'Change the details' : 'Correct the details'} onPress={() => setForm({ shop })} {...(isPending ? { tone: 'soft' as const } : {})} />
        <Button busy={isChecking} label="Check again" onPress={() => void check(reload)} tone="soft" />
        {morePages.length > 0 && (
          <Box>
            {morePages.map((page) => (
              <MenuRow icon={page.icon} key={page.key} onPress={() => setExtra(page.key)} sub={page.subtitle} title={page.title} />
            ))}
          </Box>
        )}
        {account}
      </Page>
    )
  }

  // What the owner changed shows at once. When the server refuses, the screen goes back and the caller gets the reason.
  const save: SaveShop = async (body, shown) => {
    const show = (next: OwnedRestaurantDto) => change((list) => list.map((old) => (old.id === next.id ? next : old)))
    if (shown) show({ ...shop, ...shown })
    try {
      show(await api(`/food/partner/restaurants/${shop.id}`, ownedRestaurantSchema, { body, method: 'PATCH' }))
      return ''
    } catch (e) {
      if (shown) show(shop)
      void reload()
      // The server names the field that is wrong, such as a delivery distance that is too far.
      return (e instanceof ApiRequestError && Object.values(e.fieldErrors ?? {})[0]) || messageOf(e)
    }
  }

  return (
    <Approved
      key={shop.id}
      onChoose={setShopId}
      onLogout={onLogout}
      onReload={reload}
      onSave={save}
      onServices={onServices}
      shop={shop}
      user={user}
    />
  )
}

/**
 * An approved restaurant: five tabs, the More list behind the profile button of every tab but Home, the pages that open over them, and the alert for a new order over all of it.
 * The orders, the past 30 days and the menu are read here, so every tab shows them at once and a new order is never missed.
 */
function Approved({ shop, user, onSave, onChoose, onReload, onLogout, onServices }: {
  shop: OwnedRestaurantDto
  user: PartnerModuleProps['user']
  onSave: SaveShop
  onChoose: (id: string) => void
  onReload: () => Promise<void>
  onLogout: () => void
  onServices: () => void
}) {
  const base = `/food/partner/restaurants/${shop.id}`
  const say = useSay()
  const [tab, setTab] = useState<Tab>('home')
  /** The More list stands in place of the open tab. */
  const [isMore, setMore] = useState(false)
  /** The sidebar with the dining details lies over the Dining tab. */
  const [isSide, setSide] = useState(false)
  const [orderTab, setOrderTab] = useState<OrderTab>('new')
  const [over, setOver] = useState<Over>()
  /** New orders whose alert the owner closed or opened. */
  const [closed, setClosed] = useState<readonly string[]>([])
  const [vibrate, setVibrate] = useSaved('foodVibrate', true)

  const live = useOrders(shop.id, say)
  const loadPast = useCallback(() => loadHistory(shop.id), [shop.id])
  const past = useLoad(loadPast, HISTORY_MS, `food.history.${shop.id}`)
  const loadMenu = useCallback(() => api(`${base}/menu`, ownerMenuSchema), [base])
  const menu = useLoad(loadMenu, MENU_MS, `food.menu.${shop.id}`)

  const loadDining = useCallback(() => api(`${base}/dining`, diningSchema), [base])
  const dining = useLoad(loadDining, MENU_MS, `food.dining.${shop.id}`)
  const loadTables = useCallback(() => api(`${base}/dining/bookings`, tablesSchema), [base])
  const tables = useLoad(loadTables, tab === 'dining' ? 5_000 : TABLES_MS, `food.tables.${shop.id}`)

  const orders = useMemo(() => mergeOrders(live.orders ?? [], past.data?.orders ?? []), [live.orders, past.data])
  const waiting = useMemo(() => (live.orders ?? []).filter((order) => order.status === 'created'), [live.orders])
  const openOrder = over?.name === 'order' ? over.id : undefined
  // The alert shows the order that has waited longest, and not the one that is already open.
  const queue = waiting.filter((order) => !closed.includes(order.id) && order.id !== openOrder).reverse()
  // "Waiting 45s" counts seconds, so the clock ticks every second only while an order waits.
  const now = useNow(waiting.length ? 1000 : 15_000)

  // Reviews opened from Insights go back to Insights.
  const closeOver = useCallback(() => setOver((page) => (page && 'from' in page && page.from ? { name: page.from } : undefined)), [])
  const goHome = useCallback(() => setTab('home'), [])
  const closeMore = useCallback(() => setMore(false), [])
  const closeSide = useCallback(() => setSide(false), [])
  useBack(over ? closeOver : isSide ? closeSide : isMore ? closeMore : tab !== 'home' ? goHome : undefined)

  const refresh = () => Promise.all([live.reload(), past.reload(), menu.reload(), onReload()])
  const openOrderPage = (id: string) => setOver({ id, name: 'order' })
  const hide = (id: string) => setClosed((ids) => [...ids, id])
  const go = (to: Go) => {
    if (to === 'orders') setTab('orders')
    else if (to === 'inventory') setTab('menu')
    else if (to === 'reports' || to === 'analytics') setOver({ name: 'insights' })
    else if (to === 'offers' && morePages.some(({ key }) => key === 'coupons')) setOver({ key: 'coupons', name: 'extra' })
    else setOver({ name: to })
  }
  const openTab = (next: Tab) => {
    setTab(next)
    setMore(false)
  }
  const saveDining: SaveDining = async (body) => {
    try {
      const next = await api(`${base}/dining`, diningSchema, { body, method: 'PATCH' })
      dining.change(() => next)
      return true
    } catch (e) {
      say((e instanceof ApiRequestError && Object.values(e.fieldErrors ?? {})[0]) || messageOf(e))
      return false
    }
  }
  const goOnline = () =>
    void onSave({ isAcceptingOrders: true }, { isAcceptingOrders: true }).then((refused) => {
      if (refused) say(refused)
    })

  const profile = <RoundButton icon={UserRound} label="Profile and more" onPress={() => setMore(true)} />
  const page =
    isMore ? (
      <MoreMenu
        extra={listedPages}
        now={now}
        onBack={closeMore}
        onExtra={(key) => setOver({ key, name: 'extra' })}
        onGo={(to) => setOver({ name: to })}
        onLogout={onLogout}
        onServices={onServices}
        onVibrate={setVibrate}
        shop={shop}
        user={user}
        vibrate={vibrate}
      />
    ) : tab === 'home' ? (
      <Home history={past.data} historyError={past.error} live={live} menu={menu.data} now={now} onGo={go} onOpen={openOrderPage} onRefresh={refresh} onSave={onSave} orders={orders} shop={shop} />
    ) : tab === 'orders' ? (
      <Orders action={profile} isComplete={past.data?.isComplete ?? true} live={live} now={now} onOnline={goOnline} onOpen={openOrderPage} onTab={setOrderTab} orders={orders} shop={shop} tab={orderTab} />
    ) : tab === 'dining' && dining.data?.access !== 'approved' ? (
      <Locked action={profile} dining={dining} shopId={shop.id} />
    ) : tab === 'dining' ? (
      <Tables action={profile} bookings={tables} dining={dining.data} now={now} onSide={() => setSide(true)} shopId={shop.id} />
    ) : tab === 'menu' ? (
      <Menu action={profile} error={menu.error} menu={menu.data} onChange={menu.change} onOpen={(item, categoryId) => setOver({ categoryId, item, name: 'item' })} onReload={menu.reload} shopId={shop.id} />
    ) : (
      <Earnings action={profile} shop={shop} />
    )

  const Extra = over?.name === 'extra' ? morePages.find(({ key }) => key === over.key)?.Component : undefined
  const overPage = !over ? null : over.name === 'order' ? (
    <OrderPage key={over.id} live={live} onBack={closeOver} order={orders.find(({ id }) => id === over.id)} />
  ) : over.name === 'item' ? (
    <ItemForm categoryId={over.categoryId} item={over.item} key={over.item?.id ?? 'new'} menu={menu.data} onBack={closeOver} onSaved={menu.reload} shopId={shop.id} />
  ) : over.name === 'dining' ? (
    dining.data && <Details dining={dining.data} key={over.section} onBack={closeOver} onSave={saveDining} section={over.section} shopId={shop.id} />
  ) : over.name === 'info' ? (
    <Settings now={now} onBack={closeOver} onSave={onSave} shop={shop} />
  ) : over.name === 'insights' ? (
    <Insights error={past.error} history={past.data} now={now} onBack={closeOver} onRefresh={refresh} onReviews={() => setOver({ from: 'insights', name: 'reviews' })} orders={orders} shop={shop} />
  ) : over.name === 'reviews' ? (
    <Reviews onBack={closeOver} shop={shop} />
  ) : over.name === 'offers' ? (
    <PublicOffers onBack={closeOver} shop={shop} />
  ) : Extra ? (
    <Extra onBack={closeOver} onChoose={onChoose} onShopsChanged={onReload} shop={shop} />
  ) : null

  return (
    <View style={styles.fill}>
      {/* The open tab stays alive under a page, so its search and filters are still there on the way back. */}
      <Shown.Provider value={!overPage}>
        <View style={[styles.fill, overPage ? styles.hidden : null]}>
          <View style={styles.fill}>{page}</View>
          <Tabs badges={{ dining: tablesIn('today', tables.data ?? [], now).length, orders: waiting.length }} onChange={openTab} tabs={tabs} value={tab} />
          {isSide && (
            <Side dining={dining.data} error={dining.error} name={shop.name} onClose={closeSide} onOpen={(section) => setOver({ name: 'dining', section })} onRetry={() => void dining.reload()} onSave={saveDining} />
          )}
        </View>
      </Shown.Provider>
      {overPage}
      <OrderAlert
        isBusy={queue[0] ? live.busy.has(queue[0].id) : false}
        onAccept={(order) => void live.move(order, 'confirmed')}
        onClose={(order) => hide(order.id)}
        onView={(order) => {
          hide(order.id)
          openOrderPage(order.id)
        }}
        queue={queue}
        ring={vibrate}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
})
