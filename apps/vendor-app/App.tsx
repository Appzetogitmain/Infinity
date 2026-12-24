import { useEffect, useState } from 'react'
import { Alert, StatusBar } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { HomeScreen } from './src/HomeScreen'
import { LoginScreen } from './src/LoginScreen'
import { PartnerTypeScreen } from './src/PartnerTypeScreen'
import type { PartnerType } from './src/PartnerTypeScreen'
import { onSessionExpired } from './src/api'
import { clearUser, loadUser } from './src/auth'
import type { User } from './src/auth'
import { readSaved, storage } from './src/storage'
import { Loading } from './src/ui'
import { forgetLoaded } from './src/useLoad'

export default function App() {
  const [user, setUser] = useState<User | null>() // undefined until the saved login is read

  const [type, setType] = useState<PartnerType>()

  useEffect(() => {
    void Promise.all([loadUser().catch(() => null), readSaved<PartnerType>('partnerType').catch(() => undefined)]).then(
      ([saved, savedType]) => {
        setType(savedType)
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
        setUser(null)
        setType(undefined)
      },
      () => Alert.alert('Could not log out', 'Please try again.')
    )
  // The server ended the session, for example because the account was blocked.
  useEffect(() => onSessionExpired(() => void logout()))

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {user === undefined ? (
        <Loading />
      ) : !type ? (
        <PartnerTypeScreen onChoose={chooseType} />
      ) : user ? (
        <HomeScreen onChangeType={() => chooseType(undefined)} onLogout={() => void logout()} type={type} user={user} />
      ) : (
        <LoginScreen onChangeType={() => chooseType(undefined)} onLogin={setUser} />
      )}
    </SafeAreaProvider>
  )
}
