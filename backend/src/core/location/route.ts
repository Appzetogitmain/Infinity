import { z } from 'zod'
import { env } from '../../config/env'
import { logger } from '../../config/logger'
import { redis } from '../../config/redis'
import { getAppSettings } from '../settings/app-settings'
import { metersBetween, type Point } from './geo'

/** Roads are longer than a straight line. Used when Google gives no answer. */
const ROAD_FACTOR = 1.3
const CITY_KMH = 25
const CACHE_SECONDS = 15 * 60
const URL = 'https://routes.googleapis.com/directions/v2:computeRoutes'

/** `polyline` is the way by road in Google's encoding, or empty when only an estimate is known. */
export type Route = { meters: number; minutes: number; polyline: string }
const answerSchema = z.object({
  routes: z
    .array(
      z.object({
        distanceMeters: z.number().positive(),
        duration: z.string().regex(/^\d+s$/),
        polyline: z.object({ encodedPolyline: z.string() }).optional(),
      })
    )
    .min(1),
})

/** How long a vehicle in the city needs for this many metres in a straight line. At least a minute. */
export const cityMinutes = (straightMeters: number) =>
  Math.max(1, Math.round(((straightMeters * ROAD_FACTOR) / 1000 / CITY_KMH) * 60))

export function estimatedRoute(points: Point[]): Route {
  const straight = points.slice(1).reduce((sum, point, i) => sum + metersBetween(points[i]!, point), 0)
  const meters = Math.round(straight * ROAD_FACTOR)
  return { meters, minutes: Math.ceil((meters / 1000 / CITY_KMH) * 60), polyline: '' }
}

/**
 * Distance and time by road through all points. Always measured here and never taken from an app.
 * Kept for a few minutes, so a price and the booking that follows use the same distance.
 */
export async function measureRoute(points: Point[]): Promise<Route> {
  const key = `route:${points.map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join('|')}`
  try {
    const saved = await redis.get(key)
    if (saved) return { polyline: '', ...(JSON.parse(saved) as Omit<Route, 'polyline'>) }
  } catch {
    // Without Redis the route is measured again.
  }
  const route = (await askGoogle(points)) ?? estimatedRoute(points)
  await redis.set(key, JSON.stringify(route), 'EX', CACHE_SECONDS).catch(() => undefined)
  return route
}

async function askGoogle(points: Point[]): Promise<Route | undefined> {
  try {
    const key = (await getAppSettings()).keys.GOOGLE_MAPS_SERVER_API_KEY?.value ?? env.GOOGLE_MAPS_SERVER_API_KEY
    if (!key) return undefined
    const [origin, ...rest] = points.map((latLng) => ({ location: { latLng } }))
    const response = await fetch(URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({ origin, destination: rest.pop(), intermediates: rest, travelMode: 'DRIVE' }),
      signal: AbortSignal.timeout(4_000),
    })
    if (!response.ok) throw new Error(`Google answered ${response.status}`)
    const { distanceMeters, duration, polyline } = answerSchema.parse(await response.json()).routes[0]!
    return { meters: distanceMeters, minutes: Math.ceil(parseInt(duration) / 60), polyline: polyline?.encodedPolyline ?? '' }
  } catch (error) {
    // A booking must not fail because of the map service.
    logger.warn({ error: (error as Error).message }, 'Road distance is estimated')
    return undefined
  }
}
