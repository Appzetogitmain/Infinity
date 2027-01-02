import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, StatusBar, StyleSheet, Vibration, View } from 'react-native'
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { taxiConfigSchema } from '@shared/contracts/mobility'
import { EarningsScreen } from './src/EarningsScreen'
import { HomeScreen } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { RequestBar } from './src/RequestBar'
import { RequestsScreen } from './src/RequestsScreen'
import { ReviewScreen } from './src/ReviewScreen'
import { FirstJobsScreen, ServicesScreen } from './src/ServicesScreen'
import { SignUpScreen } from './src/SignUpScreen'
import { Splash } from './src/Splash'
import { TabBar } from './src/TabBar'
import type { Tab } from './src/TabBar'
import { TopBar } from './src/TopBar'
import { api, onSessionExpired } from './src/api'
import { clearSession, loadDriver, loadSession, saveAskedForJobs, saveSession, wasAskedForJobs } from './src/auth'
import type { Driver, Session } from './src/auth'
import { DeliveryPage } from './src/delivery/DeliveryPage'
import { DeliveryHelp, DeliveryTicket } from './src/delivery/Help'
import { DeliveryDetail, DeliveryHistory } from './src/delivery/History'
import { addSums, describe as describeDelivery, isOver as isDeliveryOver, names, ringKey } from './src/delivery/model'
import type { DeliveryRoute } from './src/delivery/model'
import { useDelivery } from './src/delivery/useDelivery'
import { useDeliveryMoney } from './src/delivery/useDeliveryMoney'
import { Chat } from './src/modules/mobility/Chat'
import { Help, Invite, Safety, Ticket } from './src/modules/mobility/Support'
import { CurrentTrip, TripPage } from './src/modules/mobility/Trip'
import { Trips } from './src/modules/mobility/Trips'
import { describe as describeTrip, isOver, isUnpaid } from './src/modules/mobility/model'
import { TaxiProvider } from './src/modules/mobility/store'
import type { Route } from './src/modules/mobility/store'
import { useRides } from './src/modules/mobility/useRides'
import { modeOfService } from './src/mode'
import type { Mode } from './src/mode'
import { useOrderRing } from './src/orderSound'
import { RequestCardPrompt, forgetRequestCard, useCardMode, useOnlineService } from './src/requestCard'
import { keepOrder } from './src/requests'
import { Page, State } from './src/parts'
import { color, useBack } from './src/ui'
import { useAlerts } from './src/useAlerts'
import { useDuty } from './src/useDuty'
import { useEarnings } from './src/useEarnings'
import { messageOf, useLoad } from './src/useLoad'
import { useMode } from './src/useMode'

export default function App() {
  const [session, setSession] = useState<Session | null>() // undefined while it loads
  const [showSplash, setShowSplash] = useState(true)
  const hideSplash = useCallback(() => setShowSplash(false), [])
  const [preloaded, setPreloaded] = useState<Driver | null>() // fetched while the splash plays

  const logout = useCallback(async () => {
    try {
      await clearSession()
    } catch {
      return Alert.alert('Could not log out', 'Please try again.')
    }
    forgetRequestCard()
    setPreloaded(undefined) // the next login may be someone else
    setSession(null)
  }, [])

  useEffect(() => {
    onSessionExpired(() => void logout())
    loadSession()
      .catch(() => null)
      .then((saved) => {
        setSession(saved)
        // So no loader follows the splash. If this fails, the first screen asks again and says why.
        if (saved) loadDriver().then(setPreloaded, () => undefined)
      })
  }, [logout])

  const login = (next: Session) => {
    setSession(next)
    // Failing to save only means a new login after the app restarts.
    saveSession(next).catch(() => undefined)
  }

  const screen = () => {
    if (session === undefined) return null
    if (session === null) return <LoginScreen onLogin={login} />
    return <Member initial={preloaded} onLogout={() => void logout()} session={session} />
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      {/* The first screen waits for the splash, which would hide its opening animation. */}
      <View style={styles.root}>{!showSplash && screen()}</View>
      {showSplash && <Splash onDone={hideSplash} />}
    </SafeAreaProvider>
  )
}

/** Someone who is logged in: applies, waits for our team, or drives. */
function Member({ initial, session, onLogout }: { initial: Driver | null | undefined; session: Session; onLogout: () => void }) {
  const [driver, setDriver] = useState(initial) // null before they have applied
  const [error, setError] = useState('')
  const [isChanging, setIsChanging] = useState(false)
  const isWaiting = driver?.status === 'pending'
  const [asked, setAsked] = useState<boolean>() // undefined while the phone is read
  const approvedId = driver?.status === 'approved' ? driver.accountId : undefined
  useEffect(() => {
    if (approvedId) wasAskedForJobs(approvedId).then(setAsked, () => setAsked(false))
  }, [approvedId])

  const load = useCallback(
    () =>
      loadDriver().then(
        (found) => {
          setDriver(found)
          setError('')
        },
        (e: unknown) => setError(messageOf(e))
      ),
    []
  )
  useEffect(() => {
    void load()
    if (!isWaiting) return
    const timer = setInterval(() => void load(), 15_000)
    return () => clearInterval(timer)
  }, [isWaiting, load])

  if (driver === undefined) {
    return (
      <Page title="Infinity Captain">
        <State error={error} onRetry={() => void load()} />
      </Page>
    )
  }
  if (driver === null || isChanging) {
    return (
      <SignUpScreen
        driver={driver}
        onApplied={(next) => {
          setDriver(next)
          setIsChanging(false)
        }}
        onLeave={driver ? () => setIsChanging(false) : onLogout}
      />
    )
  }
  if (driver.status !== 'approved') {
    return <ReviewScreen driver={driver} onChange={() => setIsChanging(true)} onLogout={onLogout} />
  }
  if (asked === undefined) return null
  if (!asked) {
    return (
      <FirstJobsScreen
        driver={driver}
        onDone={(next) => {
          setDriver(next)
          setAsked(true)
          // Failing to save only means the question comes once more.
          saveAskedForJobs(next.accountId).catch(() => undefined)
        }}
        onSkip={() => setAsked(true)}
      />
    )
  }
  return <Approved driver={driver} onDriver={setDriver} onLogout={onLogout} onRefused={load} session={session} />
}

const fetchConfig = () => api('/mobility/driver/config', taxiConfigSchema)
const RING = [0, 500, 250, 500, 250, 500, 1200]
const none = { count: 0, paise: 0 }

function Approved({
  driver,
  session,
  onDriver,
  onRefused,
  onLogout,
}: {
  driver: Driver
  session: Session
  onDriver: (driver: Driver) => void
  onRefused: () => Promise<void>
  onLogout: () => void
}) {
  const duty = useDuty(driver, onDriver, onRefused)
  useOnlineService(duty.isOnline, session.token)
  // One job at a time: no ride offers during a delivery, and no delivery requests during a ride.
  const [isDelivering, setIsDelivering] = useState(true) // until the app knows
  const rides = useRides(duty.isOnline && !isDelivering)
  const { ride, show } = rides
  const isOnRide = ride !== null && !isOver(ride)
  // Rides or Delivery. Only the chosen half shows requests and rings.
  const [mode, setMode] = useMode()
  useCardMode(mode)
  const deliveries = useDelivery(duty.isOnline, rides.isReady && !isOnRide && mode === 'delivery')
  const delivery = deliveries.current
  const hasDelivery = delivery !== null && !isDeliveryOver(delivery)
  if (isDelivering !== (!deliveries.isReady || hasDelivery)) setIsDelivering(!deliveries.isReady || hasDelivery)
  const offers = isDelivering ? [] : rides.offers.filter((offer) => modeOfService(offer.service) === mode)
  const tripMode = ride ? modeOfService(ride.service) : undefined
  // A running trip or delivery keeps its half chosen, also when it is found after a restart.
  const jobMode: Mode | undefined = isOnRide
    ? tripMode
    : hasDelivery
      ? 'delivery'
      : ride && isUnpaid(ride)
        ? tripMode
        : undefined
  if (jobMode && jobMode !== mode) setMode(jobMode)

  const trips = useEarnings(ride?.status === 'completed' ? ride.id : undefined)
  const money = useDeliveryMoney(deliveries.finished)
  const delivered = money.data?.pay
  const earnings =
    mode === 'rides'
      ? trips?.rides
      : (trips ?? delivered) && {
          today: addSums(trips?.parcels.today ?? none, delivered?.today ?? none),
          week: addSums(trips?.parcels.week ?? none, delivered?.week ?? none),
        }
  const { data: config } = useLoad(fetchConfig)
  const [tab, setTab] = useState<Tab>('home')
  const insets = useSafeAreaInsets()
  const [routes, setRoutes] = useState<(Route | DeliveryRoute | { name: 'services' })[]>([])
  const back = useCallback(() => setRoutes((now) => now.slice(0, -1)), [])
  const open = useCallback((route: Route | DeliveryRoute | { name: 'services' }) => setRoutes((now) => [...now, route]), [])
  const route = routes.at(-1)

  // A new trip or delivery opens at once.
  const tripId = ride?.id
  const deliveryKey = delivery?.key
  const [seen, setSeen] = useState({ deliveryKey, tripId })
  if (tripId !== seen.tripId || deliveryKey !== seen.deliveryKey) {
    setSeen({ deliveryKey, tripId })
    if ((tripId && tripId !== seen.tripId) || (deliveryKey && deliveryKey !== seen.deliveryKey)) {
      setTab('home')
      setRoutes([])
    }
  }

  // Requests wait on their own page. A new one opens it from the map. On any other page only the bar tells of it, so
  // nothing typed there is lost.
  const [waiting, setWaiting] = useState<readonly string[]>([])
  const [quiet, setQuiet] = useState<ReadonlySet<string>>(() => new Set())
  const arrived = keepOrder(waiting, [...offers.map((offer) => offer.rideId), ...deliveries.offers.map(ringKey)])
  if (arrived !== waiting) {
    setWaiting(arrived)
    // One that is sent again later rings again.
    setQuiet((now) => new Set(arrived.filter((key) => now.has(key))))
    const isNew = arrived.some((key) => !waiting.includes(key))
    if (isNew && tab === 'home' && !route && !ride && !delivery) setTab('requests')
  }
  /** Leaving the requests says that the driver saw them, so they stop ringing. The bar still shows them. */
  const goTo = (next: Tab) => {
    // React would keep this change and apply it after a new job opened the map, which leaves the driver on this page.
    if (next === tab) return
    if (tab === 'requests') {
      setQuiet(new Set(waiting))
      deliveries.silence(deliveries.offers)
    }
    setTab(next)
  }
  useBack(route || tab === 'home' ? undefined : () => goTo('home'))

  useEffect(() => {
    if (tripId) Vibration.vibrate(RING)
  }, [tripId])
  const [isAlerting, toggleAlerts] = useAlerts()
  /** Rings until the driver answers or the offer ends, while the bell is on. */
  useOrderRing(
    isAlerting &&
      (offers.some(({ askedPaise, rideId }) => askedPaise === null && !quiet.has(rideId)) || deliveries.ringing.length > 0)
  )

  const { phone } = session
  const taxi = useMemo(() => ({ back, config, duty, open, phone }), [back, config, duty, open, phone])

  const logout = async () => {
    if (isOnRide) return Alert.alert('You are on a trip', 'Finish it before you log out.')
    if (hasDelivery) return Alert.alert('You are on a delivery', 'Finish it before you log out.')
    if (duty.isOnline) await duty.change(false)
    onLogout()
  }

  const changeDuty = (online: boolean) => {
    if (!online && (isOnRide || hasDelivery)) {
      const job = hasDelivery || tripMode === 'delivery' ? 'delivery' : 'trip'
      return Alert.alert(`You are on a ${job}`, 'Finish it before you go offline.')
    }
    void duty.change(online)
  }

  const changeMode = (next: Mode) => {
    if (next === mode) return
    if (jobMode) {
      const job = hasDelivery || tripMode === 'delivery' ? 'delivery' : 'ride'
      return Alert.alert(`Finish your ${job} first`, `You can switch to ${next === 'rides' ? 'Rides' : 'Delivery'} when it is over.`)
    }
    // A finished one that only waits for "Done" is closed, so it does not hold up new requests.
    if (ride && isOver(ride)) show(null)
    if (delivery && isDeliveryOver(delivery)) deliveries.done()
    setMode(next)
  }

  const openRequests = () => {
    setRoutes([])
    goTo('requests')
  }

  /** The job of now, for the top of the order list. */
  const running = () => {
    const toHome = () => setTab('home')
    if (delivery && hasDelivery) {
      return { onPress: toHome, text: `${names[delivery.business].label}, ${delivery.store.name}`, title: describeDelivery(delivery).title }
    }
    if (ride && isOnRide && tripMode === 'delivery') return { onPress: toHome, text: 'Parcel', title: describeTrip(ride).title }
    return undefined
  }

  /** A ride that runs comes first, then the delivery, then a ride that only waits to be closed. */
  const showsDelivery = mode === 'delivery' && delivery !== null && !isOnRide
  const showsTrip = ride !== null && tripMode === mode
  const homePage = () => {
    if (showsDelivery) {
      return (
        <DeliveryPage
          delivery={delivery}
          deliveries={deliveries}
          key={delivery.key}
          onOpen={open}
          onSafety={() => open({ name: 'safety' })}
          place={duty.place}
        />
      )
    }
    if (showsTrip) return <CurrentTrip onRefresh={rides.refresh} onRide={show} problem={rides.error} ride={ride} />
    return (
      <HomeScreen
        deliveries={deliveries}
        driver={driver}
        duty={duty}
        earnings={earnings}
        mode={mode}
        onDuty={changeDuty}
        rides={{ ...rides, offers }}
      />
    )
  }

  const bar = (route !== undefined || tab !== 'requests') && waiting.length > 0 && (
    <View style={[styles.bar, { paddingBottom: route ? insets.bottom + 10 : 32 }]}>
      <RequestBar deliveries={deliveries.offers} offers={offers} onOpen={openRequests} />
    </View>
  )

  const page = () => {
    switch (route?.name) {
      case 'chat':
        return <Chat id={route.id} ride={ride?.id === route.id ? ride : null} />
      case 'trip':
        return <TripPage id={route.id} />
      case 'help':
        return <Help rideId={route.rideId} />
      case 'ticket':
        return <Ticket id={route.id} />
      case 'safety':
        return <Safety />
      case 'invite':
        return <Invite />
      case 'services':
        return <ServicesScreen driver={driver} onBack={back} onSaved={onDriver} />
      case 'delivery':
        return <DeliveryDetail business={route.business} id={route.id} onBack={back} onOpen={open} />
      case 'deliveryHelp':
        return <DeliveryHelp about={route.about} onBack={back} onOpen={open} />
      case 'deliveryTicket':
        return <DeliveryTicket id={route.id} onBack={back} />
      default:
        return (
          <>
            <TopBar
              duty={duty}
              mode={mode}
              name={driver.name}
              onDuty={changeDuty}
              onMode={changeMode}
              onProfile={() => goTo('profile')}
              isAlerting={isAlerting}
              onAlerts={toggleAlerts}
              showProblem={tab !== 'home' || showsDelivery || showsTrip}
            />
            {/* The top bar already stands below the status bar, so the page does not leave that room again. */}
            <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
              <View style={styles.tabPage}>{tabPage()}</View>
              {bar}
              <TabBar mode={mode} onChange={goTo} tab={tab} waiting={waiting.length} />
            </SafeAreaInsetsContext.Provider>
          </>
        )
    }
  }
  const tabPage = () => {
    switch (tab) {
      case 'requests':
        return (
          <RequestsScreen
            deliveries={deliveries}
            from={duty.place}
            isOnline={duty.isOnline}
            mode={mode}
            order={waiting}
            rides={{ ...rides, offers }}
          />
        )
      case 'trips':
        return mode === 'rides' ? <Trips /> : <DeliveryHistory now={running()} onOpen={open} />
      case 'earnings':
        return <EarningsScreen deliveries={money} earnings={earnings} mode={mode} parcels={trips?.parcels} phone={phone} />
      case 'profile':
        return (
          <ProfileScreen
            driver={driver}
            mode={mode}
            onDeliveryHelp={() => open({ name: 'deliveryHelp' })}
            onLogout={() => void logout()}
            onServices={() => open({ name: 'services' })}
            online={duty.isOnline}
          />
        )
      default:
        return homePage()
    }
  }
  return (
    <TaxiProvider value={taxi}>
      {page()}
      {route && bar}
      <RequestCardPrompt />
    </TaxiProvider>
  )
}

const styles = StyleSheet.create({
  root: { backgroundColor: color.night, flex: 1 },
  tabPage: { flex: 1 },
  bar: { backgroundColor: color.page, paddingHorizontal: 16, paddingTop: 10 }, // the tab bar lies over the last 22 points
})
