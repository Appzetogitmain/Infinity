import type { AdminServiceDto, ServiceId, SetupDto, SetupInput, VenueServiceDto } from '@contracts/fitness/services'
import { groupOf, serviceIds, serviceKinds, serviceNames, serviceOf, skillFor, type Role } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FitnessService, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Which of the 16 services a venue offers. A customer sees one only when it is on, approved and ready. */

const live = { isOn: true, approvalStatus: 'approved' } as const

/** A venue that sells this service now. */
export const sells = (service: ServiceId): Prisma.FitnessVenueWhereInput => ({ isActive: true, services: { some: { service, ...live } } })

/** Classes and hours whose service is on sale. Those of a batch are sold together, not one by one. */
export const onSale = {
  batch: { is: null },
  OR: serviceIds.map((service) => ({ category: { in: [...serviceKinds[service]] }, venue: sells(service) })),
} satisfies Prisma.FitnessSessionWhereInput

/** Refuses a new sale of a service that is off or not approved. What was sold before is never touched. */
export async function mustSell(venueId: string, service: ServiceId) {
  const found = await db.fitnessService.findFirst({ where: { venueId, service, ...live } })
  if (!found) throw ApiError.conflict(`${serviceNames[service]} cannot be booked here at the moment.`, 'SERVICE_OFF')
  return found
}
export async function mustSellKind(venueId: string, kind: string) {
  const service = serviceOf(kind)
  if (!service) throw ApiError.notFound('Service')
  return mustSell(venueId, service)
}
/** The owner can prepare a service before it is approved, but not one that was never chosen. */
export async function mustOffer(venueId: string, service: ServiceId | undefined) {
  if (!service || !(await db.fitnessService.count({ where: { venueId, service, isOn: true } }))) {
    throw ApiError.conflict(`Switch on ${service ? serviceNames[service] : 'this service'} under "Manage services" first.`, 'SERVICE_OFF')
  }
}

/** The rate of a sale: that of the service, or else that of the venue. */
export const rateOf = (service: Pick<FitnessService, 'commissionBps'>, venue: { commissionBps: number }) => service.commissionBps ?? venue.commissionBps

/** What customers would find missing. Empty when it is ready. */
async function missingOf(venueId: string) {
  const [plans, trainers, spaces, offers, sessions, venue] = await Promise.all([
    db.fitnessPlan.count({ where: { venueId, isActive: true } }),
    db.fitnessResource.findMany({ where: { venueId, kind: 'trainer', isActive: true, approvalStatus: 'approved' }, select: { skills: true } }),
    db.fitnessResource.count({ where: { venueId, kind: 'space', isActive: true } }),
    db.fitnessOffer.groupBy({ by: ['service'], where: { venueId, isActive: true } }),
    db.fitnessSession.groupBy({ by: ['category'], where: { venueId, status: 'scheduled', startsAt: { gt: new Date() } } }),
    db.fitnessVenue.findUniqueOrThrow({ where: { id: venueId }, select: { dayPassPaise: true } }),
  ])
  return (service: ServiceId) => {
    const group = groupOf(service)
    if (group === 'membership') return plans || venue.dayPassPaise ? '' : 'Add a membership plan or a day pass.'
    if (group === 'courts') return spaces ? '' : 'Add a court, ground or pool.'
    if (group === 'classes') return sessions.some(({ category }) => (serviceKinds[service] as readonly string[]).includes(category)) ? '' : 'Put a class or a batch on the timetable.'
    const skill = skillFor[service]
    if (!trainers.some(({ skills }) => !skill || skills.includes(skill))) return `Add a trainer${skill ? ` who teaches "${skill}"` : ''}. An admin checks the certificate.`
    return service === 'personal_training' || offers.some((one) => one.service === service) ? '' : 'Add an offer with its price.'
  }
}

const dto = (row: FitnessService, missing: string): VenueServiceDto => ({
  service: row.service as ServiceId, isOn: row.isOn, approvalStatus: row.approvalStatus as VenueServiceDto['approvalStatus'], rejectionReason: row.rejectionReason,
  commissionBps: row.commissionBps, missing,
})
export const inOrder = (a: { service: string }, b: { service: string }) => serviceIds.indexOf(a.service as ServiceId) - serviceIds.indexOf(b.service as ServiceId)

export async function setup(venueId: string, role: Role): Promise<SetupDto> {
  const [rows, saved, missing] = await Promise.all([
    db.fitnessService.findMany({ where: { venueId } }), db.fitnessSetup.findUnique({ where: { venueId } }), missingOf(venueId),
  ])
  return {
    services: rows.sort(inOrder).map((row) => dto(row, missing(row.service as ServiceId))), role,
    workplace: (saved?.workplace ?? 'venue') as SetupDto['workplace'], travelKm: saved?.travelKm ?? 0, travelFeePaise: saved?.travelFeePaise ?? 0,
    cards: (saved?.cards ?? []) as SetupDto['cards'],
  }
}

/**
 * What the owner chose. A new service waits for an admin, and so does one that was rejected and is sent again. One that is
 * taken off the list is only switched off: its bookings, memberships and money stay, and it comes back as it was.
 */
export async function saveSetup(venueId: string, actorId: string, { services, ...rest }: SetupInput): Promise<SetupDto> {
  await db.$transaction(async (tx) => {
    // One change at a time, so two phones cannot mix their choices.
    await tx.$queryRaw`SELECT id FROM fitness_venues WHERE id = ${venueId}::uuid FOR UPDATE`
    await tx.fitnessService.createMany({ data: services.map((service) => ({ venueId, service })), skipDuplicates: true })
    await tx.fitnessService.updateMany({ where: { venueId, service: { in: services }, approvalStatus: 'rejected' }, data: { approvalStatus: 'pending', rejectionReason: '' } })
    await tx.fitnessService.updateMany({ where: { venueId, service: { in: services }, isOn: false }, data: { isOn: true } })
    await tx.fitnessService.updateMany({ where: { venueId, service: { notIn: services }, isOn: true }, data: { isOn: false } })
    await tx.fitnessSetup.upsert({ where: { venueId }, create: { venueId, ...rest }, update: rest })
  })
  await recordAudit(actorId, 'fitness.services.save', 'fitness_venue', venueId, { services })
  return setup(venueId, 'owner')
}

/**
 * The switch of one service. An approved one is on or off at once. A new one, or one that was rejected, waits for an admin.
 * Off never deletes anything.
 */
export async function flip(venueId: string, actorId: string, service: ServiceId, isOn: boolean): Promise<SetupDto> {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM fitness_venues WHERE id = ${venueId}::uuid FOR UPDATE`
    const where = { venueId_service: { venueId, service } }
    const found = await tx.fitnessService.findUnique({ where })
    if (!isOn) {
      if (!found) throw ApiError.notFound('Service')
      const others = await tx.fitnessService.count({ where: { venueId, service: { not: service }, isOn: true, approvalStatus: { not: 'rejected' } } })
      if (!others && found.approvalStatus !== 'rejected') throw ApiError.conflict('Keep at least one service on.', 'LAST_SERVICE')
      await tx.fitnessService.update({ where, data: { isOn } })
      return
    }
    const saved = await tx.fitnessSetup.findUnique({ where: { venueId } })
    if (service === 'home_training' && (!saved || saved.workplace === 'venue' || !saved.travelKm)) {
      throw ApiError.conflict('First say under "Where do you work?" that you go to customers, and how far.', 'WORKPLACE_NEEDED')
    }
    await tx.fitnessService.upsert({
      where, create: { venueId, service },
      update: { isOn, ...(found?.approvalStatus === 'rejected' ? { approvalStatus: 'pending', rejectionReason: '' } : {}) },
    })
  })
  await recordAudit(actorId, isOn ? 'fitness.service.on' : 'fitness.service.off', 'fitness_service', venueId, { service })
  return setup(venueId, 'owner')
}

/** A venue that is approved brings the services it asked for with it. One that is switched off again was not asked for. */
export const approveWaiting = (venueId: string) =>
  db.fitnessService.updateMany({ where: { venueId, isOn: true, approvalStatus: 'pending' }, data: { approvalStatus: 'approved' } })

/* ---------- Admin ---------- */

const withVenue = { venue: { select: { id: true, name: true, ownerName: true, phone: true, city: true } } } satisfies Prisma.FitnessServiceInclude
type Row = Prisma.FitnessServiceGetPayload<{ include: typeof withVenue }>
const adminDto = (row: Row): AdminServiceDto => ({ ...dto(row, ''), venue: row.venue })

async function update(venueId: string, service: ServiceId, staffId: string, action: string, data: Prisma.FitnessServiceUpdateManyMutationInput, details: Prisma.InputJsonObject) {
  const { count } = await db.fitnessService.updateMany({ where: { venueId, service }, data })
  if (!count) throw ApiError.notFound('Service')
  await recordAudit(staffId, action, 'fitness_service', venueId, { service, ...details })
  return adminDto(await db.fitnessService.findUniqueOrThrow({ where: { venueId_service: { venueId, service } }, include: withVenue }))
}
export const answer = (venueId: string, service: ServiceId, staffId: string, { isApproved, reason }: { isApproved: boolean; reason: string }) =>
  update(venueId, service, staffId, isApproved ? 'fitness.service.approve' : 'fitness.service.reject', {
    approvalStatus: isApproved ? 'approved' : 'rejected', rejectionReason: isApproved ? '' : reason,
  }, { reason })
/** All that the admin saw waiting at an approved venue, in one go. */
export async function approveSeen(venueId: string, staffId: string, seen: ServiceId[]) {
  const venue = await db.fitnessVenue.findUnique({ where: { id: venueId }, select: { approvalStatus: true } })
  if (!venue) throw ApiError.notFound('Venue')
  if (venue.approvalStatus !== 'approved') throw ApiError.conflict('Approve the gym partner. Its services are approved with it.', 'VENUE_WAITS')
  const { count } = await db.fitnessService.updateMany({
    where: { venueId, service: { in: seen }, isOn: true, approvalStatus: 'pending' }, data: { approvalStatus: 'approved', rejectionReason: '' },
  })
  if (!count) throw ApiError.conflict('None of these services is waiting any more.', 'NOT_WAITING')
  await recordAudit(staffId, 'fitness.service.approve_all', 'fitness_service', venueId, { services: seen })
  return { approved: count }
}
export const setCommission = (venueId: string, service: ServiceId, staffId: string, commissionBps: number | null) =>
  update(venueId, service, staffId, 'fitness.service.commission', { commissionBps }, { commissionBps })
