import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { onlineDriversNear } from '@/core/dispatch/nearby'
import { pushClosed, pushNotice, pushRequest } from '@/core/notifications/push'
import { getSettings } from './settings.service'

/** Messages to phones. Nothing waits for them, and one that is not sent changes nothing: the apps show the same. */

const quietly = (work: () => Promise<unknown>) => void work().catch((error: Error) => logger.warn({ error: error.message }, 'Laundry: a message was not sent'))

export const tellCustomer = (orderId: string, title: string, body: string) =>
  quietly(async () => {
    const order = await db.laundryOrder.findUnique({ where: { orderId }, select: { guestPhone: true, order: { select: { customerId: true } } } })
    if (order && !order.guestPhone) await pushNotice([order.order.customerId], { key: `laundry:${orderId}`, title, body })
  })
export const tellAccount = (accountId: string, key: string, title: string, body: string) => quietly(() => pushNotice([accountId], { key: `laundry:${key}`, title, body }))

/** The owner, and everyone who answers for orders. No names or addresses on a locked phone. */
export const tellShop = (shopId: string, orderId: string, title: string, body: string) =>
  quietly(async () => {
    const shop = await db.laundryShop.findUniqueOrThrow({ where: { id: shopId }, select: { ownerId: true, staff: { where: { status: 'active', role: { in: ['manager', 'receptionist'] } }, select: { phone: true } } } })
    const staff = shop.staff.length ? await db.account.findMany({ where: { role: 'partner', phone: { in: shop.staff.map(({ phone }) => phone) } }, select: { id: true } }) : []
    await pushNotice([shop.ownerId, ...staff.map(({ id }) => id)], { key: `laundry:${orderId}`, title, body })
  })

const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const moment = (at: Date) => when.format(at)

/** Before this time a captain has nothing to do yet. */
export const ASK_BEFORE = 45 * 60_000
export const FRESH_LOCATION = 10 * 60_000

async function captainsFor(taskId: string) {
  const task = await db.laundryTask.findUniqueOrThrow({ where: { id: taskId }, include: { order: { include: { shop: true } } } })
  const { offerKm } = await getSettings()
  const address = task.order.pickupAddress as { location: { latitude: number; longitude: number }; city: string } | null
  // A captain starts where the bags are: at the customer for a collection, at the shop for a return.
  const near = await onlineDriversNear(task.leg === 'pickup' && address ? address.location : task.order.shop, offerKm, 'laundry', FRESH_LOCATION)
  const busy = await db.laundryTask.findMany({ where: { driverId: { in: near }, status: { in: ['assigned', 'arrived', 'carrying'] } }, select: { driverId: true } })
  return { task, to: near.filter((id) => !busy.some(({ driverId }) => driverId === id)) }
}

export const askCaptains = (taskId: string) =>
  void pushRequest(async () => {
    const { task, to } = await captainsFor(taskId)
    if (task.by !== 'infinity' || task.status !== 'open' || task.windowAt.getTime() - Date.now() > ASK_BEFORE) return null
    const address = (task.leg === 'pickup' ? task.order.pickupAddress : task.order.returnAddress) as { city: string; landmark: string } | null
    // The exact address of the customer is shown only to the captain who takes it.
    const door = [address?.landmark, address?.city].filter(Boolean).join(', ')
    const shop = [task.order.shop.name, task.order.shop.area].filter(Boolean).join(', ')
    return {
      to,
      request: {
        key: taskId, title: task.leg === 'pickup' ? 'New laundry pickup' : 'New laundry delivery', amountPaise: task.payPaise, line1: `Pickup: ${task.leg === 'pickup' ? door : shop}`, line2: `Drop: ${task.leg === 'pickup' ? shop : door}`,
        accept: { path: `/laundry/driver/orders/${taskId}/accept` },
      },
    }
  })
/** Taken by `winner`, or cancelled: the request leaves the phones of the others. */
export const closeCaptains = (taskId: string, winner?: string) => void pushClosed(taskId, async () => (await captainsFor(taskId)).to.filter((id) => id !== winner))
