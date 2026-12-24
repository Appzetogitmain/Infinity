import { useCallback, useEffect, useState } from 'react'
import { Alert, Dimensions, StatusBar, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { HomeScreen } from './src/HomeScreen'
import type { ModuleId } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { OfflineScreen } from './src/OfflineScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { Splash } from './src/Splash'
import { onSessionExpired } from './src/api'
import { clearUser, loadUser, saveUser } from './src/auth'
import type { User } from './src/auth'
import { FoodModule } from './src/modules/food'
import { GroceryModule } from './src/modules/grocery'

/** Modules whose card on the home page opens. */
const built: readonly ModuleId[] = ['food', 'grocery']

export default function App() {
  const [showSplash, setShowSplash] = useState(true)
  const hideSplash = useCallback(() => setShowSplash(false), [])
  const [user, setUser] = useState<User | null>()
  const [login, setLogin] = useState(false)
  const [module, setModule] = useState<ModuleId>()
  const closeModule = useCallback(() => setModule(undefined), [])
  const [profile, setProfile] = useState<{ x: number; y: number }>() // opens from this point
  // From the Profile button of a module's bar, at the bottom right of the screen.
  const openProfileFromBar = useCallback(() => {
    const { height, width } = Dimensions.get('window')
    setProfile({ x: Math.min(width, 430) * 0.85, y: height - 40 })
  }, [])

  // Someone who logged in before goes straight to the home page.
  useEffect(() => {
    loadUser()
      .catch(() => null)
      .then((saved) => {
        setUser(saved)
        setLogin(!saved)
      })
  }, [])

  const logout = async () => {
    try {
      await clearUser()
    } catch {
      return Alert.alert('Could not log out', 'Please try again.')
    }
    setProfile(undefined)
    setModule(undefined)
    setUser(null)
    setLogin(true)
  }

  // The server ended the session, for example because the account was blocked.
  useEffect(() => onSessionExpired(() => void logout()))

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {user && (
        <View aria-hidden={login || profile !== undefined || module !== undefined} style={styles.fill}>
          <HomeScreen
            built={built}
            isInFront={module === undefined}
            name={user.name}
            onOpen={setModule}
            onProfile={({ nativeEvent: { pageX = 0, pageY = 0 } }) =>
              setProfile({ x: pageX, y: pageY })
            }
          />
        </View>
      )}
      {user && module === 'food' && <FoodModule onClose={closeModule} onProfile={openProfileFromBar} user={user} />}
      {user && module === 'grocery' && (
        <GroceryModule onClose={closeModule} onProfile={openProfileFromBar} user={user} />
      )}
      {user && profile && (
        <ProfileScreen
          from={profile}
          onClose={() => setProfile(undefined)}
          onLogout={() => void logout()}
          user={user}
        />
      )}
      {/* Waits for the splash, which would hide its opening animation. */}
      {login && !showSplash && (
        <LoginScreen
          onGone={() => setLogin(false)}
          onLogin={(next) => {
            setUser(next)
            void saveUser(next)
          }}
        />
      )}
      <OfflineScreen />
      {showSplash && <Splash onDone={hideSplash} />}
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
