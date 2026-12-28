import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { termsOf } from './photography.view'

/** Pushes to the Vendor app, as push.ts sends them for the other services. */

/** A session was asked for. */
export const tellShoot = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petShoot.findUniqueOrThrow({ where: { orderId }, include: { order: true, pet: true, provider: true } })
    if (row.order.status !== 'requested') return null
    return {
      to: [row.provider.ownerId],
      request: {
        key: orderId,
        title: `New photo session: ${termsOf(row).name}`,
        amountPaise: row.pricePaise,
        line1: row.startsAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }),
        line2: `${row.pet.name}, ${row.pet.species}${row.noFlash ? ', no flash' : ''}`,
        accept: { path: `/pet-care/partner/providers/${row.providerId}/photography/shoots/${orderId}/confirm` },
      },
    }
  })

/** It was answered or ended: the card leaves the phones that got it. */
export const closeShoot = (orderId: string) =>
  pushClosed(orderId, async () => {
    const row = await db.petShoot.findUnique({ where: { orderId }, include: { provider: true } })
    return row ? [row.provider.ownerId] : []
  })
