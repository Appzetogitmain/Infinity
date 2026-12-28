import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler } from 'react-native'
import { walkSchema } from '@shared/contracts/pet-care'
import { ownedProviderSchema, partnerBookingSchema, providerSummarySchema, walkOfferSchema } from '@shared/contracts/pet-care/partner'
import type { OwnedProviderDto, OwnedServiceDto } from '@shared/contracts/pet-care/partner'
import { BedDouble, CalendarCheck, Dog, House, Menu, Scissors, Wallet } from 'lucide-react-native'
import { staySchema } from '@shared/contracts/pet-care/stays'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Fill, Heading, Loading, MenuRow, Page, Row, Strong, Tabs, Text, Toggle, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { BookingCard, BookingPage, Bookings, bookingFilters } from './Bookings'
import type { BookingFilter } from './Bookings'
import { EarningsPage } from './Earnings'
import { HoursPage, ServiceForm, Services } from './Services'
import { CalendarPage, SpacesPage, StayCard, StayPage, Stays } from './Stays'
import { WalkCard, WalkPage, Walks } from './Walks'
import { addDays, isOpen, isStaying, isTracked, today } from './model'
import { useTracking } from './tracking'
import { whyOf } from './why'

type Tab = 'home' | 'bookings' | 'walks' | 'stays' | 'services' | 'more'
/** A page over the tabs. */
type Over = { name: 'booking' | 'walk' | 'stay'; id: string } | { name: 'service'; service?: OwnedServiceDto | undefined } | { name: 'hours' | 'earnings' | 'spaces' | 'calendar' }
/** Long, short, long, and again. */
const RING = [0, 800, 500, 800, 500]
const nothing = () => Promise.resolve([])

/** The day of an approved partner: what waits, who comes, and the services behind it. */
export function Work({ provider, about, more, onChanged }: { provider: OwnedProviderDto; about: ReactNode; more: ReactNode; onChanged: () => Promise<unknown> }) {
  const path = `/pet-care/partner/providers/${provider.id}`
  const isWalker = provider.works.includes('walking')
  const hasBookings = provider.works.some((work) => work === 'veterinary' || work === 'grooming')
  const isHost = provider.works.some((work) => work === 'boarding' || work === 'daycare')
  const [tab, setTab] = useState<Tab>('home')
  const [filter, setFilter] = useState<BookingFilter>('new')
  const [over, setOver] = useState<Over>()
  /** New work whose ringing was stopped or that was opened. */
  const [quiet, setQuiet] = useState<readonly string[]>([])
  const close = useCallback(() => setOver(undefined), [])

  const loadBookings = useCallback(
    () => (hasBookings ? api(`${path}/bookings?from=${addDays(today(), -60)}&to=${addDays(today(), 366)}`, z.array(partnerBookingSchema)) : nothing()), [path, hasBookings]
  )
  const loadWalks = useCallback(() => (isWalker ? api(`${path}/walks`, z.array(walkSchema)) : nothing()), [path, isWalker])
  const loadOffers = useCallback(() => (isWalker ? api(`${path}/walk-offers`, z.array(walkOfferSchema)) : nothing()), [path, isWalker])
  const loadStays = useCallback(() => (isHost ? api(`${path}/stays`, z.array(staySchema)) : nothing()), [path, isHost])
  const loadSummary = useCallback(() => api(`${path}/summary`, providerSummarySchema), [path])
  // Asked for here, whichever page is open, so that new work always rings.
  const bookings = useLoad(loadBookings, 15_000)
  const walks = useLoad(loadWalks, 30_000)
  const offers = useLoad(loadOffers, 10_000)
  const stays = useLoad(loadStays, 20_000)
  const summary = useLoad(loadSummary, 60_000)
  const reload = () => Promise.all([bookings.reload(), walks.reload(), offers.reload(), stays.reload(), summary.reload()])

  const waiting = [
    ...(bookings.data ?? []).filter(({ status }) => status === 'requested').map(({ id }) => id),
    ...(offers.data ?? []).map(({ id }) => id),
    ...(stays.data ?? []).filter(({ status }) => status === 'requested').map(({ id }) => id),
  ]
  const ringing = waiting.filter((id) => !quiet.includes(id))
  useRing(ringing.length > 0, RING)
  useTracking(provider.id, walks.data?.filter(({ status }) => isTracked(status)).map(({ id }) => id))

  useEffect(() => {
    if (!over) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => button.remove()
  }, [over, close])
  const open = (name: 'booking' | 'walk' | 'stay', id: string) => {
    setQuiet((now) => [...now, id])
    setOver({ id, name })
  }

  if (over?.name === 'booking') return <BookingPage id={over.id} key={over.id} onBack={close} onChanged={reload} path={path} />
  if (over?.name === 'walk') return <WalkPage id={over.id} key={over.id} onBack={close} onChanged={reload} path={path} />
  if (over?.name === 'stay') return <StayPage id={over.id} key={over.id} onBack={close} onChanged={reload} path={path} />
  if (over?.name === 'spaces') return <SpacesPage onBack={close} path={path} provider={provider} />
  if (over?.name === 'calendar') return <CalendarPage onBack={close} path={path} />
  if (over?.name === 'service') return <ServiceForm onBack={close} onDone={close} path={path} provider={provider} service={over.service} />
  if (over?.name === 'hours') return <HoursPage onBack={close} path={path} provider={provider} />
  if (over?.name === 'earnings') return <EarningsPage onBack={close} path={path} />

  const tabs = [
    ['home', 'Today', House] as const,
    ...(hasBookings ? [['bookings', 'Bookings', CalendarCheck] as const] : []),
    ...(isWalker ? [['walks', 'Walks', Dog] as const] : []),
    ...(isHost ? [['stays', 'Stays', BedDouble] as const] : []),
    ...(hasBookings ? [['services', 'Services', Scissors] as const] : []),
    ['more', 'More', Menu] as const,
  ]
  const todays = (bookings.data ?? []).filter(({ status, startsAt }) => status !== 'requested' && isOpen(status) && today(new Date(startsAt)) <= today())
  const walksNow = (walks.data ?? []).filter(({ status, startsAt }) => isOpen(status) && today(new Date(startsAt)) <= today())
  /** Those who are here, come today, or wait for an update. */
  const staysNow = (stays.data ?? []).filter(({ status, firstDay }) => isStaying(status) || (status === 'confirmed' && firstDay <= today()))
  const isLoading = !bookings.data || !walks.data || !stays.data
  const problem = bookings.error ?? walks.error ?? stays.error
  return (
    <Page
      key={tab}
      onRefresh={() => Promise.all([reload(), onChanged()])}
      tail={tab === 'bookings' ? <Choices inBar label="Show" onPress={setFilter} options={bookingFilters} value={filter} /> : undefined}
      tabs={<Tabs badges={{ bookings: (bookings.data ?? []).filter(({ status }) => status === 'requested').length, stays: (stays.data ?? []).filter(({ status }) => status === 'requested').length, walks: offers.data?.length ?? 0 }} onChange={setTab} tabs={tabs} value={tab} />}
      title={tab === 'home' ? provider.name : tabs.find(([id]) => id === tab)![1]}
    >
      {ringing.length > 0 && (
        <Box alert>
          <Strong>{ringing.length === 1 ? 'New work waits for your answer' : `${ringing.length} new requests wait for your answer`}</Strong>
          <Button
            label="See it"
            onPress={() => {
              setQuiet((now) => [...now, ...ringing])
              setFilter('new')
              setTab((offers.data ?? []).some(({ id }) => id === ringing[0]) ? 'walks' : (stays.data ?? []).some(({ id }) => id === ringing[0]) ? 'stays' : 'bookings')
            }}
          />
          <Button label="Stop ringing" onPress={() => setQuiet((now) => [...now, ...ringing])} tone="soft" />
        </Box>
      )}
      {tab === 'home' && (
        <>
          {about}
          <Accepting onChanged={onChanged} provider={provider} />
          {summary.data && (
            <Box>
              <Row>
                {hasBookings && <Fill><Text size="title">{summary.data.today}</Text><Text size="caption" tone="muted">visits today</Text></Fill>}
                {hasBookings && <Fill><Text size="title">{summary.data.petsHereNow}</Text><Text size="caption" tone="muted">pets here now</Text></Fill>}
                {isWalker && <Fill><Text size="title">{summary.data.walksToday}</Text><Text size="caption" tone="muted">walks today</Text></Fill>}
                {isHost && <Fill><Text size="title">{summary.data.staying}</Text><Text size="caption" tone="muted">pets staying</Text></Fill>}
                {isHost && <Fill><Text size="title">{summary.data.missingUpdates}</Text><Text size="caption" tone="muted">updates missing</Text></Fill>}
              </Row>
            </Box>
          )}
          <Heading>Today</Heading>
          {isLoading && !problem && <Loading />}
          {problem ? <Text tone="danger">{problem}</Text> : null}
          {!isLoading && todays.length + walksNow.length + staysNow.length === 0 && <Empty icon={CalendarCheck}>Nothing planned for today.</Empty>}
          {todays.map((booking) => <BookingCard booking={booking} key={booking.id} onPress={() => open('booking', booking.id)} />)}
          {walksNow.map((walk) => <WalkCard key={walk.id} onPress={() => open('walk', walk.id)} walk={walk} />)}
          {staysNow.map((stay) => <StayCard key={stay.id} onPress={() => open('stay', stay.id)} stay={stay} />)}
        </>
      )}
      {tab === 'bookings' && <Bookings bookings={bookings.data} error={bookings.error} filter={filter} onOpen={(id) => open('booking', id)} onRetry={() => void bookings.reload()} />}
      {tab === 'walks' && <Walks error={offers.error ?? walks.error} offers={offers.data} onChanged={reload} onOpen={(id) => open('walk', id)} path={path} walks={walks.data} />}
      {tab === 'stays' && <Stays error={stays.error} onCalendar={() => setOver({ name: 'calendar' })} onOpen={(id) => open('stay', id)} onSpaces={() => setOver({ name: 'spaces' })} stays={stays.data} />}
      {tab === 'services' && <Services onHours={() => setOver({ name: 'hours' })} onOpen={(service) => setOver({ name: 'service', service })} path={path} />}
      {tab === 'more' && (
        <>
          <Box><MenuRow icon={Wallet} onPress={() => setOver({ name: 'earnings' })} sub="What you earned and what we pay you" title="Earnings" /></Box>
          {more}
        </>
      )}
    </Page>
  )
}

function Accepting({ provider, onChanged }: { provider: OwnedProviderDto; onChanged: () => Promise<unknown> }) {
  const say = useSay()
  const [busy, run] = useBusy()
  const change = (isAccepting: boolean) =>
    run(async () => {
      try {
        await api(`/pet-care/partner/providers/${provider.id}/accepting`, ownedProviderSchema, { body: { isAccepting }, method: 'PUT' })
        await onChanged()
      } catch (e) {
        say(whyOf(e))
      }
    })
  return (
    <Box>
      <Row>
        <Fill>
          <Strong>Take new bookings</Strong>
          <Text size="caption" tone="muted">Switch it off when you are full or away.</Text>
        </Fill>
        <Toggle disabled={busy} label="Take new bookings" onChange={(value) => void change(value)} value={provider.isAccepting} />
      </Row>
    </Box>
  )
}
