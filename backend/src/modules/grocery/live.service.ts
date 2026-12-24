import type { z } from 'zod'
import type { liveSchema, LiveStore } from '@contracts/grocery/admin-desk'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryStore } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { finalStates } from './grocery.flow'
import { closedReason } from './pricing'

/** Which stores take orders now, and which delivery partners are online. */

const toStore = (row: GroceryStore, liveOrders: number): LiveStore => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  address: [row.addressLine, row.area, row.city, row.pincode].filter(Boolean).join(', '),
  city: row.city,
  latitude: row.latitude,
  longitude: row.longitude,
  isAcceptingOrders: row.isAcceptingOrders,
  closedReason: closedReason(row),
  liveOrders,
})
const isLive = { order: { status: { notIn: finalStates } } }

export async function live(): Promise<z.infer<typeof liveSchema>> {
  const [stores, counts, drivers] = await Promise.all([
    db.groceryStore.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, take: 500 }),
    db.groceryOrder.groupBy({ by: ['storeId'], where: isLive, _count: true }),
    db.driver.findMany({
      where: { status: 'approved', account: { isActive: true } },
      include: { account: true },
      orderBy: [{ isOnline: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    }),
  ])
  const waiting = new Map(counts.map(({ storeId, _count }) => [storeId, _count]))
  return {
    stores: stores.map((store) => toStore(store, waiting.get(store.id) ?? 0)),
    partners: drivers.map((driver) => ({
      id: driver.accountId,
      name: driver.account.name,
      phone: driver.account.phone,
      vehicleType: driver.vehicleType,
      vehicleNumber: driver.vehicleNumber,
      isOnline: driver.isOnline,
      latitude: driver.latitude,
      longitude: driver.longitude,
      locatedAt: driver.locatedAt?.toISOString() ?? null,
    })),
  }
}

/** The same switch the seller has in the Vendor app. */
export async function setAccepting(id: string, staffId: string, isAcceptingOrders: boolean) {
  const { count } = await db.groceryStore.updateMany({ where: { id, isActive: true }, data: { isAcceptingOrders } })
  if (!count) throw ApiError.notFound('Store')
  await recordAudit(staffId, 'grocery.store.accepting', 'grocery_store', id, { isAcceptingOrders })
  const [row, liveOrders] = await Promise.all([
    db.groceryStore.findUniqueOrThrow({ where: { id } }),
    db.groceryOrder.count({ where: { storeId: id, ...isLive } }),
  ])
  return toStore(row, liveOrders)
}
