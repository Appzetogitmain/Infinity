import { useEffect, useState } from 'react'
import { Alert, AppState, NativeModules, PermissionsAndroid, Platform, StyleSheet, Text, View } from 'react-native'
import { z } from 'zod'
import { API_BASE, api } from './api'
import type { Mode } from './mode'
import { SmallButton } from './parts'
import { Button, color } from './ui'
import { messageOf } from './useLoad'

// Android: RequestCardPackage.kt. There is none in the browser preview or on iOS.
const card = NativeModules.RequestCard as
  | {
      getToken: () => Promise<string | null>
      canDrawOverlays: () => Promise<boolean>
      openOverlaySettings: () => void
      setSignedIn: (on: boolean) => void
      consume: () => Promise<string | null>
      showTest: () => void
      setMode: (mode: Mode) => void
      startSharing: (url: string, token: string) => void
      /** Ends when no position is on its way any more. */
      stopSharing: () => Promise<null>
    }
  | undefined

/** Only the server's push writes this, so only its own parts of the API are accepted. */
const acceptSchema = z.object({ path: z.string().regex(/^\/(beauty|food|grocery|laundry|mobility)\//), body: z.string() })

/** Tells the server where to push. Repeated, as Firebase can change the address. */
async function register() {
  const token = await card?.getToken()
  if (token) await api('/accounts/push-device', z.null(), { body: { token }, method: 'PUT' })
}

/** Sends what "Accept" on the card asked for. */
async function acceptFromCard() {
  const saved = await card?.consume()
  if (!saved) return
  const { path, body } = acceptSchema.parse(JSON.parse(saved))
  await api(path, z.unknown(), { body: JSON.parse(body) as object, method: 'POST' })
}

/** A phone that is logged out stops ringing. */
export const forgetRequestCard = () => card?.setSignedIn(false)

/** The card over other apps shows only requests of the half the driver chose, like the app itself. */
export function useCardMode(mode: Mode) {
  useEffect(() => card?.setMode(mode), [mode])
}

let startAgain = () => {}

/** While online the phone keeps sending its position, also when another app is in front. */
export function useOnlineService(isOnline: boolean, token: string) {
  useEffect(() => {
    startAgain = () => card?.startSharing(`${API_BASE}/driver/presence`, token)
    if (isOnline) startAgain()
    else void card?.stopSharing()
  }, [isOnline, token])
}
/** Before going offline, so its last position does not come after that. */
export const pauseSharing = async () => card?.stopSharing()
/** The driver is still online: going offline failed. */
export const resumeSharing = () => startAgain()

/**
 * Draw it while someone is logged in. It registers the phone for requests, acts on "Accept" of the
 * card, and asks once for "Display over other apps".
 */
export function RequestCardPrompt() {
  const [step, setStep] = useState<'unknown' | 'allow' | 'test' | 'closed'>('unknown')

  useEffect(() => {
    if (!card) return
    card.setSignedIn(true)
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    if (permission && Number(Platform.Version) >= 33) void PermissionsAndroid.request(permission)
    const check = () => {
      register().catch(() => undefined) // no push until the next time the app is opened
      acceptFromCard().catch((e: unknown) => Alert.alert('Could not accept', messageOf(e)))
      void card.canDrawOverlays().then((isAllowed) =>
        setStep((now) => {
          if (now === 'closed') return now
          if (!isAllowed) return 'allow'
          return now === 'unknown' ? 'closed' : 'test' // just allowed: offer to try it
        })
      )
    }
    check()
    const change = AppState.addEventListener('change', (state) => state === 'active' && check())
    return () => change.remove()
  }, [])

  if (!card || (step !== 'allow' && step !== 'test')) return null
  const isAllow = step === 'allow'

  return (
    <View accessibilityRole="alert" style={styles.box}>
      <Text style={styles.title}>{isAllow ? 'Show requests over other apps' : 'Allowed'}</Text>
      <Text style={styles.text}>
        {isAllow
          ? 'A card with Accept then comes up while you use another app. Turn on "Display over other apps" for Infinity Captain.'
          : 'See how a new request will look.'}
      </Text>
      <Button icon={null} label={isAllow ? 'Allow' : 'Show a test card'} onPress={() => (isAllow ? card.openOverlaySettings() : card.showTest())} />
      <SmallButton label={isAllow ? 'Later' : 'Close'} onPress={() => setStep('closed')} />
    </View>
  )
}

const styles = StyleSheet.create({
  box: { backgroundColor: color.night, borderRadius: 18, bottom: 96, gap: 10, left: 12, padding: 16, position: 'absolute', right: 12 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  text: { color: '#D9D6CC', fontSize: 13, lineHeight: 19 },
})
