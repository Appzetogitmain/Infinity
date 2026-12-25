import { useEffect, useRef } from 'react'
import { NativeModules, Vibration } from 'react-native'
import { fileUrl } from '@shared/contracts/files'
import { orderSoundSchema } from '@shared/contracts/sounds'
import { API_BASE, api } from './api'

// Android: OrderSoundPackage.kt; the browser preview: web/react-native.js. Silent on iOS for now.
const player = NativeModules.OrderSound as { play: (url: string | null) => void; stop: () => void } | undefined
const VIBRATION = [0, 500, 250, 500, 250, 500, 1200]

/** While `isRinging`: the order sound of the developer panel in a loop, and vibration. */
export function useOrderRing(isRinging: boolean) {
  const url = useRef<string | null>(null) // null: the built-in sound

  useEffect(() => {
    const load = () =>
      api('/sounds/order', orderSoundSchema).then(
        ({ path }) => {
          url.current = path === null ? null : fileUrl(API_BASE, path)
        },
        () => undefined // the last one, or the built-in one, still rings
      )
    void load()
    const timer = setInterval(() => void load(), 5 * 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!isRinging) return
    Vibration.vibrate(VIBRATION, true)
    player?.play(url.current)
    return () => {
      Vibration.cancel()
      player?.stop()
    }
  }, [isRinging])
}
