import type { z } from 'zod'
import type { browseVenuesSchema, PlanDto, PlanInput, ReviewDto, VenueDto, VenueInput, VenuePage } from '@contracts/fitness'
import type { AdminVenueDto } from '@contracts/fitness/admin'
import type { OwnedVenueDto } from '@contracts/fitness/partner'
import { groupOf, type Role, type ServiceId } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround, metersBetween, type Point } from '@/core/location/geo'
import { decideApplication } from '@/core/partners-kyc/partners.service'
import type { FitnessVenueClosure, FitnessPlan, FitnessVenue, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { rulesOf } from './offline'
import { dayIn, toDate } from './rules'
import { approveWaiting, inOrder } from './services.service'
import { worksAt } from './staff.service'
import { closedOf } from './terms'

/** Gyms and studios, and the plans they sell. */

const MAX_VENUES = 20
const MAX_PLANS = 30
/** How far away a venue still counts as near. */
export const NEAR_KM = 30

export const ratingOf = ({ ratingSum, ratingCount }: { ratingSum: number; ratingCount: number }) =>
  ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0

/** The place a customer looks from, when both halves of it were sent. */
export const pointOf = ({ latitude, longitude }: Partial<Point>): Point | null =>
  latitude === undefined || longitude === undefined ? null : { latitude, longitude }
export const kmBetween = (a: Point, b: Point) => Math.round(metersBetween(a, b) / 100) / 10

const onSale = () => ({
  services: { where: { isOn: true, approvalStatus: 'approved' }, select: { service: true } },
  plans: { where: { isActive: true }, include: { rules: true }, orderBy: [{ months: 'asc' as const }, { pricePaise: 'asc' as const }] },
  closures: { where: { toDay: { gte: toDate(dayIn(new Date())) } }, orderBy: { fromDay: 'asc' as const } },
})

/** Plans and day passes are sold only while a service they belong to is on sale. */
const sellsPlans = ({ services }: { services: { service: string }[] }) => services.some(({ service }) => ['membership', 'classes'].includes(groupOf(service as ServiceId)))
const sellsPasses = ({ services }: { services: { service: string }[] }) => services.some(({ service }) => service === 'gym_membership')

const planDto = ({ id, name, months, pricePaise, joiningFeePaise, freezeDays, includesClasses, refundUnused, isActive, ...row }: FitnessPlan & { rules?: { rules: Prisma.JsonValue } | null }): PlanDto => ({
  id, name, months, pricePaise, joiningFeePaise, freezeDays, includesClasses, refundUnused, isActive, rules: rulesOf(row),
})

function venueDto(row: FitnessVenue & { plans: FitnessPlan[]; closures: FitnessVenueClosure[]; services: { service: string }[] }, from: Point | null): VenueDto {
  return {
    id: row.id,
    name: row.name,
    venueType: row.venueType as VenueDto['venueType'],
    about: row.about,
    phone: row.phone,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    location: { latitude: row.latitude, longitude: row.longitude },
    image: row.image,
    facilities: row.facilities,
    openTime: row.openTime,
    closeTime: row.closeTime,
    dayPassPaise: sellsPasses(row) ? row.dayPassPaise : 0,
    services: row.services.map(({ service }) => service),
    fromPaise: row.plans.length && sellsPlans(row) ? Math.min(...row.plans.map((plan) => Math.round(plan.pricePaise / plan.months))) : null,
    rating: ratingOf(row),
    ratingCount: row.ratingCount,
    distanceKm: from && kmBetween(row, from),
    closures: row.closures.map((closure) => ({ ...closedOf([closure])[0]!, reason: closure.reason })),
  }
}

/* ---------- Customers ---------- */

export async function browse({ search, venueType, ...place }: z.infer<typeof browseVenuesSchema>) {
  const from = pointOf(place)
  const contains = { contains: search, mode: 'insensitive' } as const
  const rows = await db.fitnessVenue.findMany({
    where: {
      isActive: true,
      ...(venueType ? { venueType } : {}),
      ...(from ? boxAround(from, NEAR_KM) : {}),
      ...(search ? { OR: [{ name: contains }, { area: contains }, { sessions: { some: { name: contains, startsAt: { gt: new Date() }, status: 'scheduled' } } }] } : {}),
    },
    include: onSale(),
    orderBy: { name: 'asc' },
    take: 200,
  })
  const venues = rows.map((row) => venueDto(row, from))
  return from ? venues.sort((a, b) => a.distanceKm! - b.distanceKm!) : venues
}

export async function page(id: string): Promise<VenuePage> {
  const row = await db.fitnessVenue.findFirst({ where: { id, isActive: true }, include: onSale() })
  if (!row) throw ApiError.notFound('Venue')
  return { venue: venueDto(row, null), plans: sellsPlans(row) ? row.plans.map(planDto) : [] }
}

export const reviews = async (venueId: string): Promise<ReviewDto[]> =>
  (await db.fitnessReview.findMany({ where: { venueId }, orderBy: { createdAt: 'desc' }, take: 100 })).map(
    ({ rating, comment, customerName, createdAt }) => ({ rating, comment, customerName, createdAt: createdAt.toISOString() })
  )

/* ---------- The owner ---------- */

export function ownedDto(row: FitnessVenue, role: Role = 'owner'): OwnedVenueDto {
  return {
    id: row.id,
    name: row.name,
    venueType: row.venueType as OwnedVenueDto['venueType'],
    about: row.about,
    ownerName: row.ownerName,
    phone: row.phone,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    image: row.image,
    facilities: row.facilities as OwnedVenueDto['facilities'],
    openTime: row.openTime,
    closeTime: row.closeTime,
    dayPassPaise: row.dayPassPaise,
    approvalStatus: row.approvalStatus as OwnedVenueDto['approvalStatus'],
    rejectionReason: row.rejectionReason,
    isActive: row.isActive,
    commissionBps: row.commissionBps,
    role,
    rating: ratingOf(row),
    ratingCount: row.ratingCount,
    requestedAt: row.requestedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }
}

/** The venue, only for its owner. Someone else's is "not found". */
export async function ownVenue(ownerId: string, id: string) {
  const row = await db.fitnessVenue.findFirst({ where: { id, ownerId } })
  if (!row) throw ApiError.notFound('Venue')
  return row
}

/** Their own venues, and those where they work. */
export const listOwn = async ({ id: ownerId, phone }: { id: string; phone: string }) => [
  ...(await db.fitnessVenue.findMany({ where: { ownerId }, orderBy: { createdAt: 'asc' } })).map((row) => ownedDto(row)),
  ...(await worksAt(phone)).filter(({ venue }) => venue.ownerId !== ownerId).map(({ venue, role }) => ownedDto(venue, role)),
]

/** A new venue is hidden until an admin approves it. */
export async function register(ownerId: string, { location, ...input }: VenueInput) {
  if ((await db.fitnessVenue.count({ where: { ownerId } })) >= MAX_VENUES) {
    throw ApiError.conflict(`One login can have at most ${MAX_VENUES} venues.`, 'TOO_MANY_VENUES')
  }
  return ownedDto(await db.fitnessVenue.create({ data: { ...input, ...location, ownerId } }))
}

export async function updateOwn(ownerId: string, id: string, { location, ...input }: VenueInput) {
  const { approvalStatus } = await ownVenue(ownerId, id)
  // A venue that was rejected goes back to the admin with what was changed.
  const again = approvalStatus === 'rejected' ? { approvalStatus: 'pending', rejectionReason: '', requestedAt: new Date() } : {}
  return ownedDto(await db.fitnessVenue.update({ where: { id }, data: { ...input, ...location, ...again } }))
}

export const plans = async (venueId: string) =>
  (await db.fitnessPlan.findMany({ where: { venueId }, include: { rules: true }, orderBy: [{ isActive: 'desc' }, { months: 'asc' }] })).map(planDto)

/** Members keep the plan as they bought it: a change is for new members only. */
export async function savePlan(venueId: string, ownerId: string, id: string | null, { rules, ...input }: PlanInput) {
  if (rules?.branches.length && (await db.fitnessVenue.count({ where: { id: { in: rules.branches }, ownerId } })) !== new Set(rules.branches).size) {
    throw ApiError.validation({ rules: 'Choose only your own venues.' })
  }
  if (id && !(await db.fitnessPlan.count({ where: { id, venueId } }))) throw ApiError.notFound('Plan')
  if (!id && (await db.fitnessPlan.count({ where: { venueId } })) >= MAX_PLANS) throw ApiError.conflict(`A venue can have at most ${MAX_PLANS} plans.`, 'TOO_MANY_PLANS')
  const include = { rules: true } as const
  return planDto(
    id
      ? await db.fitnessPlan.update({ where: { id }, data: { ...input, ...(rules ? { rules: { upsert: { create: { rules }, update: { rules } } } } : {}) }, include })
      : await db.fitnessPlan.create({ data: { ...input, venueId, ...(rules ? { rules: { create: { rules } } } : {}) }, include })
  )
}

/* ---------- Admin ---------- */

/** Every gym partner with its services and what became of the papers of its owner. */
export async function listAll(): Promise<AdminVenueDto[]> {
  const rows = await db.fitnessVenue.findMany({ include: { services: true }, orderBy: { createdAt: 'desc' }, take: 2000 })
  const signups = await db.partnerApplication.findMany({
    where: { service: 'fitness', status: { not: 'draft' }, accountId: { in: [...new Set(rows.map(({ ownerId }) => ownerId))] } },
    select: { id: true, status: true, accountId: true },
  })
  const signupOf = new Map(signups.map(({ accountId, id, status }) => [accountId, { id, status: status as NonNullable<AdminVenueDto['signup']>['status'] }]))
  return rows.map((row) => ({
    ...ownedDto(row),
    services: row.services.sort(inOrder).map(({ service, isOn, approvalStatus, rejectionReason, commissionBps }) => ({
      service: service as ServiceId, isOn, approvalStatus: approvalStatus as OwnedVenueDto['approvalStatus'], rejectionReason, commissionBps,
    })),
    signup: signupOf.get(row.ownerId) ?? null,
  }))
}

type Answer = { from: string[]; data: object; action: string; problem: string; details?: { reason?: string; isActive?: boolean } }

async function answer(id: string, staffId: string, { from, data, action, problem, details }: Answer) {
  const { count } = await db.fitnessVenue.updateMany({ where: { id, approvalStatus: { in: from } }, data })
  const row = await db.fitnessVenue.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Venue')
  if (!count) throw ApiError.conflict(problem, 'NOT_ALLOWED')
  await recordAudit(staffId, action, 'fitness_venue', id, details)
  return ownedDto(row)
}

/** The papers that came with the first gym are answered with it. The core refuses when one is missing or has expired. */
async function approvePapers(ownerId: string, staffId: string) {
  const signup = await db.partnerApplication.findFirst({ where: { accountId: ownerId, service: 'fitness' }, select: { id: true, status: true } })
  if (signup?.status === 'rejected') throw ApiError.conflict('The papers were sent back. The owner must send them again first.', 'PAPERS_SENT_BACK')
  if (signup?.status === 'pending') await decideApplication(signup.id, staffId, { decision: 'approve' })
}

/** One answer for everything: the papers of the owner, the gym and the services it chose. */
export async function approve(id: string, staffId: string) {
  const waiting = await db.fitnessVenue.findFirst({ where: { id, approvalStatus: { not: 'approved' } }, select: { ownerId: true } })
  if (waiting) await approvePapers(waiting.ownerId, staffId)
  const venue = await answer(id, staffId, {
    from: ['pending', 'rejected'], action: 'fitness.venue.approve', problem: 'This venue is already approved.',
    data: { approvalStatus: 'approved', rejectionReason: '', isActive: true },
  })
  // The admin saw what it wants to offer. Services it switches on later wait for an answer of their own.
  await approveWaiting(id)
  return venue
}

/** Only for one that waits. An approved venue is switched off instead, so its owner still reaches members and bookings. */
export const reject = (id: string, staffId: string, reason: string) =>
  answer(id, staffId, {
    from: ['pending'], action: 'fitness.venue.reject', problem: 'Only a venue that waits for approval can be rejected. Switch an approved one off.', details: { reason },
    data: { approvalStatus: 'rejected', rejectionReason: reason, isActive: false },
  })

export const setActive = (id: string, staffId: string, isActive: boolean) =>
  answer(id, staffId, {
    from: ['approved'], action: 'fitness.venue.active', problem: 'Approve this venue first.', data: { isActive }, details: { isActive },
  })

/** The new rate is for new sales. Each booking and membership keeps the rate it was sold with. */
export async function setCommission(id: string, staffId: string, commissionBps: number) {
  const before = await db.fitnessVenue.findUnique({ where: { id } })
  if (!before) throw ApiError.notFound('Venue')
  const row = await db.fitnessVenue.update({ where: { id }, data: { commissionBps } })
  await recordAudit(staffId, 'fitness.venue.commission', 'fitness_venue', id, { before: before.commissionBps, after: commissionBps })
  return ownedDto(row)
}
