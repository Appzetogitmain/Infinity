import { useEffect } from 'react'
import { NativeModules, Vibration } from 'react-native'
import { orderSoundSchema } from '@shared/contracts/sounds'
import { api, serverFileUrl } from './api'
import { useLoad } from './useLoad'

// Android: OrderSoundPackage.kt. The browser preview: web/react-native.js. iOS has no sound yet, only vibration.
const player = NativeModules.OrderSound as { play: (url: string | null) => void; stop: () => void } | undefined

const fetchSound = () => api('/sounds/order', orderSoundSchema)

/**
 * While `on`, the phone plays the order sound over and over and vibrates in `pattern`, which must not change between
 * draws. The sound is the one chosen in the developer panel. It is asked for every minute while the screen that
 * uses this is open, so a new order rings at once. Without an answer the phone plays the sound that came with the app.
 */
export function useRing(on: boolean, pattern: number[]) {
  const { data } = useLoad(fetchSound, 60_000, 'orderSound')
  const url = data?.path ? serverFileUrl(data.path) : null

  useEffect(() => {
    if (!on) return
    Vibration.vibrate(pattern, true)
    return () => Vibration.cancel()
  }, [on, pattern])

  useEffect(() => {
    if (!on) return
    player?.play(url)
    return () => player?.stop()
  }, [on, url])
}
