import { db } from '@/config/database'
import { pushClosed, pushNotice, pushRequest } from '@/core/notifications/push'

/** A phone shows these on its locked screen, so they never name the patient, the doctor or the specialty. */
const load = (orderId: string) => db.healthAppointment.findUniqueOrThrow({ where: { orderId }, include: { order: true, place: true } })
const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export const tellClinic = (orderId: string) =>
  pushRequest(async () => {
    const row = await load(orderId)
    const { status } = row.order
    if (status !== 'requested' && status !== 'confirmed') return null
    return {
      to: [row.place.ownerId],
      request: {
        key: orderId,
        title: status === 'requested' ? 'New appointment request' : 'New appointment confirmed',
        amountPaise: Number(row.order.totalPaise),
        line1: `#${row.number} · ${when.format(row.startAt)}`,
        line2: row.place.name,
        accept: status === 'requested' ? { path: `/healthcare/partner/places/${row.placeId}/appointments/${orderId}/status`, body: { to: 'confirmed' } } : { path: '' },
      },
    }
  })
export const closeClinicCard = (orderId: string) => pushClosed(orderId, async () => [(await load(orderId)).place.ownerId])

const words: Record<string, string> = {
  confirmed: 'is confirmed',
  declined: 'was not accepted. Any payment is back in your wallet',
  cancelled: 'was cancelled. Any payment is back in your wallet',
}
/** Tells the customer what the clinic decided. Never throws: call it without waiting. */
export async function tellCustomer(orderId: string) {
  const row = await load(orderId).catch(() => null)
  const text = row && words[row.order.status]
  if (text) await pushNotice([row.order.customerId], { key: `healthcare:${orderId}`, title: 'Your appointment', body: `Your appointment on ${when.format(row.startAt)} ${text}.` })
}

/** Says only that there is something: a phone shows it on its locked screen. */
export async function tellNews(orderId: string) {
  const row = await load(orderId).catch(() => null)
  if (row) await pushNotice([row.order.customerId], { key: `healthcare:${orderId}`, title: 'Your appointment', body: 'There is something new from the clinic. Open the app to see it.' })
}

/** The clinic is in the call, or wrote in the chat, of an online consultation. */
export async function tellStarted(orderId: string) {
  const row = await load(orderId).catch(() => null)
  if (row) await pushNotice([row.order.customerId], { key: `healthcare:${orderId}`, title: 'Your appointment', body: 'The other side is waiting for you. Open the app to join.' })
}
