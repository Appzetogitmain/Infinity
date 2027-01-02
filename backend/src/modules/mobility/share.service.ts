import { randomBytes } from 'node:crypto'
import type { RideRoute, RideState, SharedRide } from '@contracts/mobility'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { redis } from '@/config/redis'
import type { Point } from '@/core/location/geo'
import { ApiError } from '@/utils/ApiError'
import { get, type Scope } from './rides.service'
import { roadThrough } from './road'

/** The states in which a ride can be followed. */
const live: RideState[] = ['accepted', 'arriving', 'started', 'arrived']

/* ---------- The road on the map ---------- */

/** One question to the map service every two minutes for each ride, however often the apps ask. */
const ROUTE_SECONDS = 2 * 60

export async function routeOf(scope: Scope, id: string): Promise<RideRoute> {
  const { status, pickup, drop, stops, driver, durationMinutes } = await get(scope, id)
  const from = driver?.location
  // The driver comes to the pickup, then drives to the drop. Otherwise the whole trip is shown.
  const points: Point[] | null =
    from && status === 'accepted' ? [from, pickup] : from && status === 'started' && !stops.length ? [from, drop] : null
  if (!points) {
    const { polyline } = await roadThrough([pickup, ...stops, drop])
    return { polyline, minutes: durationMinutes }
  }
  // The next driver after a give-back gets a road of their own.
  const key = `taxi:route:${id}:${status}:${driver?.vehicleNumber}`
  const saved = await redis.get(key).catch(() => null)
  if (saved) return JSON.parse(saved) as RideRoute
  const { polyline, minutes } = await roadThrough(points)
  const route = { polyline, minutes }
  await redis.set(key, JSON.stringify(route), 'EX', ROUTE_SECONDS).catch(() => undefined)
  return route
}

/* ---------- A link to follow a ride ---------- */

/** Kept in Redis, so a link ends by itself and can be turned off. The key is 24 random bytes that cannot be guessed. */
const SHARE_SECONDS = 24 * 60 * 60
const tokenKey = (token: string) => `taxi:share:${token}`
const rideKey = (rideId: string) => `taxi:share-of:${rideId}`

export async function shareRide(scope: Scope, id: string) {
  const { status } = await get(scope, id)
  if (!live.includes(status)) throw ApiError.conflict('A ride can be shared once a driver has accepted it.', 'CANNOT_SHARE')
  // Tapping again gives the same link.
  const token = (await redis.get(rideKey(id))) ?? randomBytes(24).toString('base64url')
  await redis.multi().set(tokenKey(token), id, 'EX', SHARE_SECONDS).set(rideKey(id), token, 'EX', SHARE_SECONDS).exec()
  return { url: `${env.CLIENT_URLS[0]!.replace(/\/$/, '')}/api/v1/mobility/track/${token}` }
}

export async function stopSharing(scope: Scope, id: string) {
  await get(scope, id)
  const token = await redis.get(rideKey(id))
  if (token) await redis.del(tokenKey(token), rideKey(id))
}

/** For anyone with the link, so it shows only what a family member needs. A wrong and an ended link look the same. */
export async function sharedRide(token: string): Promise<SharedRide> {
  const gone = () => ApiError.notFound('Link')
  const id = await redis.get(tokenKey(token))
  if (!id) throw gone()
  const ride = await db.taxiRide.findUnique({ where: { orderId: id }, include: { order: true, vehicleType: true } })
  if (!ride) throw gone()
  const status = ride.order.status as RideState
  const isLive = live.includes(status)
  const driver = ride.driverId ? await db.driver.findUnique({ where: { accountId: ride.driverId }, include: { account: true } }) : null
  const { latitude, longitude } = driver ?? { latitude: null, longitude: null }
  const goneMinutes = ride.startedAt ? (Date.now() - ride.startedAt.getTime()) / 60_000 : 0
  return {
    status,
    isLive,
    driver: driver?.account.name.split(' ')[0] ?? '',
    vehicle: [ride.vehicleType.name, driver?.vehicleModel].filter(Boolean).join(' · '),
    vehicleNumber: driver?.vehicleNumber ?? '',
    pickup: ride.pickupAddress,
    drop: ride.dropAddress,
    location: isLive && latitude !== null && longitude !== null ? { latitude, longitude } : null,
    etaMinutes: status === 'started' ? Math.max(1, Math.round(ride.durationMinutes - goneMinutes)) : null,
  }
}
