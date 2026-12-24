import { z } from 'zod'
import { locationSchema } from '@contracts/accounts'
import type { FoodState } from '@contracts/food'
import {
  checkServed,
  isInsidePolygon,
  zoneAt,
  type LiveDriverDto,
  type ZoneCheck,
  type ZoneDto,
  type ZoneInput,
  type ZonePoint,
} from '@contracts/food/zones'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodZone } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { finalStates } from './food.flow'

/**
 * An older position no longer says where the driver is. Keep this the same as FRESH_LOCATION
 * in orders.service, which decides who is offered orders.
 */
const FRESH_LOCATION = 10 * 60_000

const cornersSchema = z.array(locationSchema)
/** A stored shape that cannot be read contains no place, instead of failing every request. */
const corners = (stored: unknown): ZonePoint[] => cornersSchema.safeParse(stored).data ?? []

/** Approved drivers who are online and reported where they are a short while ago. */
async function onlineDrivers() {
  const rows = await db.driver.findMany({
    where: {
      status: 'approved',
      isOnline: true,
      locatedAt: { gte: new Date(Date.now() - FRESH_LOCATION) },
      latitude: { not: null },
      longitude: { not: null },
    },
    include: { account: true },
    orderBy: { locatedAt: 'desc' },
    take: 1000,
  })
  return rows.flatMap(({ latitude, longitude, locatedAt, ...row }) =>
    latitude === null || longitude === null || !locatedAt ? [] : [{ ...row, latitude, longitude, locatedAt }]
  )
}

const activeZones = async () =>
  (
    await db.foodZone.findMany({
      where: { isActive: true },
      select: { id: true, name: true, polygon: true },
      orderBy: { name: 'asc' },
    })
  ).map((zone) => ({ ...zone, polygon: corners(zone.polygon) }))

/* ---------- Admin ---------- */

/** Each zone with what stands inside it now. */
async function toDtos(rows: FoodZone[]): Promise<ZoneDto[]> {
  const [restaurants, drivers] = await Promise.all([
    db.foodRestaurant.findMany({ where: { status: 'approved' }, select: { latitude: true, longitude: true } }),
    onlineDrivers(),
  ])
  return rows.map((row) => {
    const polygon = corners(row.polygon)
    const inside = (places: ZonePoint[]) => places.filter((place) => isInsidePolygon(place, polygon)).length
    return {
      id: row.id,
      name: row.name,
      city: row.city,
      polygon,
      isActive: row.isActive,
      notes: row.notes,
      restaurantCount: inside(restaurants),
      driverCount: inside(drivers),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  })
}

export const list = async () =>
  toDtos(await db.foodZone.findMany({ orderBy: [{ city: 'asc' }, { name: 'asc' }], take: 500 }))

export async function save(id: string | null, staffId: string, input: ZoneInput) {
  if (id && !(await db.foodZone.count({ where: { id } }))) throw ApiError.notFound('Zone')
  // Two zones with one name cannot be told apart in the lists.
  const same = { mode: 'insensitive' } as const
  const twin = await db.foodZone.count({
    where: {
      name: { equals: input.name, ...same },
      city: { equals: input.city, ...same },
      ...(id ? { id: { not: id } } : {}),
    },
  })
  if (twin) throw ApiError.validation({ name: 'Another zone in this city already has this name.' })

  const zone = id
    ? await db.foodZone.update({ where: { id }, data: input })
    : await db.foodZone.create({ data: input })
  await recordAudit(staffId, id ? 'food.zone.update' : 'food.zone.create', 'food_zone', zone.id, input)
  return (await toDtos([zone]))[0]!
}

/** Really deleted, unless an approved restaurant stands inside it. Orders keep their own address. */
export async function remove(id: string, staffId: string) {
  const zone = await db.foodZone.findUnique({ where: { id } })
  if (!zone) throw ApiError.notFound('Zone')
  const { restaurantCount } = (await toDtos([zone]))[0]!
  if (restaurantCount) {
    throw ApiError.conflict(
      `${restaurantCount === 1 ? 'A restaurant is' : `${restaurantCount} restaurants are`} still in this zone. Switch it off instead.`,
      'ZONE_IN_USE'
    )
  }
  const { count } = await db.foodZone.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Zone')
  await recordAudit(staffId, 'food.zone.delete', 'food_zone', id, { name: zone.name, city: zone.city })
}

/** Online drivers for the live map. Their phone numbers are for admins only. */
export async function liveDrivers(): Promise<LiveDriverDto[]> {
  const [drivers, zones] = await Promise.all([onlineDrivers(), activeZones()])
  const orders = await db.foodOrder.findMany({
    where: { driverId: { in: drivers.map((driver) => driver.accountId) }, order: { status: { notIn: finalStates } } },
    select: {
      orderId: true,
      number: true,
      driverId: true,
      restaurant: { select: { name: true } },
      order: { select: { status: true } },
    },
    // The first one found for a driver is kept, so that is the order placed first.
    orderBy: { createdAt: 'asc' },
  })
  const carried = new Map<string, LiveDriverDto['order']>()
  for (const { driverId, orderId, number, restaurant, order } of orders) {
    if (!driverId || carried.has(driverId)) continue
    carried.set(driverId, { id: orderId, number, restaurantName: restaurant.name, status: order.status as FoodState })
  }

  return drivers.map((driver) => {
    const location = { latitude: driver.latitude, longitude: driver.longitude }
    const zone = zoneAt(zones, location)
    return {
      accountId: driver.accountId,
      name: driver.account.name,
      phone: driver.account.phone,
      vehicleType: driver.vehicleType,
      vehicleNumber: driver.vehicleNumber,
      location,
      locatedAt: driver.locatedAt.toISOString(),
      zone: zone && { id: zone.id, name: zone.name },
      order: carried.get(driver.accountId) ?? null,
    }
  })
}

/* ---------- Customer ---------- */

/** Whether Food delivers to this place. */
export const check = async (place: ZonePoint): Promise<ZoneCheck> => checkServed(await activeZones(), place)
