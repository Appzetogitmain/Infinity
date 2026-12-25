import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import { useEffect, useState } from 'react'
import type { Mode } from './mode'

/** Its own store, so the choice stays after a logout. */
const storage = createAsyncStorage('infinity-driver-mode')

/** Rides or Delivery, as the driver left it on this phone. */
export function useMode() {
  const [mode, setMode] = useState<Mode>() // undefined while it is read

  useEffect(() => {
    void storage
      .getItem('mode')
      .catch(() => null)
      .then((saved) => setMode((now) => now ?? (saved === 'delivery' ? 'delivery' : 'rides')))
  }, [])

  useEffect(() => {
    // Failing to save only means another start page next time.
    if (mode) storage.setItem('mode', mode).catch(() => undefined)
  }, [mode])

  return [mode ?? 'rides', setMode] as const
}
