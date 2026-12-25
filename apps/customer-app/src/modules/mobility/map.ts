/** The maths of the ride map, without any screen. */
export type Point = { latitude: number; longitude: number }
export type LngLat = [longitude: number, latitude: number]
/** West, south, east, north. */
export type Bounds = [west: number, south: number, east: number, north: number]

export const lngLat = ({ latitude, longitude }: Point): LngLat => [longitude, latitude]
const METRES = 111_320 // in one degree of latitude

/** The points of a road in Google's encoding. What cannot be read gives no points. */
export function decodePolyline(text: string): Point[] {
  const points: Point[] = []
  const at = [0, 0]
  let i = 0
  while (i < text.length) {
    for (const axis of [0, 1]) {
      let value = 0
      let shift = 0
      let byte: number
      do {
        if (i >= text.length) return points
        byte = text.charCodeAt(i++) - 63
        value |= (byte & 31) << shift
        shift += 5
      } while (byte >= 32)
      at[axis]! += value & 1 ? ~(value >> 1) : value >> 1
    }
    points.push({ latitude: at[0]! / 1e5, longitude: at[1]! / 1e5 })
  }
  return points
}

/** Holds all points, and is at least `metres` wide, so a short trip still shows the streets around it. */
export function boundsOf(points: Point[], metres = 700): Bounds {
  const lats = points.map(({ latitude }) => latitude)
  const lngs = points.map(({ longitude }) => longitude)
  const [south, north] = [Math.min(...lats), Math.max(...lats)]
  const [west, east] = [Math.min(...lngs), Math.max(...lngs)]
  const tall = Math.max(0, metres / METRES - (north - south)) / 2
  const wide = Math.max(0, metres / (METRES * Math.cos((south * Math.PI) / 180)) - (east - west)) / 2
  return [west - wide, south - tall, east + wide, north + tall]
}

/** The edge of a circle on the ground, closed. */
export function circleAround({ latitude, longitude }: Point, metres: number): LngLat[] {
  const tall = metres / METRES
  const wide = tall / Math.cos((latitude * Math.PI) / 180)
  return Array.from({ length: 49 }, (_, i) => {
    const angle = (i / 48) * 2 * Math.PI
    return [longitude + wide * Math.cos(angle), latitude + tall * Math.sin(angle)]
  })
}

/** The way from one point to another, from 0 to 1. */
export const between = (from: Point, to: Point, part: number): Point => ({
  latitude: from.latitude + (to.latitude - from.latitude) * part,
  longitude: from.longitude + (to.longitude - from.longitude) * part,
})

/** Metres in a straight line. Good enough for places in and around one city. */
export function metresBetween(a: Point, b: Point) {
  const tall = (b.latitude - a.latitude) * METRES
  const wide = (b.longitude - a.longitude) * METRES * Math.cos((a.latitude * Math.PI) / 180)
  return Math.hypot(tall, wide)
}
