import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useState } from 'react'

/** Its own store, so the choice stays after a logout. */
const storage = createAsyncStorage('infinity-driver-alerts')

/** The bell of the top bar: whether new requests ring on this phone. On until the driver turns it off. */
export function useAlerts() {
  const [isOn, setIsOn] = useState(true)

  useEffect(() => {
    void storage
      .getItem('isOn')
      .catch(() => null)
      .then((saved) => setIsOn(saved !== 'no'))
  }, [])

  const toggle = useCallback(() => {
    // Failing to save only means the bell is on again after a restart.
    storage.setItem('isOn', isOn ? 'no' : 'yes').catch(() => undefined)
    setIsOn(!isOn)
  }, [isOn])

  return [isOn, toggle] as const
}
