import type { Prisma } from '../../generated/prisma/client'
import { db } from '../../config/database'
import { ApiError } from '../../utils/ApiError'
import type { Span } from './hours'

type Tx = Prisma.TransactionClient
/** Time taken of one person, chair or room. */
export type Taken = Span & { resourceId: string }

/**
 * One calendar for every person, chair and room of all modules. A row is time that is taken. Always lock first, then
 * read what is taken, then write: two bookings of the same person then wait for each other.
 */
export async function lockCalendar(tx: Tx, resourceIds: string[]) {
  // Always in the same order, so two bookings never wait for each other in a circle.
  for (const id of [...new Set(resourceIds)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 11))`
  }
}

/** What is taken between two moments, by resource. `exceptOrderId` leaves out a booking that is being moved. */
export async function takenBetween(resourceIds: string[], { start, end }: Span, client: Tx = db, exceptOrderId?: string) {
  const rows = await client.bookedTime.findMany({
    where: {
      resourceId: { in: resourceIds },
      startAt: { lt: new Date(end) },
      endAt: { gt: new Date(start) },
      ...(exceptOrderId ? { OR: [{ orderId: null }, { orderId: { not: exceptOrderId } }] } : {}),
    },
    orderBy: { startAt: 'asc' },
  })
  const byResource = new Map<string, Span[]>()
  for (const row of rows) {
    const spans = byResource.get(row.resourceId) ?? []
    spans.push({ start: row.startAt.getTime(), end: row.endAt.getTime() })
    byResource.set(row.resourceId, spans)
  }
  return byResource
}

/** Takes the time. Call it only after `lockCalendar`. It checks once more, so a mistake elsewhere cannot double book. */
export async function takeTime(tx: Tx, module: string, orderId: string, taken: Taken[]) {
  for (const { resourceId, start, end } of taken) {
    const clash = await tx.bookedTime.count({
      where: { resourceId, startAt: { lt: new Date(end) }, endAt: { gt: new Date(start) } },
    })
    if (clash) throw ApiError.conflict('This time was just taken. Please choose another one.', 'SLOT_TAKEN')
    await tx.bookedTime.create({
      data: { module, resourceId, orderId, startAt: new Date(start), endAt: new Date(end) },
    })
  }
}

/** Gives the time of a booking back. With `from`, only what comes after that moment. */
export async function freeTime(tx: Tx, orderId: string, from?: Date) {
  if (!from) return void (await tx.bookedTime.deleteMany({ where: { orderId } }))
  await tx.bookedTime.deleteMany({ where: { orderId, startAt: { gte: from } } })
  await tx.bookedTime.updateMany({ where: { orderId, endAt: { gt: from } }, data: { endAt: from } })
}
