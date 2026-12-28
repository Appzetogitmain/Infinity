import { db } from '@/config/database'
import { riderCalls } from '@/core/dispatch/calls'
import { onlineDriversNear } from '@/core/dispatch/nearby'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { deliveryStates } from './sale.flow'

/** Asks the delivery partners near a salon to take a product order. The numbers are those of Food and Grocery. */

export const OFFER_KM = 10
/** An older position says nothing about where a delivery partner is now. */
export const FRESH_LOCATION = 10 * 60_000
export const calls = riderCalls()

/** Has the order now and is not done with it. One at a time. */
export const unfinished = (driverId: string | { in: string[] }) => ({ driverId, order: { status: { in: ['ready', ...deliveryStates] } } })

const load = (orderId: string) => db.beautySale.findUniqueOrThrow({ where: { orderId }, include: { order: true, salon: true } })

async function ridersFor({ salon }: Awaited<ReturnType<typeof load>>) {
  const near = await onlineDriversNear(salon, OFFER_KM, 'beauty', FRESH_LOCATION)
  const busy = await db.beautySale.findMany({ where: unfinished({ in: near }), select: { driverId: true } })
  const taken = new Set(busy.map(({ driverId }) => driverId))
  return near.filter((id) => !taken.has(id))
}

export const askRiders = (orderId: string) =>
  pushRequest(async () => {
    const row = await load(orderId)
    if (!row.address || row.driverId || row.order.status !== 'ready') return null
    const drop = row.address as { line: string; city: string }
    return {
      to: (await ridersFor(row)).filter((id) => !calls.hasGivenBack(orderId, id)),
      request: {
        key: orderId,
        title: 'New beauty delivery',
        amountPaise: row.riderPayPaise,
        line1: `Pickup: ${[row.salon.name, row.salon.addressLine, row.salon.area].filter(Boolean).join(', ')}`,
        line2: `Drop: ${drop.line}, ${drop.city}`,
        accept: { path: `/beauty/driver/orders/${orderId}/accept` },
      },
    }
  })

/** Taken by `winner`, or cancelled: the request leaves the phones of the others. */
export const closeRiders = (orderId: string, winner?: string) =>
  pushClosed(orderId, async () => (await ridersFor(await load(orderId))).filter((id) => id !== winner))
