import { MAX_CLOSED_DAYS, type ClosureDto, type ClosureInput } from '@contracts/fitness/partner'
import { db } from '@/config/database'
import type { FitnessVenueClosure, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { cancelAll, cancelSession } from './bookings.service'
import { cancelAfterEnd, replanVenue } from './memberships.service'
import { DAY, addDays, dayIn, daysFrom, fromDate, startOfDay, toDate } from './rules'
import { dayName, tell } from './tell'
import { closedOf } from './terms'

/**
 * Days a venue is closed, such as for repairs. Every membership lasts that many days longer, and classes and day passes
 * on these days are cancelled with all money back.
 */

const today = () => dayIn(new Date())
const dto = (row: FitnessVenueClosure): ClosureDto => ({ id: row.id, ...closedOf([row])[0]!, reason: row.reason })

/** Newest first, also those that are over. */
export const list = async (venueId: string) =>
  (await db.fitnessVenueClosure.findMany({ where: { venueId }, orderBy: { fromDay: 'desc' }, take: 50 })).map(dto)

/** Changes the closures while nobody buys a membership here, and moves the last days with them. */
function change<T>(venueId: string, save: (tx: Prisma.TransactionClient, before: FitnessVenueClosure[]) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM fitness_venues WHERE id = ${venueId}::uuid FOR UPDATE`
      const before = await tx.fitnessVenueClosure.findMany({ where: { venueId } })
      const saved = await save(tx, before)
      return { saved, ...(await replanVenue(tx, venueId, closedOf(before))) }
    },
    // A venue can have hundreds of members.
    { timeout: 60_000, maxWait: 10_000 }
  )
}

export async function add(venueId: string, partnerId: string, { from, to, reason }: ClosureInput) {
  if (from < today()) throw ApiError.validation({ from: 'Choose today or a later day.' })
  if (from > addDays(today(), MAX_CLOSED_DAYS)) throw ApiError.validation({ from: `Choose a day in the next ${MAX_CLOSED_DAYS} days.` })
  if (daysFrom(from, to) > MAX_CLOSED_DAYS) throw ApiError.validation({ to: `At most ${MAX_CLOSED_DAYS} days.` })
  const { saved, moved } = await change(venueId, async (tx, before) => {
    const other = closedOf(before).find((range) => range.from <= to && range.to >= from)
    if (other) throw ApiError.validation({ from: `You are already closed from ${dayName(other.from)} to ${dayName(other.to)}.` })
    return tx.fitnessVenueClosure.create({ data: { venueId, fromDay: toDate(from), toDay: toDate(to), reason, createdBy: partnerId } })
  })
  const days = from === to ? `on ${dayName(from)}` : `from ${dayName(from)} to ${dayName(to)}`
  for (const member of moved) tell(member, `Closed ${days}`, `${reason} Your membership now lasts until ${dayName(member.endDay)}.`)
  await cancelClosed(saved)
  return list(venueId)
}

/** Open again: one that has not begun is taken back, and one that runs ends yesterday. What was cancelled stays cancelled. */
export async function end(venueId: string, partnerId: string, id: string) {
  const { shorter } = await change(venueId, async (tx, before) => {
    const row = before.find((closure) => closure.id === id)
    if (!row) throw ApiError.notFound('Closure')
    if (fromDate(row.toDay) < today()) throw ApiError.conflict('These closed days are over.', 'NOT_ALLOWED')
    if (fromDate(row.fromDay) >= today()) await tx.fitnessVenueClosure.delete({ where: { id } })
    else await tx.fitnessVenueClosure.update({ where: { id }, data: { toDay: toDate(addDays(today(), -1)) } })
  })
  for (const membershipId of shorter) await cancelAfterEnd(membershipId, partnerId)
  return list(venueId)
}

/** Cancels what is still booked on the closed days. The sweep repeats what fails here. */
async function cancelClosed({ venueId, fromDay, toDay, reason, createdBy }: FitnessVenueClosure) {
  const startsAt = { gte: startOfDay(fromDate(fromDay)), lt: new Date(startOfDay(fromDate(toDay)).getTime() + DAY) }
  const why = `Closed: ${reason}`
  const sessions = await db.fitnessSession.findMany({
    where: { venueId, status: 'scheduled', startsAt: { ...startsAt, ...(startsAt.gte < new Date() ? { gte: new Date() } : {}) } }, select: { id: true },
  })
  for (const { id } of sessions) await cancelSession(venueId, id, why, createdBy)
  await cancelAll({ venueId, kind: 'day_pass', startsAt }, why, createdBy)
}

export async function overdue(): Promise<(() => Promise<unknown>)[]> {
  const rows = await db.fitnessVenueClosure.findMany({ where: { toDay: { gte: toDate(today()) } }, take: 500 })
  return rows.map((row) => () => cancelClosed(row))
}
