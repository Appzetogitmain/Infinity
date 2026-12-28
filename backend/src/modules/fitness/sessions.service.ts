import type { z } from 'zod'
import { slotKinds, type browseSessionsSchema, type SessionDto } from '@contracts/fitness'
import type { ChangeSession, SessionInput } from '@contracts/fitness/partner'
import { serviceOf } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { boxAround } from '@/core/location/geo'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { forClass, takeResources } from './resources.service'
import { mustOffer, onSale } from './services.service'
import { DAY, MINUTE, dayIn, daysFrom, startOfDay, toDate } from './rules'
import { dayName } from './tell'
import { NEAR_KM, kmBetween, pointOf } from './venues.service'

/** The timetable. Places are counted in `held`, which changes only while the class is locked. */

const LONGEST_VIEW = 31
export const waitingInLine = { deadlineAt: null, order: { status: 'waitlisted' } } satisfies Prisma.FitnessBookingWhereInput

/** The timetable without hours of courts and trainers that nobody holds any more. */
export const onTimetable = { OR: [{ category: { notIn: [...slotKinds] } }, { held: { gt: 0 } }] } satisfies Prisma.FitnessSessionWhereInput

const parts = {
  venue: true,
  details: true,
  uses: { include: { resource: { select: { name: true, kind: true } } } },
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
  isOnline: Boolean(row.details?.onlineUrl),
  minAge: row.details?.minAge ?? null,
  maxAge: row.details?.maxAge ?? null,
  safety: row.details?.safety ?? '',
  spaceName: row.uses.find(({ resource }) => resource.kind === 'space')?.resource.name ?? '',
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
      ...onSale,
      status: 'scheduled',
      startsAt: { gte: start > now ? start : now, lt: new Date(start.getTime() + DAY) },
      venue: { isActive: true, ...(from && !venueId ? boxAround(from, NEAR_KM) : {}) },
      ...(venueId ? { venueId } : {}),
      category: category ?? { notIn: [...slotKinds] },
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

/** `resourceId`: only the classes of this trainer. */
const of = (resourceId?: string | null) => (resourceId ? { uses: { some: { resourceId } } } : {})
async function own(venueId: string, id: string, resourceId?: string | null) {
  const row = await db.fitnessSession.findFirst({ where: { id, venueId, ...of(resourceId) }, include: parts })
  if (!row) throw ApiError.notFound('Class')
  return row
}
export const getOwn = async (venueId: string, id: string, resourceId?: string | null) => sessionDto(await own(venueId, id, resourceId))

/** The moments from the start of one day to the end of another. */
export function daysBetween({ from, to }: { from: string; to: string }) {
  if (to < from) throw ApiError.validation({ to: 'The last day is before the first day.' })
  if (daysFrom(from, to) > LONGEST_VIEW) throw ApiError.validation({ to: `Choose at most ${LONGEST_VIEW} days.` })
  return { gte: startOfDay(from), lt: new Date(startOfDay(to).getTime() + DAY) }
}

export async function timetable(venueId: string, days: { from: string; to: string }, resourceId?: string | null) {
  const rows = await db.fitnessSession.findMany({
    where: { venueId, ...onTimetable, ...of(resourceId), startsAt: daysBetween(days) },
    include: parts, orderBy: { startsAt: 'asc' }, take: 1000,
  })
  return rows.map(sessionDto)
}

/** A trainer who is only written by name cannot give two classes at once either. */
async function refuseSameTrainer(venueId: string, trainerName: string, trainerId: string | null, times: { startsAt: Date; endsAt: Date }[]) {
  if (trainerId) return
  const others = await db.fitnessSession.findMany({
    where: { venueId, ...onTimetable, status: 'scheduled', trainerName: { equals: trainerName, mode: 'insensitive' }, startsAt: { lt: times.at(-1)!.endsAt }, endsAt: { gt: times[0]!.startsAt } },
    select: { name: true, startsAt: true, endsAt: true },
  })
  const other = others.find((one) => times.some((time) => one.startsAt < time.endsAt && one.endsAt > time.startsAt))
  if (other) throw ApiError.validation({ trainerName: `${trainerName} already gives ${other.name} on ${dayName(dayIn(other.startsAt))} at that time.` })
}

/** One class, or the same one for some weeks. India has no summer time, so a week later is the same time of day. */
export async function add(venueId: string, { startsAt, lengthMinutes, weeks, days, trainerId, spaceId, minAge, maxAge, coaches, learnersPerCoach, safety, onlineUrl, ...input }: SessionInput) {
  const first = new Date(startsAt)
  if (first.getTime() <= Date.now()) throw ApiError.validation({ startsAt: 'Choose a time that is still to come.' })
  if (first.getTime() > Date.now() + 90 * DAY) throw ApiError.validation({ startsAt: 'Choose a day in the next 90 days.' })
  await mustOffer(venueId, serviceOf(input.category))
  // Every chosen weekday for as many weeks. Without a choice it is the weekday of the first day.
  const isRepeated = (_: unknown, i: number) => (days.length ? days.includes(new Date(toDate(dayIn(first)).getTime() + i * DAY).getUTCDay()) : i % 7 === 0)
  const all = Array.from({ length: weeks * 7 }, (_, i) => i).filter(isRepeated).map((i) => {
    const start = first.getTime() + i * DAY
    return { ...input, venueId, startsAt: new Date(start), endsAt: new Date(start + lengthMinutes * MINUTE) }
  })
  // One that is made while a closure is being saved is cancelled by the sweep.
  const closures = await db.fitnessVenueClosure.findMany({ where: { venueId, toDay: { gte: toDate(dayIn(first)) } } })
  const isClosed = (at: Date) => closures.some(({ fromDay, toDay }) => toDate(dayIn(at)) >= fromDay && toDate(dayIn(at)) <= toDay)
  // Closed days are left out of a longer timetable.
  const data = all.filter(({ startsAt: at }) => !isClosed(at))
  if (!data.length) throw ApiError.validation({ startsAt: `You are closed on ${dayName(dayIn(first))}, or none of the days fits. Choose other days.` })
  await refuseSameTrainer(venueId, input.trainerName, trainerId, data)
  const resources = await forClass(venueId, trainerId, spaceId, minAge)
  const details = { minAge, maxAge, coaches, learnersPerCoach, safety, onlineUrl }
  const hasDetails = Object.values(details).some(Boolean)
  return db.$transaction(async (tx) => {
    if (resources.length) await takeResources(tx, resources, data)
    const rows = []
    for (const one of data) {
      rows.push(
        await tx.fitnessSession.create({
          data: {
            ...one,
            ...(hasDetails ? { details: { create: details } } : {}),
            uses: { create: resources.map(({ id }) => ({ resourceId: id, startsAt: one.startsAt, endsAt: one.endsAt })) },
          },
          include: parts,
        })
      )
    }
    return rows.map(sessionDto)
  })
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
    const { coaches = 0, learnersPerCoach = 0 } = session.details ?? {}
    if (coaches && learnersPerCoach && input.capacity > coaches * learnersPerCoach) {
      throw ApiError.validation({ capacity: `${coaches} ${coaches === 1 ? 'coach' : 'coaches'} can teach ${coaches * learnersPerCoach} here.` })
    }
    const hasNewTrainer = input.trainerName !== session.trainerName
    const trainer = hasNewTrainer ? { trainerBefore: session.trainerName, trainerChangedAt: new Date() } : {}
    await tx.fitnessSession.update({ where: { id }, data: { ...input, ...trainer } })
    return { hasNewTrainer }
  })
}
