import { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, Alert, StatusBar, StyleSheet, View } from 'react-native'
import type { GestureResponderEvent, ViewInstance } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { HomeScreen } from './src/HomeScreen'
import { LocateScreen } from './src/LocateScreen'
import { LocationScreen, keepAround } from './src/LocationScreen'
import { LoginScreen } from './src/LoginScreen'
import { countUnread, NotificationsScreen } from './src/NotificationsScreen'
import { OfflineScreen } from './src/OfflineScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { Under } from './src/RevealScreen'
import type { ModuleId } from './src/ServiceCard'
import { ServicesScreen } from './src/ServicesScreen'
import { Splash } from './src/Splash'
import type { LogoPlace } from './src/Splash'
import { TabBar } from './src/TabBar'
import { WalletScreen } from './src/WalletScreen'
import { onSessionExpired } from './src/api'
import { clearUser, loadUser, saveUser } from './src/auth'
import type { User } from './src/auth'
import { applyLanguage, t } from './src/language'
import { B2bModule } from './src/modules/b2b'
import { BeautyModule } from './src/modules/beauty'
import { FitnessModule } from './src/modules/fitness'
import { FoodModule, FoodOrdersPage } from './src/modules/food'
import { GroceryModule, warmGrocery } from './src/modules/grocery'
import { HealthcareModule } from './src/modules/healthcare'
import { HomeServicesModule } from './src/modules/home-services'
import { LaundryModule } from './src/modules/laundry'
import { MobilityModule } from './src/modules/mobility'
import { PetCareModule } from './src/modules/pet-care'
import { WarehousingModule } from './src/modules/warehousing'
import { useNotices } from './src/notices'
import { AT_HOME, lineOf, metresBetween, titleOf, upToBuilding } from './src/places'
import { applyTheme } from './src/ui'

type Point = { x: number; y: number }

/** Modules whose card opens. Healthcare opens only in a development build: nobody has signed off its compliance yet. */
const built: readonly ModuleId[] = ['mobility', 'food', 'grocery', 'fitness', 'beauty', 'pet-care', 'home-services', 'laundry', 'b2b', 'warehousing', ...(__DEV__ ? (['healthcare'] as const) : [])]

export default function App() {
  const [showSplash, setShowSplash] = useState(true)
  // The logo of the splash glides to its place on the login page. `handoff` goes from 0 to 1.
  const [handoff] = useState(() => new Animated.Value(0))
  const [logoPlace, setLogoPlace] = useState<LogoPlace>()
  const hideSplash = useCallback(() => setShowSplash(false), [])
  const [user, setUser] = useState<User | null>()
  const [login, setLogin] = useState(false)
  const [locating, setLocating] = useState(true) // each time the app starts
  const latest = useRef(user)
  const pin = useRef<ViewInstance>(null) // location icon on the home page
  // Each page opens from a point. Services and history lie under the tab bar, the other pages over
  // it. The last tab stays below the new one, so the home page does not flash between them.
  const [tabs, setTabs] = useState<{ name: 'history' | 'services'; from: Point; key: number }[]>([])
  const [isDeep, setIsDeep] = useState(false) // an order is open in the history, over the tab bar
  const [page, setPage] = useState<{ name: 'location' | 'profile' | 'wallet'; from: Point }>()
  const [notifications, setNotifications] = useState<Point>() // over the page it opens from
  const [module, setModule] = useState<ModuleId>()
  const closeModule = useCallback(() => setModule(undefined), [])
  const covered = (page ?? notifications ?? module) !== undefined
  const openerOf = (id: ModuleId) => (built.includes(id) ? () => setModule(id) : undefined)

  useEffect(() => {
    latest.current = user
  }, [user])

  // Someone who logged in before goes straight to the home page.
  useEffect(() => {
    loadUser()
      .catch(() => null)
      .then((saved) => {
        applyTheme(saved?.theme)
        applyLanguage(saved?.language)
        setUser(saved)
        setLogin(!saved)
      })
  }, [])

  // Once the home page has settled.
  const isHome = !!user && !login
  useNotices(isHome)
  useEffect(() => {
    if (!isHome) return
    const timer = setTimeout(warmGrocery, 1500)
    return () => clearTimeout(timer)
  }, [isHome])

  const save = (next: User) => {
    applyTheme(next.theme)
    applyLanguage(next.language)
    setUser(next)
    void saveUser(next)
  }

  const open = (
    name: 'history' | 'home' | 'location' | 'notifications' | 'profile' | 'services' | 'wallet',
    { nativeEvent: { pageX = 0, pageY = 0, timestamp: key } }: GestureResponderEvent
  ) => {
    const from = { x: pageX, y: pageY }
    setLocating(false)
    if (name === 'home') setTabs([])
    else if (name === 'notifications') setNotifications(from)
    else if (name === 'history' || name === 'services') {
      setTabs((old) => (old.at(-1)?.name === name ? old : [...old.slice(-1), { name, from, key }]))
      setPage(undefined)
      setNotifications(undefined)
      setModule(undefined) // the profile may have been opened from a module
    } else setPage({ name, from })
  }

  const logout = async () => {
    try {
      await clearUser()
    } catch {
      return Alert.alert(t('Could not log out'), t('Please try again.'))
    }
    setPage(undefined)
    setNotifications(undefined)
    setModule(undefined)
    setTabs([])
    applyTheme()
    applyLanguage()
    setUser(null)
    setLogin(true)
    setLocating(true)
  }

  // The server ended the session, for example because the account was blocked.
  useEffect(() => onSessionExpired(() => void logout()))

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {user && (
        <View aria-hidden={login || locating || covered} style={styles.fill}>
          <Under covered={covered}>
            <View aria-hidden={tabs.length > 0} style={styles.fill}>
              <HomeScreen
                isInFront={!covered && tabs.length === 0}
                locating={locating}
                name={user.name}
                onOpen={open}
                openerOf={openerOf}
                pin={pin}
                place={user.place ? upToBuilding('label' in user.place ? titleOf(user.place) : lineOf(user.place)) : user.city}
                unread={countUnread(user)}
              />
            </View>
            {tabs.map(({ name, from, key }, i) => {
              const close = () => setTabs((old) => old.filter((tab) => tab.key !== key))
              return (
                <View aria-hidden={i < tabs.length - 1} key={key} style={[StyleSheet.absoluteFill, name === 'history' && isDeep && styles.over]}>
                  {name === 'services' ? (
                    <ServicesScreen from={from} onClose={close} openerOf={openerOf} />
                  ) : (
                    <FoodOrdersPage
                      from={from}
                      onClose={close}
                      onDeep={setIsDeep}
                      onLocation={(point) => setPage({ name: 'location', from: point })}
                      user={user}
                    />
                  )}
                </View>
              )
            })}
            <TabBar current={tabs.at(-1)?.name ?? 'home'} onOpen={open} />
          </Under>
        </View>
      )}
      {user && module === 'mobility' && <MobilityModule onClose={closeModule} user={user} />}
      {user && module === 'pet-care' && <PetCareModule onClose={closeModule} user={user} />}
      {user && module === 'fitness' && (
        <FitnessModule
          onClose={closeModule}
          onLocation={(event) => open('location', event)}
          onNotifications={(event) => open('notifications', event)}
          user={user}
        />
      )}
      {user && module === 'home-services' && <HomeServicesModule onClose={closeModule} user={user} />}
      {user && module === 'healthcare' && <HealthcareModule onClose={closeModule} onLocation={(event) => open('location', event)} onNotifications={(event) => open('notifications', event)} user={user} />}
      {user && module === 'laundry' && <LaundryModule onClose={closeModule} onLocation={(from) => setPage({ name: 'location', from })} onNotifications={(event) => open('notifications', event)} user={user} />}
      {user && module === 'b2b' && <B2bModule onClose={closeModule} user={user} />}
      {user && module === 'warehousing' && <WarehousingModule onClose={closeModule} />}
      {user && module === 'food' && (
        <FoodModule onClose={closeModule} onLocation={(from) => setPage({ name: 'location', from })} user={user} />
      )}
      {user && module === 'grocery' && (
        <GroceryModule covered={(page ?? notifications) !== undefined} onClose={closeModule} onLocation={(event) => open('location', event)} user={user} />
      )}
      {user && module === 'beauty' && (
        <BeautyModule
          onClose={closeModule}
          onLocation={(event) => open('location', event)}
          onNotifications={(event) => open('notifications', event)}
          unread={countUnread(user)}
          user={user}
        />
      )}
      {user && page?.name === 'profile' && (
        <ProfileScreen
          from={page.from}
          onClose={() => setPage(undefined)}
          onLogout={() => void logout()}
          onModule={(id) => {
            setPage(undefined)
            setModule(id)
          }}
          onNotifications={(event) => open('notifications', event)}
          onSave={save}
          user={user}
        />
      )}
      {user && page?.name === 'location' && (
        <LocationScreen
          from={page.from}
          onClose={() => setPage(undefined)}
          onSave={save}
          user={user}
        />
      )}
      {user && page?.name === 'wallet' && (
        <WalletScreen from={page.from} onClose={() => setPage(undefined)} />
      )}
      {user && notifications && (
        <NotificationsScreen
          from={notifications}
          onClose={() => setNotifications(undefined)}
          onSave={save}
          onServices={(event) => open('services', event)}
          user={user}
        />
      )}
      {user && locating && (
        <LocateScreen
          // Every visit starts where the phone is, or at the saved address the user is standing at.
          onPlace={({ city, place }) => {
            // So "Select location" opens with it. Without an address it is only the city.
            if (place.address) void keepAround(place).catch(() => {})
            const now = latest.current
            // It can come late, when the user already picked another place.
            if (!now || now.place !== user.place) return
            const saved = now.addresses?.find((address) => metresBetween(address, place) < AT_HOME)
            save({ ...now, city, place: saved ?? place })
          }}
          onDone={() => setLocating(false)}
          pin={pin}
          start={!login && !showSplash}
        />
      )}
      {login && (
        <LoginScreen
          arriving={showSplash}
          handoff={handoff}
          onGone={() => setLogin(false)}
          onLogin={save}
          onLogoPlace={setLogoPlace}
        />
      )}
      <OfflineScreen />
      {showSplash && <Splash handoff={handoff} onDone={hideSplash} target={logoPlace} />}
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 }, over: { zIndex: 1 } })
