import { useCallback, useState } from 'react'
import { Boxes, Building2, ClipboardList, FileText, House, IndianRupee, LayoutGrid, LogOut, Menu, Package, PackageCheck, Percent, Star, TriangleAlert, Wallet } from 'lucide-react-native'
import { b2bCategorySchema, b2bOwnProductSchema, b2bSupplierMeSchema, b2bSupplierOrderSchema, b2bSupplierRfqSchema } from '@shared/contracts/b2b'
import type { B2bOwnProduct, B2bSupplierMe } from '@shared/contracts/b2b'
import { z } from 'zod'
import { api } from '../../api'
import { Kpi, Kpis } from '../../dashboard'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Card, Empty, Failed, Heading, Loading, MenuRow, Page, SearchBox, Segment, Strong, Tabs, Text, Toasts } from '../../ui'
import { useLoad } from '../../useLoad'
import { groupOf, rupees } from './model'
import { Earnings, ProfilePage } from './More'
import { OrderPage } from './Orders'
import { OrderCard, path } from './parts'
import { ProductCard, ProductPage } from './Products'
import { RfqCard, RfqPage, waitsForMe } from './Rfqs'

const fetchMe = () => api(`${path}/me`, b2bSupplierMeSchema)
const fetchOrders = () => api(`${path}/orders`, z.array(b2bSupplierOrderSchema))
const fetchRfqs = () => api(`${path}/rfqs`, z.array(b2bSupplierRfqSchema))
const fetchProducts = () => api(`${path}/products`, z.array(b2bOwnProductSchema))
const fetchCategories = () => api(`${path}/categories`, z.array(b2bCategorySchema))

const tabs = [['home', 'Home', House], ['orders', 'Orders', ClipboardList], ['rfqs', 'RFQs', FileText], ['products', 'Products', Boxes], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
type Over = { name: 'order' | 'rfq'; id: string } | { name: 'product'; product?: B2bOwnProduct } | { name: 'profile' | 'earnings' }

/** B2B Procurement (M10) for a supplier: products, requests for quotation, purchase orders and the money. */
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
  const [view, setView] = useState<'todo' | 'running' | 'past'>('todo')
  const [rfqView, setRfqView] = useState<'open' | 'past'>('open')
  const [words, setWords] = useState('')
  const orders = useLoad(fetchOrders, 20_000, 'b2b-orders')
  const rfqs = useLoad(fetchRfqs, 30_000, 'b2b-rfqs')
  const products = useLoad(fetchProducts, 0, 'b2b-products')
  const categories = useLoad(fetchCategories, 0, 'b2b-categories')
  const close = useCallback(() => setOver(undefined), [])
  const refresh = async () => void (await Promise.all([reloadMe(), orders.reload(), rfqs.reload(), products.reload()]))
  const changed = () => void refresh()

  if (over?.name === 'order') return <OrderPage id={over.id} onBack={close} onChanged={changed} />
  if (over?.name === 'rfq') return <RfqPage id={over.id} onBack={close} onChanged={changed} onOrder={(id) => setOver({ id, name: 'order' })} />
  if (over?.name === 'product') return <ProductPage categories={categories.data ?? []} onBack={close} onSaved={changed} product={over.product} />
  if (over?.name === 'profile') return <ProfilePage me={me} onBack={close} onSaved={onMe} prefill={prefill} />

  const allOrders = orders.data ?? []
  const todo = allOrders.filter(({ status }) => groupOf(status) === 'todo')
  const running = allOrders.filter(({ status }) => groupOf(status) === 'running')
  const asked = (rfqs.data ?? []).filter(waitsForMe)
  const isReady = me.address !== null && me.gstin !== ''
  const bar = (
    <Tabs
      badges={{ orders: todo.length, rfqs: asked.length }}
      onChange={(next) => { setOver(undefined); setTab(next) }}
      tabs={tabs}
      value={over?.name === 'earnings' ? 'more' : tab}
    />
  )
  const wait = ({ data, error, reload }: { data?: unknown; error?: string | undefined; reload: () => Promise<void> }) =>
    data ? null : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />

  if (over?.name === 'earnings') return <Earnings tabs={bar} />

  if (tab === 'orders') {
    const shown = allOrders.filter(({ status }) => groupOf(status) === view)
    return (
      <Page flush onRefresh={orders.reload} tabs={bar} tail={<Segment onChange={setView} options={[['todo', 'To do', todo.length], ['running', 'Running', running.length], ['past', 'Finished']]} value={view} />} title="Purchase orders">
        {wait(orders)}
        {orders.data && !shown.length && <Empty icon={ClipboardList}>No orders here.</Empty>}
        {shown.map((order) => <OrderCard key={order.id} onPress={() => setOver({ id: order.id, name: 'order' })} order={order} />)}
      </Page>
    )
  }
  if (tab === 'rfqs') {
    const isOpen = (status: string, quoteStatus?: string) => status === 'open' && quoteStatus !== 'rejected'
    const shown = (rfqs.data ?? []).filter((rfq) => isOpen(rfq.status, rfq.quote?.status) === (rfqView === 'open'))
    return (
      <Page flush onRefresh={rfqs.reload} tabs={bar} tail={<Segment onChange={setRfqView} options={[['open', 'Open', asked.length], ['past', 'Finished']]} value={rfqView} />} title="Requests for quotation">
        {wait(rfqs)}
        {rfqs.data && !shown.length && <Empty icon={FileText}>{rfqView === 'open' ? 'Buyers who want your price show here.' : 'Nothing here yet.'}</Empty>}
        {shown.map((rfq) => <RfqCard key={rfq.id} onPress={() => setOver({ id: rfq.id, name: 'rfq' })} rfq={rfq} />)}
      </Page>
    )
  }
  if (tab === 'products') {
    const shown = (products.data ?? []).filter(({ name, brand }) => `${name} ${brand}`.toLowerCase().includes(words.trim().toLowerCase()))
    return (
      <Page flush onRefresh={products.reload} tabs={bar} tail={<SearchBox label="Search my products" onChange={setWords} value={words} />} title="Products">
        <Button icon={Package} label="Add product" onPress={() => setOver(isReady ? { name: 'product' } : { name: 'profile' })} />
        {wait(products)}
        {products.data && !shown.length && <Empty icon={Boxes}>{words ? 'Nothing found.' : 'Add what you sell. Buyers see it after our check.'}</Empty>}
        {shown.map((product) => (
          <ProductCard
            key={product.id}
            onEdit={() => setOver({ name: 'product', product })}
            onSaved={(next) => products.change((list) => list.map((one) => (one.id === next.id ? next : one)))}
            product={product}
          />
        ))}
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
          <MenuRow icon={Percent} sub={`${me.commissionPercent}% of the goods, without GST and freight`} title="Commission" />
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
          <Text>Buyers find you, and you can add products, when your address and GST number are filled in.</Text>
          <Button label="Complete profile" onPress={() => setOver({ name: 'profile' })} />
        </Box>
      )}
      <Kpis>
        <Kpi format={rupees} icon={IndianRupee} label="Sales" money note="last 30 days" value={me.monthSalesPaise} />
        <Kpi icon={ClipboardList} label="New orders" note="to answer" value={me.counts.newOrders} />
        <Kpi icon={PackageCheck} label="To dispatch" note="paid" value={me.counts.toDispatch} />
        <Kpi icon={FileText} label="New RFQs" note="to answer" value={me.counts.rfqs} />
        <Kpi icon={TriangleAlert} label="Low stock" note={`of ${me.counts.products} products`} value={me.counts.lowStock} />
        <Kpi icon={Star} label="Ratings" note={me.ratingCount ? `★ ${me.rating}` : 'none yet'} value={me.ratingCount} />
      </Kpis>
      <Heading>To do</Heading>
      {wait(orders)}
      {todo.slice(0, 5).map((order) => <OrderCard key={order.id} onPress={() => setOver({ id: order.id, name: 'order' })} order={order} />)}
      {asked.slice(0, 5).map((rfq) => <RfqCard key={rfq.id} onPress={() => setOver({ id: rfq.id, name: 'rfq' })} rfq={rfq} />)}
      {orders.data && !todo.length && !asked.length && <Empty icon={PackageCheck}>All done. New orders and requests show here.</Empty>}
    </Page>
  )
}
