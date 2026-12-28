import { useEffect } from 'react'
import { NativeModules } from 'react-native'
import { z } from 'zod'
import { api } from '../../api'
import { locate } from '../../location'
import { apiBase, savedToken } from './upload'

// Android: WalkTrackService.kt goes on while the screen is off. Elsewhere the place is sent only while the app is open.
const tracker = NativeModules.WalkTrack as { start: (urls: string[], token: string) => void; stop: () => void } | undefined
const EVERY = 10_000

/** Sends where the walker is to every walk that is going on. `ids` is undefined until the walks are known. */
export function useTracking(providerId: string, ids: readonly string[] | undefined) {
  const walks = ids && [...ids].sort().join(',')
  useEffect(() => {
    if (walks === undefined) return
    if (!walks) return tracker?.stop()
    const paths = walks.split(',').map((id) => `/pet-care/partner/providers/${providerId}/walks/${id}/points`)
    if (tracker) {
      void savedToken().then((token) => tracker.start(paths.map((path) => apiBase() + path), token))
      return
    }
    const send = async () => {
      const points = [{ at: new Date().toISOString(), location: await locate() }]
      await Promise.all(paths.map((path) => api(path, z.null(), { body: { points }, method: 'POST' })))
    }
    // A place that is missed is no harm: the next one comes soon, and the owner sees when none comes.
    const quietly = () => void send().catch(() => undefined)
    quietly()
    const timer = setInterval(quietly, EVERY)
    return () => clearInterval(timer)
  }, [providerId, walks])
  // Logged out, or another business was chosen.
  useEffect(() => () => tracker?.stop(), [providerId])
}
