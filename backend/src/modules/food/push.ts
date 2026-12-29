import { db } from '@/config/database'
import { onlineDriversNear } from '@/core/dispatch/nearby'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { finalStates } from './food.flow'

/** Pushes for Food orders: to the restaurant for a new one, to delivery partners once it is accepted. */

const load = (orderId: string) =>
  db.foodOrder.findUniqueOrThrow({
    where: { orderId },
    include: { order: true, restaurant: true, items: { orderBy: { sortOrder: 'asc' } } },
  })

const owner = async (orderId: string) => {
  const { ownerId } = (await load(orderId)).restaurant
  return ownerId ? [ownerId] : []
}

export const tellRestaurant = (orderId: string) =>
  pushRequest(async () => {
    const row = await load(orderId)
    const { ownerId, id } = row.restaurant
    if (!ownerId) return null
    const count = row.items.reduce((sum, item) => sum + item.quantity, 0)
    return {
      to: [ownerId],
      request: {
        key: orderId,
        title: row.isTakeaway ? 'New takeaway order' : 'New food order',
        amountPaise: Number(row.order.totalPaise),
        line1: `#${row.number} · ${count} ${count === 1 ? 'item' : 'items'}`,
        line2: row.items.map((item) => `${item.quantity}× ${item.name}`).join(', ').slice(0, 200),
        accept: { path: `/food/partner/restaurants/${id}/orders/${orderId}/status`, body: { to: 'confirmed' } },
      },
    }
  })

/** The new order was answered or cancelled: it stops ringing on the restaurant's phones. */
export const closeRestaurant = (orderId: string) => pushClosed(orderId, () => owner(orderId))

/** Online delivery partners near the restaurant who have no Food order in hand. */
async function partnersFor(row: Awaited<ReturnType<typeof load>>, radiusKm: number, maxAgeMs: number) {
  const near = await onlineDriversNear(row.restaurant, radiusKm, 'food', maxAgeMs)
  const busy = await db.foodOrder.findMany({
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
        title: 'New food delivery',
        amountPaise: row.riderPayPaise,
        line1: `Pickup: ${[row.restaurant.name, row.restaurant.addressLine, row.restaurant.area].filter(Boolean).join(', ')}`,
        line2: `Drop: ${drop.line}, ${drop.city}`,
        accept: { path: `/food/driver/orders/${orderId}/accept` },
      },
    }
  })

/** Taken by `winner`, or cancelled: the request leaves the other partners' phones. */
export const closePartners = (orderId: string, { radiusKm, maxAgeMs }: Reach, winner?: string) =>
  pushClosed(orderId, async () => (await partnersFor(await load(orderId), radiusKm, maxAgeMs)).filter((id) => id !== winner))
