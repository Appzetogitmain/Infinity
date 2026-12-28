import { useEffect } from 'react'
import { AppState, PermissionsAndroid, Platform } from 'react-native'
import { z } from 'zod'
import notices from './NativeNotices'
import { api } from './api'

/** Tells the server where to send notifications. Repeated, as Firebase can change the address. */
async function register() {
  const token = await notices?.token()
  if (token) await api('/accounts/push-device', z.null(), { body: { token }, method: 'PUT' })
}

/**
 * Notifications on this phone while someone is logged in, such as "A place opened for you". Android asks for the
 * permission once. Logging out ends the session on the server, and the address goes with it.
 */
export function useNotices(isOn: boolean) {
  useEffect(() => {
    if (!isOn || !notices) return
    // No notifications until the next time the app is opened.
    const send = () => void register().catch(() => {})
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    // A build without the Firebase file cannot get any, so it does not ask.
    void notices.token().then((token) => {
      if (token && permission && Number(Platform.Version) >= 33) return PermissionsAndroid.request(permission)
    }).catch(() => {})
    send()
    const change = AppState.addEventListener('change', (state) => state === 'active' && send())
    return () => change.remove()
  }, [isOn])
}
