import { categories, type Category } from '@contracts/fitness'
import type { BatchDto, BatchInput, BatchRoster, Enrol, ServiceId } from '@contracts/fitness/services'
import { MAX_BATCH_DATES, serviceIds, serviceKinds, serviceOf } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { boxAround, type Point } from '@/core/location/geo'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { cancelSession } from './bookings.service'
import type { Offline } from './offline'
import { endFor, placeOf, sell, type Customer } from './packages.service'
import { forClass, takeResources } from './resources.service'
import { DAY, MINUTE, addDays, dayIn, daysFrom, startOfDay, toDate } from './rules'
import { mustOffer, mustSell, rateOf } from './services.service'
import { NEAR_KM, kmBetween } from './venues.service'

/** Batches: a course with fixed dates that is sold as a whole. Nobody can take one of its places from two sides. */

const parts = {
  venue: true, sessions: { include: { session: { select: { startsAt: true, status: true, trainerName: true } } }, orderBy: { session: { startsAt: 'asc' } } },
} satisfies Prisma.FitnessBatchInclude
type Row = Prisma.FitnessBatchGetPayload<{ include: typeof parts }>
const toDto = (row: Row, from: Point | null = null): BatchDto => ({
  id: row.id, venue: placeOf(row.venue), name: row.name, category: row.category, about: row.about, trainerName: row.sessions[0]?.session.trainerName ?? '', pricePaise: row.pricePaise,
  capacity: row.capacity, placesLeft: Math.max(0, row.capacity - row.held), status: row.status as BatchDto['status'], startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
  dates: row.sessions.map(({ sessionId, session }) => ({ sessionId, startsAt: session.startsAt.toISOString(), status: session.status })), distanceKm: from && kmBetween(row.venue, from),
})

/* ---------- Customers ---------- */

export async function browse({ category, venueId, from }: { category?: Category | undefined; venueId?: string | undefined; from: Point | null }) {
  const rows = await db.fitnessBatch.findMany({
    where: {
      status: 'open', startsAt: { gt: new Date() }, ...(venueId ? { venueId } : {}), ...(category ? { category } : {}),
      AND: [
        { OR: serviceIds.map((service) => ({ category: { in: [...serviceKinds[service]] }, venue: { isActive: true, services: { some: { service, isOn: true, approvalStatus: 'approved' } } } })) },
        from && !venueId ? { venue: boxAround(from, NEAR_KM) } : {},
      ],
    },
    include: parts, orderBy: { startsAt: 'asc' }, take: 100,
  })
  return rows.map((row) => toDto(row, from))
}
export async function get(id: string) {
  const row = await db.fitnessBatch.findFirst({ where: { id, venue: { isActive: true } }, include: parts })
  if (!row) throw ApiError.notFound('Batch')
  return toDto(row)
}

/** One payment, one place on every date. */
export async function enrol(customer: Customer, input: Enrol, key: string, offline?: Offline) {
  const row = await db.fitnessBatch.findFirst({ where: { id: input.batchId, venue: { isActive: true } }, include: parts })
  if (!row) throw ApiError.notFound('Batch')
  const service = serviceOf(row.category) as ServiceId
  const sold = await mustSell(row.venueId, service)
  return sell({
    customer, venueId: row.venueId, batchId: row.id, service, name: row.name, sessions: row.sessions.length, startDay: dayIn(row.startsAt), endDay: dayIn(row.endsAt), pricePaise: row.pricePaise,
    expectedPaise: input.expectedTotalPaise, commissionBps: rateOf(sold, row.venue), coupon: input.coupon, offline, key,
    alsoSave: async (tx) => {
      await tx.$queryRaw`SELECT id FROM fitness_batches WHERE id = ${row.id}::uuid FOR UPDATE`
      const now = await tx.fitnessBatch.findUniqueOrThrow({ where: { id: row.id } })
      if (now.status !== 'open' || now.startsAt <= new Date()) throw ApiError.conflict('This batch can no longer be joined.', 'CLASS_CLOSED')
      if (now.held >= now.capacity) throw ApiError.conflict('This batch is full.', 'CLASS_FULL')
      const same = await tx.fitnessPackage.count({ where: { batchId: row.id, order: { customerId: customer.id, status: { in: ['awaiting_payment', 'active'] } } } })
      if (same) throw ApiError.conflict('You are already in this batch.', 'ALREADY_BOOKED')
      await tx.fitnessBatch.update({ where: { id: row.id }, data: { held: { increment: 1 } } })
    },
  })
}

/* ---------- The venue ---------- */

export const listOwn = async (venueId: string) => (await db.fitnessBatch.findMany({ where: { venueId }, include: parts, orderBy: { startsAt: 'desc' }, take: 100 })).map((row) => toDto(row))

/** All dates of a batch: the chosen weekdays, without the days the venue is closed. */
export function datesOf({ fromDay, toDay, days, time, lengthMinutes }: Pick<BatchInput, 'fromDay' | 'toDay' | 'days' | 'time' | 'lengthMinutes'>, closed: { from: string; to: string }[]) {
  const count = Math.min(daysFrom(fromDay, toDay), 400)
  return Array.from({ length: count }, (_, i) => addDays(fromDay, i))
    .filter((day) => days.includes(toDate(day).getUTCDay()) && !closed.some(({ from, to }) => day >= from && day <= to))
    .map((day) => {
      const at = startOfDay(day).getTime() + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE
      return { startsAt: new Date(at), endsAt: new Date(at + lengthMinutes * MINUTE) }
    })
}

export async function add(venueId: string, input: BatchInput) {
  const category = categories.find((one) => one === input.category && one !== 'gym_slot')
  if (!category) throw ApiError.validation({ category: 'Choose what is taught.' })
  await mustOffer(venueId, serviceOf(category))
  const closures = await db.fitnessVenueClosure.findMany({ where: { venueId, toDay: { gte: toDate(input.fromDay) } } })
  const dates = datesOf(input, closures.map(({ fromDay, toDay }) => ({ from: fromDay.toISOString().slice(0, 10), to: toDay.toISOString().slice(0, 10) })))
  if (!dates.length) throw ApiError.validation({ days: 'None of these weekdays is between the two days.' })
  if (dates.length > MAX_BATCH_DATES) throw ApiError.validation({ toDay: `At most ${MAX_BATCH_DATES} dates.` })
  if (dates[0]!.startsAt <= new Date()) throw ApiError.validation({ fromDay: 'Choose a first day that is still to come.' })
  if (dates[0]!.startsAt.getTime() > Date.now() + 180 * DAY) throw ApiError.validation({ fromDay: 'Choose a first day in the next 180 days.' })
  const resources = await forClass(venueId, input.trainerId, input.spaceId, null)
  const id = await db.$transaction(
    async (tx) => {
      if (resources.length) await takeResources(tx, resources, dates)
      const batch = await tx.fitnessBatch.create({
        data: { venueId, name: input.name, category, about: input.about, pricePaise: input.pricePaise, capacity: input.capacity, startsAt: dates[0]!.startsAt, endsAt: dates.at(-1)!.endsAt },
      })
      for (const date of dates) {
        await tx.fitnessSession.create({
          data: {
            ...date, venueId, name: input.name, category, trainerName: input.trainerName, pricePaise: 0, capacity: input.capacity, note: 'Part of a batch.', batch: { create: { batchId: batch.id } },
            uses: { create: resources.map(({ id: resourceId }) => ({ resourceId, ...date })) },
          },
        })
      }
      return batch.id
    },
    { timeout: 60_000, maxWait: 10_000 }
  )
  return toDto(await db.fitnessBatch.findUniqueOrThrow({ where: { id }, include: parts }))
}

async function own(venueId: string, id: string) {
  const row = await db.fitnessBatch.findFirst({ where: { id, venueId }, include: parts })
  if (!row) throw ApiError.notFound('Batch')
  return row
}

export async function roster(venueId: string, id: string): Promise<BatchRoster> {
  const row = await own(venueId, id)
  const rows = await db.fitnessPackage.findMany({ where: { batchId: id, order: { status: { in: ['awaiting_payment', 'active', 'expired'] } } }, include: { order: true, attendance: true }, orderBy: { createdAt: 'asc' } })
  return {
    batch: toDto(row),
    students: rows.map(({ orderId, customerName, customerPhone, order, attendance }) => ({
      packageId: orderId, name: customerName, phone: customerPhone, status: order.status, attended: attendance.filter(({ isPresent }) => isPresent).length,
      missed: attendance.filter(({ isPresent }) => !isPresent).length, marks: Object.fromEntries(attendance.map(({ sessionId, isPresent }) => [sessionId, isPresent])),
    })),
  }
}

/** A mark can be corrected. The visit is counted only once. */
export async function mark(venueId: string, batchId: string, actorId: string, { sessionId, packageId, isPresent }: { sessionId: string; packageId: string; isPresent: boolean }) {
  const [link, student] = await Promise.all([
    db.fitnessBatchSession.findFirst({ where: { sessionId, batchId, batch: { venueId } }, include: { session: true } }),
    db.fitnessPackage.findFirst({ where: { orderId: packageId, batchId, order: { status: { in: ['active', 'expired'] } } } }),
  ])
  if (!link || !student) throw ApiError.notFound('Student')
  if (link.session.status !== 'scheduled' || dayIn(link.session.startsAt) > dayIn(new Date())) throw ApiError.conflict('Mark attendance on the day of the class.', 'NOT_NOW')
  const at = { sessionId_packageId: { sessionId, packageId } }
  const before = await db.fitnessBatchAttendance.findUnique({ where: at })
  await db.$transaction(async (tx) => {
    await tx.fitnessBatchAttendance.upsert({ where: at, create: { sessionId, packageId, isPresent }, update: { isPresent } })
    if (isPresent && !before) await tx.fitnessVisit.create({ data: { venueId, orderId: packageId, customerName: student.customerName, what: student.name } })
  })
  if (before && before.isPresent !== isPresent) await recordAudit(actorId, 'fitness.batch.correct', 'fitness_package', packageId, { sessionId, isPresent })
  return roster(venueId, batchId)
}

/** The whole batch ends. Each student gets back what is still to come. */
export async function cancelBatch(venueId: string, id: string, actorId: string, reason: string) {
  const row = await own(venueId, id)
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM fitness_batches WHERE id = ${id}::uuid FOR UPDATE`
    // Dates that are over are used: the students keep paying for them.
    const over = row.sessions.filter(({ session }) => session.status === 'scheduled' && session.startsAt <= new Date()).length
    await tx.fitnessBatch.update({ where: { id }, data: { status: 'cancelled' } })
    await tx.fitnessPackage.updateMany({ where: { batchId: id, order: { status: 'active' } }, data: { used: over } })
  })
  const students = await db.fitnessPackage.findMany({ where: { batchId: id, order: { status: { in: ['awaiting_payment', 'active'] } } }, select: { orderId: true } })
  for (const { orderId } of students) await endFor({ venueId }, orderId, actorId, reason)
  for (const { sessionId, session } of row.sessions) if (session.status === 'scheduled' && session.startsAt > new Date()) await cancelSession(venueId, sessionId, reason, actorId)
  return roster(venueId, id)
}
