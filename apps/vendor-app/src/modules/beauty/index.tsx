import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { appointmentSchema, ownedSalonSchema, saleSchema } from '@shared/contracts/beauty'
import type { AppointmentDto, ChairDto, OwnedSalonDto, OwnedStaffDto, SaleDto, SalonStep, ServiceDto } from '@shared/contracts/beauty'
import { CalendarDays, House, Menu, Scissors, UsersRound } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Heading, Link, Loading, MenuRow, Page, Sheet, SkinProvider, Strong, Tabs, Text, Toasts, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { BookingPopup } from './BookingPopup'
import { ClinicPage } from './Clinic'
import { salonPath, useDay, useEverything, useSetup, useToPack } from './data'
import type { Setup } from './data'
import { Everything } from './Everything'
import { HomeBackdrop, HomeHeader, HomeHero, NextCard, QuickActions } from './Home'
import { useIncoming } from './incoming'
import { AddButton, Steps, WeekStrip } from './look'
import { askKey, dateOf, missingSteps, nextUp, refusal } from './model'
import type { Part } from './model'
import { CloseDayPage, More, ReviewsPage, SalesPage, SettingsPage } from './More'
import type { MorePage } from './More'
import { WithdrawPage } from './Withdraw'
import { OrderPopup } from './OrderPopup'
import { OrdersPage } from './Orders'
import { useAct, useBack, useToday } from './parts'
import { SalonForm } from './SalonForm'
import { ServiceForm } from './ServiceForm'
import { Services } from './Services'
import { ShopPage } from './Shop'
import { skin } from './skin'
import { ChairSheet, StaffForm, Team } from './Team'
import type { TeamPart } from './Team'
import { VisitCard } from './VisitCard'
import { VisitPage } from './VisitPage'
import { WalkInPage } from './WalkIn'

const fetchMine = () => api('/beauty/partner/salons', z.array(ownedSalonSchema))
const tabs = [['home', 'Home', House], ['calendar', 'Calendar', CalendarDays], ['services', 'Services', Scissors], ['team', 'Team', UsersRound], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs. */
type Over =
  | { name: 'visit'; id: string }
  | { name: 'order'; id: string }
  | { name: 'service'; service?: ServiceDto | undefined }
  | { name: 'staff'; staff?: OwnedStaffDto | undefined }
  | { name: MorePage | 'walkIn' }
/** Long, short, long, and again. */
const RING = [0, 800, 500, 800, 500]
const live = ['requested', 'confirmed', 'rescheduled', 'on_the_way', 'checked_in', 'in_service']

type User = { phone: string; name: string }

/** Beauty, Salon & Spa (M11) for the owner of a salon. */
export function BeautyPartner(props: { user: User; onLogout: () => void }) {
  return (
    <SkinProvider value={skin}>
      <Toasts>
        <Owner {...props} />
      </Toasts>
    </SkinProvider>
  )
}

/** Finds the salons and shows what fits: the form, the answer of the admin, or the salon. A new booking of any salon comes up over all of it. */
function Owner({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { data: salons, error, reload } = useLoad(fetchMine, 60_000, 'beauty-salons')
  const [salonId, setSalonId] = useState<string>()
  const [form, setForm] = useState<'edit' | 'add'>()
  /** Salons whose owner prepares services and staff while they wait. */
  const [entered, setEntered] = useState<readonly string[]>([])
  const close = useCallback(() => setForm(undefined), [])
  useBack(form ? close : undefined)
  const incoming = useIncoming(salons?.some(({ status }) => status === 'approved') ?? false)
  const { act, busy } = useAct()
  /** Goes up with every answer, so the open salon reads its day again. */
  const [answers, setAnswers] = useState(0)
  /** The page that was opened from a popup. */
  const [jump, setJump] = useState<{ salonId: string; over: Over; turn: number }>()
  useRing(incoming.fresh.length + incoming.freshOrders.length > 0, RING)

  const answer = async (visit: AppointmentDto, step: SalonStep, done: string) => {
    const worked = await act(async () => {
      await api(`${salonPath(visit.salon.id)}/visits/${visit.id}/status`, appointmentSchema, { body: step, method: 'POST' })
      incoming.remove(visit)
      setAnswers((now) => now + 1)
    }, done)
    // The customer may have cancelled it in the meantime.
    if (!worked) void incoming.reload()
    return worked
  }
  const rejectOrder = async (sale: SaleDto, reason: string) => {
    const worked = await act(async () => {
      await api(`${salonPath(sale.salon.id)}/sales/${sale.id}/cancel`, saleSchema, { body: { reason }, method: 'POST' })
      incoming.putAwayOrder(sale, true)
      setAnswers((now) => now + 1)
    }, 'Order rejected. The customer sees your reason.')
    void incoming.reloadOrders()
    return worked
  }
  /** Opens a page over the salon it belongs to, whatever is open now. */
  const jumpTo = (id: string, over: Over) => {
    setForm(undefined)
    setSalonId(id)
    setJump((now) => ({ over, salonId: id, turn: (now?.turn ?? 0) + 1 }))
  }
  const choose = (id: string) => {
    setJump(undefined)
    setSalonId(id)
  }

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Box>
  )
  const page = () => {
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
      choose(id)
      close()
    }
    const salon = salons.find(({ id }) => id === salonId) ?? salons[0]
    if (!salon) return <SalonForm onDone={saved} user={user}>{account}</SalonForm>
    if (form) return <SalonForm onBack={close} onDone={saved} salon={form === 'edit' ? salon : undefined} user={user} />

    if (salon.status !== 'approved' && !entered.includes(salon.id)) {
      const isRejected = salon.status === 'rejected'
      return (
        <Page onRefresh={reload} title={salon.name}>
          {salons.length > 1 && <Choices label="Salon" onPress={choose} options={salons.map(({ id, name }) => [id, name] as const)} value={salon.id} />}
          <Box alert={isRejected}>
            <Strong>{isRejected ? 'Please correct your details' : 'We are checking your salon'}</Strong>
            {!isRejected && <Steps at={1} names={['Sent', 'Checked', 'Open for booking']} />}
            <Text tone={isRejected ? 'danger' : 'muted'}>{isRejected ? salon.rejectionReason : 'Customers can book with you once an admin approves it. You can prepare everything now.'}</Text>
          </Box>
          <Button label="Add services and staff while you wait" onPress={() => setEntered([...entered, salon.id])} />
          <Button label="Change the details" onPress={() => setForm('edit')} tone="soft" />
          <Button label="Check again" onPress={() => void reload()} tone="soft" />
          {account}
        </Page>
      )
    }
    const opened = jump?.salonId === salon.id ? jump : undefined
    return (
      <Salon
        answers={answers}
        asked={incoming.asked.filter((visit) => visit.salon.id === salon.id)}
        askedError={incoming.error}
        busy={busy}
        key={`${salon.id}-${opened?.turn ?? 0}`}
        onAccept={(visit) => void answer(visit, { to: 'confirmed' }, 'Booking accepted.')}
        onAdd={() => setForm('add')}
        onChoose={choose}
        onLogout={onLogout}
        onSeen={incoming.putAway}
        reload={async () => { await Promise.all([reload(), incoming.reload()]) }}
        salon={salon}
        salons={salons}
        startWith={opened?.over}
        user={user}
      />
    )
  }

  const { next } = incoming
  const order = next ? undefined : incoming.freshOrders[0]
  return (
    <View style={{ flex: 1 }}>
      {page()}
      {next && (
        <BookingPopup
          busy={busy}
          key={`${askKey(next)}-${incoming.isRejecting}`}
          more={Math.max(0, incoming.fresh.length + incoming.freshOrders.length - 1)}
          onAccept={() => answer(next, { to: 'confirmed' }, 'Booking accepted.')}
          onClose={() => incoming.putAway(next)}
          onReject={(reason) => answer(next, { reason, to: refusal(next.status) }, 'Booking rejected. The customer sees your reason.')}
          onView={() => {
            incoming.putAway(next)
            jumpTo(next.salon.id, { id: next.id, name: 'visit' })
          }}
          startWithReason={incoming.isRejecting}
          visit={next}
          withSalon={(salons?.length ?? 0) > 1}
        />
      )}
      {order && (
        <OrderPopup
          busy={busy}
          key={order.id}
          more={incoming.freshOrders.length - 1}
          onAccept={() =>
            act(async () => {
              incoming.putAwayOrder(order, true)
              setAnswers((now) => now + 1)
            }, 'Order accepted. Pack it, then tap "Packed and ready" under Orders.')
          }
          onClose={() => incoming.putAwayOrder(order, false)}
          onReject={(reason) => rejectOrder(order, reason)}
          onView={() => {
            incoming.putAwayOrder(order, false)
            jumpTo(order.salon.id, { name: 'orders' })
          }}
          sale={order}
          withSalon={(salons?.length ?? 0) > 1}
        />
      )}
    </View>
  )
}

function Salon({ salon, salons, user, asked, askedError, answers, busy, startWith, reload, onAccept, onSeen, onChoose, onAdd, onLogout }: {
  salon: OwnedSalonDto
  salons: OwnedSalonDto[]
  user: User
  /** Bookings of this salon that wait for an answer. */
  asked: AppointmentDto[]
  askedError: string | undefined
  answers: number
  busy: boolean
  /** The page that is open from the start. */
  startWith: Over | undefined
  reload: () => Promise<void>
  onAccept: (visit: AppointmentDto) => void
  /** It was opened, so it no longer rings. */
  onSeen: (visit: AppointmentDto) => void
  onChoose: (id: string) => void
  onAdd: () => void
  onLogout: () => void
}) {
  const [tab, setTab] = useState<Tab>('home')
  const [team, setTeam] = useState<TeamPart>('staff')
  const [over, setOver] = useState<Over | undefined>(startWith)
  const [chair, setChair] = useState<{ chair?: ChairDto | undefined }>()
  const [isLeaving, setLeaving] = useState(false)
  const [date, setDate] = useState(() => dateOf(Date.now()))
  const setup = useSetup(salon.id)
  const toPack = useToPack(salon.id)
  const all = useEverything(salon.id, tab === 'home')
  const [part, setPart] = useState<Part>('all')
  const today = useToday()
  const now = useNow()
  const day = useDay(salon.id, tab === 'home' ? today : date)
  const readDay = day.reload
  const readOrders = toPack.reload
  const readAll = all.reload
  useEffect(() => {
    if (!answers) return
    void readDay()
    void readOrders()
    void readAll()
  }, [answers, readAll, readDay, readOrders])

  const close = useCallback(() => setOver(undefined), [])
  const closeChair = useCallback(() => setChair(undefined), [])
  const stay = useCallback(() => setLeaving(false), [])
  useBack(over ? close : undefined)

  const refresh = () => {
    void reload()
    void day.reload()
    void all.reload()
  }
  const open = (visit: AppointmentDto) => {
    onSeen(visit)
    setOver({ id: visit.id, name: 'visit' })
  }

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
    if (over.name === 'withdraw') return <WithdrawPage onBack={close} />
    if (over.name === 'sales') return <SalesPage onBack={close} salon={salon} />
    if (over.name === 'reviews') return <ReviewsPage onBack={close} salon={salon} />
    if (over.name === 'clinic') return <ClinicPage onBack={close} onDone={async () => { await reload(); close() }} salon={salon} />
    if (over.name === 'orders' || over.name === 'order') return <OrdersPage onBack={() => { void toPack.reload(); void all.reload(); close() }} only={over.name === 'order' ? over.id : undefined} salonId={salon.id} />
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
  const next = tab === 'home' ? nextUp(visits, now) : undefined
  // Those that wait for an answer and the next one have cards of their own.
  const rest = tab === 'home' ? visits.filter((visit) => visit.id !== next?.id && !asked.some(({ id }) => id === visit.id)) : visits
  const add =
    tab === 'calendar' ? <AddButton label="Walk-in" onPress={() => setOver({ name: 'walkIn' })} />
    : tab === 'services' && setup.data ? <AddButton label="Add service" onPress={() => setOver({ name: 'service' })} />
    : tab === 'team' && setup.data ? <AddButton label={team === 'staff' ? 'Add person' : 'Add chair or room'} onPress={() => (team === 'staff' ? setOver({ name: 'staff' }) : setChair({}))} />
    : undefined

  return (
    <Page
      float={add}
      backdrop={tab === 'home' ? <HomeBackdrop /> : undefined}
      header={tab === 'home' ? <HomeHeader onChanged={reload} salon={salon} /> : undefined}
      key={tab}
      onRefresh={async () => { await Promise.all([reload(), setup.reload(), day.reload(), toPack.reload(), all.reload()]) }}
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
      tabs={<Tabs badges={{ home: asked.length }} onChange={setTab} tabs={tabs} value={tab} />}
      tail={tab === 'calendar' ? <WeekStrip date={date} onChange={setDate} today={today} /> : undefined}
      title={tabs.find(([id]) => id === tab)![1]}
    >
      {tab !== 'home' && salon.status !== 'approved' && <Text tone="danger">This salon is waiting for approval. Customers cannot see it yet.</Text>}

      {tab === 'home' && (
        <>
          <HomeHero date={today} salon={salon} visits={day.visits} />
          <QuickActions onOpen={(name) => setOver({ name })} toPack={toPack.data?.length ?? 0} />
          {setup.data && <Checklist onGo={setTab} setup={setup.data} />}
          {asked.length > 0 && (
            <>
              <Heading>Waiting for your answer</Heading>
              {asked.map((visit) => <VisitCard busy={busy} key={visit.id} onAccept={() => onAccept(visit)} onOpen={() => open(visit)} visit={visit} withDay />)}
            </>
          )}
          {/* What the server said is of no use to the owner. That new bookings may not ring is. */}
          {askedError && <Text tone="danger">New bookings cannot be checked right now. We keep trying.</Text>}
          {next && <NextCard onOpen={() => open(next)} visit={next} />}
          {rest.length > 0 && <Heading>{next ? 'Later today' : 'Today'}</Heading>}
        </>
      )}
      {(tab === 'home' || tab === 'calendar') && (
        !day.visits ? day.error ? <Failed error={day.error} onRetry={() => void day.reload()} /> : <Loading />
        : rest.length ? rest.map((visit) => <VisitCard key={visit.id} onOpen={() => open(visit)} visit={visit} />)
        : next || (tab === 'home' && asked.length > 0) ? null
        : tab === 'home' ? <Text tone="muted">Nobody is booked for the rest of today.</Text>
        : <Empty icon={CalendarDays}>No visits on this day.</Empty>
      )}
      {tab === 'home' && <Everything list={all} onPart={setPart} onSale={({ id }) => setOver({ id, name: 'order' })} onVisit={open} part={part} />}
      {tab === 'services' && needsSetup(({ services }) => <Services onOpen={(service) => setOver({ name: 'service', service })} services={services} />)}
      {tab === 'team' && needsSetup((data) => <Team onChair={(one) => setChair({ chair: one })} onPart={setTeam} onStaff={(staff) => setOver({ name: 'staff', staff })} part={team} setup={data} today={today} />)}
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
