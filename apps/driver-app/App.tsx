import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, StatusBar, StyleSheet, Vibration, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { taxiConfigSchema } from '@shared/contracts/mobility'
import { EarningsScreen } from './src/EarningsScreen'
import { HomeScreen } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { ReviewScreen } from './src/ReviewScreen'
import { SignUpScreen } from './src/SignUpScreen'
import { Splash } from './src/Splash'
import { TabBar } from './src/TabBar'
import type { Tab } from './src/TabBar'
import { api, onSessionExpired } from './src/api'
import { clearSession, loadDriver, loadSession, saveSession } from './src/auth'
import type { Driver, Session } from './src/auth'
import { Chat } from './src/modules/mobility/Chat'
import { Help, Invite, Safety, Ticket } from './src/modules/mobility/Support'
import { CurrentTrip, TripPage } from './src/modules/mobility/Trip'
import { Offers } from './src/modules/mobility/Offers'
import { Trips } from './src/modules/mobility/Trips'
import { isOver } from './src/modules/mobility/model'
import { TaxiProvider } from './src/modules/mobility/store'
import type { Route } from './src/modules/mobility/store'
import { useRides } from './src/modules/mobility/useRides'
import { Page, Sheet, State } from './src/parts'
import { color, useBack } from './src/ui'
import { useDuty } from './src/useDuty'
import { useEarnings } from './src/useEarnings'
import { messageOf, useLoad } from './src/useLoad'

export default function App() {
  const [session, setSession] = useState<Session | null>() // undefined while it loads
  const [showSplash, setShowSplash] = useState(true)
  const hideSplash = useCallback(() => setShowSplash(false), [])

  const logout = useCallback(async () => {
    try {
      await clearSession()
    } catch {
      return Alert.alert('Could not log out', 'Please try again.')
    }
    setSession(null)
  }, [])

  useEffect(() => {
    onSessionExpired(() => void logout())
    loadSession()
      .catch(() => null)
      .then(setSession)
  }, [logout])

  const login = (next: Session) => {
    setSession(next)
    // Failing to save only means a new login after the app restarts.
    saveSession(next).catch(() => undefined)
  }

  const screen = () => {
    if (session === undefined) return null
    if (session === null) return <LoginScreen onLogin={login} />
    return <Member onLogout={() => void logout()} session={session} />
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
function Member({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [driver, setDriver] = useState<Driver | null>() // null before they have applied
  const [error, setError] = useState('')
  const [isChanging, setIsChanging] = useState(false)
  const isWaiting = driver?.status === 'pending'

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
  return <Approved driver={driver} onDriver={setDriver} onLogout={onLogout} onRefused={load} session={session} />
}

const fetchConfig = () => api('/mobility/driver/config', taxiConfigSchema)
const RING = [0, 500, 250, 500, 250, 500, 1200]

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
  const rides = useRides(duty.isOnline)
  const { ride, offers, show } = rides
  const earnings = useEarnings(ride?.status === 'completed' ? ride.id : undefined)
  const { data: config } = useLoad(fetchConfig)
  const [tab, setTab] = useState<Tab>('home')
  const goHome = useCallback(() => setTab('home'), [])
  const [routes, setRoutes] = useState<Route[]>([])
  const back = useCallback(() => setRoutes((now) => now.slice(0, -1)), [])
  const open = useCallback((route: Route) => setRoutes((now) => [...now, route]), [])
  const route = routes.at(-1)
  useBack(route || tab === 'home' ? undefined : goHome)

  // A new trip opens at once. An offer stands over the open page, so nothing typed there is lost.
  const tripId = ride?.id
  const [seenTrip, setSeenTrip] = useState(tripId)
  if (tripId !== seenTrip) {
    setSeenTrip(tripId)
    if (tripId) {
      setTab('home')
      setRoutes([])
    }
  }
  const offerId = offers[0]?.rideId
  const [hiddenOffer, setHiddenOffer] = useState<string>()
  const isAway = route !== undefined || tab !== 'home'
  const hasSheet = isAway && offerId !== undefined && offerId !== hiddenOffer

  useEffect(() => {
    if (tripId) Vibration.vibrate(RING)
  }, [tripId])
  /** Rings until the driver answers or the offer ends. */
  const ringFor = offers.find(({ askedPaise, rideId }) => askedPaise === null && rideId !== hiddenOffer)?.rideId
  useEffect(() => {
    if (!ringFor) return
    Vibration.vibrate(RING, true)
    return () => Vibration.cancel()
  }, [ringFor])

  const { phone } = session
  const taxi = useMemo(() => ({ back, config, duty, open, phone }), [back, config, duty, open, phone])

  const logout = async () => {
    if (ride && !isOver(ride)) return Alert.alert('You are on a trip', 'Finish it before you log out.')
    if (duty.isOnline) await duty.change(false)
    onLogout()
  }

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
      default:
        return (
          <>
            {tab === 'trips' ? (
              <Trips />
            ) : tab === 'earnings' ? (
              <EarningsScreen earnings={earnings} phone={phone} />
            ) : tab === 'profile' ? (
              <ProfileScreen driver={driver} onLogout={() => void logout()} online={duty.isOnline} />
            ) : ride ? (
              <CurrentTrip onRefresh={rides.refresh} onRide={show} problem={rides.error} ride={ride} />
            ) : (
              <HomeScreen driver={driver} duty={duty} earnings={earnings} onProfile={() => setTab('profile')} rides={rides} />
            )}
            <TabBar onChange={setTab} tab={tab} />
          </>
        )
    }
  }
  return (
    <TaxiProvider value={taxi}>
      {page()}
      {hasSheet && (
        <Sheet onClose={() => setHiddenOffer(offerId)} title="New ride for you">
          <Offers offers={offers} onAccepted={show} onChanged={rides.refresh} />
        </Sheet>
      )}
    </TaxiProvider>
  )
}

const styles = StyleSheet.create({ root: { backgroundColor: color.night, flex: 1 } })
