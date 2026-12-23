import { useCallback, useEffect, useState } from 'react'
import { Alert, StatusBar, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { HomeScreen } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { OfflineScreen } from './src/OfflineScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { Splash } from './src/Splash'
import { clearUser, loadUser, saveUser } from './src/auth'
import type { User } from './src/auth'

export default function App() {
  const [showSplash, setShowSplash] = useState(true)
  const hideSplash = useCallback(() => setShowSplash(false), [])
  const [user, setUser] = useState<User | null>()
  const [login, setLogin] = useState(false)
  const [profile, setProfile] = useState<{ x: number; y: number }>() // opens from this point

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
    setUser(null)
    setLogin(true)
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {user && (
        <View aria-hidden={login || profile !== undefined} style={styles.fill}>
          <HomeScreen
            name={user.name}
            onProfile={({ nativeEvent: { pageX = 0, pageY = 0 } }) =>
              setProfile({ x: pageX, y: pageY })
            }
          />
        </View>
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
