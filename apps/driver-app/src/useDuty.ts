import { useCallback, useEffect, useRef, useState } from 'react'
import { driverSchema } from '@shared/contracts/accounts'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from './api'
import type { Driver } from './auth'
import { LocationError, locate } from './location'
import { vehicleOf } from './modules/mobility/vehicles'
import { createPresence } from './presence'
import { pauseSharing, resumeSharing } from './requestCard'
import { messageOf } from './useLoad'

/** The server offers no rides to a driver whose last position is older than 90 seconds. */
const SHARE_EVERY = 25_000

/**
 * Going online and offline. While online, the position is sent again and again. Android stops this when
 * another app is in front, so the foreground service of requestCard.tsx sends it then.
 */
export function useDuty(
  driver: Driver,
  onDriver: (driver: Driver) => void,
  /** Our team has withdrawn the approval. */
  onRefused: () => Promise<void>
) {
  const { isOnline } = driver
  const [since, setSince] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [locationError, setLocationError] = useState<LocationError>()
  const [place, setPlace] = useState<{ latitude: number; longitude: number }>()

  const fail = useCallback((e: unknown) => {
    setError(messageOf(e))
    setLocationError(e instanceof LocationError ? e : undefined)
  }, [])

  const [presence] = useState(() =>
    createPresence(
      async () => {
        const location = await locate()
        setPlace(location)
        return location
      },
      (isOnline, location) => api('/driver/presence', driverSchema, { body: { isOnline, location }, method: 'PUT' })
    )
  )

  /** Sends where the driver is now. Throws with the reason. */
  const share = useCallback(async () => {
    const next = await presence.share()
    if (!next) return // offline since
    onDriver(next)
    setError('')
    setLocationError(undefined)
  }, [onDriver, presence])

  const changing = useRef(false) // a second tap may come before the screen shows the first one

  const change = async (online: boolean) => {
    if (changing.current) return
    changing.current = true
    setBusy(true)
    setError('')
    setLocationError(undefined)
    try {
      if (online) {
        presence.start()
        await share()
        setSince(Date.now())
      } else {
        onDriver(await presence.stop(pauseSharing))
      }
    } catch (e) {
      if (!online) resumeSharing()
      fail(e)
    }
    changing.current = false
    setBusy(false)
  }

  useEffect(() => {
    if (!isOnline) return
    let isCurrent = true
    const send = () =>
      share().catch((e: unknown) => {
        if (e instanceof ApiRequestError && e.status === 403) return onRefused()
        if (isCurrent) fail(e)
      })
    void send()
    const timer = setInterval(() => void send(), SHARE_EVERY)
    return () => {
      isCurrent = false
      clearInterval(timer)
    }
  }, [fail, isOnline, onRefused, share])

  return { busy, change, error, isOnline, locationError, place, share, since, vehicle: vehicleOf(driver.vehicleType).id }
}
export type Duty = ReturnType<typeof useDuty>
