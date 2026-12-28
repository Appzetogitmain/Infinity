import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { pushNotice } from '@/core/notifications/push'

/** Messages to the customer's phone. Nothing waits for them, and one that is not sent changes nothing. */
export type Told = { customerId: string; orderId: string }

export const tell = ({ customerId, orderId }: Told, title: string, body: string) =>
  void pushNotice([customerId], { key: `fitness:${orderId}`, title, body })

/** "5 Jan, 6:30 pm", in India. */
export const moment = (at: Date) =>
  at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** "5 Jan" */
export const dayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })

/** The people who answer for a venue: its owner, its managers and its reception. No names or addresses on a locked phone. */
export async function tellVenue(venueId: string, orderId: string, title: string, body: string) {
  try {
    const { ownerId, staff } = await db.fitnessVenue.findUniqueOrThrow({
      where: { id: venueId }, select: { ownerId: true, staff: { where: { status: 'active', role: { in: ['manager', 'receptionist'] } }, select: { phone: true } } },
    })
    const accounts = staff.length ? await db.account.findMany({ where: { role: 'partner', phone: { in: staff.map(({ phone }) => phone) } }, select: { id: true } }) : []
    await pushNotice([ownerId, ...accounts.map(({ id }) => id)], { key: `fitness:${orderId}`, title, body })
  } catch (error) {
    logger.warn({ error: (error as Error).message }, 'Fitness: the venue was not told')
  }
}
