import type { z } from 'zod'
import type { Decision } from '@contracts/accounts'
import type {
  adminUpdateRestaurantSchema,
  browseRestaurantsSchema,
  CreateRestaurant,
  Holidays,
  OpeningHours,
  OwnedRestaurantDto,
  RestaurantDto,
  updateRestaurantSchema,
} from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodRestaurant } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { inCategory, shownCategory } from './categories'
import { closedReason } from './hours'
import { distanceKm } from './pricing'
import { getSettings } from './settings.service'
import { check } from './zones.service'

export function toRestaurantDto(row: FoodRestaurant, km: number | null = null): RestaurantDto {
  const reason = closedReason(row)
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    cuisines: row.cuisines,
    isPureVeg: row.isPureVeg,
    coverImage: row.coverImage,
    logo: row.logo,
    rating: row.ratingCount ? Math.round((row.ratingSum / row.ratingCount) * 10) / 10 : 0,
    ratingCount: row.ratingCount,
    prepMinutes: row.prepMinutes,
    isOpen: !reason,
    closedReason: reason,
    distanceKm: km,
  }
}

export const toOwnedDto = (row: FoodRestaurant): OwnedRestaurantDto => ({
  ...toRestaurantDto(row),
  ownerName: row.ownerName,
  phone: row.phone,
  fssaiNumber: row.fssaiNumber,
  gstNumber: row.gstNumber,
  priceIncludesGst: row.priceIncludesGst,
  openingHours: row.openingHours as OpeningHours,
  holidays: row.holidays as Holidays,
  serviceRadiusKm: row.serviceRadiusKm,
  isAcceptingOrders: row.isAcceptingOrders,
  pausedUntil: row.pausedUntil?.toISOString() ?? null,
  isActive: row.isActive,
  status: row.status as OwnedRestaurantDto['status'],
  rejectionReason: row.rejectionReason,
  commissionBps: row.commissionBps,
  createdAt: row.createdAt.toISOString(),
})

/** How far it delivers: its own radius, never more than the platform's. */
export const radiusOf = (row: { serviceRadiusKm: number | null }, maxRadiusKm: number) =>
  Math.min(row.serviceRadiusKm ?? maxRadiusKm, maxRadiusKm)

/* ---------- Customer ---------- */

export async function browse({ latitude, longitude, search, categoryId, pureVeg }: z.infer<typeof browseRestaurantsSchema>) {
  // Once an admin has drawn an active zone, a place outside every zone has no restaurants.
  if (latitude !== undefined && longitude !== undefined && !(await check({ latitude, longitude })).isServed) return []
  const contains = { contains: search, mode: 'insensitive' } as const
  const onSale = { approvalStatus: 'approved', isDeleted: false }
  const rows = await db.foodRestaurant.findMany({
    where: {
      status: 'approved',
      isActive: true,
      ...(pureVeg ? { isPureVeg: true } : {}),
      ...(categoryId ? { items: { some: { ...onSale, category: { ...shownCategory, ...inCategory(categoryId) } } } } : {}),
      ...(search ? { OR: [{ name: contains }, { items: { some: { name: contains, ...onSale } } }] } : {}),
    },
    orderBy: { name: 'asc' },
    take: 500,
  })
  if (latitude === undefined || longitude === undefined) {
    return rows.map((row) => toRestaurantDto(row)).sort((a, b) => Number(b.isOpen) - Number(a.isOpen))
  }

  const { maxRadiusKm } = await getSettings()
  return rows
    .map((row) => ({ row, km: distanceKm(row, { latitude, longitude }) }))
    .filter(({ row, km }) => km <= radiusOf(row, maxRadiusKm))
    .map(({ row, km }) => toRestaurantDto(row, km))
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.distanceKm! - b.distanceKm!)
}

/* ---------- Owner ---------- */

/** The restaurant, only for its owner. Someone else's is "not found". */
export async function ownRestaurant(ownerId: string, id: string) {
  const row = await db.foodRestaurant.findFirst({ where: { id, ownerId } })
  if (!row) throw ApiError.notFound('Restaurant')
  return row
}

export const listOwn = async (ownerId: string) =>
  (await db.foodRestaurant.findMany({ where: { ownerId }, orderBy: { createdAt: 'asc' } })).map(toOwnedDto)

const toRow = ({ location, ...input }: CreateRestaurant) => ({ ...input, ...location })

export const register = async (ownerId: string, input: CreateRestaurant) =>
  toOwnedDto(await db.foodRestaurant.create({ data: { ownerId, ...toRow(input) } }))

/** Before approval the owner can correct everything and is reviewed again. */
export async function resubmit(ownerId: string, id: string, input: CreateRestaurant) {
  await ownRestaurant(ownerId, id)
  const { count } = await db.foodRestaurant.updateMany({
    where: { id, ownerId, status: { not: 'approved' } },
    data: { ...toRow(input), status: 'pending', rejectionReason: '' },
  })
  if (!count) throw ApiError.conflict('An approved restaurant changes these details through support.', 'ALREADY_APPROVED')
  return toOwnedDto(await ownRestaurant(ownerId, id))
}

export async function updateOwn(ownerId: string, id: string, changes: z.infer<typeof updateRestaurantSchema>) {
  await ownRestaurant(ownerId, id)
  const { pauseMinutes, ...data } = changes
  const { maxRadiusKm } = await getSettings()
  if (data.serviceRadiusKm && data.serviceRadiusKm > maxRadiusKm) {
    throw ApiError.validation({ serviceRadiusKm: `The delivery radius cannot be more than ${maxRadiusKm} km.` })
  }
  const pausedUntil =
    pauseMinutes === undefined ? undefined : pauseMinutes ? new Date(Date.now() + pauseMinutes * 60_000) : null
  // Going online also ends a break.
  const online = data.isAcceptingOrders && pausedUntil === undefined ? { pausedUntil: null } : { pausedUntil }
  return toOwnedDto(await db.foodRestaurant.update({ where: { id }, data: { ...data, ...online } }))
}

/* ---------- Admin ---------- */

export const listAll = async (status?: string) =>
  (await db.foodRestaurant.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwnedDto)

async function changeAsAdmin(
  id: string,
  staffId: string,
  action: string,
  data: z.infer<typeof adminUpdateRestaurantSchema> & { status?: string; rejectionReason?: string }
) {
  const { count } = await db.foodRestaurant.updateMany({ where: { id }, data })
  if (!count) throw ApiError.notFound('Restaurant')
  await recordAudit(staffId, action, 'food_restaurant', id, data)
  return toOwnedDto(await db.foodRestaurant.findUniqueOrThrow({ where: { id } }))
}

export const updateAsAdmin = (id: string, staffId: string, data: z.infer<typeof adminUpdateRestaurantSchema>) =>
  changeAsAdmin(id, staffId, 'food.restaurant.update', data)

export const decide = (id: string, staffId: string, answer: Decision) =>
  changeAsAdmin(id, staffId, `food.restaurant.${answer.decision}`, {
    status: answer.decision === 'approve' ? 'approved' : 'rejected',
    rejectionReason: answer.decision === 'approve' ? '' : answer.reason,
  })
