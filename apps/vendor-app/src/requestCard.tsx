import { useEffect } from 'react'
import { Alert, AppState, NativeModules, PermissionsAndroid, Platform } from 'react-native'
import { z } from 'zod'
import { api } from './api'
import { readSaved, storage } from './storage'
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

/** Once on this phone, as a partner who says no should not be asked at every start. Logging out clears it. */
const ASKED = 'askedOverlay'

/**
 * Android has no popup of its own for "Display over other apps", only a page in the settings.
 * So its standard dialog asks, and "Allow" opens that page.
 */
async function askOverlay() {
  if (!card || (await card.canDrawOverlays()) || (await readSaved<boolean>(ASKED))) return
  await storage.setItem(ASKED, 'true')
  Alert.alert('Show new orders over other apps?', 'You can then accept an order while you use another app. Turn on Infinity Vendor on the next page.', [
    { style: 'cancel', text: "Don't allow" },
    { onPress: () => card.openOverlaySettings(), text: 'Allow' },
  ])
}

/**
 * While someone is logged in: registers the phone for new orders and acts on "Accept" of the card.
 * The permissions are asked when a business is open, not during the sign-up: only then can orders come.
 */
export function useRequestCard(isLoggedIn: boolean, isBusinessOpen: boolean) {
  useEffect(() => {
    if (!card || !isLoggedIn) return
    card.setSignedIn(true)
    const check = () => {
      register().catch(() => undefined) // no push until the next time the app is opened
      acceptFromCard().catch((e: unknown) => Alert.alert('Could not accept', messageOf(e)))
    }
    check()
    const change = AppState.addEventListener('change', (state) => state === 'active' && check())
    return () => change.remove()
  }, [isLoggedIn])

  useEffect(() => {
    if (!card || !isLoggedIn || !isBusinessOpen) return
    const ask = async () => {
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      // Android's own popup. Before Android 13 notifications need no permission.
      if (permission && Number(Platform.Version) >= 33) await PermissionsAndroid.request(permission)
      await askOverlay()
    }
    ask().catch(() => undefined) // asked again the next time a business is opened
  }, [isLoggedIn, isBusinessOpen])
}
