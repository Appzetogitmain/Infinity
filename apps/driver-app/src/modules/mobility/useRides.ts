import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from 'react-native'
import { z } from 'zod'
import { ApiRequestError } from '@shared/contracts/http'
import { rideOfferSchema, rideSchema } from '@shared/contracts/mobility'
import type { DriverStep, RideDto, RideOfferDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { messageOf } from '../../useLoad'
import { isOver, isUnpaid } from './model'

const REFRESH = 5_000
const root = '/mobility/driver'
const send = (path: string, body: object = {}) => api(`${root}${path}`, rideSchema, { body, method: 'POST' })

export const loadTrip = (id: string) => api(`${root}/rides/${id}`, rideSchema)
export const doStep = (id: string, step: DriverStep) => send(`/rides/${id}/step`, step)
/** The customer wanted to pay online but gave cash. */
export const takeCash = (id: string) => send(`/rides/${id}/cash`)
export const acceptOffer = (id: string) => send(`/offers/${id}/accept`)
export const askMore = (id: string, extraPaise: number) =>
  api(`${root}/offers/${id}/bid`, z.null(), { body: { extraPaise }, method: 'POST' })
export const refuseOffer = (id: string) =>
  api(`${root}/offers/${id}/refuse`, z.null(), { body: {}, method: 'POST' })
export const giveBack = (id: string, reason: string) =>
  api(`${root}/rides/${id}/give-back`, z.null(), { body: { reason }, method: 'POST' })

/**
 * What the driver sees now. A trip that is over makes room for one accepted since, on the card over other apps.
 * `ride` stays undefined when the one on the screen is still right.
 * A trip that only waits for the online payment does not hold up new offers: the server has freed the driver.
 */
async function fetchNow(id: string | undefined, { isOnline, isDone, isSettled }: { isOnline: boolean; isDone: boolean; isSettled: boolean }) {
  const loadOffers = () => (isOnline ? api(`${root}/offers`, z.array(rideOfferSchema)) : Promise.resolve([]))
  const current = !id || isDone ? await api(`${root}/rides/current`, rideSchema.nullable()) : null
  if (current) return { offers: [], ride: current }
  if (id && !isSettled) {
    const ride = await loadTrip(id).catch((e: unknown) => {
      // Our team gave the trip to someone else.
      if (e instanceof ApiRequestError && e.status === 404) return null
      throw e
    })
    return { offers: isDone ? await loadOffers() : [], ride }
  }
  return { offers: await loadOffers(), ride: id ? undefined : null }
}

/** The trip on the screen and, unless one runs, the rides offered to an online driver. */
export function useRides(isOnline: boolean) {
  const [ride, setRide] = useState<RideDto | null>(null)
  const [offers, setOffers] = useState<RideOfferDto[]>([])
  const [error, setError] = useState('')
  const [isReady, setIsReady] = useState(false) // whether a ride runs is known, or could not be asked
  const latest = useRef(0)
  const id = ride?.id
  const isDone = ride !== null && isOver(ride)
  /** It does not change any more. It stays until the driver closes it or takes the next one. */
  const isSettled = isDone && !isUnpaid(ride)

  const refresh = useCallback(() => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    return fetchNow(id, { isDone, isOnline, isSettled }).then(
      (now) => {
        if (turn !== latest.current) return
        if (id && now.ride === null) {
          Alert.alert('This trip is not yours any more', 'Our team gave it to another driver. You get new rides as before.')
        }
        if (now.ride !== undefined) setRide(now.ride)
        setOffers(now.offers)
        setError('')
      },
      (e: unknown) => {
        if (turn === latest.current) setError(messageOf(e))
      }
    ).finally(() => setIsReady(true))
  }, [id, isDone, isOnline, isSettled])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => void refresh(), REFRESH)
    return () => clearInterval(timer)
  }, [refresh])

  /** Shows this trip, or none, without waiting for the next refresh. */
  const show = useCallback((next: RideDto | null) => {
    latest.current++
    setRide(next)
    setOffers([])
  }, [])

  return { error, isReady, offers, refresh, ride, show }
}
export type Rides = ReturnType<typeof useRides>
