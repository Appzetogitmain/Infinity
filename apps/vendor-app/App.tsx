import { useCallback, useEffect, useState } from 'react'
import { Alert, StatusBar, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { HomeScreen } from './src/HomeScreen'
import { Splash } from './src/Splash'
import { onSessionExpired } from './src/api'
import { clearUser, loadUser } from './src/auth'
import type { User } from './src/auth'
import { AuthFlow } from './src/auth/index' // './src/auth' alone is the saved login
import { partnerTypes } from './src/partners'
import type { PartnerType } from './src/partners'
import { RequestCardPrompt, forgetRequestCard } from './src/requestCard'
import { readSaved, storage } from './src/storage'
import { colors } from './src/theme'
import { forgetLoaded } from './src/useLoad'

export default function App() {
  const [user, setUser] = useState<User | null>() // undefined until the saved login is read

  const [type, setType] = useState<PartnerType>()
  const [showSplash, setShowSplash] = useState(true)
  const hideSplash = useCallback(() => setShowSplash(false), [])

  useEffect(() => {
    void Promise.all([loadUser().catch(() => null), readSaved<PartnerType>('partnerType').catch(() => undefined)]).then(
      ([saved, savedType]) => {
        // A kind that an older version of the app saved may no longer exist.
        setType(partnerTypes.find((known) => known === savedType))
        setUser(saved)
      }
    )
  }, [])

  const chooseType = (next: PartnerType | undefined) => {
    setType(next)
    void (next ? storage.setItem('partnerType', JSON.stringify(next)) : storage.removeItem('partnerType')).catch(() => {})
  }

  const logout = () =>
    clearUser().then(
      () => {
        forgetLoaded()
        forgetRequestCard()
        setUser(null)
        setType(undefined)
      },
      () => Alert.alert('Could not log out', 'Please try again.')
    )
  // The server ended the session, for example because the account was blocked.
  useEffect(() => onSessionExpired(() => void logout()))

  const screen = () => {
    if (user === undefined) return null // read in a moment, behind the splash
    if (user && type) {
      return (
        <>
          <HomeScreen onChangeType={() => chooseType(undefined)} onLogout={() => void logout()} type={type} user={user} />
          <RequestCardPrompt />
        </>
      )
    }
    return (
      <AuthFlow
        onDone={(next, kind) => {
          setUser(next)
          chooseType(kind)
        }}
        user={user}
      />
    )
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {/* The first page loads behind the splash, so no spinner follows it. The colour hides the launch screen's. */}
      <View style={{ backgroundColor: colors.bg, flex: 1 }}>{screen()}</View>
      {showSplash && <Splash onDone={hideSplash} />}
    </SafeAreaProvider>
  )
}
