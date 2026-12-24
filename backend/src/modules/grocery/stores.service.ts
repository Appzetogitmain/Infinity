import type { z } from 'zod'
import type { AdminStoreDto, browseStoresSchema, StoreDto, StoreInput } from '@contracts/grocery'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryStore } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { closedReason, distanceKm } from './pricing'
import { getSettings } from './settings.service'

export function toStoreDto(row: GroceryStore, km: number | null = null): StoreDto {
  const reason = closedReason(row)
  return {
    id: row.id,
    name: row.name,
    storeType: row.storeType as StoreDto['storeType'],
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    image: row.image,
    rating: row.ratingCount ? Math.round((row.ratingSum / row.ratingCount) * 10) / 10 : 0,
    ratingCount: row.ratingCount,
    deliveryMinutes: row.deliveryMinutes,
    minOrderPaise: row.minOrderPaise,
    isOpen: !reason,
    closedReason: reason,
    distanceKm: km,
  }
}

/** How far it delivers: its own radius, never more than the platform's. */
export const radiusOf = (row: { serviceRadiusKm: number | null }, maxRadiusKm: number) =>
  Math.min(row.serviceRadiusKm ?? maxRadiusKm, maxRadiusKm)

/** What a customer can buy from. */
export const onShelf = { isAvailable: true, category: { isActive: true } }

export async function browse({ latitude, longitude, search, categoryId }: z.infer<typeof browseStoresSchema>) {
  const contains = { contains: search, mode: 'insensitive' } as const
  const rows = await db.groceryStore.findMany({
    where: {
      isActive: true,
      AND: [
        categoryId
          ? { products: { some: { ...onShelf, OR: [{ categoryId }, { category: { parentId: categoryId } }] } } }
          : {},
        search ? { OR: [{ name: contains }, { products: { some: { ...onShelf, name: contains } } }] } : {},
      ],
    },
    orderBy: { name: 'asc' },
    take: 500,
  })
  if (latitude === undefined || longitude === undefined) {
    return rows.map((row) => toStoreDto(row)).sort((a, b) => Number(b.isOpen) - Number(a.isOpen))
  }
  const { maxRadiusKm } = await getSettings()
  return rows
    .map((row) => ({ row, km: distanceKm(row, { latitude, longitude }) }))
    .filter(({ row, km }) => km <= radiusOf(row, maxRadiusKm))
    .map(({ row, km }) => toStoreDto(row, km))
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.distanceKm! - b.distanceKm!)
}

/* ---------- Admin ---------- */

const counted = { _count: { select: { products: true } } }

function toAdminDto({ _count, ...row }: GroceryStore & { _count: { products: number } }): AdminStoreDto {
  return {
    id: row.id,
    name: row.name,
    storeType: row.storeType as AdminStoreDto['storeType'],
    ownerName: row.ownerName,
    phone: row.phone,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    image: row.image,
    openTime: row.openTime,
    closeTime: row.closeTime,
    deliveryMinutes: row.deliveryMinutes,
    minOrderPaise: row.minOrderPaise,
    serviceRadiusKm: row.serviceRadiusKm,
    commissionBps: row.commissionBps,
    isAcceptingOrders: row.isAcceptingOrders,
    isActive: row.isActive,
    productCount: _count.products,
    createdAt: row.createdAt.toISOString(),
  }
}

export const listAll = async () =>
  (await db.groceryStore.findMany({ include: counted, orderBy: { createdAt: 'desc' }, take: 500 })).map(toAdminDto)

export async function save(id: string | null, staffId: string, { location, ...input }: StoreInput) {
  const data = { ...input, ...location }
  if (id && !(await db.groceryStore.findUnique({ where: { id } }))) throw ApiError.notFound('Store')
  const row = id
    ? await db.groceryStore.update({ where: { id }, data, include: counted })
    : await db.groceryStore.create({ data, include: counted })
  await recordAudit(staffId, id ? 'grocery.store.update' : 'grocery.store.create', 'grocery_store', row.id, data)
  return toAdminDto(row)
}
