import { useCallback, useState } from 'react'
import { Boxes, Building2, ClipboardList, FileText, House, IndianRupee, LayoutGrid, LogOut, Menu, PackageCheck, Percent, ShoppingCart, Star, Store, Tag, TriangleAlert, Wallet } from 'lucide-react-native'
import { b2bOwnProductSchema, b2bPurchaseSchema, b2bSupplierMeSchema, b2bSupplierOrderSchema, b2bSupplierRfqSchema, b2bSupplyShopSchema } from '@shared/contracts/b2b'
import type { B2bOwnProduct, B2bStockItem, B2bSupplierMe } from '@shared/contracts/b2b'
import { z } from 'zod'
import { api } from '../../api'
import { Kpi, Kpis } from '../../dashboard'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Card, Empty, Failed, Heading, Loading, MenuRow, Page, SearchBox, Segment, Strong, Tabs, Text, Toasts } from '../../ui'
import { useLoad } from '../../useLoad'
import { CheckoutPage, Deals, ItemCard, ItemPage } from './Buy'
import type { SupplyCart } from './Buy'
import { groupOf, isNew, isPurchaseOver, needsMe, rupees } from './model'
import { Earnings, ProfilePage } from './More'
import { OffersPage } from './Offers'
import { OrderPage } from './Orders'
import { OrderCard, path } from './parts'
import { ProductCard, ProductPage } from './Products'
import { PurchaseCard, PurchasePage } from './Purchases'
import { RfqCard, RfqPage, waitsForMe } from './Rfqs'

const fetchMe = () => api(`${path}/me`, b2bSupplierMeSchema)
const fetchOrders = () => api(`${path}/orders`, z.array(b2bSupplierOrderSchema))
const fetchRfqs = () => api(`${path}/rfqs`, z.array(b2bSupplierRfqSchema))
const fetchProducts = () => api(`${path}/products`, z.array(b2bOwnProductSchema))
const fetchShop = () => api(`${path}/shop`, b2bSupplyShopSchema)
const fetchPurchases = () => api(`${path}/purchases`, z.array(b2bPurchaseSchema))

const tabs = [['home', 'Home', House], ['buy', 'Buy', ShoppingCart], ['sell', 'Sell', Store], ['products', 'Products', Boxes], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
type Over =
  | { name: 'order' | 'rfq' | 'purchase'; id: string }
  | { name: 'product'; product: B2bOwnProduct }
  | { name: 'item'; item: B2bStockItem }
  | { name: 'profile' | 'earnings' | 'offers' | 'checkout' }

/** B2B Procurement (M10) for a supplier: buying from Infinity, selling it to buyers, and the money. */
export function B2bPartner(props: PartnerModuleProps) {
  return (
    <Toasts>
      <Start {...props} />
    </Toasts>
  )
}

function Start(props: PartnerModuleProps) {
  const me = useLoad(fetchMe, 60_000, 'b2b-me')
  if (me.data) return <Supplier {...props} me={me.data} onMe={(next) => me.change(() => next)} reloadMe={me.reload} />
  return (
    <Page title="B2B Supply">
      {me.error ? <Failed error={me.error} onRetry={() => void me.reload()} /> : <Loading />}
      {me.error && <Button label="My services" onPress={props.onServices} tone="soft" />}
    </Page>
  )
}

function Supplier({ me, onMe, reloadMe, onLogout, onServices, prefill, user }: PartnerModuleProps & { me: B2bSupplierMe; onMe: (me: B2bSupplierMe) => void; reloadMe: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('home')
  const [over, setOver] = useState<Over>()
  const [view, setView] = useState<'todo' | 'running' | 'past' | 'rfqs'>('todo')
  const [buyView, setBuyView] = useState<'shop' | 'mine'>('shop')
  const [cart, setCart] = useState<SupplyCart>({})
  const [words, setWords] = useState('')
  const orders = useLoad(fetchOrders, 20_000, 'b2b-orders')
  const rfqs = useLoad(fetchRfqs, 30_000, 'b2b-rfqs')
  const products = useLoad(fetchProducts, 0, 'b2b-products')
  const shop = useLoad(fetchShop, 0, 'b2b-shop')
  const purchases = useLoad(fetchPurchases, 30_000, 'b2b-purchases')
  const close = useCallback(() => setOver(undefined), [])
  const refresh = async () => void (await Promise.all([reloadMe(), orders.reload(), rfqs.reload(), products.reload(), shop.reload(), purchases.reload()]))
  const changed = () => void refresh()

  if (over?.name === 'order') return <OrderPage id={over.id} onBack={close} onChanged={changed} />
  if (over?.name === 'rfq') return <RfqPage id={over.id} onBack={close} onChanged={changed} onOrder={(id) => setOver({ id, name: 'order' })} products={products.data ?? []} />
  if (over?.name === 'product') return <ProductPage onBack={close} onSaved={changed} product={over.product} />
  if (over?.name === 'offers') return <OffersPage onBack={close} />
  if (over?.name === 'purchase') return <PurchasePage balancePaise={me.balancePaise} id={over.id} onBack={close} onChanged={changed} />
  if (over?.name === 'item') {
    const { item } = over
    const put = (quantity: number) => setCart((now) => Object.fromEntries(Object.entries({ ...now, [item.id]: quantity }).filter(([, one]) => one > 0)))
    return <ItemPage inCart={cart[item.id]} item={item} onBack={close} onCart={put} />
  }
  if (over?.name === 'checkout' && me.address) {
    const placed = (id: string) => {
      setCart({})
      setTab('buy')
      setBuyView('mine')
      setOver({ id, name: 'purchase' })
      changed()
    }
    return <CheckoutPage address={me.address} cart={cart} onBack={close} onPlaced={placed} />
  }
  if (over?.name === 'profile') return <ProfilePage me={me} onBack={close} onSaved={onMe} prefill={prefill} />

  const allOrders = orders.data ?? []
  const todo = allOrders.filter(({ status }) => groupOf(status) === 'todo')
  const running = allOrders.filter(({ status }) => groupOf(status) === 'running')
  const asked = (rfqs.data ?? []).filter(waitsForMe)
  const waiting = (purchases.data ?? []).filter(needsMe)
  const unpriced = (products.data ?? []).filter(isNew)
  const isReady = me.address !== null && me.gstin !== ''
  const bar = (
    <Tabs
      badges={{ buy: waiting.length, products: unpriced.length, sell: todo.length + asked.length }}
      onChange={(next) => { setOver(undefined); setWords(''); setTab(next) }}
      tabs={tabs}
      value={over?.name === 'earnings' ? 'more' : tab}
    />
  )
  const wait = ({ data, error, reload }: { data?: unknown; error?: string | undefined; reload: () => Promise<void> }) =>
    data ? null : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />

  if (over?.name === 'earnings') return <Earnings tabs={bar} />

  if (tab === 'buy') {
    const inCart = Object.keys(cart).length
    const wanted = words.trim().toLowerCase()
    const items = (shop.data?.items ?? []).filter(({ name, brand, categoryName }) => `${name} ${brand} ${categoryName}`.toLowerCase().includes(wanted))
    const mine = purchases.data ?? []
    const views = <Segment onChange={setBuyView} options={[['shop', 'Shop'], ['mine', 'My purchases', waiting.length]]} value={buyView} />
    if (buyView === 'mine') {
      const running = mine.filter(({ status }) => !isPurchaseOver(status))
      const over = mine.filter(({ status }) => isPurchaseOver(status))
      return (
        <Page flush onRefresh={purchases.reload} tabs={bar} tail={views} title="Buy from Infinity">
          {wait(purchases)}
          {purchases.data && !mine.length && <Empty icon={ShoppingCart}>What you buy from Infinity shows here.</Empty>}
          {running.map((one) => <PurchaseCard key={one.id} onPress={() => setOver({ id: one.id, name: 'purchase' })} purchase={one} />)}
          {over.length > 0 && <Heading>Finished</Heading>}
          {over.map((one) => <PurchaseCard key={one.id} onPress={() => setOver({ id: one.id, name: 'purchase' })} purchase={one} />)}
        </Page>
      )
    }
    return (
      <Page
        flush
        onRefresh={shop.reload}
        tabs={bar}
        tail={views}
        title="Buy from Infinity"
        {...(inCart ? { bar: <Button icon={ShoppingCart} label={`Continue with ${inCart} ${inCart === 1 ? 'product' : 'products'}`} onPress={() => setOver({ name: isReady ? 'checkout' : 'profile' })} /> } : {})}
      >
        <SearchBox label="Search products" onChange={setWords} value={words} />
        {wait(shop)}
        {shop.data && <Deals deals={shop.data.deals} />}
        {shop.data && !items.length && <Empty icon={Boxes}>{words ? 'Nothing found.' : 'Infinity has no products for you yet.'}</Empty>}
        {items.map((item) => <ItemCard inCart={cart[item.id]} item={item} key={item.id} onPress={() => setOver({ item, name: 'item' })} />)}
      </Page>
    )
  }
  if (tab === 'sell') {
    const shown = allOrders.filter(({ status }) => groupOf(status) === view)
    const all = rfqs.data ?? []
    return (
      <Page flush onRefresh={refresh} tabs={bar} tail={<Segment onChange={setView} options={[['todo', 'To do', todo.length], ['running', 'Running', running.length], ['past', 'Finished'], ['rfqs', 'RFQs', asked.length]]} value={view} />} title="Sell to buyers">
        {view === 'rfqs' ? (
          <>
            {wait(rfqs)}
            {rfqs.data && !all.length && <Empty icon={FileText}>Buyers who want your price show here.</Empty>}
            {[...asked, ...all.filter((rfq) => !asked.includes(rfq))].map((rfq) => <RfqCard key={rfq.id} onPress={() => setOver({ id: rfq.id, name: 'rfq' })} rfq={rfq} />)}
          </>
        ) : (
          <>
            {wait(orders)}
            {orders.data && !shown.length && <Empty icon={ClipboardList}>No orders here.</Empty>}
            {shown.map((order) => <OrderCard key={order.id} onPress={() => setOver({ id: order.id, name: 'order' })} order={order} />)}
          </>
        )}
      </Page>
    )
  }
  if (tab === 'products') {
    const shown = (products.data ?? []).filter(({ name, brand }) => `${name} ${brand}`.toLowerCase().includes(words.trim().toLowerCase()))
    return (
      <Page flush onRefresh={products.reload} tabs={bar} tail={<SearchBox label="Search my products" onChange={setWords} value={words} />} title="My stock">
        <Button icon={Percent} label="Offers for buyers" onPress={() => setOver({ name: 'offers' })} tone="soft" />
        {wait(products)}
        {products.data && !shown.length && <Empty icon={Boxes}>{words ? 'Nothing found.' : 'Buy from Infinity first. What you receive shows here, and you set your price.'}</Empty>}
        {shown.map((product) => <ProductCard key={product.id} onEdit={() => setOver({ name: 'product', product })} product={product} />)}
      </Page>
    )
  }
  if (tab === 'more') {
    return (
      <Page flush tabs={bar} title="More">
        <Box>
          <Strong>{me.name}</Strong>
          <Text tone="muted">{`+91 ${user.phone.slice(-10)}`}</Text>
          <Text tone="muted">{me.ratingCount ? `★ ${me.rating} from ${me.ratingCount} ratings` : 'No ratings yet'}</Text>
        </Box>
        <Card title="My business">
          <MenuRow icon={Building2} onPress={() => setOver({ name: 'profile' })} sub={isReady ? me.gstin : 'Not complete yet'} title="Company profile" />
          <MenuRow icon={Wallet} onPress={() => setOver({ name: 'earnings' })} sub={rupees(me.balancePaise)} title="Earnings and withdrawals" />
          <MenuRow icon={Percent} onPress={() => setOver({ name: 'offers' })} sub="Discounts you give to buyers" title="Offers for buyers" />
          <MenuRow icon={LayoutGrid} onPress={onServices} title="My services" />
          <MenuRow danger icon={LogOut} onPress={onLogout} title="Log out" />
        </Card>
      </Page>
    )
  }

  return (
    <Page flush onRefresh={refresh} tabs={bar} title={me.name}>
      {!me.isActive && <Box alert><Strong>Your account is switched off</Strong><Text>Buyers do not see your products. Please contact support.</Text></Box>}
      {!isReady && (
        <Box alert>
          <Strong>Complete your company profile</Strong>
          <Text>You can buy from Infinity, and buyers find you, when your address and GST number are filled in.</Text>
          <Button label="Complete profile" onPress={() => setOver({ name: 'profile' })} />
        </Box>
      )}
      <Kpis>
        <Kpi format={rupees} icon={IndianRupee} label="Sales" money note="last 30 days" value={me.monthSalesPaise} />
        <Kpi icon={ClipboardList} label="New orders" note="to answer" value={me.counts.newOrders} />
        <Kpi icon={PackageCheck} label="To ship" note="paid" value={me.counts.toDispatch} />
        <Kpi icon={FileText} label="New RFQs" note="to answer" value={me.counts.rfqs} />
        <Kpi icon={ShoppingCart} label="My purchases" note="to pay or confirm" value={me.counts.purchases} />
        <Kpi icon={Tag} label="Set a price" note="new goods" value={me.counts.toPrice} />
        <Kpi icon={TriangleAlert} label="Low stock" note={`of ${me.counts.products} products`} value={me.counts.lowStock} />
        <Kpi icon={Star} label="Ratings" note={me.ratingCount ? `★ ${me.rating}` : 'none yet'} value={me.ratingCount} />
      </Kpis>
      <Heading>To do</Heading>
      {wait(orders)}
      {waiting.slice(0, 5).map((one) => <PurchaseCard key={one.id} onPress={() => setOver({ id: one.id, name: 'purchase' })} purchase={one} />)}
      {unpriced.slice(0, 5).map((product) => <ProductCard key={product.id} onEdit={() => setOver({ name: 'product', product })} product={product} />)}
      {todo.slice(0, 5).map((order) => <OrderCard key={order.id} onPress={() => setOver({ id: order.id, name: 'order' })} order={order} />)}
      {asked.slice(0, 5).map((rfq) => <RfqCard key={rfq.id} onPress={() => setOver({ id: rfq.id, name: 'rfq' })} rfq={rfq} />)}
      {orders.data && !todo.length && !asked.length && !waiting.length && !unpriced.length && <Empty icon={PackageCheck}>All done. New orders and requests show here.</Empty>}
    </Page>
  )
}
