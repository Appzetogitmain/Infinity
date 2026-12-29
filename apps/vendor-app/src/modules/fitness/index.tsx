import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler } from 'react-native'
import { ownedVenueSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { can, dashboardFor, groupOf, inviteSchema, roleNames } from '@shared/contracts/fitness/services'
import type { ActionId, ClientDto, TabId } from '@shared/contracts/fitness/services'
import { CalendarDays, ClipboardList, DoorOpen, Dumbbell, House, Menu, Users, UsersRound } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import type { Prefill } from '../../signup/model'
import { PapersProblem } from './Papers'
import { Box, Button, Choices, Failed, Loading, Page, Strong, Tabs, Text, Toasts, useSay } from '../../ui'
import { messageOf, useLoad } from '../../useLoad'
import { BookingPage, Bookings } from './Bookings'
import { Calendar } from './Calendar'
import { Classes, ClassForm, ClassPage } from './Classes'
import { ClientPage, Clients, ClientsPage } from './Clients'
import { ClosuresPage } from './Closures'
import { DayPassesPage } from './DayPasses'
import { Door } from './Door'
import { Home } from './Home'
import { MemberPage } from './Member'
import { Members } from './Members'
import { EarningsPage, More, PlansPage, ReviewsPage } from './More'
import type { MorePage } from './More'
import { ResourcesPage } from './Resources'
import { BatchesPage, CouponsPage, OfflinePage, OfflineSale, OffersPage, ReportsPage, StaffPage } from './Sell'
import { liveServices, ManageServices, ServicesPage, tabNames, useSetup } from './Services'
import { VenueForm } from './VenueForm'

const listSchema = z.array(ownedVenueSchema)
const fetchMine = () => api('/fitness/partner/venues', listSchema)
const tabIcons: Record<TabId, LucideIcon> = {
  home: House, classes: CalendarDays, calendar: CalendarDays, door: DoorOpen, sessions: Dumbbell, members: Users, clients: UsersRound, bookings: ClipboardList, more: Menu,
}
/** A page over the tabs. */
type Sheet =
  | { name: 'class' | 'member' | 'booking'; id: string }
  | { name: 'client'; client: ClientDto }
  | { name: 'new-class' | 'new-batch' | 'new-offer' | 'new-sale' | 'new-member' }
  | { name: MorePage }
type MemberGroupHint = 'current' | 'ending'

type Shell = { user: { phone: string; name: string }; onLogout: () => void; onServices: () => void; prefill: Prefill | undefined }

/** Fitness & Sports (M07) for the owner of a gym or studio. */
export function FitnessPartner(props: Shell) {
  return (
    <Toasts>
      <Owner {...props} />
    </Toasts>
  )
}

const invitesSchema = z.array(inviteSchema)
const fetchInvites = () => api('/fitness/partner/invites', invitesSchema)
/** Someone who was asked to work at a venue accepts here, and does not register a business. */
function Invites({ onAccepted }: { onAccepted: () => Promise<unknown> }) {
  const { data, reload } = useLoad(fetchInvites)
  const say = useSay()
  return data?.map(({ id, role, venueName }) => (
    <Box alert key={id}>
      <Strong>{venueName} invites you as {roleNames[role]}</Strong>
      <Button
        label="Accept"
        onPress={() => void api(`/fitness/partner/invites/${id}/accept`, z.unknown(), { method: 'POST' }).then(onAccepted).then(reload).catch((e: unknown) => say(messageOf(e)))}
      />
    </Box>
  ))
}

/** Finds the owner's gym and shows what fits where it stands: the form, the wait for approval, or the gym. */
function Owner({ user, onLogout, onServices, prefill }: Shell) {
  const { data: venues, error, reload } = useLoad(fetchMine, 60_000)
  const [venueId, setVenueId] = useState<string>()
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

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="My services" onPress={onServices} tone="soft" />
      <Button label="Log out" onPress={onLogout} />
    </Box>
  )
  if (!venues) {
    return (
      <Page title="Infinity Vendor">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }

  const saved = async (id: string) => {
    await reload()
    setVenueId(id)
    close()
  }
  const form = { onDone: saved, ownerName: user.name, phone: user.phone }
  const venue = venues.find(({ id }) => id === venueId) ?? venues[0]
  if (!venue) {
    return (
      <VenueForm {...form} prefill={prefill}>
        <Invites onAccepted={reload} />
        {account}
      </VenueForm>
    )
  }
  const switcher = (
    <>
      {venues.length > 1 && <Choices label="Gym or studio" onPress={setVenueId} options={venues.map(({ id, name }) => [id, name] as const)} value={venue.id} />}
      <Invites onAccepted={reload} />
    </>
  )

  if (sheet?.name === 'new-venue') return <VenueForm {...form} onBack={close} />
  return <Venue account={account} offers={prefill?.offers} onPapers={onServices} close={close} form={form} key={venue.id} reload={reload} setSheet={setSheet} sheet={sheet} switcher={switcher} venue={venue} />
}

/** One venue: its services decide the tabs, the cards and the menu, and the role takes away what is not allowed. */
function Venue({ venue, offers, onPapers, sheet, setSheet, close, switcher, account, form, reload }: {
  venue: OwnedVenueDto
  /** What the owner ticked at the sign-up. */
  offers: readonly string[] | undefined
  onPapers: () => void
  sheet: Sheet | undefined
  setSheet: (sheet: Sheet) => void
  close: () => void
  switcher: ReactNode
  account: ReactNode
  form: { onDone: (id: string) => Promise<void>; ownerName: string; phone: string }
  reload: () => Promise<unknown>
}) {
  const { data: setup, error, reload: reloadSetup } = useSetup(venue.id)
  const [tab, setTab] = useState<TabId>('home')
  const [group, setGroup] = useState<MemberGroupHint>('current')
  const [wantsRequests, setWantsRequests] = useState(false)
  if (!setup) {
    return (
      <Page title={venue.name}>
        {switcher}
        {error ? <Failed error={error} onRetry={() => void reloadSetup()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }
  const { role } = setup
  const savedServices = async () => {
    await reloadSetup()
    close()
    setTab('home')
  }
  // The onboarding comes before anything else, and it is finished in one go.
  if (role === 'owner' && !setup.services.length) return <ServicesPage offers={offers} onSaved={savedServices} setup={setup} venue={venue} />
  const services = liveServices(setup)
  const dashboard = dashboardFor(services, role, setup.cards)
  const page = { onBack: close, services, venue }
  if (sheet?.name === 'details') return <VenueForm {...form} onBack={close} venue={venue} />
  if (sheet?.name === 'plans') return <PlansPage onBack={close} venue={venue} />
  if (sheet?.name === 'resources') return <ResourcesPage onBack={close} venue={venue} />
  if (sheet?.name === 'offers' || sheet?.name === 'new-offer') return <OffersPage {...page} key={sheet.name} startNew={sheet.name === 'new-offer'} />
  // While the business waits its choice is one list, answered with it. Later each service has its own switch.
  if (sheet?.name === 'services' && venue.approvalStatus === 'approved') {
    return <ManageServices onBack={close} onChanged={reloadSetup} onMore={() => setSheet({ name: 'workplace' })} setup={setup} venue={venue} />
  }
  if (sheet?.name === 'services' || sheet?.name === 'workplace') return <ServicesPage onlyPlace={sheet.name === 'workplace'} onBack={close} onSaved={savedServices} setup={setup} venue={venue} />

  // Never open yet. One that an admin switched off stays approved, so its members and bookings are still reached.
  if (venue.approvalStatus !== 'approved') {
    const isRejected = venue.approvalStatus === 'rejected'
    return (
      <Page onRefresh={reload} title={venue.name}>
        {switcher}
        <Box alert={isRejected}>
          <Strong>{isRejected ? 'Not approved' : 'Application received'}</Strong>
          <Text tone="muted">
            {isRejected
              ? `${venue.rejectionReason} Change the details to send it again.`
              : `We are reviewing your papers, your gym and ${services.length === 1 ? 'your service' : `your ${services.length} services`} together. Your dashboard opens once an admin approves them.`}
          </Text>
        </Box>
        {role === 'owner' && <PapersProblem onOpen={onPapers} />}
        {dashboard.menu.includes('plans') && <Button label="Add your plans while you wait" onPress={() => setSheet({ name: 'plans' })} />}
        {dashboard.menu.includes('resources') && <Button label="Add your courts and trainers" onPress={() => setSheet({ name: 'resources' })} />}
        {dashboard.menu.includes('offers') && <Button label="Add your packages" onPress={() => setSheet({ name: 'offers' })} />}
        {role === 'owner' && <Button label="Change your services" onPress={() => setSheet({ name: 'services' })} tone="soft" />}
        <Button label="Change the details" onPress={() => setSheet({ name: 'details' })} tone="soft" />
        <Button label="Check again" onPress={() => void reload()} tone="soft" />
        {account}
      </Page>
    )
  }

  const canSell = can(role, 'sell')
  const openBooking = (id: string) => setSheet({ id, name: 'booking' })
  const openClient = (client: ClientDto) => setSheet({ client, name: 'client' })
  if (sheet?.name === 'class') return <ClassPage canChange={can(role, 'schedule')} id={sheet.id} key={sheet.id} onBack={close} onBooking={openBooking} venue={venue} />
  if (sheet?.name === 'booking') return <BookingPage id={sheet.id} key={sheet.id} onBack={close} venue={venue} />
  if (sheet?.name === 'member') return <MemberPage canEnd={can(role, 'manage')} id={sheet.id} key={sheet.id} onBack={close} venue={venue} />
  if (sheet?.name === 'client') return <ClientPage canCoach={can(role, 'coach')} client={sheet.client} onBack={close} venue={venue} />
  if (sheet?.name === 'closures') return <ClosuresPage onBack={close} venue={venue} />
  if (sheet?.name === 'new-class') return <ClassForm onBack={close} onDone={close} services={services} venue={venue} />
  if (sheet?.name === 'day-passes') return <DayPassesPage onBack={close} venue={venue} />
  if (sheet?.name === 'earnings') return <EarningsPage onBack={close} venue={venue} />
  if (sheet?.name === 'reviews') return <ReviewsPage onBack={close} venue={venue} />
  if (sheet?.name === 'batches' || sheet?.name === 'new-batch') return <BatchesPage {...page} key={sheet.name} startNew={sheet.name === 'new-batch'} />
  if (sheet?.name === 'coupons') return <CouponsPage {...page} />
  if (sheet?.name === 'staff') return <StaffPage {...page} />
  if (sheet?.name === 'reports') return <ReportsPage {...page} />
  if (sheet?.name === 'progress') return <ClientsPage onBack={close} onOpen={openClient} venue={venue} />
  if (sheet?.name === 'offline') return <OfflinePage {...page} canSell={canSell} />
  if (sheet?.name === 'new-sale' || sheet?.name === 'new-member') return <OfflineSale {...page} key={sheet.name} onDone={close} onlyPlans={sheet.name === 'new-member'} />

  const groups = new Set<string>(services.map(groupOf))
  const hasDesk = can(role, 'desk')
  // The accountant has no desk, and a trainer no members.
  const allowed = (id: TabId) => (id === 'members' ? canSell : ['door', 'sessions', 'bookings', 'clients'].includes(id) ? hasDesk : true)
  const tabs = dashboard.tabs.filter(allowed)
  const go = (next: TabId) => {
    setGroup('current')
    setWantsRequests(false)
    setTab(next)
  }
  const act = (id: ActionId) => {
    if (id === 'scan') return tabs.includes('door') ? go('door') : go('sessions')
    const pages = { add_member: 'new-member', block_slot: 'resources', new_batch: 'new-batch', new_class: 'new-class', new_offer: 'new-offer', offline_sale: 'new-sale' } as const
    setSheet({ name: pages[id] })
  }
  const openCard = () => {
    setWantsRequests(true)
    setTab(tabs.includes('sessions') ? 'sessions' : 'bookings')
  }
  const openSession = (id: string) => setSheet({ id, name: 'class' })
  const add = can(role, 'schedule') ? () => setSheet({ name: 'new-class' }) : undefined
  const waits = setup.services.filter(({ isOn, approvalStatus }) => isOn && approvalStatus !== 'approved')
  const shown = () => {
    switch (tab) {
      case 'home': return <Home dashboard={dashboard} hasDesk={hasDesk} onAction={act} onCard={openCard} onOpen={openSession} venue={venue} />
      case 'classes': return <Classes onAdd={add} onOpen={openSession} venue={venue} />
      case 'calendar': return <Calendar groups={groups} onOpen={openSession} venue={venue} />
      case 'door': return <Door venue={venue} />
      case 'members': return <Members first={group} onAdd={canSell ? () => setSheet({ name: 'new-member' }) : undefined} onOpen={(id) => setSheet({ id, name: 'member' })} venue={venue} />
      case 'sessions': return <Bookings first={wantsRequests ? 'open' : undefined} onOpen={openBooking} onlyAppointments venue={venue} />
      case 'bookings': return <Bookings first={wantsRequests ? 'open' : undefined} onOpen={openBooking} venue={venue} />
      case 'clients': return <Clients onOpen={openClient} venue={venue} />
      case 'more': return (
        <More menu={dashboard.menu} services={setup.services} onOpen={(name) => setSheet({ name })} venue={venue}>
          {!tabs.includes('bookings') && !tabs.includes('sessions') && hasDesk && <Button label="All bookings and requests" onPress={() => go('bookings')} tone="soft" />}
          {switcher}
          {account}
        </More>
      )
    }
  }
  return (
    <Page bar={<Tabs onChange={go} tabs={tabs.map((id) => [id, tabNames[id], tabIcons[id]] as const)} value={tabs.includes(tab) ? tab : undefined} />} key={tab} title={tab === 'home' ? venue.name : tabNames[tab]}>
      {!venue.isActive && <Text tone="danger">An admin has switched this venue off. Customers cannot see it.</Text>}
      {tab === 'home' && role === 'owner' && waits.length > 0 && (
        <Box alert={waits.some(({ approvalStatus }) => approvalStatus === 'rejected')} onPress={() => setSheet({ name: 'services' })}>
          <Strong>{waits.length} {waits.length === 1 ? 'service is' : 'services are'} {waits.some(({ approvalStatus }) => approvalStatus === 'rejected') ? 'not approved' : 'under verification'}</Strong>
          <Text tone="muted">You can set them up meanwhile. Tap to see each one.</Text>
        </Box>
      )}
      {shown()}
    </Page>
  )
}
