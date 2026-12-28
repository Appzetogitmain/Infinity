import type { ClientDto, FitnessProfileDto, MeasurementInput, ProgressDto } from '@contracts/fitness/services'
import { slotKinds } from '@contracts/fitness'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FitnessMeasurement, FitnessVenue } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dayIn, fromDate, toDate } from './rules'

/**
 * Body values and goals. They belong to the customer. A venue reads and adds to them only while the customer shares them,
 * and every look is written to the audit log. Owners, reception and admins never see them here.
 */

const dto = ({ id, day, weightGrams, waistMm, bodyFatBps, report, assessor, venue }: FitnessMeasurement & { venue: Pick<FitnessVenue, 'name'> | null }) => ({
  id, day: fromDate(day), weightGrams, waistMm, bodyFatBps, report, by: venue ? [assessor, venue.name].filter(Boolean).join(', ') : 'You',
})
const empty: FitnessProfileDto = { heightCm: null, targetGrams: null, goals: [], activityLevel: '', experience: '' }
const done = ['checked_in', 'completed']

export async function progress(customerId: string): Promise<ProgressDto> {
  const [profile, measurements, shares, bookings, visits] = await Promise.all([
    db.fitnessProfile.findUnique({ where: { customerId } }),
    db.fitnessMeasurement.findMany({ where: { customerId }, include: { venue: { select: { name: true } } }, orderBy: [{ day: 'asc' }, { createdAt: 'asc' }], take: 500 }),
    db.fitnessShare.findMany({ where: { customerId }, include: { venue: { select: { name: true } } } }),
    db.fitnessBooking.findMany({ where: { order: { customerId } }, select: { venueId: true, startsAt: true, order: { select: { status: true } }, venue: { select: { name: true } } }, orderBy: { startsAt: 'desc' }, take: 1000 }),
    db.fitnessVisit.findMany({
      where: { orderId: { in: (await db.order.findMany({ where: { customerId, module: 'fitness' }, select: { id: true }, take: 2000 })).map(({ id }) => id) } }, select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 2000,
    }),
  ])
  const packages = await db.fitnessPackage.findMany({ where: { order: { customerId } }, select: { venueId: true, venue: { select: { name: true } } }, distinct: ['venueId'] })
  const known = new Map([...packages, ...bookings].map(({ venueId, venue }) => [venueId, venue.name]))
  for (const share of shares) known.set(share.venueId, share.venue.name)
  const months = new Map<string, number>()
  for (const { createdAt } of visits) {
    const month = dayIn(createdAt).slice(0, 7)
    months.set(month, (months.get(month) ?? 0) + 1)
  }
  return {
    profile: profile ? { heightCm: profile.heightCm, targetGrams: profile.targetGrams, goals: profile.goals as FitnessProfileDto['goals'], activityLevel: profile.activityLevel as FitnessProfileDto['activityLevel'], experience: profile.experience as FitnessProfileDto['experience'] } : empty,
    measurements: measurements.map(dto),
    shares: [...known].map(([venueId, name]) => ({ venueId, name, isShared: shares.some((one) => one.venueId === venueId) })),
    visits: [...months].map(([month, count]) => ({ month, count })).sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
    sessionsDone: bookings.filter(({ order }) => done.includes(order.status)).length,
  }
}

export async function saveProfile(customerId: string, input: FitnessProfileDto) {
  await db.fitnessProfile.upsert({ where: { customerId }, create: { customerId, ...input }, update: input })
  return progress(customerId)
}
const checkDay = (day: string) => {
  if (day > dayIn(new Date())) throw ApiError.validation({ day: 'Choose today or an earlier day.' })
}
export async function addOwn(customerId: string, { day, ...input }: MeasurementInput) {
  checkDay(day)
  await db.fitnessMeasurement.create({ data: { ...input, day: toDate(day), customerId } })
  return progress(customerId)
}
/** Everything about the customer can be deleted by the customer, also what a coach wrote. */
export async function removeOwn(customerId: string, id: string) {
  const { count } = await db.fitnessMeasurement.deleteMany({ where: { id, customerId } })
  if (!count) throw ApiError.notFound('Entry')
  return progress(customerId)
}
export async function share(customerId: string, venueId: string, isShared: boolean) {
  if (isShared) {
    if (!(await db.fitnessVenue.count({ where: { id: venueId } }))) throw ApiError.notFound('Venue')
    await db.fitnessShare.createMany({ data: [{ customerId, venueId }], skipDuplicates: true })
  } else await db.fitnessShare.deleteMany({ where: { customerId, venueId } })
  return progress(customerId)
}

/* ---------- The coach ---------- */

/** Everyone who has or had appointments here. A trainer sees only their own. */
export async function clients(venueId: string, resourceId: string | null): Promise<ClientDto[]> {
  const mine = { category: { in: slotKinds.filter((kind) => kind !== 'court') }, ...(resourceId ? { uses: { some: { resourceId } } } : {}) }
  const [bookings, packages, shares] = await Promise.all([
    db.fitnessBooking.findMany({
      where: { venueId, session: mine, order: { status: { in: ['requested', 'awaiting_payment', 'confirmed', ...done, 'no_show'] } } },
      select: { customerName: true, customerPhone: true, startsAt: true, order: { select: { customerId: true, status: true } } }, orderBy: { startsAt: 'asc' }, take: 3000,
    }),
    db.fitnessPackage.findMany({ where: { venueId, batchId: null, order: { status: 'active' } }, select: { sessions: true, used: true, customerName: true, customerPhone: true, order: { select: { customerId: true } } } }),
    db.fitnessShare.findMany({ where: { venueId }, select: { customerId: true } }),
  ])
  const found = new Map<string, ClientDto>()
  const of = (customerId: string, name: string, phone: string) => {
    const one = found.get(customerId) ?? { customerId, name, phone, sessionsDone: 0, sessionsLeft: 0, nextAt: null, isShared: shares.some((share) => share.customerId === customerId) }
    found.set(customerId, one)
    return one
  }
  const now = new Date()
  for (const { order, customerName, customerPhone, startsAt } of bookings) {
    const one = of(order.customerId, customerName, customerPhone)
    if (done.includes(order.status)) one.sessionsDone++
    if (order.status === 'confirmed' && startsAt > now) one.nextAt ??= startsAt.toISOString()
  }
  for (const { order, sessions, used, customerName, customerPhone } of packages) {
    if (resourceId && !found.has(order.customerId)) continue
    of(order.customerId, customerName, customerPhone).sessionsLeft += sessions - used
  }
  return [...found.values()].sort((a, b) => (a.nextAt ?? '9').localeCompare(b.nextAt ?? '9') || a.name.localeCompare(b.name))
}

async function mustShare(venueId: string, customerId: string, resourceId: string | null) {
  const isClient = (await clients(venueId, resourceId)).some((one) => one.customerId === customerId)
  if (!isClient || !(await db.fitnessShare.count({ where: { venueId, customerId } }))) {
    throw new ApiError(403, 'This customer does not share their progress with you.', 'NOT_SHARED')
  }
}
/** Without the names of other venues: they are not this coach's business. */
export async function clientProgress(venueId: string, actorId: string, resourceId: string | null, customerId: string): Promise<ProgressDto> {
  await mustShare(venueId, customerId, resourceId)
  await recordAudit(actorId, 'fitness.progress.read', 'account', customerId, { venueId })
  return { ...(await progress(customerId)), shares: [] }
}
export async function assess(venueId: string, actor: { id: string; name: string }, resourceId: string | null, customerId: string, { day, ...input }: MeasurementInput) {
  await mustShare(venueId, customerId, resourceId)
  checkDay(day)
  await db.fitnessMeasurement.create({ data: { ...input, day: toDate(day), customerId, venueId, assessor: actor.name } })
  await recordAudit(actor.id, 'fitness.progress.add', 'account', customerId, { venueId })
  return clientProgress(venueId, actor.id, resourceId, customerId)
}
