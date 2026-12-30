import { useEffect, useState } from 'react'
import { Alert, AppState, NativeModules, PermissionsAndroid, Platform, StyleSheet, Text, View } from 'react-native'
import { z } from 'zod'
import { api } from './api'
import { colors, fs, shadow } from './theme'
import { Button } from './ui'
import { messageOf } from './useLoad'

// Android: RequestCardPackage.kt. There is none in the browser preview or on iOS.
const card = NativeModules.RequestCard as
  | {
      getToken: () => Promise<string | null>
      canDrawOverlays: () => Promise<boolean>
      openOverlaySettings: () => void
      setSignedIn: (on: boolean) => void
      consume: () => Promise<string | null>
      /** Missing in a build from before the card had "Reject". */
      consumeReject?: () => Promise<string | null>
      showTest: () => void
    }
  | undefined

/** Only the server's push writes this, so only its own parts of the API are accepted. */
const acceptSchema = z.object({ path: z.string().regex(/^\/(food|grocery|mobility|beauty|pet-care|healthcare)\//), body: z.string() })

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

/** The id of the order whose card was answered with "Reject". The module then asks for the reason. Handed over once. */
export const takeReject = async () => (await card?.consumeReject?.()) ?? undefined

/** A phone that is logged out stops ringing. */
export const forgetRequestCard = () => card?.setSignedIn(false)

/**
 * Draw it while someone is logged in. It registers the phone for new orders, acts on "Accept" of the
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
      <Text style={styles.title}>{isAllow ? 'Show new orders over other apps' : 'Allowed'}</Text>
      <Text style={styles.text}>
        {isAllow
          ? 'A card with Accept then comes up while you use another app. Turn on "Display over other apps" for Infinity Vendor.'
          : 'See how a new order will look.'}
      </Text>
      <Button label={isAllow ? 'Allow' : 'Show a test card'} onPress={() => (isAllow ? card.openOverlaySettings() : card.showTest())} />
      <Button label={isAllow ? 'Later' : 'Close'} onPress={() => setStep('closed')} tone="soft" />
    </View>
  )
}

const styles = StyleSheet.create({
  box: { ...shadow, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, bottom: 96, gap: 8, left: 12, padding: 16, position: 'absolute', right: 12 },
  title: { color: colors.text, fontSize: fs.section, fontWeight: '700' },
  text: { color: colors.textSecondary, fontSize: fs.body, lineHeight: 19 },
})
