import type { FoodOrderDto, FoodState } from '@shared/contracts/food'

/** The maths and the words of the tracking page, without any screen. */
export type Point = { latitude: number; longitude: number }
export type Camera = { center: Point; zoom: number }

const METRES = 111_320 // in one degree of latitude
const flat = ({ latitude }: Point) => Math.cos((latitude * Math.PI) / 180)

/** Metres in a straight line. Good enough inside one city. */
export const metresBetween = (a: Point, b: Point) =>
  Math.hypot((b.latitude - a.latitude) * METRES, (b.longitude - a.longitude) * METRES * flat(a))

const between = (from: Point, to: Point, part: number): Point => ({
  latitude: from.latitude + (to.latitude - from.latitude) * part,
  longitude: from.longitude + (to.longitude - from.longitude) * part,
})

/** Degrees from north, clockwise. */
const headingOf = (from: Point, to: Point) =>
  ((Math.atan2((to.longitude - from.longitude) * flat(from), to.latitude - from.latitude) * 180) / Math.PI + 360) % 360

/** Turns a part of the way towards another heading, over the shorter side. */
export const turn = (from: number, to: number, part: number) => (from + ((((to - from) % 360) + 540) % 360 - 180) * part + 360) % 360

/* ---------- The road ---------- */

/** The points of a road in Google's encoding. What cannot be read gives no points. */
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

/** The nearest place on a road: how many metres from its start, and how far away. */
export function placeOnRoad(road: Point[], place: Point) {
  let done = 0
  let best = { along: 0, away: Infinity }
  road.slice(1).forEach((to, i) => {
    const from = road[i]!
    const narrow = flat(from)
    const [x, y] = [(to.longitude - from.longitude) * narrow, to.latitude - from.latitude]
    const [px, py] = [(place.longitude - from.longitude) * narrow, place.latitude - from.latitude]
    const long = x * x + y * y
    const part = long ? Math.min(1, Math.max(0, (px * x + py * y) / long)) : 0
    const length = metresBetween(from, to)
    const away = metresBetween(place, between(from, to, part))
    if (away < best.away) best = { along: done + length * part, away }
    done += length
  })
  return best
}

/** The place this many metres along a road, where it leads from there, and the road that is left. */
export function rideAlong(road: Point[], metres: number): Ride {
  let done = 0
  for (let i = 1; i < road.length; i++) {
    const [from, to] = [road[i - 1]!, road[i]!]
    const length = metresBetween(from, to)
    if (length > 0 && (done + length >= metres || i === road.length - 1)) {
      const at = between(from, to, Math.min(1, Math.max(0, (metres - done) / length)))
      return { ahead: [at, ...road.slice(i)], at, heading: headingOf(from, to) }
    }
    done += length
  }
  return { ahead: road, at: road.at(-1)!, heading: 0 }
}

/** Where the rider is drawn, which way they look, and the line in front of them. */
export type Ride = { at: Point; heading: number; ahead: Point[] }
export type Way = {
  rider: Point
  road: Point[]
  /** Where this leg ends. Null while the rider stands at a door. */
  goal: Point | null
}

/** A place this near a road is on it: a position in a city is often 50 metres wrong. */
const ON_ROAD = 150
/** A position that jumps back less than this is an error, not a turn. */
const JUMP = 60
/** Without a road, a shorter move says nothing about the direction. */
const STEP = 8

/**
 * The move from where the rider is drawn to their new position, for a part from 0 to 1. It follows the road, so
 * the bike does not cut through houses. Without a road it is a straight line.
 */
export function planMove(now: Ride | null, { rider, road, goal }: Way): (part: number) => Ride {
  const end = placeOnRoad(road, rider)
  if (end.away <= ON_ROAD) {
    const start = now ? placeOnRoad(road, now.at) : end
    const from = start.away <= ON_ROAD ? start.along : end.along
    const to = end.along < from && from - end.along < JUMP ? from : end.along
    return (part) => rideAlong(road, from + (to - from) * part)
  }
  const from = now?.at ?? rider
  const heading = metresBetween(from, rider) > STEP ? headingOf(from, rider) : (now?.heading ?? (goal ? headingOf(rider, goal) : 0))
  return (part) => {
    const at = between(from, rider, part)
    return { ahead: goal ? [at, goal] : [], at, heading }
  }
}

/* ---------- The camera ---------- */

const TILE = 256
/** The nearest look, for places that are close together. */
const NEAREST = 16.5
const FURTHEST = 9

const toWorld = ({ latitude, longitude }: Point) => {
  const sin = Math.sin((latitude * Math.PI) / 180)
  return { x: ((longitude + 180) / 360) * TILE, y: (0.5 - Math.atanh(sin) / (2 * Math.PI)) * TILE }
}
const fromWorld = (x: number, y: number): Point => ({
  latitude: (Math.asin(Math.tanh((0.5 - y / TILE) * 2 * Math.PI)) * 180) / Math.PI,
  longitude: (x / TILE) * 360 - 180,
})

export type Room = { top: number; bottom: number; side: number }

/**
 * Shows all points in the part of the map that nothing covers. The zoom counts tiles of 256 pixels, as Google does.
 * `middle` moves the centre, for a map that already keeps clear of a part of itself.
 */
export function cameraFor(points: Point[], size: { width: number; height: number }, room: Room, middle = size.height / 2): Camera {
  const places = points.map(toWorld)
  const [xs, ys] = [places.map(({ x }) => x), places.map(({ y }) => y)]
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const free = { height: Math.max(40, size.height - room.top - room.bottom), width: Math.max(40, size.width - 2 * room.side) }
  const scale = Math.min(free.width / Math.max(right - left, 1e-9), free.height / Math.max(bottom - top, 1e-9))
  const zoom = Math.min(NEAREST, Math.max(FURTHEST, Math.log2(scale)))
  const wanted = (room.top + size.height - room.bottom) / 2
  return { center: fromWorld((left + right) / 2, (top + bottom) / 2 + (middle - wanted) / 2 ** zoom), zoom }
}

/* ---------- The page ---------- */

/** Between the card and the bottom of the map. */
export const CARD_GAP = 26
export const BAR = 56

/** How high the map is when it is stretched, and how much of it shows when it rests. */
export function heightsOf(screen: number, topInset: number, card: number) {
  const needed = topInset + BAR + 210 + card + CARD_GAP
  const resting = Math.round(Math.min(screen * 0.72, Math.max(screen * 0.5, needed)))
  const open = Math.round(Math.max(resting + 90, screen * 0.88))
  return { open, resting, travel: open - resting }
}

/** Where the page goes when it is let go between the two states: it follows the way it was pulled. */
export function settleAt(y: number, travel: number, wasOpen: boolean) {
  if (y <= 0 || y >= travel) return y
  const pulled = wasOpen ? y : travel - y
  return pulled > travel * 0.18 === wasOpen ? travel : 0
}

/* ---------- The words ---------- */

/** What the card says: a short title, and a line below it. */
export function tell(status: FoodState, restaurant: string, rider: string | undefined): [title: string, text: string] {
  const name = rider?.trim().split(/\s+/)[0] || 'Your delivery partner'
  switch (status) {
    case 'created':
      return ['Order placed', `Waiting for ${restaurant} to accept it`]
    case 'confirmed':
      return ['Order accepted', rider === undefined ? 'The kitchen starts soon' : `${name} is riding to the restaurant`]
    case 'preparing':
      return ['In the kitchen', rider === undefined ? 'Fresh from the kitchen, just for you' : `${name} is riding to the restaurant`]
    case 'ready_for_pickup':
      return rider === undefined ? ['Food is packed', 'Looking for a delivery partner'] : ['Pickup soon', `${name} is on the way to pick up your food`]
    case 'reached_pickup':
      return ['Picking up', `${name} is at the restaurant`]
    case 'picked_up':
      return ['On the way', `${name} is bringing your food`]
    case 'reached_drop':
      return ['At your door', `${name} has arrived with your food`]
    default:
      return ['Order', restaurant]
  }
}

/** The same for a takeaway, which the customer collects. */
export function tellTakeaway(status: FoodState, restaurant: string): [title: string, text: string] {
  if (status === 'preparing') return ['In the kitchen', 'We tell you when you can collect it']
  if (status === 'ready_for_pickup') return ['Ready to collect', `Your food waits for you at ${restaurant}`]
  return tell(status, restaurant, undefined)
}

/** How the food is paid, for the row below the map. */
export function tellPayment({ isTakeaway, paymentMethod, paymentStatus }: Pick<FoodOrderDto, 'isTakeaway' | 'paymentMethod' | 'paymentStatus'>, amount: string): [title: string, text: string] {
  const place = isTakeaway ? 'at the restaurant' : 'at the door'
  if (paymentStatus === 'refunded') return [`${amount} is back in your wallet`, 'This order was paid from it']
  if (paymentStatus === 'not_needed') return ['Nothing to pay', 'No money was taken for this order']
  if (paymentMethod === 'wallet') return [`${amount} paid from your wallet`, `Nothing to pay ${place}`]
  if (paymentStatus === 'paid') return [`${amount} paid in cash`, `Paid ${place}`]
  return [`Pay ${amount} in cash`, isTakeaway ? 'At the restaurant, when you collect it' : 'At the door, when your food is there']
}

/** "Seen 4 min ago", or nothing while the position is new. The phone of a rider sends one every 25 seconds. */
export function lastSeen(at: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000)
  return minutes < 2 ? '' : `Seen ${minutes} min ago`
}
