import { db } from '@/config/database'
import { onlineDriversNear } from '@/core/dispatch/nearby'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { finalStates } from './grocery.flow'

/** Pushes for Grocery orders: to the store for a new one, to delivery partners once it is accepted. */

const load = (orderId: string) =>
  db.groceryOrder.findUniqueOrThrow({
    where: { orderId },
    include: { order: true, store: true, items: { orderBy: { sortOrder: 'asc' } } },
  })

const owner = async (orderId: string) => {
  const { ownerId } = (await load(orderId)).store
  return ownerId ? [ownerId] : []
}

export const tellStore = (orderId: string) =>
  pushRequest(async () => {
    const row = await load(orderId)
    const { ownerId, id } = row.store
    if (!ownerId) return null
    const count = row.items.reduce((sum, item) => sum + item.quantity, 0)
    return {
      to: [ownerId],
      request: {
        key: orderId,
        title: 'New grocery order',
        amountPaise: Number(row.order.totalPaise),
        line1: `#${row.number} · ${count} ${count === 1 ? 'item' : 'items'}`,
        line2: row.items.map((item) => `${item.quantity}× ${item.name}`).join(', ').slice(0, 200),
        accept: { path: `/grocery/partner/stores/${id}/orders/${orderId}/status`, body: { to: 'confirmed' } },
      },
    }
  })

/** The new order was answered or cancelled: it stops ringing on the store's phones. */
export const closeStore = (orderId: string) => pushClosed(orderId, () => owner(orderId))

/** Online delivery partners near the store who have no Grocery order in hand. */
async function partnersFor(row: Awaited<ReturnType<typeof load>>, radiusKm: number, maxAgeMs: number) {
  const near = await onlineDriversNear(row.store, radiusKm, 'grocery', maxAgeMs)
  const busy = await db.groceryOrder.findMany({
    where: { driverId: { in: near }, order: { status: { notIn: finalStates } } },
    select: { driverId: true },
  })
  const taken = new Set(busy.map(({ driverId }) => driverId))
  return near.filter((id) => !taken.has(id))
}

type Reach = { radiusKm: number; maxAgeMs: number; skip?: (accountId: string) => boolean }

export const askPartners = (orderId: string, { radiusKm, maxAgeMs, skip }: Reach) =>
  pushRequest(async () => {
    const row = await load(orderId)
    if (row.driverId) return null
    const near = await partnersFor(row, radiusKm, maxAgeMs)
    const drop = row.address as { line: string; city: string }
    return {
      to: skip ? near.filter((id) => !skip(id)) : near,
      request: {
        key: orderId,
        title: 'New grocery delivery',
        amountPaise: row.riderPayPaise,
        line1: `Pickup: ${[row.store.name, row.store.addressLine, row.store.area].filter(Boolean).join(', ')}`,
        line2: `Drop: ${drop.line}, ${drop.city}`,
        accept: { path: `/grocery/driver/orders/${orderId}/accept` },
      },
    }
  })

/** Taken by `winner`, or cancelled: the request leaves the other partners' phones. */
export const closePartners = (orderId: string, { radiusKm, maxAgeMs }: Reach, winner?: string) =>
  pushClosed(orderId, async () => (await partnersFor(await load(orderId), radiusKm, maxAgeMs)).filter((id) => id !== winner))
