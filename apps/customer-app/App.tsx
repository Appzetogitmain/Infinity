import { useCallback, useEffect, useState } from 'react'
import { Alert, StatusBar, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { HomeScreen } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { OfflineScreen } from './src/OfflineScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { Splash } from './src/Splash'
import { clearUser, endSession, isStillLoggedIn, loadUser, saveUser } from './src/auth'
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

  const token = user?.token
  useEffect(() => {
    if (!token) return
    let current = true
    void isStillLoggedIn(token).then(async (valid) => {
      if (valid || !current) return
      await clearUser().catch(() => undefined)
      setProfile(undefined)
      setUser(null)
      setLogin(true)
    })
    return () => {
      current = false
    }
  }, [token])

  const logout = async () => {
    try {
      await clearUser()
    } catch {
      return Alert.alert('Could not log out', 'Please try again.')
    }
    if (token) endSession(token).catch(() => undefined) // also logs out without internet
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
