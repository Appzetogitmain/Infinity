import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { ApiRequestError } from '@shared/contracts/http'
import { rideQuoteSchema, rideSchema, vehicleNearSchema } from '@shared/contracts/mobility'
import type { Place, RideQuote, RideService } from '@shared/contracts/mobility'
import { walletSchema } from '@shared/contracts/payments'
import { api } from '../../api'
import { addressAt } from './Places'
import { locate } from './location'
import type { Point } from './map'
import type { PayWay } from './model'
import { newKey, useTaxi } from './store'
import { messageOf, useAction, useLoad } from './useLoad'
import { usePaymentModes } from '../../kit/pay'

/** What every booking page needs: the pickup, the prices, how to pay and the booking itself. */
export type Trip = {
  service: RideService
  pickup: Place
  drop: Place
  stops: Place[]
  scheduledFor: string | null
  outstation: { tripType: 'one_way' | 'round_trip'; returnAt: string | null; passengers: number } | null
}
export type Offered = RideQuote['vehicles'][number]
/** The server wants 30 minutes. The customer also needs time to finish. */
export const MINUTES_AHEAD = 35
export const MAX_STOPS = 3
const UNNAMED = 'Current location'

/** The pickup, which starts where the phone is. */
export function usePickup() {
  const [pickup, setPickup] = useState<Place>()
  const [isLocating, setIsLocating] = useState(true)
  const [error, setError] = useState('')
  const find = useCallback(async () => {
    setIsLocating(true)
    setError('')
    try {
      const point = await locate()
      // The map and the prices do not wait for the name of the street.
      setPickup({ ...point, address: UNNAMED })
      setIsLocating(false)
      const address = await addressAt(point)
      if (address) setPickup((now) => (now?.latitude === point.latitude && now.address === UNNAMED ? { ...now, address } : now))
    } catch (e) {
      setError(messageOf(e))
      setIsLocating(false)
    }
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => void find(), 0)
    return () => clearTimeout(timer)
  }, [find])
  return { error, find, isLocating, pickup, setPickup }
}

const vehiclesSchema = z.array(vehicleNearSchema)
/** What can be booked around a place, before there is a trip. */
export function useVehicles(at: Point | undefined, service: RideService = 'ride') {
  // Moving the pickup within the street does not ask again.
  const spot = at && `latitude=${at.latitude.toFixed(3)}&longitude=${at.longitude.toFixed(3)}`
  const load = useCallback(
    () => (spot ? api(`/mobility/vehicles?${spot}&service=${service}`, vehiclesSchema) : Promise.resolve(undefined)),
    [spot, service]
  )
  const { data, error, isLoading, reload } = useLoad(load)
  return { error, isLoading, reload, vehicles: data }
}

/** Asks the server for the prices whenever the trip changes. */
export function useQuote(trip: Trip | undefined, promoCode: string) {
  const body = useMemo(() => trip && { ...trip, promoCode }, [trip, promoCode])
  const [answer, setAnswer] = useState<{ body: unknown; quote?: RideQuote; error?: string; isAway?: boolean }>()
  const latest = useRef(0)
  const ask = useCallback(async () => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    if (!body) return
    const next = await api('/mobility/quote', rideQuoteSchema, { body, method: 'POST' })
      .then((quote) => ({ body, error: '', isAway: false, quote }))
      .catch((e: unknown) => ({ body, error: messageOf(e), isAway: e instanceof ApiRequestError && e.code === 'NOT_AVAILABLE_HERE' }))
    if (turn === latest.current) setAnswer((now) => ({ ...now, ...next }))
  }, [body])
  useEffect(() => {
    const timer = setTimeout(() => void ask(), 250)
    return () => clearTimeout(timer)
  }, [ask])
  const isFresh = body !== undefined && answer?.body === body
  // `isAway`: we have no rides where the pickup is.
  return { error: isFresh ? (answer.error ?? '') : '', isAway: isFresh && answer.isAway === true, isFresh, quote: body && answer?.quote, refresh: ask }
}

const fetchWallet = () => api('/wallet', walletSchema)
export const useBalance = () => useLoad(fetchWallet).data?.balancePaise

/** Cash, the balance or online, as far as the vehicle takes it. */
export function usePayWay(methods: Offered['paymentMethods'] | undefined, totalPaise: number, isCashOnly = false) {
  const balancePaise = useBalance()
  const modes = usePaymentModes()
  const [chosen, setChosen] = useState<PayWay>('cash')
  const ways = (['cash', 'wallet', 'online'] as const).filter((way) => {
    if (!modes[way]) return false
    if (way === 'cash') return methods?.includes('cash')
    return !isCashOnly && methods?.includes('online') && (way === 'online' || balancePaise !== undefined)
  })
  const canUse = (way: PayWay) => ways.includes(way) && (way !== 'wallet' || (balancePaise ?? 0) >= totalPaise)
  const way = canUse(chosen) ? chosen : ways.find(canUse)
  return { balancePaise: balancePaise ?? 0, canUse, setWay: setChosen, way, ways }
}

const fetchCurrent = () => api('/mobility/rides/current', rideSchema.nullable())
/** The ride that is going on, or the one that is still to be paid. */
export const useCurrent = (repeat: number) => useLoad(fetchCurrent, repeat)

/** Someone who already has a ride goes straight to it: there is one at a time. */
export function useOneRideOnly() {
  const { reset } = useTaxi()
  const id = useCurrent(0).data?.id
  useEffect(() => {
    if (id) reset({ id, name: 'ride' })
  }, [id, reset])
}

/** Books a trip and opens it. Someone who already has a ride is taken to that one. */
export function useBook(refresh: () => Promise<void>) {
  const { payFromBalance, remember, reset, say } = useTaxi()
  const [key] = useState(newKey)
  const { busy, error, run } = useAction()
  const book = (trip: Trip, way: PayWay, rest: object) =>
    run(async () => {
      try {
        const ride = await api('/mobility/rides', rideSchema, {
          body: { ...trip, ...rest, paymentMethod: way === 'cash' ? 'cash' : 'online' },
          headers: { 'Idempotency-Key': key },
          method: 'POST',
        })
        if (way === 'wallet') payFromBalance(ride.id)
        remember(trip.drop)
        reset({ id: ride.id, name: 'ride' })
      } catch (e) {
        if (e instanceof ApiRequestError && (e.code === 'RIDE_IN_PROGRESS' || e.code === 'UNPAID_RIDE')) {
          const current = await fetchCurrent().catch(() => null)
          if (current) {
            say(e.message, false)
            return reset({ id: current.id, name: 'ride' })
          }
        }
        void refresh() // The price may have changed.
        throw e
      }
    })
  return { book, busy, error }
}
