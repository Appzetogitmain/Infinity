import type { z } from 'zod'
import type { browseStoresSchema, StoreDto, StoreInput } from '@contracts/grocery'
import type { AdminSellerDto } from '@contracts/grocery/sellers'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryStore } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { closedReason, distanceKm } from './pricing'
import { getSettings } from './settings.service'

/** The average of its reviews with one decimal. 0: not rated yet. */
export const ratingOf = ({ ratingSum, ratingCount }: { ratingSum: number; ratingCount: number }) =>
  ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0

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
    rating: ratingOf(row),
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
export const onShelf = { isAvailable: true, approvalStatus: 'approved', category: { isActive: true } }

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

export async function getSeller(id: string) {
  const row = await db.groceryStore.findUnique({ where: { id }, include: counted })
  if (!row) throw ApiError.notFound('Seller')
  return toAdminDto(row)
}

function toAdminDto({ _count, ...row }: GroceryStore & { _count: { products: number } }): AdminSellerDto {
  return {
    id: row.id,
    name: row.name,
    storeType: row.storeType as AdminSellerDto['storeType'],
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
    approvalStatus: row.approvalStatus as AdminSellerDto['approvalStatus'],
    rejectionReason: row.rejectionReason,
    requestedAt: (row.requestedAt ?? row.createdAt).toISOString(),
    hasOwner: row.ownerId !== null,
    rating: ratingOf(row),
    ratingCount: row.ratingCount,
    productCount: _count.products,
    createdAt: row.createdAt.toISOString(),
  }
}

export const listAll = async () =>
  (await db.groceryStore.findMany({ include: counted, orderBy: { createdAt: 'desc' }, take: 2000 })).map(toAdminDto)

/** Why a store could not be changed: it is gone, or it is not approved. */
export async function refuse(id: string): Promise<never> {
  if (!(await db.groceryStore.count({ where: { id } }))) throw ApiError.notFound('Seller')
  throw ApiError.conflict('This seller is not approved. Approve it first.', 'NOT_APPROVED')
}

export async function save(id: string | null, staffId: string, { location, ...input }: StoreInput) {
  const data = { ...input, ...location }
  if (id) {
    // Asked in the same statement: a store that was just rejected is not shown again by a form that was still open.
    const { count } = await db.groceryStore.updateMany({ where: { id, ...(input.isActive ? { approvalStatus: 'approved' } : {}) }, data })
    if (!count) await refuse(id)
  }
  const row = id
    ? await db.groceryStore.findUniqueOrThrow({ where: { id }, include: counted })
    : await db.groceryStore.create({ data, include: counted })
  await recordAudit(staffId, id ? 'grocery.store.update' : 'grocery.store.create', 'grocery_store', row.id, data)
  return toAdminDto(row)
}
