import type { z } from 'zod'
import { slotKinds } from '@contracts/fitness'
import type { AdminResourceDto, browseResourcesSchema, Close, ClosureDto, OwnedResourceDto, ResourceDto, ResourceInput, SlotDto } from '@contracts/fitness/resources'
import { SLOT_DAYS } from '@contracts/fitness/resources'
import { appointmentServices } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround } from '@/core/location/geo'
import type { FitnessResource, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { DAY, addDays, dayIn, toDate } from './rules'
import { sells } from './services.service'
import { clash, daysSpan, slotsOf, type Span } from './slots'
import { NEAR_KM, kmBetween, pointOf, ratingOf } from './venues.service'

/** Courts, grounds and pools, and personal trainers: their hours, and what takes them. */

type Tx = Prisma.TransactionClient
const MAX_RESOURCES = 60

/* ---------- What takes them ---------- */

type Linked = Pick<FitnessResource, 'id' | 'parentId'>

/** A half is blocked by the whole, and the whole by each half. The two halves do not block each other. */
const familyWhere = ({ id, parentId }: Linked): Prisma.FitnessResourceWhereInput => ({ OR: [{ id }, { parentId: id }, ...(parentId ? [{ id: parentId }] : [])] })

/** Classes take it as soon as they are on the timetable. A booked hour only while someone holds it. */
const isTaken = {
  status: 'scheduled', OR: [{ category: { notIn: [...slotKinds] } }, { held: { gt: 0 } }],
} satisfies Prisma.FitnessSessionWhereInput

/** Everything that takes these between two moments, with a day on both sides for the gaps. */
async function takenIn(tx: Tx, resource: Linked, { startsAt, endsAt }: Span) {
  const near = { startsAt: { lt: new Date(endsAt.getTime() + DAY) }, endsAt: { gt: new Date(startsAt.getTime() - DAY) } }
  const where = { resource: familyWhere(resource), ...near }
  const [uses, closed] = await Promise.all([
    tx.fitnessResourceUse.findMany({ where: { ...where, session: isTaken }, include: { session: { select: { name: true } } } }),
    tx.fitnessClosure.findMany({ where }),
  ])
  return { uses, closed }
}

/**
 * Locks a trainer or a space with everything that is linked to it, always in the same order, and refuses a time
 * that is not free. Nobody else can take it until the transaction ends.
 */
export async function takeResources(tx: Tx, resources: (Linked & { name: string; gapMinutes: number })[], times: Span[]) {
  const family = await tx.fitnessResource.findMany({ where: { OR: resources.map(familyWhere) }, select: { id: true } })
  const ids = family.map(({ id }) => id).sort()
  await tx.$queryRaw`SELECT id FROM fitness_resources WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`
  for (const resource of resources) {
    const all = { startsAt: times[0]!.startsAt, endsAt: times.at(-1)!.endsAt }
    const { uses, closed } = await takenIn(tx, resource, all)
    for (const time of times) {
      const other = uses.find((use) => clash(time, use, resource.gapMinutes))
      const day = dayIn(time.startsAt)
      if (other) throw ApiError.conflict(`${resource.name} is already taken on ${day}: ${other.session.name}.`, 'NOT_FREE')
      if (closed.some((one) => clash(time, one))) throw ApiError.conflict(`${resource.name} is closed on ${day}.`, 'NOT_FREE')
    }
  }
}

/* ---------- Customers ---------- */

/** A court while its venue sells courts, a trainer while it sells any kind of appointment. */
const bookable = {
  isActive: true, approvalStatus: 'approved', OR: [{ kind: 'space', venue: sells('sports_facility') }, ...appointmentServices.map((service) => ({ kind: 'trainer', venue: sells(service) }))],
} satisfies Prisma.FitnessResourceWhereInput
const withVenue = { venue: true } satisfies Prisma.FitnessResourceInclude
type Row = Prisma.FitnessResourceGetPayload<{ include: typeof withVenue }>

const toDto = (row: Row, from: ReturnType<typeof pointOf>): ResourceDto => ({
  id: row.id, kind: row.kind as ResourceDto['kind'], name: row.name, about: row.about, image: row.image, skills: row.skills,
  capacity: row.capacity, pricePaise: row.pricePaise, peakPricePaise: row.peakPricePaise, slotMinutes: row.slotMinutes, childSafe: row.childSafe,
  venue: {
    id: row.venue.id, name: row.venue.name, area: row.venue.area, city: row.venue.city, image: row.venue.image,
    rating: ratingOf(row.venue), ratingCount: row.venue.ratingCount,
  },
  distanceKm: from && kmBetween(row.venue, from),
})

export async function browse({ kind, venueId, skill, ...place }: z.infer<typeof browseResourcesSchema>) {
  const from = pointOf(place)
  const rows = await db.fitnessResource.findMany({
    where: {
      ...bookable, kind,
      venue: from && !venueId ? boxAround(from, NEAR_KM) : {},
      ...(venueId ? { venueId } : {}),
      ...(skill ? { skills: { has: skill } } : {}),
    },
    include: withVenue, orderBy: { name: 'asc' }, take: 200,
  })
  const list = rows.map((row) => toDto(row, from))
  return from ? list.sort((a, b) => a.distanceKm! - b.distanceKm!) : list
}

export async function bookableResource(id: string) {
  const row = await db.fitnessResource.findFirst({ where: { id, ...bookable }, include: withVenue })
  if (!row) throw ApiError.notFound('Court or trainer')
  return row
}
export const get = async (id: string) => toDto(await bookableResource(id), null)

export async function slotsFor(row: FitnessResource, day: string) {
  const [{ uses, closed }, isClosed] = await Promise.all([
    takenIn(db, row, daysSpan(day, day)), db.fitnessVenueClosure.count({ where: { venueId: row.venueId, fromDay: { lte: toDate(day) }, toDay: { gte: toDate(day) } } }),
  ])
  return slotsOf(row, day, uses, isClosed ? [daysSpan(day, day)] : closed, new Date())
}
const clean = (slots: Awaited<ReturnType<typeof slotsFor>>): SlotDto[] =>
  slots.map(({ startsAt, pricePaise, isPeak, isFree }) => ({ startsAt, pricePaise, isPeak, isFree }))

export function checkSlotDay(day: string) {
  const today = dayIn(new Date())
  if (day < today || day >= addDays(today, SLOT_DAYS)) throw ApiError.validation({ day: `Choose a day in the next ${SLOT_DAYS} days.` })
}
export async function slots(id: string, day: string) {
  checkSlotDay(day)
  return clean(await slotsFor(await bookableResource(id), day))
}

/* ---------- The owner ---------- */

const ownedDto = (row: FitnessResource): OwnedResourceDto => ({
  id: row.id, kind: row.kind as OwnedResourceDto['kind'], name: row.name, about: row.about, image: row.image, skills: row.skills, parentId: row.parentId,
  capacity: row.capacity, pricePaise: row.pricePaise, peakPricePaise: row.peakPricePaise, peakFrom: row.peakFrom, peakTo: row.peakTo,
  slotMinutes: row.slotMinutes, gapMinutes: row.gapMinutes, openTime: row.openTime, closeTime: row.closeTime, days: row.days, certificate: row.certificate,
  isActive: row.isActive, approvalStatus: row.approvalStatus as OwnedResourceDto['approvalStatus'], rejectionReason: row.rejectionReason, childSafe: row.childSafe,
})

async function own(venueId: string, id: string) {
  const row = await db.fitnessResource.findFirst({ where: { id, venueId } })
  if (!row) throw ApiError.notFound('Court or trainer')
  return row
}
export const listOwn = async (venueId: string) =>
  (await db.fitnessResource.findMany({ where: { venueId }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] })).map(ownedDto)

/** Only one level: a court has halves, and a half has none. */
async function checkParent(venueId: string, id: string | null, parentId: string | null) {
  if (!parentId) return
  const parent = await db.fitnessResource.findFirst({ where: { id: parentId, venueId, kind: 'space', parentId: null } })
  const hasParts = id ? await db.fitnessResource.count({ where: { parentId: id } }) : 0
  if (!parent || parentId === id || hasParts) throw ApiError.validation({ parentId: 'Choose a whole court of this venue.' })
}

/** A new trainer, or one with another name, certificate or skills, waits for an admin. What is booked stays booked. */
export async function save(venueId: string, id: string | null, input: ResourceInput) {
  await checkParent(venueId, id, input.parentId)
  if (!id) {
    if ((await db.fitnessResource.count({ where: { venueId } })) >= MAX_RESOURCES) {
      throw ApiError.conflict(`A venue can have at most ${MAX_RESOURCES} courts and trainers.`, 'TOO_MANY')
    }
    return ownedDto(await db.fitnessResource.create({ data: { ...input, venueId, approvalStatus: input.kind === 'space' ? 'approved' : 'pending' } }))
  }
  const before = await own(venueId, id)
  if (before.kind !== input.kind) throw ApiError.validation({ kind: 'This cannot be changed.' })
  const isSame = before.name === input.name && before.certificate === input.certificate && input.skills.every((one) => before.skills.includes(one))
  const again = input.kind === 'trainer' && !isSame ? { approvalStatus: 'pending', rejectionReason: '', childSafe: false } : {}
  return ownedDto(await db.fitnessResource.update({ where: { id }, data: { ...input, ...again } }))
}

const closureDto = ({ id, startsAt, endsAt, reason }: { id: string; startsAt: Date; endsAt: Date; reason: string }): ClosureDto => ({
  id, from: dayIn(startsAt), to: dayIn(new Date(endsAt.getTime() - 1)), reason,
})

/** One day of a court or trainer: the hours, and the closures that are not over. */
export async function day(venueId: string, id: string, date: string) {
  const row = await own(venueId, id)
  const closures = await db.fitnessClosure.findMany({ where: { resourceId: id, endsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } })
  return { slots: clean(await slotsFor(row, date)), closures: closures.map(closureDto) }
}

/** Closes it first, so nothing new is booked, and says which classes and hours have to be cancelled. */
export async function close(venueId: string, id: string, { from, to, reason }: Close) {
  const row = await own(venueId, id)
  const span = daysSpan(from, to)
  if (span.endsAt <= new Date()) throw ApiError.validation({ to: 'Choose today or a later day.' })
  return db.$transaction(async (tx) => {
    const family = await tx.fitnessResource.findMany({ where: familyWhere(row), select: { id: true } })
    await tx.$queryRaw`SELECT id FROM fitness_resources WHERE id = ANY(${family.map((one) => one.id).sort()}::uuid[]) ORDER BY id FOR UPDATE`
    await tx.fitnessClosure.create({ data: { resourceId: id, ...span, reason } })
    const uses = await tx.fitnessResourceUse.findMany({
      where: {
        resource: familyWhere(row), session: isTaken,
        startsAt: { lt: span.endsAt, gt: new Date() }, endsAt: { gt: span.startsAt },
      },
      select: { sessionId: true }, distinct: ['sessionId'],
    })
    return uses.map(({ sessionId }) => sessionId)
  })
}
export async function reopen(venueId: string, id: string, closureId: string) {
  await own(venueId, id)
  const { count } = await db.fitnessClosure.deleteMany({ where: { id: closureId, resourceId: id } })
  if (!count) throw ApiError.notFound('Closure')
}

/** The trainer and the space of a class. A class for children needs a trainer an admin approved for them. */
export async function forClass(venueId: string, trainerId: string | null, spaceId: string | null, minAge: number | null) {
  const wanted = [[trainerId, 'trainer', 'trainerId'], [spaceId, 'space', 'spaceId']] as const
  const found = []
  for (const [id, kind, field] of wanted) {
    if (!id) continue
    const row = await db.fitnessResource.findFirst({ where: { id, venueId, kind, isActive: true, approvalStatus: 'approved' } })
    if (!row) throw ApiError.validation({ [field]: kind === 'trainer' ? 'Choose an approved trainer.' : 'Choose a court or pool of this venue.' })
    if (kind === 'trainer' && minAge !== null && minAge < 18 && !row.childSafe) {
      throw ApiError.validation({ trainerId: 'This trainer is not approved for children.' })
    }
    found.push(row)
  }
  return found
}

/* ---------- Admin ---------- */

export const trainers = async (): Promise<AdminResourceDto[]> =>
  (await db.fitnessResource.findMany({ where: { kind: 'trainer' }, include: withVenue, orderBy: { updatedAt: 'desc' }, take: 2000 })).map(adminDto)
const adminDto = (row: Row): AdminResourceDto => ({
  ...ownedDto(row), venue: { id: row.venue.id, name: row.venue.name, ownerName: row.venue.ownerName, phone: row.venue.phone, city: row.venue.city },
})

/** Taking the approval for children away does not cancel classes that are already planned. */
export async function decide(id: string, staffId: string, answer: { childSafe: boolean } | { reason: string }) {
  const isApproved = 'childSafe' in answer
  const { count } = await db.fitnessResource.updateMany({
    where: { id, kind: 'trainer' },
    data: isApproved
      ? { approvalStatus: 'approved', rejectionReason: '', childSafe: answer.childSafe }
      : { approvalStatus: 'rejected', rejectionReason: answer.reason, childSafe: false },
  })
  if (!count) throw ApiError.notFound('Trainer')
  await recordAudit(staffId, isApproved ? 'fitness.trainer.approve' : 'fitness.trainer.reject', 'fitness_resource', id, answer)
  return adminDto(await db.fitnessResource.findUniqueOrThrow({ where: { id }, include: withVenue }))
}
