import { NativeModules } from 'react-native'
import { useEffect, useRef, useState } from 'react'

/** Android only so far (GoogleMapPackage.kt). A build without a key has only the free map. */
const native = NativeModules.GoogleMapKey as { hasKey: boolean; isRefused: () => Promise<boolean> } | undefined

const LOOK_MS = 2_000
/** Google answers about the key in the first seconds. */
const LOOKS = 15
/** A phone without Google Play services never starts the map. */
const START_MS = 15_000

let isOff = false

/**
 * Google's map is shown first. A page changes to the free map when Google refuses the key or never starts.
 * Do not use `onMapLoaded` for this: it waits until nothing on the map moves, so a map that works would go.
 */
export function useNativeMap() {
  const [isGoogle, setIsGoogle] = useState(() => native?.hasKey === true && !isOff)
  const hasStarted = useRef(false)
  useEffect(() => {
    if (!isGoogle) return
    let looks = 0
    const timer = setInterval(async () => {
      looks++
      if (looks === LOOKS) clearInterval(timer)
      const isRefused = await native?.isRefused().catch(() => false)
      if (!isRefused && (hasStarted.current || looks * LOOK_MS < START_MS)) return
      clearInterval(timer)
      isOff = true // the next pages do not wait again
      setIsGoogle(false)
    }, LOOK_MS)
    return () => clearInterval(timer)
  }, [isGoogle])
  const onStarted = () => {
    hasStarted.current = true
  }
  return { isGoogle, onStarted }
}
