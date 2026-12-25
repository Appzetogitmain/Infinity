import { db } from '../../config/database'
import { boxAround, metersBetween, type Point } from '../location/geo'

/** An older position no longer says where a driver is. The Driver app sends one at least every 30 seconds. */
export const FRESH_MS = 90_000

type Search = {
  /** A service the driver is approved for, e.g. "ride". */
  service: string
  vehicleTypes: string[]
  around: Point
  radiusKm: number
}

/** Approved drivers who are online near a place, nearest first. The module checks who is busy. */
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
  return rows
    .map(({ accountId, vehicleType, latitude, longitude }) => {
      const place = { latitude: latitude!, longitude: longitude! }
      return { accountId, vehicleType, ...place, meters: Math.round(metersBetween(around, place)) }
    })
    .filter(({ meters }) => meters <= radiusKm * 1000)
    .sort((a, b) => a.meters - b.meters)
}
