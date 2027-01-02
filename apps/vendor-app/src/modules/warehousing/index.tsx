import type { ReactNode } from 'react'
import { useCallback, useState } from 'react'
import { boardSchema, can, meSchema, roleNames, warehouseInputSchema, warehouseSchema } from '@shared/contracts/warehousing'
import type { BoardDto, MeDto, Permission, WarehouseDto } from '@shared/contracts/warehousing'
import { ArrowLeftRight, ArrowRight, Boxes, ClipboardCheck, ClipboardList, Clock, FileText, Gift, House, LayoutGrid, LogOut, Mail, Menu, PackageCheck, PackageOpen, PackagePlus, PackageSearch, PauseCircle, Pencil, Plus, Route, ScanBarcode, Snowflake, Store, TriangleAlert, Truck, Undo2, Warehouse, WifiOff } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Choices, Failed, Loading, MenuRow, Page, RoundButton, Tabs, Text, Toasts, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { ArrivalPage, Arrivals } from './Arrivals'
import { ColdPage } from './Cold'
import { CountPage, CountsPage } from './Counts'
import { Dispatch, LoadPage } from './Dispatch'
import { LoadDetail, LoadsPage } from './Loads'
import { Badge, Hero, HeroButton, Jobs, Result, RowCard, Section } from './look'
import type { Ink } from './look'
import { WEB } from './model'
import { JobsPage } from './PackingJobs'
import { Fields, pathOf, useAct, useBack, useForm } from './parts'
import type { WarehouseProps } from './parts'
import { PackPage, Picking, PickPage } from './Picking'
import { ReturnsPage } from './Returns'
import { ScansProvider, useScanQueue, useScans } from './scans'
import { SellerApp, SellerForm } from './Seller'
import { ShelvesPage } from './Shelves'
import { StockPage } from './Stock'

const fetchMe = () => api('/warehousing/partner/me', meSchema)
/** The choice of someone who works on their own goods, not on a warehouse. */
const SELLER = 'seller'

/** Warehousing (M09) for the people of a warehouse: receive, put away, pick, pack and hand over. Also for the sellers who store goods there. */
export function WarehousePartner(props: PartnerModuleProps) {
  return <Toasts><WithScans {...props} /></Toasts>
}
function WithScans(props: PartnerModuleProps) {
  const say = useSay()
  const scans = useScanQueue()
  const waiting = scans.queue.length
  // Leaving clears what is saved on the phone, and with it scans that were not sent.
  const logOut = () => (waiting ? say(`${waiting} scans are not sent yet. Connect to the internet first.`) : props.onLogout())
  return <ScansProvider value={scans}><Start {...props} onLogout={logOut} /></ScansProvider>
}

/** Finds the warehouses and shows what fits: an invitation, the form, the answer of the admin, or the work. */
function Start(props: PartnerModuleProps) {
  const { data: me, error, reload } = useLoad(fetchMe, 60_000, 'warehousing-me')
  const [chosen, setChosen] = useState<string>()
  const [form, setForm] = useState<'add' | 'edit' | 'seller'>()
  if (!me) return <Page onBack={props.onServices} title="Warehousing">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const isSeller = me.seller !== null && (chosen === SELLER || (!chosen && !me.warehouses.length))
  const warehouse = me.warehouses.find(({ id }) => id === chosen) ?? me.warehouses[0]
  if (form === 'seller') return <SellerForm onBack={() => setForm(undefined)} onDone={async () => { await reload(); setChosen(SELLER); setForm(undefined) }} props={props} seller={me.seller} />
  if (form) return <WarehouseForm onBack={() => setForm(undefined)} onDone={async (id) => { await reload(); setChosen(id); setForm(undefined) }} props={props} warehouse={form === 'edit' ? warehouse : undefined} />
  const options = [...(me.seller ? [[SELLER, 'My goods'] as const] : []), ...me.warehouses.map(({ id, name }) => [id, name] as const)]
  const places = options.length > 1 ? <Choices label="Work on" onPress={setChosen} options={options} value={isSeller ? SELLER : warehouse?.id} /> : null
  if (isSeller && me.seller) return <SellerApp invites={<Invites me={me} onChanged={reload} />} onAddWarehouse={() => setForm('add')} onEdit={() => setForm('seller')} places={places} props={props} seller={me.seller} />
  if (!warehouse) return <Welcome me={me} onSeller={() => setForm('seller')} onAdd={() => setForm('add')} onChanged={reload} props={props} />
  return <Building key={warehouse.id} me={me} onAdd={() => setForm('add')} onSeller={() => setForm('seller')} places={places} onEdit={() => setForm('edit')} props={props} reload={reload} warehouse={warehouse} />
}

/** Someone at another warehouse asks this person to join. */
function Invites({ me, onChanged }: { me: MeDto; onChanged: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const accept = (id: string) => void act(async () => {
    await api(`/warehousing/partner/invites/${id}/accept`, z.unknown(), { body: {}, method: 'POST' })
    await onChanged()
  })
  return me.invites.map((invite) => (
    <RowCard icon={Mail} ink="blue" key={invite.id} sub={`Join the team as ${roleNames[invite.role].toLowerCase()}`} title={`${invite.warehouseName} invites you`}>
      <Button busy={busy} label="Accept" onPress={() => accept(invite.id)} />
    </RowCard>
  ))
}

function Welcome({ me, props, onAdd, onSeller, onChanged }: { me: MeDto; props: PartnerModuleProps; onAdd: () => void; onSeller: () => void; onChanged: () => Promise<unknown> }) {
  useBack(props.onServices)
  return (
    <Page onBack={props.onServices} onRefresh={onChanged} title="Warehousing">
      <Hero hello={props.user.name ? `Welcome, ${props.user.name.split(' ')[0]!}` : 'Welcome'} sub="Every box counted, every order on time." title="Space that works for you" />
      <Invites me={me} onChanged={onChanged} />
      <Section title="What do you want to do?" />
      <RowCard icon={Warehouse} sub="Rent out space. Your team receives, picks and sends with this app." title="Run a warehouse">
        <Button icon={Plus} label="Add my warehouse" onPress={onAdd} tone={me.invites.length ? 'soft' : 'primary'} />
      </RowCard>
      <RowCard icon={Store} ink="blue" sub="Rent space, send your products, and let the warehouse pack your orders." title="Store and ship my goods">
        <Button icon={ArrowRight} label="Start as a seller" onPress={onSeller} tone={me.invites.length ? 'soft' : 'primary'} />
      </RowCard>
    </Page>
  )
}

const fields = [['name', 'Name of the warehouse'], ['contactName', 'Contact person'], ['phone', 'Contact phone'], ['addressLine', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code'], ['about', 'About it (optional)']] as const
function WarehouseForm({ warehouse, props: { user, prefill }, onBack, onDone }: { warehouse?: WarehouseDto | undefined; props: PartnerModuleProps; onBack: () => void; onDone: (id: string) => Promise<unknown> }) {
  useBack(onBack)
  const { act, busy } = useAct()
  const form = useForm(warehouseInputSchema, warehouse ? Object.fromEntries(fields.map(([name]) => [name, warehouse[name]])) : {
    about: '', addressLine: prefill?.addressLine ?? '', city: prefill?.city ?? '', contactName: prefill?.ownerName ?? user.name, name: prefill?.businessName ?? '', phone: user.phone, pincode: prefill?.pincode ?? '', state: prefill?.state ?? '',
  })
  const save = () => {
    const body = form.check()
    if (!body) return
    void act(async () => {
      const { id } = await api(warehouse ? pathOf(warehouse) : '/warehousing/partner/warehouses', warehouseSchema, { body, method: warehouse ? 'PUT' : 'POST' })
      await onDone(id)
    })
  }
  return (
    <Page onBack={onBack} title={warehouse ? 'Warehouse details' : 'Add your warehouse'}>
      <Box>
        <Fields fields={fields} form={form} tall="about" />
      </Box>
      <Button busy={busy} label={warehouse ? 'Save' : 'Send for approval'} onPress={save} />
    </Page>
  )
}

const allTabs = [['home', 'Home', House, 'view'], ['arrivals', 'Arrivals', PackageOpen, 'floor'], ['picking', 'Pick', ScanBarcode, 'floor'], ['dispatch', 'Dispatch', Truck, 'dispatch'], ['more', 'More', Menu, 'view']] as const
type Tab = (typeof allTabs)[number][0]
type Over = { name: 'arrival' | 'pick' | 'pack' | 'load' | 'count' | 'vehicle'; id: string } | { name: Desk }

type Desk = 'stock' | 'returns' | 'counts' | 'loads' | 'jobs' | 'cold' | 'shelves'
/** The work beside the tabs: in the menu, and on a tile when something waits. */
const desks: { name: Desk; title: string; sub: string; needs: Permission; icon: LucideIcon }[] = [
  { icon: Boxes, name: 'stock', needs: 'view', sub: 'Find, move and correct', title: 'Stock in the bins' },
  { icon: Undo2, name: 'returns', needs: 'floor', sub: 'Grade what came back, put back what was cancelled', title: 'Returns' },
  { icon: ClipboardCheck, name: 'counts', needs: 'floor', sub: 'Check bins with two people', title: 'Stock counts' },
  { icon: Route, name: 'loads', needs: 'floor', sub: 'To another warehouse, or collected', title: 'Transfers' },
  { icon: Gift, name: 'jobs', needs: 'floor', sub: 'Sets and labels', title: 'Packing jobs' },
  { icon: LayoutGrid, name: 'shelves', needs: 'floor', sub: 'What to fill up near the packing table', title: 'Pick shelves' },
  { icon: Snowflake, name: 'cold', needs: 'view', sub: 'Temperatures and alarms', title: 'Cold rooms' },
]
const isDesk = (target: Target): target is Desk => desks.some(({ name }) => name === target)

function Building({ warehouse, me, props, reload, places, onSeller, onAdd, onEdit }: WarehouseProps & { me: MeDto; props: PartnerModuleProps; reload: () => Promise<unknown>; places: ReactNode; onSeller: () => void; onAdd: () => void; onEdit: () => void }) {
  const say = useSay()
  const { queue } = useScans()
  const [tab, setTab] = useState<Tab>('home')
  const [over, setOver] = useState<Over>()
  const close = useCallback(() => setOver(undefined), [])
  const goHome = useCallback(() => setTab('home'), [])
  useBack(over ? undefined : tab === 'home' ? props.onServices : goHome)

  if (over) {
    switch (over.name) {
      case 'arrival': return <ArrivalPage id={over.id} onBack={close} warehouse={warehouse} />
      case 'pick': return <PickPage id={over.id} onBack={close} onPack={(id) => setOver({ id, name: 'pack' })} warehouse={warehouse} />
      case 'pack': return <PackPage id={over.id} key={over.id} onBack={close} warehouse={warehouse} />
      case 'load': return <LoadPage id={over.id} onBack={close} warehouse={warehouse} />
      case 'stock': return <StockPage onBack={close} warehouse={warehouse} />
      case 'returns': return <ReturnsPage onBack={close} warehouse={warehouse} />
      case 'counts': return <CountsPage onBack={close} onOpen={(id) => setOver({ id, name: 'count' })} warehouse={warehouse} />
      case 'count': return <CountPage id={over.id} onBack={() => setOver({ name: 'counts' })} warehouse={warehouse} />
      case 'loads': return <LoadsPage onBack={close} onOpen={(id) => setOver({ id, name: 'vehicle' })} warehouse={warehouse} />
      case 'vehicle': return <LoadDetail id={over.id} onBack={() => setOver({ name: 'loads' })} warehouse={warehouse} />
      case 'jobs': return <JobsPage onBack={close} warehouse={warehouse} />
      case 'cold': return <ColdPage onBack={close} warehouse={warehouse} />
      case 'shelves': return <ShelvesPage onBack={close} warehouse={warehouse} />
    }
  }
  const isApproved = warehouse.approvalStatus === 'approved'
  const mayOwn = can(warehouse.role, 'own')
  const tabs = allTabs.filter(([, , , needs]) => can(warehouse.role, needs)).map(([id, label, icon]) => [id, label, icon] as const)
  const more = (
    <>
      {places}
      {isApproved && desks.filter(({ needs }) => can(warehouse.role, needs)).map(({ name, icon, title, sub }) => <MenuRow icon={icon} key={name} onPress={() => setOver({ name })} sub={sub} title={title} />)}
      {mayOwn && <MenuRow icon={Pencil} onPress={onEdit} title="Warehouse details" />}
      <MenuRow icon={Plus} onPress={onAdd} title="Add a warehouse" />
      {!me.seller && <MenuRow icon={Store} onPress={onSeller} sub="Rent space at any warehouse" title="Store and ship my goods" />}
      <MenuRow icon={ArrowLeftRight} onPress={props.onServices} title="My services" />
      <MenuRow danger icon={LogOut} onPress={props.onLogout} sub={`+91 ${props.user.phone}`} title="Log out" />
      {can(warehouse.role, 'manage') && <Text tone="muted">{`Zones, bins, labels, staff, quotes and contracts are on the web: ${WEB}`}</Text>}
    </>
  )
  if (!isApproved) {
    const isRejected = warehouse.approvalStatus === 'rejected'
    return (
      <Page onBack={props.onServices} onRefresh={reload} title={warehouse.name}>
        <Result icon={isRejected ? Pencil : Clock} ink={isRejected ? 'red' : 'amber'} sub={isRejected ? warehouse.rejectionReason : `Sellers find it once an admin approves it. You can add zones, bins and staff now at ${WEB}.`} title={isRejected ? 'Please correct your details' : 'We are checking your warehouse'}>
          <Button label="Check again" onPress={() => void reload()} tone="soft" />
        </Result>
        <Invites me={me} onChanged={reload} />
        {more}
      </Page>
    )
  }
  return (
    <Page action={tab === 'home' && can(warehouse.role, 'view') ? <RoundButton icon={Boxes} label="Stock in the bins" onPress={() => setOver({ name: 'stock' })} /> : undefined} key={tab} lead={tab === 'home' ? <Badge icon={Warehouse} size={38} /> : undefined} tabs={<Tabs onChange={setTab} tabs={tabs} value={tab} />} title={tab === 'home' ? warehouse.name : tabs.find(([id]) => id === tab)![1]}>
      {queue.length > 0 && <RowCard icon={WifiOff} ink="amber" sub="They are safe on this phone and are sent by themselves." title={`${queue.length} ${queue.length === 1 ? 'scan waits' : 'scans wait'} for the internet`} />}
      {tab === 'home' && <Invites me={me} onChanged={reload} />}
      {tab === 'home' && <Home onGo={(next) => (isDesk(next) ? setOver({ name: next }) : setTab(next))} name={props.user.name} onWeb={() => say(`Open ${WEB} on a computer for this.`, 'success')} warehouse={warehouse} />}
      {tab === 'arrivals' && <Arrivals onOpen={(id) => setOver({ id, name: 'arrival' })} warehouse={warehouse} />}
      {tab === 'picking' && <Picking onList={(id) => setOver({ id, name: 'pick' })} onPack={(id) => setOver({ id, name: 'pack' })} warehouse={warehouse} />}
      {tab === 'dispatch' && <Dispatch onOpen={(id) => setOver({ id, name: 'load' })} warehouse={warehouse} />}
      {tab === 'more' && more}
    </Page>
  )
}

type Target = Exclude<Tab, 'home' | 'more'> | Desk
const jobs: { key: keyof BoardDto; label: string; needs: Permission; to: Target | undefined; icon: LucideIcon; ink: Ink }[] = [
  { icon: PackageOpen, ink: 'blue', key: 'arrivals', label: 'Arrivals to count', needs: 'floor', to: 'arrivals' },
  { icon: PackagePlus, ink: 'accent', key: 'toPutAway', label: 'Arrivals to put away', needs: 'floor', to: 'arrivals' },
  { icon: ScanBarcode, ink: 'accent', key: 'toPick', label: 'Orders to pick', needs: 'floor', to: 'picking' },
  { icon: PackageCheck, ink: 'blue', key: 'toPack', label: 'Orders being picked', needs: 'floor', to: 'picking' },
  { icon: Truck, ink: 'green', key: 'toDispatch', label: 'Orders to hand over', needs: 'dispatch', to: 'dispatch' },
  { icon: ClipboardList, ink: 'amber', key: 'toCount', label: 'Bins to count', needs: 'floor', to: 'stock' },
  { icon: FileText, ink: 'blue', key: 'enquiries', label: 'Enquiries to answer', needs: 'manage', to: undefined },
  { icon: PauseCircle, ink: 'red', key: 'onHold', label: 'Orders on hold', needs: 'manage', to: undefined },
]
const more: typeof jobs = [
  { icon: Undo2, ink: 'amber', key: 'toPutBack', label: 'Orders that came back', needs: 'floor', to: 'returns' },
  { icon: PackageSearch, ink: 'amber', key: 'returns', label: 'Returned items to finish', needs: 'floor', to: 'returns' },
  { icon: Route, ink: 'blue', key: 'loads', label: 'Vehicles to load or unload', needs: 'floor', to: 'loads' },
  { icon: ClipboardCheck, ink: 'amber', key: 'counts', label: 'Stock counts', needs: 'floor', to: 'counts' },
  { icon: Gift, ink: 'accent', key: 'jobs', label: 'Packing jobs', needs: 'floor', to: 'jobs' },
  { icon: LayoutGrid, ink: 'green', key: 'refills', label: 'Shelves to fill up', needs: 'floor', to: 'shelves' },
]
/** What waits, for the role of this person. The most waiting work is one tap away. */
function Home({ warehouse, name, onGo, onWeb }: WarehouseProps & { name: string; onGo: (to: Target) => void; onWeb: () => void }) {
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/board`, boardSchema), [path]), 20_000)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const [floor, side] = [jobs, more].map((list) => list.filter(({ needs }) => can(warehouse.role, needs)))
  const mine = [...floor!, ...side!]
  const tiles = (list: typeof jobs) => <Jobs jobs={list.map(({ key, label, to, icon, ink }) => ({ count: data[key], icon, ink, key, label, onPress: () => open(to) }))} />
  const total = mine.reduce((sum, { key }) => sum + data[key], 0)
  const first = mine.filter(({ key, to }) => to && data[key] > 0).sort((a, b) => data[b.key] - data[a.key])[0]
  const open = (to: Target | undefined) => (to ? onGo(to) : onWeb())
  return (
    <>
      <Hero hello={name ? `Hello, ${name.split(' ')[0]!}` : 'Hello'} sub={first ? `Start here: ${first.label.toLowerCase()}.` : 'New arrivals and orders show up here by themselves.'} title={total ? `${total} ${total === 1 ? 'job waits' : 'jobs wait'} for you` : 'All done for now'}>
        {first && <HeroButton label={`Go to ${data[first.key]}`} onPress={() => open(first.to)} />}
      </Hero>
      {data.alarms > 0 && <RowCard icon={TriangleAlert} ink="red" onPress={() => onGo('cold')} sub="Goods can spoil. Look at it now." title={data.alarms === 1 ? 'A cold room needs you' : `${data.alarms} alarms in the cold rooms`} />}
      <Section action="Refresh" onAction={() => void reload()} title="On the floor" />
      {tiles(floor!)}
      {side!.length > 0 && <Section title="Also in the building" />}
      {side!.length > 0 && tiles(side!)}
    </>
  )
}
