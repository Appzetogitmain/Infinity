import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Vibration } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { messageOf } from '../useLoad'
import {
  acceptOrder,
  fromEach,
  isGone,
  loadOffers,
  loadOrder,
  loadOrders,
  moveOrder,
  releaseOrder,
} from './api'
import { isCancelled, isOver, openOffers, ringKey } from './model'
import type { Delivery, RiderStatus } from './model'

/** The server allows 120 requests a minute from one address, so this is slower than for rides. */
const REFRESH = 7_000
/** Without a delivery, how often the app asks whether one became ours, such as on another phone. */
const LIVE_EVERY = 30_000

/**
 * The delivery of now and, without one, the delivery requests of Food, Grocery, Beauty and Laundry.
 * A driver has one delivery at a time.
 */
export function useDelivery(
  isOnline: boolean,
  /** False while the driver is on a ride. */
  isFree: boolean
) {
  const [current, setCurrent] = useState<Delivery | null>(null)
  const [offers, setOffers] = useState<Delivery[]>([])
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set())
  const [quiet, setQuiet] = useState<ReadonlySet<string>>(() => new Set())
  const [error, setError] = useState('')
  const [isReady, setIsReady] = useState(false)
  const [finished, setFinished] = useState('')
  const held = useRef<Delivery | null>(null)
  const latest = useRef(0)
  const shown = useRef(0) // answers of requests older than this one are out of date
  const acting = useRef(false) // one change at a time, however fast and wherever it is tapped
  const liveAt = useRef(0) // 0: not known yet whether a delivery runs
  const liveProblem = useRef('') // the business that did not say whether one of its deliveries runs

  const hold = useCallback((next: Delivery | null) => {
    const before = held.current
    held.current = next
    setCurrent(next)
    if (next && isOver(next)) {
      setFinished(ringKey(next))
      if (isCancelled(next) && before && !isOver(before)) {
        // The driver may be on another page, and on the way with the food.
        Vibration.vibrate([0, 500, 250, 500])
        Alert.alert('Order cancelled', `Do not deliver order ${next.number}.`)
      }
    }
  }, [])

  const tick = useCallback(async () => {
    if (acting.current) return
    const turn = ++latest.current
    // A late answer never replaces a newer one. On a slow phone network it may still come after the next request left.
    const isStale = () => turn < shown.current
    try {
      const mine = held.current
      if (mine) {
        if (isOver(mine)) return // stays until the driver closes it
        const next = await loadOrder(mine).catch((e: unknown) => {
          if (isGone(e)) return null // our team gave it to another driver
          throw e
        })
        if (isStale()) return
        shown.current = turn
        if (!next)
          Alert.alert('This delivery is not yours any more', 'You get new requests as before.')
        hold(next)
        setError('')
        return
      }
      if (Date.now() - liveAt.current >= LIVE_EVERY) {
        const live = await fromEach((business) => loadOrders(business, 'group=live'))
        if (isStale()) return
        shown.current = turn
        liveProblem.current = live.problem
        const first = live.rows
          .filter((order) => !isOver(order))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
        if (first) {
          hold(first)
          setOffers([])
          setError('')
          return
        }
        liveAt.current = Date.now()
      }
      if (!isOnline || !isFree) {
        setOffers([])
        setError(liveProblem.current)
        return
      }
      // One business that does not answer keeps its last requests and never hides the other one.
      const answers = await fromEach(loadOffers)
      if (isStale()) return
      shown.current = turn
      setOffers((now) => [
        ...answers.rows,
        ...now.filter((offer) => answers.failed.includes(offer.business)),
      ])
      setError(answers.problem || liveProblem.current)
    } catch (e) {
      if (!isStale()) setError(messageOf(e))
    } finally {
      setIsReady(true)
    }
  }, [hold, isFree, isOnline])

  useEffect(() => {
    void tick()
    const timer = setInterval(() => void tick(), REFRESH)
    return () => clearInterval(timer)
  }, [tick])

  /** Runs a change of the driver unless one already runs. */
  const once = async (change: () => Promise<void>) => {
    if (acting.current) return
    acting.current = true
    shown.current = ++latest.current
    try {
      await change()
    } finally {
      shown.current = ++latest.current
      acting.current = false
    }
  }

  const skip = (offer: Delivery) => setSkipped((now) => new Set(now).add(ringKey(offer)))
  /** Stops the ringing for these requests. They stay on the screen. */
  const silence = (list: Delivery[]) => setQuiet((now) => new Set([...now, ...list.map(ringKey)]))

  const accept = (offer: Delivery) =>
    once(async () => {
      silence([offer])
      try {
        hold(await acceptOrder(offer))
        setOffers([])
        setError('')
      } catch (e) {
        liveAt.current = 0 // the answer may be lost although we got the order
        if (!(e instanceof ApiRequestError) || e.status >= 500) throw e
        if (e.code !== 'HAS_ORDER') skip(offer) // with that code, the next check shows the delivery we have
        Alert.alert('Could not accept', e.message)
      }
    })

  /** Any step of the delivery. `move` is the one that most businesses share. */
  const change = (step: (mine: Delivery) => Promise<Delivery>) =>
    once(async () => {
      const mine = held.current
      if (!mine) return
      try {
        hold(await step(mine))
        setError('')
      } catch (e) {
        // Cancelled or moved meanwhile: show how it is now.
        if (e instanceof ApiRequestError && (e.status === 409 || e.status === 403)) {
          await loadOrder(mine).then(hold, () => undefined)
        }
        throw e
      }
    })

  const move = (to: RiderStatus, otp?: string) => change((mine) => moveOrder(mine, to, otp))

  /** The delivery is not ours any more after this. */
  const leave = (step: (mine: Delivery) => Promise<unknown>) =>
    once(async () => {
      const mine = held.current
      if (!mine) return
      await step(mine)
      hold(null)
    })
  /** The server does not offer a delivery again to the driver who gave it back. */
  const release = (reason: string) => leave((mine) => releaseOrder(mine, reason))

  /** Closes a finished delivery. */
  const done = () => {
    hold(null)
    liveAt.current = 0
    void tick()
  }

  const open = current || !isOnline || !isFree ? [] : openOffers(offers, skipped)
  return {
    accept,
    change,
    current,
    done,
    error,
    /** Changes with every finished delivery, so the money is counted again. */
    finished,
    isReady,
    leave,
    move,
    offers: open,
    refresh: () => {
      liveAt.current = 0
      return tick()
    },
    release,
    /** The requests that still ring. */
    ringing: open.filter((offer) => !quiet.has(ringKey(offer))),
    silence,
    skip,
  }
}
export type Deliveries = ReturnType<typeof useDelivery>
