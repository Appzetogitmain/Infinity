import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { appointmentSchema, ownedSalonSchema } from '@shared/contracts/beauty'
import type { AppointmentDto, ChairDto, OwnedSalonDto, OwnedStaffDto, ServiceDto } from '@shared/contracts/beauty'
import { CalendarDays, House, Menu, Scissors, UsersRound } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Link, Loading, MenuRow, Page, Row, Sheet, Strong, Tabs, Tag, Text, Thumb, Toasts } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { ClinicPage } from './Clinic'
import { salonPath, useDay, useSetup, useToPack, useWaiting } from './data'
import type { Setup } from './data'
import { categoryNames, dateOf, fromPrice, missingSteps, plural, rupees } from './model'
import { CloseDayPage, More, ReviewsPage, SalesPage, SettingsPage } from './More'
import type { MorePage } from './More'
import { OrdersPage } from './Orders'
import { DayStepper, useAct, useBack, useToday } from './parts'
import { SalonForm } from './SalonForm'
import { ServiceForm } from './ServiceForm'
import { ShopPage } from './Shop'
import { ChairSheet, StaffForm, Team } from './Team'
import { VisitCard } from './VisitCard'
import { VisitPage } from './VisitPage'
import { WalkInPage } from './WalkIn'

const fetchMine = () => api('/beauty/partner/salons', z.array(ownedSalonSchema))
const tabs = [['home', 'Home', House], ['calendar', 'Calendar', CalendarDays], ['services', 'Services', Scissors], ['team', 'Team', UsersRound], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
type Over =
  | { name: 'visit'; id: string }
  | { name: 'walkIn' }
  | { name: 'service'; service?: ServiceDto | undefined }
  | { name: 'staff'; staff?: OwnedStaffDto | undefined }
  | { name: MorePage }
/** Long, short, long, and again. */
const RING = [0, 800, 500, 800, 500]
const live = ['requested', 'confirmed', 'rescheduled', 'on_the_way', 'checked_in', 'in_service']

type User = { phone: string; name: string }

/** Beauty, Salon & Spa (M11) for the owner of a salon. */
export function BeautyPartner(props: { user: User; onLogout: () => void }) {
  return (
    <Toasts>
      <Owner {...props} />
    </Toasts>
  )
}

/** Finds the salons and shows what fits: the form, the answer of the admin, or the salon. */
function Owner({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { data: salons, error, reload } = useLoad(fetchMine, 60_000, 'beauty-salons')
  const [salonId, setSalonId] = useState<string>()
  const [form, setForm] = useState<'edit' | 'add'>()
  /** Salons whose owner prepares services and staff while they wait. */
  const [entered, setEntered] = useState<readonly string[]>([])
  const close = useCallback(() => setForm(undefined), [])
  useBack(form ? close : undefined)

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Box>
  )
  if (!salons) {
    return (
      <Page title="Infinity Vendor">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }
  const saved = async (id: string) => {
    await reload()
    setSalonId(id)
    close()
  }
  const salon = salons.find(({ id }) => id === salonId) ?? salons[0]
  if (!salon) return <SalonForm onDone={saved} user={user}>{account}</SalonForm>
  if (form) return <SalonForm onBack={close} onDone={saved} salon={form === 'edit' ? salon : undefined} user={user} />

  if (salon.status !== 'approved' && !entered.includes(salon.id)) {
    const isRejected = salon.status === 'rejected'
    return (
      <Page onRefresh={reload} title={salon.name}>
        {salons.length > 1 && <Choices label="Salon" onPress={setSalonId} options={salons.map(({ id, name }) => [id, name] as const)} value={salon.id} />}
        <Box alert={isRejected}>
          <Strong>{isRejected ? 'Please correct your details' : 'Application received'}</Strong>
          <Text tone={isRejected ? 'danger' : 'muted'}>{isRejected ? salon.rejectionReason : 'We are checking your salon. Customers can book with you once an admin approves it.'}</Text>
        </Box>
        <Button label="Add services and staff while you wait" onPress={() => setEntered([...entered, salon.id])} />
        <Button label="Change the details" onPress={() => setForm('edit')} tone="soft" />
        <Button label="Check again" onPress={() => void reload()} tone="soft" />
        {account}
      </Page>
    )
  }
  return <Salon key={salon.id} onAdd={() => setForm('add')} onChoose={setSalonId} onLogout={onLogout} reload={reload} salon={salon} salons={salons} user={user} />
}

function Salon({ salon, salons, user, reload, onChoose, onAdd, onLogout }: {
  salon: OwnedSalonDto
  salons: OwnedSalonDto[]
  user: User
  reload: () => Promise<void>
  onChoose: (id: string) => void
  onAdd: () => void
  onLogout: () => void
}) {
  const [tab, setTab] = useState<Tab>('home')
  const [over, setOver] = useState<Over>()
  const [chair, setChair] = useState<{ chair?: ChairDto | undefined }>()
  const [isLeaving, setLeaving] = useState(false)
  const [date, setDate] = useState(() => dateOf(Date.now()))
  /** Bookings that were opened or whose ringing was stopped. */
  const [quiet, setQuiet] = useState<readonly string[]>([])
  const { act, busy } = useAct()
  const setup = useSetup(salon.id)
  const waiting = useWaiting(salon.id)
  const toPack = useToPack(salon.id)
  const today = useToday()
  const day = useDay(salon.id, tab === 'home' ? today : date)
  const asked = waiting.data ?? []
  // A new time is a new question, so it rings again.
  const keyOf = ({ id, startAt }: AppointmentDto) => `${id}-${startAt}`
  const ringing = asked.filter((visit) => !quiet.includes(keyOf(visit)))
  useRing(ringing.length > 0, RING)

  const close = useCallback(() => setOver(undefined), [])
  const closeChair = useCallback(() => setChair(undefined), [])
  const stay = useCallback(() => setLeaving(false), [])
  useBack(over ? close : undefined)

  const refresh = () => {
    void waiting.reload()
    void day.reload()
  }
  const open = (visit: AppointmentDto) => {
    setQuiet((now) => [...now, keyOf(visit)])
    setOver({ id: visit.id, name: 'visit' })
  }
  const accept = (visit: AppointmentDto) =>
    void act(async () => {
      await api(`${salonPath(salon.id)}/visits/${visit.id}/status`, appointmentSchema, { body: { to: 'confirmed' }, method: 'POST' })
      refresh()
    }, 'Accepted.')

  const setupDone = async () => {
    await setup.reload()
    setOver(undefined)
    setChair(undefined)
  }

  if (over) {
    const salonSaved = async () => {
      await reload()
      refresh()
    }
    if (over.name === 'settings') return <SettingsPage onBack={close} onDone={async () => { await salonSaved(); close() }} salon={salon} />
    if (over.name === 'closeDay') return <CloseDayPage onBack={close} onDone={salonSaved} onOpen={(id) => setOver({ id, name: 'visit' })} salon={salon} />
    if (over.name === 'sales') return <SalesPage onBack={close} salon={salon} />
    if (over.name === 'reviews') return <ReviewsPage onBack={close} salon={salon} />
    if (over.name === 'clinic') return <ClinicPage onBack={close} onDone={async () => { await reload(); close() }} salon={salon} />
    if (over.name === 'orders') return <OrdersPage onBack={() => { void toPack.reload(); close() }} salonId={salon.id} />
    if (over.name !== 'addSalon' && setup.data) {
      if (over.name === 'shop') return <ShopPage onBack={close} salonId={salon.id} services={setup.data.services} />
      if (over.name === 'visit') return <VisitPage id={over.id} key={over.id} onBack={close} onChanged={refresh} salonId={salon.id} setup={setup.data} />
      if (over.name === 'walkIn') return <WalkInPage onBack={close} onBooked={(id) => { refresh(); setOver({ id, name: 'visit' }) }} salonId={salon.id} setup={setup.data} />
      if (over.name === 'service') return <ServiceForm onBack={close} onDone={setupDone} salonId={salon.id} serves={salon.serves} service={over.service} services={setup.data.services} />
      if (over.name === 'staff') return <StaffForm onBack={close} onDone={setupDone} salonId={salon.id} setup={setup.data} staff={over.staff} />
    }
    return (
      <Page onBack={close} title={salon.name}>
        {setup.error ? <Failed error={setup.error} onRetry={() => void setup.reload()} /> : <Loading />}
      </Page>
    )
  }

  const needsSetup = (show: (data: Setup) => ReactNode) =>
    setup.data ? show(setup.data) : setup.error ? <Failed error={setup.error} onRetry={() => void setup.reload()} /> : <Loading />
  const visits = (day.visits ?? []).filter(({ status }) => tab === 'calendar' || live.includes(status))

  return (
    <Page
      bar={<Tabs badges={{ home: asked.length }} onChange={setTab} tabs={tabs} value={tab} />}
      key={tab}
      onRefresh={async () => { await Promise.all([reload(), setup.reload(), waiting.reload(), day.reload(), toPack.reload()]) }}
      overlay={
        isLeaving ? (
          <Sheet onClose={stay} title="Log out of this phone?">
            <Text tone="muted">New bookings will not ring on this phone until you log in again.</Text>
            <Button label="Log out" onPress={onLogout} tone="danger" />
            <Link label="Stay logged in" onPress={stay} />
          </Sheet>
        ) : chair ? (
          <ChairSheet chair={chair.chair} onClose={closeChair} onDone={setupDone} salonId={salon.id} />
        ) : undefined
      }
      tail={tab === 'calendar' ? <DayStepper date={date} light onChange={setDate} today={today} /> : undefined}
      title={tab === 'home' ? salon.name : tabs.find(([id]) => id === tab)![1]}
    >
      {salon.status !== 'approved' && <Text tone="danger">This salon is waiting for approval. Customers cannot see it yet.</Text>}
      {salon.status === 'approved' && !salon.isActive && <Text tone="danger">This salon was switched off by an admin. Please contact support.</Text>}

      {tab === 'home' && (
        <>
          {!salon.isAcceptingBookings && (
            <Box alert>
              <Strong>You take no bookings now</Strong>
              <Link label="Change it in the salon settings" onPress={() => setOver({ name: 'settings' })} />
            </Box>
          )}
          {setup.data && <Checklist onGo={setTab} setup={setup.data} />}
          {asked.length > 0 && (
            <>
              <Row>
                <Fill><Heading>Waiting for your answer</Heading></Fill>
                {ringing.length > 0 && <Link label="Stop ringing" onPress={() => setQuiet((now) => [...now, ...ringing.map(keyOf)])} />}
              </Row>
              {asked.map((visit) => <VisitCard busy={busy} key={visit.id} onAccept={() => accept(visit)} onOpen={() => open(visit)} visit={visit} withDay />)}
            </>
          )}
          {waiting.error && <Text tone="danger">{waiting.error}</Text>}
          {toPack.data && toPack.data.length > 0 && (
            <Box alert onPress={() => setOver({ name: 'orders' })}>
              <Strong>{plural(toPack.data.length, 'product order')} to pack</Strong>
              <Text size="caption" tone="muted">Tap to see what customers will collect.</Text>
            </Box>
          )}
          <Button label="Walk-in customer" onPress={() => setOver({ name: 'walkIn' })} />
          <Heading>Today</Heading>
        </>
      )}
      {tab === 'calendar' && <Button label="Walk-in customer" onPress={() => setOver({ name: 'walkIn' })} tone="soft" />}
      {(tab === 'home' || tab === 'calendar') && (
        !day.visits ? day.error ? <Failed error={day.error} onRetry={() => void day.reload()} /> : <Loading />
        : visits.length ? visits.map((visit) => <VisitCard key={visit.id} onOpen={() => open(visit)} visit={visit} />)
        : <Empty icon={CalendarDays}>{tab === 'home' ? 'No open visits today.' : 'No visits on this day.'}</Empty>
      )}
      {tab === 'services' && needsSetup(({ services }) => (
        <>
          <Button label="Add a service" onPress={() => setOver({ name: 'service' })} />
          {!services.length && <Empty icon={Scissors}>Add what you offer, with prices and times.</Empty>}
          {services.map((service) => (
            <Box key={service.id} onPress={() => setOver({ name: 'service', service })}>
              <Row>
                <Thumb icon={Scissors} image={photoUrl(service.image)} size={52} />
                <Fill>
                  <Strong>{service.name}</Strong>
                  <Text size="caption" tone="muted">{categoryNames[service.category]} · {service.options.length > 1 ? 'from ' : ''}{rupees(fromPrice(service))} · {plural(service.options.length, 'price')}</Text>
                </Fill>
                {!service.isActive ? <Tag label="Off" /> : service.comboOf.length ? <Tag label="Combo" tone="info" /> : null}
              </Row>
            </Box>
          ))}
        </>
      ))}
      {tab === 'team' && needsSetup((data) => <Team onChair={(one) => setChair({ chair: one })} onStaff={(staff) => setOver({ name: 'staff', staff })} setup={data} />)}
      {tab === 'more' && <More onChoose={onChoose} onLogout={() => setLeaving(true)} onOpen={(name) => (name === 'addSalon' ? onAdd() : setOver({ name }))} salon={salon} salons={salons} user={user} />}
    </Page>
  )
}

const steps = {
  chairs: ['Add a chair', 'team', 'Every visit needs a place'],
  rooms: ['Add a room', 'team', 'Spa and laser are only booked in a room'],
  services: ['Add your services', 'services', 'With prices and times'],
  staff: ['Add staff and what they can do', 'team', 'Nobody can be booked yet'],
} as const

/** What a new salon still has to do before anybody can book. */
function Checklist({ setup, onGo }: { setup: Setup; onGo: (tab: Tab) => void }) {
  const missing = missingSteps(setup)
  if (!missing.length) return null
  return (
    <Card title="Before customers can book">
      {missing.map((step) => {
        const [title, tab, sub] = steps[step]
        return <MenuRow icon={tab === 'team' ? UsersRound : Scissors} key={step} onPress={() => onGo(tab)} sub={sub} title={title} />
      })}
    </Card>
  )
}
