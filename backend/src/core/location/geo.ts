export type Point = { latitude: number; longitude: number }

const EARTH_METERS = 6_378_137
const radians = (degrees: number) => (degrees * Math.PI) / 180

/** Straight line between two places. */
export function metersBetween(a: Point, b: Point) {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2
  return 2 * EARTH_METERS * Math.asin(Math.sqrt(h))
}

/** Whether a place is inside an area, given by its corners in order. */
export function isInside({ latitude, longitude }: Point, corners: Point[]) {
  let inside = false
  corners.forEach((a, i) => {
    const b = corners[(i + corners.length - 1) % corners.length]!
    if (a.latitude > latitude === b.latitude > latitude) return
    const crossing =
      ((b.longitude - a.longitude) * (latitude - a.latitude)) / (b.latitude - a.latitude) + a.longitude
    if (longitude < crossing) inside = !inside
  })
  return inside
}

/** A box around a place, for a quick first search in the database. */
export function boxAround({ latitude, longitude }: Point, km: number) {
  const north = km / 111
  const east = north / Math.max(0.01, Math.cos(radians(latitude)))
  return {
    latitude: { gte: latitude - north, lte: latitude + north },
    longitude: { gte: longitude - east, lte: longitude + east },
  }
}
