import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { inviteSchema, ownShopSchema, roleNames } from '@shared/contracts/laundry/partner'
import type { OwnShop } from '@shared/contracts/laundry/partner'
import { partnerSignupSchema } from '@shared/contracts/partners'
import { Bike, CalendarDays, ClipboardList, House, IndianRupee, Menu, Repeat, UsersRound, WashingMachine } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import type { Prefill } from '../../signup/model'
import { Box, Button, Choices, Failed, Loading, Page, Strong, Tabs, Text, Toasts } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { CustomersPage, SubscribersPage, WalkInPage } from './Counter'
import { Home, useBoard } from './Home'
import { JourneysPage } from './Journeys'
import { ClaimsPage, ClosuresPage, CouponsPage, EarningsPage, More, PlansPage, ReportsPage, ReviewsPage, StaffPage } from './More'
import type { MorePage } from './More'
import { kindsOf, tabsFor } from './model'
import type { TabId } from './model'
import { OrderPage } from './Order'
import { toShop, useAct } from './parts'
import type { Shop } from './parts'
import { RatesPage, ServicesPage, SetupPage, ShopForm } from './Setup'
import { CalendarPage, OrdersPage, WorkPage } from './Work'
import type { Group } from './Work'

type Shell = { user: { phone: string; name: string }; onLogout: () => void; onServices: () => void; prefill: Prefill | undefined }
/** A page over the tabs. The newest one is shown, and going back shows the one before. */
type Over = { name: 'order'; id: string } | { name: 'walk-in'; phone?: string; customer?: string } | { name: 'subscribers' } | { name: MorePage }

const shopsSchema = z.array(ownShopSchema)
const invitesSchema = z.array(inviteSchema)
const fetchShops = () => api('/laundry/partner/shops', shopsSchema)
const fetchInvites = () => api('/laundry/partner/invites', invitesSchema)
/** What the admin says about the papers of the sign-up. Without them the shop cannot be approved. */
const fetchPapers = async () => {
  const mine = (await api('/partner/signup', partnerSignupSchema)).applications.find(({ service }) => service === 'laundry')
  return mine?.status === 'rejected' ? mine.rejectionReason || 'Please send them again.' : ''
}
const RING = [0, 600, 400]
const icons: Record<TabId, LucideIcon> = { calendar: CalendarDays, customers: UsersRound, earnings: IndianRupee, home: House, journeys: Bike, more: Menu, orders: ClipboardList, subscribers: Repeat, work: WashingMachine }

/** Laundry & Lifestyle (M12) for shops and the people who work there. */
export function LaundryPartner(props: Shell) {
  return <Toasts><Owner {...props} /></Toasts>
}

/** Someone who was asked to work in a shop accepts here, and needs no business of their own. */
function Invites({ onAccepted }: { onAccepted: () => Promise<unknown> }) {
  const { data, reload } = useLoad(fetchInvites)
  const { act, busy } = useAct()
  return data?.map(({ id, role, shopName }) => (
    <Box alert key={id}>
      <Strong>{`${shopName} asks you to work there: ${roleNames[role]}`}</Strong>
      <Button busy={busy} label="Accept" onPress={() => void act(async () => { await api(`/laundry/partner/invites/${id}/accept`, z.unknown(), { method: 'POST' }); await Promise.all([onAccepted(), reload()]) })} />
    </Box>
  ))
}

function Owner({ user, onLogout, onServices, prefill }: Shell) {
  const { data: shops, error, reload, change } = useLoad(fetchShops, 60_000, 'laundry:shops')
  const [shopId, setShopId] = useState<string>()
  const [isNew, setNew] = useState(false)
  const saved = async (shop: OwnShop) => {
    change((now) => (now.some(({ id }) => id === shop.id) ? now.map((one) => (one.id === shop.id ? shop : one)) : [...now, shop]))
    setShopId(shop.id)
    setNew(false)
  }
  const account = <Box><Strong>Your login</Strong><Text tone="muted">{`+91 ${user.phone}`}</Text><Button label="My services" onPress={onServices} tone="soft" /><Button label="Log out" onPress={onLogout} tone="soft" /></Box>
  if (!shops) return <Page title="Laundry">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}{error ? account : null}</Page>
  const shop = shops.find(({ id }) => id === shopId) ?? shops[0]
  if (!shop || isNew) return <ShopForm {...(shop ? { onBack: () => setNew(false) } : {})} onDone={saved} part="about" prefill={shop ? undefined : prefill} user={user}>{!shop && <><Invites onAccepted={reload} />{account}</>}</ShopForm>
  const switcher = (
    <>
      {shops.length > 1 && <Choices label="Shop" onPress={setShopId} options={shops.map(({ id, name }) => [id, name] as const)} value={shop.id} />}
      <Invites onAccepted={reload} />
    </>
  )
  return <Business account={account} key={shop.id} offers={prefill?.offers} onLogout={onLogout} onNew={() => setNew(true)} onSaved={saved} onServices={onServices} shop={toShop(shop)} switcher={switcher} user={user} />
}

function Business({ shop, switcher, account, offers, user, onSaved, onServices, onLogout, onNew }: Omit<Shell, 'prefill'> & { shop: Shop; switcher: ReactNode; account: ReactNode; offers: readonly string[] | undefined; onSaved: (shop: OwnShop) => Promise<unknown>; onNew: () => void }) {
  const [over, setOver] = useState<Over[]>([])
  // Kept here, so going back from a page shows the tab and the list it was opened from.
  const [tab, setTab] = useState<TabId>()
  const [group, setGroup] = useState<Group>('new')
  const back = useCallback(() => setOver((now) => now.slice(0, -1)), [])
  const open = (page: Over) => setOver((now) => [...now, page])
  const refresh = async () => onSaved(await api(shop.path, ownShopSchema))
  const top = over.at(-1)
  const isSetUp = shop.approvalStatus === 'approved' || shop.approvalStatus === 'suspended'
  const { data: papers = '' } = useLoad(fetchPapers, isSetUp ? 0 : 60_000, 'laundry:papers')
  const save = async (next: OwnShop) => {
    await onSaved(next)
    back()
  }

  if (top) {
    switch (top.name) {
      case 'order': return <OrderPage id={top.id} key={top.id} onBack={back} shop={shop} />
      case 'walk-in': return <WalkInPage name={top.customer ?? ''} onBack={back} onDone={(id) => setOver((now) => [...now.slice(0, -1), { id, name: 'order' }])} phone={top.phone ?? ''} shop={shop} />
      case 'about': case 'hours': case 'delivery': case 'extras': return <ShopForm key={top.name} onBack={back} onDone={save} part={top.name} shop={shop} user={user} />
      case 'services': return <ServicesPage offers={offers} onBack={back} onDone={save} shop={shop} />
      case 'rates': return <RatesPage onBack={back} onChanged={refresh} shop={shop} />
      case 'plans': return <PlansPage onBack={back} onChanged={refresh} shop={shop} />
      case 'coupons': return <CouponsPage onBack={back} shop={shop} />
      case 'closures': return <ClosuresPage onBack={back} shop={shop} />
      case 'staff': return <StaffPage onBack={back} shop={shop} />
      case 'earnings': return <EarningsPage onBack={back} shop={shop} />
      case 'reports': return <ReportsPage onBack={back} shop={shop} />
      case 'reviews': return <ReviewsPage onBack={back} shop={shop} />
      case 'claims': return <ClaimsPage onBack={back} onOrder={(id) => open({ id, name: 'order' })} shop={shop} />
      case 'calendar': return <CalendarPage onBack={back} onOpen={(id) => open({ id, name: 'order' })} shop={shop} title="Calendar" />
      case 'journeys': return <JourneysPage onBack={back} shop={shop} />
      case 'subscribers': return <SubscribersPage shop={shop} tabs={<Button label="Back" onPress={back} tone="soft" />} title="Subscribers" />
      case 'new-shop': break
    }
  }
  if (!isSetUp) return <SetupPage onDone={onSaved} onOpen={(name) => open({ name })} onPapers={onServices} papers={papers} shop={shop}>{switcher}{account}</SetupPage>
  return <Dashboard group={group} onGroup={setGroup} onLogout={onLogout} onNew={onNew} onOpen={open} onSaved={onSaved} onServices={onServices} onTab={setTab} shop={shop} switcher={switcher} tab={tab} />
}

function Dashboard({ shop, switcher, tab, group, onTab, onGroup, onOpen, onSaved, onServices, onLogout, onNew }: { shop: Shop; switcher: ReactNode; tab: TabId | undefined; group: Group; onTab: (tab: TabId) => void; onGroup: (group: Group) => void; onOpen: (page: Over) => void; onSaved: (shop: OwnShop) => Promise<unknown>; onServices: () => void; onLogout: () => void; onNew: () => void }) {
  const list = tabsFor(shop.services, shop.role)
  const board = useBoard(shop)
  const waiting = shop.may('counter') ? (board.data?.counts.pending ?? 0) : 0
  const at = list.find(([id]) => id === tab)?.[0] ?? list[0]![0]
  // A new order rings until someone answers it, as an order of a restaurant does.
  useRing(waiting > 0 && at !== 'orders', RING)
  const title = list.find(([id]) => id === at)![1]
  const bar = <Tabs badges={{ orders: waiting }} onChange={onTab} tabs={list.map(([id, label]) => [id, label, icons[id]] as const)} value={at} />
  const openOrder = (id: string) => onOpen({ id, name: 'order' })
  const { isHome, isSewing } = kindsOf(shop.services)
  const missing = shop.may('own') ? shop.missing : []
  const pending = shop.services.filter(({ approvalStatus, isOn }) => isOn && approvalStatus === 'pending').length

  switch (at) {
    case 'home':
      return (
        <Home board={board} onChanged={onSaved} onGroup={(next) => { onGroup(next); onTab('orders') }} onOrder={openOrder} onPage={(name) => onOpen({ name })} onWalkIn={() => onOpen({ name: 'walk-in' })} shop={shop} tabs={bar}>
          {switcher}
          {missing.map((text) => <Box key={text} onPress={() => onOpen({ name: text.includes('plan') ? 'plans' : text.includes('price') ? 'rates' : text.includes('photo') ? 'about' : 'services' })}><Strong>{text}</Strong><Text tone="muted">Customers do not see this service until then.</Text></Box>)}
          {pending > 0 && <Box><Strong>{`${pending} ${pending === 1 ? 'service waits' : 'services wait'} for approval`}</Strong><Text tone="muted">Customers see them as soon as an admin has approved them.</Text></Box>}
        </Home>
      )
    case 'orders': return <OrdersPage group={group} onGroup={onGroup} onOpen={openOrder} shop={shop} tabs={bar} title={title} />
    case 'work': return <WorkPage hasCalendar={(isHome || isSewing) && shop.may('orders')} onOpen={openOrder} shop={shop} tabs={bar} title={title} />
    case 'calendar': return <CalendarPage onOpen={openOrder} shop={shop} tabs={bar} title={title} />
    case 'customers': return <CustomersPage onWalkIn={({ name, phone }) => onOpen({ customer: name, name: 'walk-in', phone })} shop={shop} tabs={bar} />
    case 'subscribers': return <SubscribersPage shop={shop} tabs={bar} title={title} />
    case 'journeys': return <JourneysPage shop={shop} tabs={bar} />
    case 'earnings': return <EarningsPage shop={shop} tabs={bar} />
    case 'more': return <More onLogout={onLogout} onOpen={(name) => (name === 'new-shop' ? onNew() : onOpen({ name }))} onServices={onServices} shop={shop} tabs={bar}>{switcher}</More>
  }
}
