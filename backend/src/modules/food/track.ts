import type { FoodState } from '@contracts/food'
import { metersBetween, type Point } from '@/core/location/geo'
import { cityMinutes, measureRoute } from '@/core/location/route'

/** Where the rider of an order is going, by which road, and how long it still takes. */
export type Leg = 'to_restaurant' | 'to_customer'

const RIDE_KMH = 25

/** The way the rider is on now. Null while nobody has the order, and while the rider stands at a door. */
export function legOf(status: FoodState, hasRider: boolean): Leg | null {
  if (!hasRider) return null
  if (status === 'picked_up') return 'to_customer'
  return status === 'confirmed' || status === 'preparing' || status === 'ready_for_pickup' ? 'to_restaurant' : null
}

/* ---------- The road ---------- */

/** The points of a road in Google's encoding. */
export function decodeRoad(text: string): Point[] {
  const points: Point[] = []
  const at: [number, number] = [0, 0]
  let i = 0
  while (i < text.length) {
    for (const axis of [0, 1] as const) {
      let value = 0
      let shift = 0
      let byte: number
      do {
        if (i >= text.length) return points
        byte = text.charCodeAt(i++) - 63
        value |= (byte & 31) << shift
        shift += 5
      } while (byte >= 32)
      at[axis] += value & 1 ? ~(value >> 1) : value >> 1
    }
    points.push({ latitude: at[0] / 1e5, longitude: at[1] / 1e5 })
  }
  return points
}

/** How far a place is from a road, and which part of the road (0 to 1) still lies ahead from there. */
export function alongRoad(road: Point[], place: Point) {
  const narrow = Math.cos((place.latitude * Math.PI) / 180)
  let done = 0
  let best = { away: Infinity, done: 0 }
  road.slice(1).forEach((to, i) => {
    const from = road[i]!
    const [x, y] = [(to.longitude - from.longitude) * narrow, to.latitude - from.latitude]
    const [px, py] = [(place.longitude - from.longitude) * narrow, place.latitude - from.latitude]
    const long = x * x + y * y
    const part = long ? Math.min(1, Math.max(0, (px * x + py * y) / long)) : 0
    const nearest = {
      latitude: from.latitude + (to.latitude - from.latitude) * part,
      longitude: from.longitude + (to.longitude - from.longitude) * part,
    }
    const length = metersBetween(from, to)
    const away = metersBetween(place, nearest)
    if (away < best.away) best = { away, done: done + length * part }
    done += length
  })
  return { away: best.away, left: done ? 1 - best.done / done : 0 }
}

/** Further from the road than this, the rider has taken another one. A position in a city is often 50 metres wrong. */
const OFF_ROAD = 150
const ASK_AGAIN = 60_000
/** After Google gave no road. */
const RETRY = 10 * 60_000
const MOST_ASKS = 6
const KEEP = 6 * 60 * 60_000

type Kept = { road: Point[]; polyline: string; minutes: number }

/**
 * Every question to Google costs money, so the road is asked for once on each leg and kept. It is asked again only
 * when the rider left it, at most once a minute and six times on a leg. A new position alone never asks.
 *
 * Kept in the memory of the API process: after a restart each order on its way asks once more.
 */
export function riderRoads(measure: typeof measureRoute = measureRoute) {
  const roads = new Map<string, { at: number; asks: number; answer: Promise<Kept> }>()

  function ask(key: string, points: Point[], now: number) {
    for (const [old, { at }] of roads) if (now - at > KEEP) roads.delete(old)
    const answer = measure(points).then(({ polyline, minutes }) => ({ minutes, polyline, road: decodeRoad(polyline) }))
    const entry = { answer, asks: (roads.get(key)?.asks ?? 0) + 1, at: now }
    roads.set(key, entry)
    return entry
  }

  /** `key` names the order, the rider and the leg. An empty `polyline` means that the road is not known. */
  return async function roadOf(key: string, rider: Point, goal: Point, now = Date.now()) {
    let entry = roads.get(key) ?? ask(key, [rider, goal], now)
    let kept = await entry.answer
    let on = alongRoad(kept.road, rider)
    const isLost = on.away > OFF_ROAD // also when there is no road
    if (isLost && entry.asks < MOST_ASKS && now - entry.at > (kept.polyline ? ASK_AGAIN : RETRY)) {
      // Another request may have asked while this one waited.
      const latest = roads.get(key)
      entry = latest && latest !== entry ? latest : ask(key, [rider, goal], now)
      kept = await entry.answer
      on = alongRoad(kept.road, rider)
    }
    if (on.away > OFF_ROAD) return { minutes: cityMinutes(metersBetween(rider, goal)), polyline: '' }
    return { minutes: Math.max(1, Math.ceil(kept.minutes * on.left)), polyline: kept.polyline }
  }
}

/* ---------- The time ---------- */

type Times = {
  status: FoodState
  acceptedAt: Date | null
  pickedUpAt: Date | null
  /** How long the restaurant says it cooks. */
  prepMinutes: number
  /** From the restaurant to the customer. */
  distanceKm: number
  hasRider: boolean
  /** The customer collects it: only the cooking counts. */
  isTakeaway: boolean
  /** What the rider still needs on this leg, when their place is known. */
  legMinutes: number | null
}

/** Minutes until the food is at the door, or ready for a takeaway, and null when nobody can say. */
export function minutesLeft({ status, acceptedAt, pickedUpAt, prepMinutes, distanceKm, hasRider, isTakeaway, legMinutes }: Times, now = new Date()) {
  const ride = isTakeaway ? 0 : Math.max(1, Math.ceil((distanceKm / RIDE_KMH) * 60))
  const since = (from: Date | null) => (from ? (now.getTime() - from.getTime()) / 60_000 : 0)
  switch (status) {
    case 'created':
      return prepMinutes + ride
    case 'confirmed':
    case 'preparing':
    case 'ready_for_pickup': {
      const cooking = status === 'ready_for_pickup' ? 0 : Math.max(0, Math.ceil(prepMinutes - since(acceptedAt)))
      // The food is done and nobody brings it yet, or it waits for the customer.
      if (!hasRider && cooking === 0) return null
      return Math.max(cooking, legMinutes ?? 0) + ride
    }
    case 'reached_pickup':
      return ride
    case 'picked_up': {
      if (legMinutes !== null) return legMinutes
      const left = Math.ceil(ride - since(pickedUpAt))
      return left > 0 ? left : null
    }
    default:
      return null
  }
}
