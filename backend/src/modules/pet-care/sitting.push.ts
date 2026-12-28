import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { comingVisits, netTotal } from './sitting.rules'
import { areaOf } from './sitting.view'

/** Pushes to the Vendor app about sittings. */

const time = (at: Date) => at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
const count = (visits: number) => (visits === 1 ? '1 visit' : `${visits} visits`)

/** A sitting was asked for. */
export const tellSitting = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petSitting.findUniqueOrThrow({ where: { orderId }, include: { order: true, provider: true } })
    if (row.order.status !== 'requested') return null
    return {
      to: [row.provider.ownerId],
      request: {
        key: orderId, title: `New sitting: ${row.serviceName}`, amountPaise: Number(row.order.totalPaise), line1: `${count(row.visitCount)}, from ${time(row.startsAt)}`, line2: areaOf(row.address),
        accept: { path: `/pet-care/partner/providers/${row.providerId}/sittings/${orderId}/accept` },
      },
    }
  })
export const closeSitting = (orderId: string) =>
  pushClosed(orderId, async () => {
    const row = await db.petSitting.findUnique({ where: { orderId }, include: { provider: true } })
    return row ? [row.provider.ownerId] : []
  })

/** Another sitter asks this one to take over. */
export const tellReplacement = (id: string) =>
  pushRequest(async () => {
    const row = await db.petSittingReplacement.findUniqueOrThrow({ where: { id }, include: { sitting: { include: { visits: { orderBy: { startsAt: 'asc' } } } } } })
    const sitter = await db.petProvider.findUnique({ where: { id: row.providerId } })
    const coming = comingVisits(row.sitting.visits)
    if (row.status !== 'asked' || !sitter || !coming[0]) return null
    return {
      to: [sitter.ownerId],
      request: {
        key: id, title: 'Can you take over a sitting?', amountPaise: netTotal(coming.length * row.sitting.visitPaise, sitter.commissionBps), line1: `${count(coming.length)}, from ${time(coming[0].startsAt)}`,
        line2: areaOf(row.sitting.address), accept: { path: `/pet-care/partner/providers/${row.providerId}/sitting-offers/${id}/accept` },
      },
    }
  })
export const closeReplacement = (id: string, providerId: string) =>
  pushClosed(id, async () => {
    const sitter = await db.petProvider.findUnique({ where: { id: providerId } })
    return sitter ? [sitter.ownerId] : []
  })
