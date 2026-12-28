import type { z } from 'zod'
import type { browseSessionsSchema, SessionDto } from '@contracts/fitness'
import type { ChangeSession, SessionInput } from '@contracts/fitness/partner'
import { db } from '@/config/database'
import { boxAround } from '@/core/location/geo'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { DAY, MINUTE, dayIn, daysFrom, startOfDay, toDate } from './rules'
import { dayName } from './tell'
import { NEAR_KM, kmBetween, pointOf } from './venues.service'

/** The timetable. Places are counted in `held`, which changes only while the class is locked. */

const LONGEST_VIEW = 31
export const waitingInLine = { deadlineAt: null, order: { status: 'waitlisted' } } satisfies Prisma.FitnessBookingWhereInput

const parts = {
  venue: true,
  _count: { select: { bookings: { where: waitingInLine } } },
} satisfies Prisma.FitnessSessionInclude
type Row = Prisma.FitnessSessionGetPayload<{ include: typeof parts }>

export const sessionDto = (row: Row): SessionDto => ({
  id: row.id,
  venue: { id: row.venue.id, name: row.venue.name, area: row.venue.area, city: row.venue.city, image: row.venue.image },
  name: row.name,
  category: row.category as SessionDto['category'],
  level: row.level as SessionDto['level'],
  entry: row.entry as SessionDto['entry'],
  trainerName: row.trainerName,
  note: row.note,
  startsAt: row.startsAt.toISOString(),
  lengthMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / MINUTE),
  pricePaise: row.pricePaise,
  capacity: row.capacity,
  placesLeft: Math.max(0, row.capacity - row.held),
  waiting: row._count.bookings,
  status: row.status as SessionDto['status'],
  distanceKm: null,
})

/** Nobody else can take or give back a place in this class until the transaction ends. */
export async function lockSession(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM fitness_sessions WHERE id = ${id}::uuid FOR UPDATE`
  return tx.fitnessSession.findUniqueOrThrow({ where: { id }, include: parts })
}

/* ---------- Customers ---------- */

export async function browse({ day, venueId, category, ...place }: z.infer<typeof browseSessionsSchema>) {
  const from = pointOf(place)
  const start = startOfDay(day)
  const now = new Date()
  const rows = await db.fitnessSession.findMany({
    where: {
      status: 'scheduled',
      startsAt: { gte: start > now ? start : now, lt: new Date(start.getTime() + DAY) },
      venue: { isActive: true, ...(from && !venueId ? boxAround(from, NEAR_KM) : {}) },
      ...(venueId ? { venueId } : {}),
      ...(category ? { category } : {}),
    },
    include: parts,
    orderBy: { startsAt: 'asc' },
    take: 300,
  })
  // At the same time the nearest one comes first.
  const far = new Map(from ? rows.map((row) => [row.id, kmBetween(row.venue, from)]) : [])
  return rows
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || (far.get(a.id) ?? 0) - (far.get(b.id) ?? 0))
    .map((row) => ({ ...sessionDto(row), distanceKm: far.get(row.id) ?? null }))
}

/* ---------- The owner ---------- */

async function own(venueId: string, id: string) {
  const row = await db.fitnessSession.findFirst({ where: { id, venueId }, include: parts })
  if (!row) throw ApiError.notFound('Class')
  return row
}
export const getOwn = async (venueId: string, id: string) => sessionDto(await own(venueId, id))

/** The moments from the start of one day to the end of another. */
export function daysBetween({ from, to }: { from: string; to: string }) {
  if (to < from) throw ApiError.validation({ to: 'The last day is before the first day.' })
  if (daysFrom(from, to) > LONGEST_VIEW) throw ApiError.validation({ to: `Choose at most ${LONGEST_VIEW} days.` })
  return { gte: startOfDay(from), lt: new Date(startOfDay(to).getTime() + DAY) }
}

export async function timetable(venueId: string, days: { from: string; to: string }) {
  const rows = await db.fitnessSession.findMany({
    where: { venueId, startsAt: daysBetween(days) },
    include: parts, orderBy: { startsAt: 'asc' }, take: 1000,
  })
  return rows.map(sessionDto)
}

/** One class, or the same one for some weeks. India has no summer time, so a week later is the same time of day. */
export async function add(venueId: string, { startsAt, lengthMinutes, weeks, ...input }: SessionInput) {
  const first = new Date(startsAt)
  if (first.getTime() <= Date.now()) throw ApiError.validation({ startsAt: 'Choose a time that is still to come.' })
  if (first.getTime() > Date.now() + 90 * DAY) throw ApiError.validation({ startsAt: 'Choose a day in the next 90 days.' })
  const data = Array.from({ length: weeks }, (_, week) => {
    const start = first.getTime() + week * 7 * DAY
    return { ...input, venueId, startsAt: new Date(start), endsAt: new Date(start + lengthMinutes * MINUTE) }
  })
  // One that is made while a closure is being saved is cancelled by the sweep.
  const closures = await db.fitnessClosure.findMany({ where: { venueId, toDay: { gte: toDate(dayIn(first)) } } })
  for (const { startsAt: at } of data) {
    const day = toDate(dayIn(at))
    if (closures.some(({ fromDay, toDay }) => day >= fromDay && day <= toDay)) {
      throw ApiError.validation({ startsAt: `You are closed on ${dayName(dayIn(at))}. Choose other days or fewer weeks.` })
    }
  }
  const rows = await db.$transaction(data.map((one) => db.fitnessSession.create({ data: one, include: parts })))
  return rows.map(sessionDto)
}

/**
 * Fewer places than are already held is refused: those customers have a place. A new trainer is written down with the
 * time, because whoever booked before it can cancel for free.
 */
export async function change(venueId: string, id: string, input: ChangeSession) {
  await own(venueId, id)
  return db.$transaction(async (tx) => {
    const session = await lockSession(tx, id)
    if (session.status !== 'scheduled' || session.startsAt <= new Date()) {
      throw ApiError.conflict('This class can no longer be changed.', 'NOT_ALLOWED')
    }
    if (input.capacity < session.held) {
      throw ApiError.validation({ capacity: `${session.held} places are already taken. Cancel bookings first.` })
    }
    const hasNewTrainer = input.trainerName !== session.trainerName
    const trainer = hasNewTrainer ? { trainerBefore: session.trainerName, trainerChangedAt: new Date() } : {}
    await tx.fitnessSession.update({ where: { id }, data: { ...input, ...trainer } })
    return { hasNewTrainer }
  })
}
