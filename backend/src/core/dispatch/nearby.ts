import type { DeliveryService } from '@contracts/accounts'
import { db } from '../../config/database'
import { boxAround, metersBetween, type Point } from '../location/geo'
import { overCashLimit } from '../payments/captain-wallet'
import { busyDrivers } from './busy'

/** An older position no longer says where a driver is. The Driver app sends one at least every 30 seconds. */
export const FRESH_MS = 90_000

type Search = {
  /** A service the driver is approved for, e.g. "ride". */
  service: string
  vehicleTypes: string[]
  around: Point
  radiusKm: number
}

/** The accounts of approved, online drivers near a place who take this job and have no other, whatever they drive. For delivery requests. */
export async function onlineDriversNear(around: Point, radiusKm: number, job: DeliveryService, maxAgeMs = FRESH_MS) {
  const rows = await db.driver.findMany({
    where: {
      status: 'approved',
      isOnline: true,
      services: { has: job },
      locatedAt: { gte: new Date(Date.now() - maxAgeMs) },
      account: { isActive: true },
      ...boxAround(around, radiusKm),
    },
    select: { accountId: true, latitude: true, longitude: true },
    take: 100,
  })
  const ids = rows
    .filter(({ latitude, longitude }) => metersBetween(around, { latitude: latitude!, longitude: longitude! }) <= radiusKm * 1000)
    .map(({ accountId }) => accountId)
  const [over, busy] = await Promise.all([overCashLimit(ids), busyDrivers(ids)])
  return ids.filter((id) => !over.includes(id) && !busy.has(id))
}

/** Approved drivers who are online near a place and have no job, nearest first. */
export async function nearbyDrivers({ service, vehicleTypes, around, radiusKm }: Search) {
  const rows = await db.driver.findMany({
    where: {
      status: 'approved',
      isOnline: true,
      services: { has: service },
      vehicleType: { in: vehicleTypes },
      locatedAt: { gte: new Date(Date.now() - FRESH_MS) },
      account: { isActive: true },
      ...boxAround(around, radiusKm),
    },
    select: { accountId: true, vehicleType: true, latitude: true, longitude: true },
    take: 500,
  })
  const ids = rows.map(({ accountId }) => accountId)
  const [over, busy] = await Promise.all([overCashLimit(ids), busyDrivers(ids)])
  return rows
    .filter(({ accountId }) => !over.includes(accountId) && !busy.has(accountId))
    .map(({ accountId, vehicleType, latitude, longitude }) => {
      const place = { latitude: latitude!, longitude: longitude! }
      return { accountId, vehicleType, ...place, meters: Math.round(metersBetween(around, place)) }
    })
    .filter(({ meters }) => meters <= radiusKm * 1000)
    .sort((a, b) => a.meters - b.meters)
}
