import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'

const load = (orderId: string) =>
  db.beautyAppointment.findUniqueOrThrow({
    where: { orderId },
    include: { order: true, salon: true, items: { orderBy: { sortOrder: 'asc' } } },
  })
const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** A visit the salon has to answer. */
export const tellSalon = (orderId: string) =>
  pushRequest(async () => {
    const row = await load(orderId)
    if (!['requested', 'rescheduled'].includes(row.order.status)) return null
    return {
      to: [row.salon.ownerId],
      request: {
        key: orderId,
        title: row.order.status === 'requested' ? 'New booking request' : 'Customer asks for a new time',
        amountPaise: Number(row.order.totalPaise),
        line1: `#${row.number} · ${when.format(row.startAt)}`,
        line2: row.items.map(({ name, option }) => `${name} (${option})`).join(', ').slice(0, 200),
        accept: { path: `/beauty/partner/salons/${row.salonId}/visits/${orderId}/status`, body: { to: 'confirmed' } },
      },
    }
  })

export const closeSalonCard = (orderId: string) => pushClosed(orderId, async () => [(await load(orderId)).salon.ownerId])
