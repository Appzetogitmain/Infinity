import { useCallback } from 'react'
import { z } from 'zod'
import { rideSchema } from '@shared/contracts/mobility'
import { api } from './api'
import { sumUp } from './format'
import { modeOfService } from './mode'
import type { Mode } from './mode'
import { useLoad } from './useLoad'

/** What the last 100 finished trips brought, rides and parcels apart. Loads again after every finished trip. */
export function useEarnings(finishedTrip: string | undefined) {
  const load = useCallback(async () => {
    void finishedTrip // a new trip needs a new sum
    const trips = await api('/mobility/driver/rides?status=completed&limit=100', z.array(rideSchema))
    const sumOf = (mode: Mode) =>
      sumUp(
        trips
          .filter(({ service }) => modeOfService(service) === mode)
          .map(({ driverPaise, scheduledFor }) => ({ at: scheduledFor, paise: driverPaise ?? 0 }))
      )
    return { parcels: sumOf('delivery'), rides: sumOf('rides') }
  }, [finishedTrip])
  return useLoad(load).data
}
export type Earnings = ReturnType<typeof sumUp>
