import type { Address } from '@contracts/addresses'
import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'

const time = (at: Date) => at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

/** A new trip, to one tagged partner nearby. The first vehicle that fits is taken when they accept on the card. */
export const tellTrip = (orderId: string, { id, ownerId }: { id: string; ownerId: string }) =>
  pushRequest(async () => {
    const row = await db.petTrip.findUniqueOrThrow({ where: { orderId }, include: { order: true, pet: true } })
    if (row.order.status !== 'requested') return null
    return {
      to: [ownerId],
      request: {
        key: orderId,
        title: `Pet trip, ${(row.meters / 1000).toFixed(1)} km`,
        amountPaise: Number(row.order.totalPaise),
        line1: row.isPlanned ? time(row.startsAt) : 'As soon as possible',
        line2: `${row.pet.species}, ${row.pet.size} · ${(row.pickup as Address).city} to ${(row.drop as Address).city}`,
        accept: { path: `/pet-care/partner/providers/${id}/trips/${orderId}/accept` },
      },
    }
  })
/** A pet waits in a vehicle that failed, and this partner was asked to come. The card only opens it: the crate and the code are checked there. */
export const tellNext = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petTrip.findUniqueOrThrow({ where: { orderId }, include: { order: true, pet: true } })
    const next = row.nextProviderId && (await db.petProvider.findUnique({ where: { id: row.nextProviderId } }))
    if (!next) return null
    return {
      to: [next.ownerId],
      request: {
        key: orderId,
        title: 'Take a pet over: a vehicle failed',
        amountPaise: Number(row.order.totalPaise),
        line1: 'The pet waits now',
        line2: `${row.pet.species}, ${row.pet.size} · ${(row.pickup as Address).city} to ${(row.drop as Address).city}`,
        accept: { path: `/pet-care/partner/providers/${next.id}/trips/${orderId}/seen` },
      },
    }
  })
/** Someone else comes: the card leaves the phone of the partner who was asked before. */
export const closeNext = (orderId: string, providerId: string) =>
  pushClosed(orderId, async () => (await db.petProvider.findMany({ where: { id: providerId } })).map(({ ownerId }) => ownerId))
export const closeTrip = (orderId: string, ownerIds: string[]) => pushClosed(orderId, async () => ownerIds)
