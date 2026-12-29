import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'

const load = (orderId: string) =>
  db.beautyAppointment.findUniqueOrThrow({
    where: { orderId },
    include: { order: true, salon: true, items: { orderBy: { sortOrder: 'asc' } } },
  })
const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

const titles: Record<string, string> = { confirmed: 'New booking confirmed', requested: 'New booking request', rescheduled: 'Customer asks for a new time' }

/** A new visit, or one the salon has to answer. One that is confirmed already has nothing to accept, so its card only opens the app. */
export const tellSalon = (orderId: string) =>
  pushRequest(async () => {
    const row = await load(orderId)
    const title = titles[row.order.status]
    if (!title) return null
    return {
      to: [row.salon.ownerId],
      request: {
        key: orderId,
        title,
        amountPaise: Number(row.order.totalPaise),
        line1: `#${row.number} · ${when.format(row.startAt)}`,
        line2: row.items.map(({ name, option }) => `${name} (${option})`).join(', ').slice(0, 200),
        accept:
          row.order.status === 'confirmed'
            ? { path: '' }
            : { path: `/beauty/partner/salons/${row.salonId}/visits/${orderId}/status`, body: { to: 'confirmed' } },
      },
    }
  })

/** A product order to pack. The card opens the app, where the owner accepts or rejects it. */
export const tellSalonOfOrder = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.beautySale.findUniqueOrThrow({ where: { orderId }, include: { order: true, salon: true } })
    if (row.kind !== 'product' || row.order.status !== 'placed') return null
    return {
      to: [row.salon.ownerId],
      request: {
        key: orderId,
        title: 'New product order',
        amountPaise: Number(row.order.totalPaise),
        line1: `#${row.number} · ${row.address ? 'Home delivery' : 'Collected at the salon'}`,
        line2: (row.lines as { name: string; quantity: number }[]).map(({ name, quantity }) => `${quantity} × ${name}`).join(', ').slice(0, 200),
        accept: { path: '' },
      },
    }
  })
export const closeOrderCard = (orderId: string) =>
  pushClosed(orderId, async () => [(await db.beautySale.findUniqueOrThrow({ where: { orderId }, include: { salon: true } })).salon.ownerId])

export const closeSalonCard = (orderId: string) => pushClosed(orderId, async () => [(await load(orderId)).salon.ownerId])
