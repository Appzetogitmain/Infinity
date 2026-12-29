import type { ReactNode } from 'react'
import { useCallback, useState } from 'react'
import { contractSchema, inboundSchema, orderSchema, productSchema, sellerInputSchema, sellerSchema } from '@shared/contracts/warehousing'
import type { SellerDto } from '@shared/contracts/warehousing'
import { ArrowLeftRight, Boxes, Building2, ClipboardCheck, ClipboardList, FileText, Gift, Grid2x2, House, IndianRupee, LogOut, MapPin, Menu, PackageOpen, PauseCircle, Plus, Receipt, Route, Snowflake, Store, TrendingDown, TriangleAlert, Truck, Undo2, Warehouse } from 'lucide-react-native'
import { sellerReturnsSchema } from '@shared/contracts/warehousing/work'
import { z } from 'zod'
import { api } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Failed, Loading, MenuRow, Page, RoundButton, Tabs, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { ColdPage } from './Cold'
import { Badge, Checklist, Figures, Hero, HeroButton, Jobs, RowCard, Section } from './look'
import { rupees, unitsOf } from './model'
import { Fields, sellerPath, StatusTag, useAct, useBack, useForm } from './parts'
import { ArrivalDetail, PlanPage, ProductPage, Products, SellerArrivals, SellerStockPage } from './SellerGoods'
import { ContractPage, Contracts, InvoicePage, Invoices, SpacesPage } from './SellerSpace'
import { NewOrderPage, OrderPage, SellerOrders } from './SellerOrders'
import { NewJobPage, PeoplePage, ReleasePage, SellerCounts, SellerJobs, SellerLoad, SellerLoads, SellerReturns, TransferPage } from './SellerWork'

/** The side of a seller: their products, orders and arrivals, and the space they rent. */

const tabs = [['home', 'Home', House], ['orders', 'Orders', ClipboardList], ['products', 'Products', Boxes], ['arrivals', 'Send', Truck], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
export type Open = { name: 'order' | 'arrival' | 'contract' | 'invoice' | 'product' | 'load'; id: string } | { name: 'newOrder' | 'newProduct' | 'plan' | 'spaces' | 'contracts' | 'invoices' | 'stock' | 'returns' | 'counts' | 'loads' | 'transfer' | 'release' | 'people' | 'jobs' | 'newJob' | 'cold' }

const sellerFields = [['businessName', 'Business name'], ['contactName', 'Your name'], ['phone', 'Phone'], ['email', 'Email (optional)'], ['gstin', 'GST number (optional)'], ['addressLine', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']] as const

export function SellerForm({ seller, props: { user, prefill }, onBack, onDone }: { seller: SellerDto | null; props: PartnerModuleProps; onBack: () => void; onDone: () => Promise<unknown> }) {
  useBack(onBack)
  const { act, busy } = useAct()
  const form = useForm(sellerInputSchema, seller ?? {
    addressLine: prefill?.addressLine ?? '', businessName: prefill?.businessName ?? '', city: prefill?.city ?? '', contactName: prefill?.ownerName ?? user.name, email: '', gstin: '', phone: user.phone, pincode: prefill?.pincode ?? '', state: prefill?.state ?? '',
  })
  const save = () => {
    const body = form.check()
    if (body) void act(async () => { await api('/warehousing/partner/seller', sellerSchema, { body, method: 'PUT' }); await onDone() })
  }
  return (
    <Page onBack={onBack} title={seller ? 'Your business' : 'Start as a seller'}>
      {!seller && <Text tone="muted">Warehouses see this when you ask them for space.</Text>}
      <Box><Fields fields={sellerFields} form={form} /></Box>
      <Button busy={busy} label="Save" onPress={save} />
    </Page>
  )
}

export function SellerApp({ seller, props, places, invites, onEdit, onAddWarehouse }: { seller: SellerDto; props: PartnerModuleProps; places: ReactNode; invites: ReactNode; onEdit: () => void; onAddWarehouse: () => void }) {
  const [tab, setTab] = useState<Tab>('home')
  /** The pages over the tabs. The last one is on screen. */
  const [stack, setStack] = useState<readonly Open[]>([])
  const open = useCallback((page: Open) => setStack((now) => [...now, page]), [])
  const back = useCallback(() => setStack((now) => now.slice(0, -1)), [])
  /** After something was made, its own page takes the place of the form. */
  const replace = useCallback((page: Open) => setStack((now) => [...now.slice(0, -1), page]), [])
  const goHome = useCallback(() => setTab('home'), [])
  const over = stack.at(-1)
  useBack(over ? undefined : tab === 'home' ? props.onServices : goHome)

  switch (over?.name) {
    case 'order': return <OrderPage id={over.id} key={over.id} onBack={back} />
    case 'arrival': return <ArrivalDetail id={over.id} onBack={back} />
    case 'contract': return <ContractPage id={over.id} key={over.id} onBack={back} onOpen={open} />
    case 'invoice': return <InvoicePage id={over.id} onBack={back} onOpen={open} />
    case 'product': return <ProductPage id={over.id} onBack={back} />
    case 'newProduct': return <ProductPage onBack={back} />
    case 'newOrder': return <NewOrderPage onBack={back} onDone={(id) => replace({ id, name: 'order' })} />
    case 'plan': return <PlanPage onBack={back} onDone={(id) => replace({ id, name: 'arrival' })} />
    case 'spaces': return <SpacesPage onAsked={(id) => replace({ id, name: 'contract' })} onBack={back} />
    case 'contracts': return <Contracts onBack={back} onOpen={open} />
    case 'invoices': return <Invoices onBack={back} onOpen={open} />
    case 'stock': return <SellerStockPage onBack={back} />
    case 'returns': return <SellerReturns onBack={back} />
    case 'counts': return <SellerCounts onBack={back} />
    case 'loads': return <SellerLoads onBack={back} onOpen={open} />
    case 'load': return <SellerLoad id={over.id} onBack={back} />
    case 'transfer': return <TransferPage onBack={back} onDone={back} />
    case 'release': return <ReleasePage onBack={back} onDone={back} onOpen={open} />
    case 'people': return <PeoplePage onBack={back} />
    case 'jobs': return <SellerJobs onBack={back} onOpen={open} />
    case 'newJob': return <NewJobPage onBack={back} onDone={back} />
    case 'cold': return <ColdPage onBack={back} />
  }
  const add: Partial<Record<Tab, Open & { label: string }>> = { arrivals: { label: 'Send goods', name: 'plan' }, orders: { label: 'New order', name: 'newOrder' }, products: { label: 'Add a product', name: 'newProduct' } }
  const adds = add[tab]
  return (
    <Page
      action={adds ? <RoundButton icon={Plus} label={adds.label} onPress={() => open(adds)} /> : undefined} key={tab} lead={tab === 'home' ? <Badge icon={Store} size={38} /> : undefined}
      tabs={<Tabs onChange={setTab} tabs={tabs} value={tab} />} title={tab === 'home' ? seller.businessName : tab === 'arrivals' ? 'Send goods' : tabs.find(([id]) => id === tab)![1]}
    >
      {tab === 'home' && <Home invites={invites} name={props.user.name || seller.contactName} onOpen={open} onTab={setTab} />}
      {tab === 'orders' && <SellerOrders onOpen={open} />}
      {tab === 'products' && <Products onOpen={open} />}
      {tab === 'arrivals' && <SellerArrivals onOpen={open} />}
      {tab === 'more' && (
        <>
          {places}
          <MenuRow icon={MapPin} onPress={() => open({ name: 'spaces' })} sub="Warehouses near your customers" title="Find space" />
          <MenuRow icon={FileText} onPress={() => open({ name: 'contracts' })} sub="Rates, terms and notice" title="Contracts" />
          <MenuRow icon={Receipt} onPress={() => open({ name: 'invoices' })} sub="What you pay each month" title="Invoices" />
          <MenuRow icon={Grid2x2} onPress={() => open({ name: 'stock' })} sub="Every batch, bin and movement" title="Stock in the bins" />
          <MenuRow icon={Undo2} onPress={() => open({ name: 'returns' })} sub="Photos, grades and your decision" title="Returns" />
          <MenuRow icon={Route} onPress={() => open({ name: 'loads' })} sub="To another warehouse, or to a person" title="Move and collect" />
          <MenuRow icon={Gift} onPress={() => open({ name: 'jobs' })} sub="Gift sets, bundles and labels" title="Packing jobs" />
          <MenuRow icon={ClipboardCheck} onPress={() => open({ name: 'counts' })} sub="What the warehouse counted" title="Stock counts" />
          <MenuRow icon={Snowflake} onPress={() => open({ name: 'cold' })} sub="Temperatures and alarms" title="Cold rooms" />
          <MenuRow icon={Building2} onPress={onEdit} title="Your business" />
          <MenuRow icon={Warehouse} onPress={onAddWarehouse} sub="Rent out your own building" title="Run a warehouse" />
          <MenuRow icon={ArrowLeftRight} onPress={props.onServices} title="My services" />
          <MenuRow danger icon={LogOut} onPress={props.onLogout} sub={`+91 ${props.user.phone}`} title="Log out" />
        </>
      )}
    </Page>
  )
}

const fetchHome = async () => {
  const [contracts, products, orders, arrivals, returns] = await Promise.all([api(`${sellerPath}/contracts`, z.array(contractSchema)), api(`${sellerPath}/products`, z.array(productSchema)), api(`${sellerPath}/orders`, z.array(orderSchema)), api(`${sellerPath}/inbounds`, z.array(inboundSchema)), api(`${sellerPath}/returns`, sellerReturnsSchema)])
  return { arrivals, contracts, orders, products, returns: returns.items.filter(({ decision, doneAt }) => !decision && !doneAt).length }
}
const onTheWay = ['received', 'allocated', 'picking', 'packed']
function Home({ name, invites, onOpen, onTab }: { name: string; invites: ReactNode; onOpen: (page: Open) => void; onTab: (tab: Tab) => void }) {
  const { data, error, reload } = useLoad(fetchHome, 30_000, 'warehousing-seller-home')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const { contracts, products, orders, arrivals, returns } = data
  const running = contracts.filter(({ status }) => status === 'active' || status === 'suspended' || status === 'notice_given')
  const toPay = contracts.filter(({ duePaise }) => duePaise > 0)
  const due = toPay.reduce((sum, { duePaise }) => sum + duePaise, 0)
  const held = orders.filter(({ status, heldFor }) => status === 'on_hold' && heldFor === 'seller').length
  const asks = arrivals.filter(({ status }) => status === 'difference_found').length
  const low = products.filter(({ isLow }) => isLow).length
  const working = orders.filter(({ status }) => onTheWay.includes(status)).length
  const isNew = !running.length || !products.length || !arrivals.length || !orders.length
  return (
    <>
      <Hero hello={name ? `Hello, ${name.split(' ')[0]!}` : 'Hello'} sub={working ? 'The warehouse picks and packs them.' : 'New orders go to the warehouse at once.'} title={working ? `${working} ${working === 1 ? 'order is' : 'orders are'} being prepared` : 'Your goods, ready to ship'}>
        <HeroButton label={running.length ? 'New order' : 'Find space'} onPress={() => onOpen({ name: running.length ? 'newOrder' : 'spaces' })} />
      </Hero>
      {invites}
      {due > 0 && <RowCard icon={IndianRupee} ink="amber" onPress={() => onOpen(toPay.length === 1 ? { id: toPay[0]!.id, name: 'contract' } : { name: 'contracts' })} sub={toPay.map(({ warehouse }) => warehouse.name).join(', ')} title={`${rupees(due)} to pay`} />}
      <Figures figures={[['on hand', products.reduce((sum, { onHand }) => sum + onHand, 0).toLocaleString('en-IN')], ['reserved', products.reduce((sum, { reserved }) => sum + reserved, 0).toLocaleString('en-IN')], ['available', products.reduce((sum, { available }) => sum + available, 0).toLocaleString('en-IN')]]} />
      {isNew ? (
        <>
          <Section note="Four steps to your first delivery." title="Get started" />
          <Checklist
            steps={[
              { isDone: running.length > 0, onPress: () => onOpen({ name: contracts.length ? 'contracts' : 'spaces' }), sub: 'Ask a warehouse for a quote', title: 'Find space' },
              { isDone: products.length > 0, onPress: () => onOpen({ name: 'newProduct' }), sub: 'With your own codes and barcodes', title: 'Add your products' },
              { isDone: arrivals.length > 0, onPress: () => onOpen({ name: 'plan' }), sub: 'Tell the warehouse what arrives, and when', title: 'Send goods' },
              { isDone: orders.length > 0, onPress: () => onOpen({ name: 'newOrder' }), sub: 'The warehouse picks, packs and ships it', title: 'Send your first order' },
            ]}
          />
        </>
      ) : null}
      <Section title="Needs you" />
      <Jobs
        jobs={[
          { count: held, icon: PauseCircle, ink: 'red', key: 'held', label: 'Orders on hold', onPress: () => onTab('orders') },
          { count: asks, icon: TriangleAlert, ink: 'amber', key: 'asks', label: 'Counts to answer', onPress: () => onTab('arrivals') },
          { count: low, icon: TrendingDown, ink: 'amber', key: 'low', label: 'Products running low', onPress: () => onTab('products') },
          { count: returns, icon: Undo2, ink: 'amber', key: 'returns', label: 'Returns to decide', onPress: () => onOpen({ name: 'returns' }) },
          { count: orders.filter(({ status }) => status === 'dispatched').length, icon: Truck, ink: 'green', key: 'sent', label: 'Parcels on the way', onPress: () => onTab('orders') },
          { count: arrivals.filter(({ status }) => ['planned', 'arrived', 'checking', 'put_away'].includes(status)).length, icon: PackageOpen, ink: 'blue', key: 'arrivals', label: 'Goods on the way in', onPress: () => onTab('arrivals') },
        ]}
      />
      {running.length > 0 && <Section action="All" onAction={() => onOpen({ name: 'contracts' })} title="Your space" />}
      {running.slice(0, 3).map((one) => <RowCard icon={Warehouse} key={one.id} onPress={() => onOpen({ id: one.id, name: 'contract' })} right={<StatusTag value={one.status} />} sub={`${unitsOf(one.kind, one.units)} · ${one.zoneName}, ${one.warehouse.city}`} title={one.warehouse.name} />)}
    </>
  )
}
