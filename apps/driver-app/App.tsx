import { useCallback, useEffect, useState } from 'react'
import { Alert, StatusBar, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { EmptyTab } from './src/EmptyTab'
import { HomeScreen } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { ProfileScreen } from './src/ProfileScreen'
import { ReviewScreen } from './src/ReviewScreen'
import { SignUpScreen } from './src/SignUpScreen'
import { Splash } from './src/Splash'
import { TabBar } from './src/TabBar'
import type { Tab } from './src/TabBar'
import { clearDriver, loadDriver, saveDriver } from './src/auth'
import type { Driver } from './src/auth'
import { color, useBack } from './src/ui'

export default function App() {
  const [driver, setDriver] = useState<Driver | null>() // undefined while it loads
  const [showSplash, setShowSplash] = useState(true)
  const hideSplash = useCallback(() => setShowSplash(false), [])
  const [onlineSince, setOnlineSince] = useState<number>()
  const [tab, setTab] = useState<Tab>('home')
  const goHome = useCallback(() => setTab('home'), [])
  useBack(tab === 'home' ? undefined : goHome)

  useEffect(() => {
    loadDriver()
      .catch(() => null)
      .then(setDriver)
  }, [])

  const changeDuty = useCallback(
    (online: boolean) => setOnlineSince(online ? Date.now() : undefined),
    []
  )

  const update = (next: Driver) => {
    setDriver(next)
    // Failing to save only means a new login after the app restarts.
    saveDriver(next).catch(() => undefined)
  }

  const logout = async () => {
    try {
      await clearDriver()
    } catch {
      return Alert.alert('Could not log out', 'Please try again.')
    }
    setDriver(null)
    setOnlineSince(undefined)
    setTab('home')
  }

  const screen = () => {
    if (driver === undefined) return null
    if (driver === null) return <LoginScreen onLogin={(phone) => update({ kyc: 'draft', phone })} />
    if (driver.kyc === 'draft') {
      return (
        <SignUpScreen
          onLogout={() => void logout()}
          onSubmit={(name, vehicle) => update({ ...driver, kyc: 'submitted', name, vehicle })}
        />
      )
    }
    if (driver.kyc === 'submitted') {
      return (
        <ReviewScreen
          name={driver.name ?? ''}
          onApprove={() => update({ ...driver, kyc: 'approved' })}
          onLogout={() => void logout()}
        />
      )
    }
    return (
      <>
        {tab === 'home' ? (
          <HomeScreen
            driver={driver}
            onOnline={changeDuty}
            onProfile={() => setTab('profile')}
            onlineSince={onlineSince}
          />
        ) : tab === 'profile' ? (
          <ProfileScreen
            driver={driver}
            onLogout={() => void logout()}
            online={onlineSince !== undefined}
          />
        ) : (
          <EmptyTab key={tab} tab={tab} />
        )}
        <TabBar onChange={setTab} tab={tab} />
      </>
    )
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

const styles = StyleSheet.create({ root: { backgroundColor: color.night, flex: 1 } })
