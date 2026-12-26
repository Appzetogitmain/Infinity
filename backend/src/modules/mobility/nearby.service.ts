import { createHmac, randomUUID } from 'node:crypto'
import { driverApplicationSchema } from '@contracts/accounts'
import { vehicleKinds, type NearbyVehicle, type VehicleKind, type VehicleNear } from '@contracts/mobility'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { nearbyDrivers } from '@/core/dispatch/nearby'
import type { Point } from '@/core/location/geo'
import { cityMinutes } from '@/core/location/route'
import type { TaxiVehicleType } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings } from './settings.service'

/** Everything a driver can sign up with. These are not the names of our pictures: a motorcycle is drawn as a bike. */
const allDriverVehicles = driverApplicationSchema.shape.vehicleType.options
const pictureOf = (driverVehicle: string): VehicleKind =>
  driverVehicle === 'auto' || driverVehicle === 'car' ? driverVehicle : 'bike'

/** The picture for a vehicle type without a photo: the first vehicle its drivers use. */
export const kindOf = ({ driverVehicles }: Pick<TaxiVehicleType, 'driverVehicles'>): VehicleKind =>
  vehicleKinds.find((kind) => driverVehicles.some((vehicle) => pictureOf(vehicle) === kind)) ?? 'car'

export const nearOf = (vehicle: TaxiVehicleType, description: string, etaMinutes: number | null): VehicleNear => ({
  vehicleTypeId: vehicle.id,
  name: vehicle.name,
  seats: vehicle.seats,
  imageUrl: vehicle.imageUrl,
  description,
  kind: kindOf(vehicle),
  etaMinutes,
})

/** Drivers who are online and have no ride now, nearest first. */
async function freeDrivers(service: string, vehicleTypes: string[], around: Point) {
  const { maxRadiusKm } = await getSettings()
  const near = await nearbyDrivers({ service, vehicleTypes, around, radiusKm: maxRadiusKm })
  const busy = await db.taxiRide.findMany({
    where: { liveDriverId: { in: near.map((driver) => driver.accountId) } }, select: { liveDriverId: true },
  })
  const isBusy = new Set(busy.map((ride) => ride.liveDriverId))
  return near.filter((driver) => !isBusy.has(driver.accountId))
}

/** Gives, for each vehicle type, the minutes its nearest free driver needs. */
export async function nearestByVehicle(service: string, vehicles: TaxiVehicleType[], around: Point) {
  const drivers = await freeDrivers(service, [...new Set(vehicles.flatMap((vehicle) => vehicle.driverVehicles))], around)
  return ({ driverVehicles }: TaxiVehicleType) => {
    const nearest = drivers.find((driver) => driverVehicles.includes(driver.vehicleType))
    return nearest ? cityMinutes(nearest.meters) : null
  }
}

const markerSecret = env.ENCRYPTION_KEY ?? randomUUID()
/** The same driver keeps the same id for a day, so a vehicle can glide on the map. It cannot be turned back into an account. */
function markerId(accountId: string) {
  const day = new Date().toISOString().slice(0, 10)
  return createHmac('sha256', markerSecret).update(`${accountId}|${day}`).digest('hex').slice(0, 16)
}
const about = (degrees: number) => Math.round(degrees * 1000) / 1000

/** Free vehicles near a place for the map. No names or accounts, and rounded to about 100 metres. */
export async function vehiclesNear({ vehicleTypeId, ...around }: Point & { vehicleTypeId?: string | undefined }): Promise<NearbyVehicle[]> {
  const type = vehicleTypeId ? await db.taxiVehicleType.findUnique({ where: { id: vehicleTypeId } }) : null
  if (vehicleTypeId && !type) throw ApiError.notFound('Vehicle')
  const service = type && !type.services.includes('ride') ? 'parcel' : 'ride'
  const drivers = await freeDrivers(service, type?.driverVehicles ?? [...allDriverVehicles], around)
  return drivers.slice(0, 25).map(({ accountId, vehicleType, latitude, longitude }) => ({
    id: markerId(accountId), vehicle: vehicleType, latitude: about(latitude), longitude: about(longitude),
  }))
}
