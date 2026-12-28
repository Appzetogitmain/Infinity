import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { quietly, tellCustomer } from './notices'
import { animalOf, applicationParts, detailsOf } from './adoption.view'

/** Pushes to the Vendor app, as push.ts sends them for the other services, and to the applicants. */

const DAY = 24 * 60

/** A new application, on the phone of the shelter. */
export const tellApplication = (id: string) =>
  pushRequest(async () => {
    const row = await db.petAdoptionApplication.findUniqueOrThrow({ where: { id }, include: applicationParts })
    if (row.status !== 'submitted') return null
    const animal = animalOf(row.listing.live!)
    return {
      to: [row.listing.provider.ownerId],
      request: {
        key: id, title: `Adoption: someone applied for ${animal.name}`, amountPaise: 0, line1: `Answer within ${Math.ceil((row.answerBy.getTime() - Date.now()) / (DAY * 60_000))} days`, line2: detailsOf(row).address.city,
        accept: { path: `/pet-care/partner/providers/${row.providerId}/adoption/applications/${id}/screen` },
      },
    }
  })
/** It was answered or ended: the card leaves the phones that got it. Call it when that is saved. */
export const closeApplication = (id: string) =>
  pushClosed(id, async () => {
    const row = await db.petAdoptionApplication.findUnique({ where: { id }, include: applicationParts })
    return row ? [row.listing.provider.ownerId] : []
  })

/** It ended because the animal went home with someone else or is no longer offered: the shelter's card goes, and the applicants hear it. */
export function tellEnded(ids: readonly string[]) {
  for (const id of ids) void closeApplication(id)
  if (!ids.length) return
  quietly(async () => {
    const rows = await db.petAdoptionApplication.findMany({ where: { id: { in: [...ids] } } })
    for (const { id, customerId } of rows) tellCustomer(customerId, id, 'Your application has ended', 'The animal is no longer waiting for a home. Open the app to read more.')
  })
}
