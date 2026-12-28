import type { IncidentInput } from '@contracts/pet-care'
import type { IncidentDto, UpdateIncident } from '@contracts/pet-care/admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { PetIncident } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { aboutOrder } from './features'
import { markIncident } from './walks.service'

/** A call for help from a customer or partner, about their own order. Our team sees it at once. */

const PAUSE_REASON = 'Our team is looking at a report.'
/** A confirmed booking counts as met: the partner may write the arrival down later. */
const neverMet = ({ order, checkedInAt }: { order: { status: string }; checkedInAt: Date | null }) =>
  !checkedInAt && ['requested', 'declined', 'cancelled'].includes(order.status)

type Reporter = { accountId: string; providerId?: string }

export async function report({ accountId, providerId }: Reporter, { orderId, kind, note, location }: IncidentInput) {
  const whose = providerId ? { providerId } : { order: { customerId: accountId } }
  const [booking, walk, stay] = await Promise.all([
    db.petBooking.findFirst({ where: { orderId, ...whose }, include: { order: true } }), db.petWalk.findFirst({ where: { orderId, ...whose } }),
    db.petStay.findFirst({ where: { orderId, ...whose } }),
  ])
  const other = booking ?? walk ?? stay ? undefined : await aboutOrder(orderId)
  const isOwn = other && (providerId ? other.providerId === providerId : other.customerId === accountId)
  const about = booking ?? walk ?? stay ?? (isOwn ? other : undefined)
  if (!about) throw ApiError.notFound('Booking')
  // First the report: it must be there also when the walk ends at this moment.
  // The owner reports who was with the pet, which can be a sitter who was replaced.
  const metId = other?.metProviderId ?? null
  const reportedId = providerId ?? metId ?? about.providerId
  // Nobody can hide a partner they only asked, or never met.
  const hasMet = booking ? !neverMet(booking) : walk ? walk.receivedAt !== null : stay ? stay.checkedInAt !== null : metId !== null
  const isPaused = kind === 'cruelty' && !providerId && reportedId !== null && hasMet
  const { id, hasPaused } = await db.$transaction(async (tx) => {
    const incident = await tx.petIncident.create({
      data: { orderId, providerId: reportedId, accountId, kind, note, ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}) },
    })
    // Hidden at once, until an admin has looked at it. A pause that is there already keeps its reason.
    const { count } = isPaused
      ? await tx.petProvider.updateMany({ where: { id: reportedId!, pausedAt: null, works: { has: 'training' } }, data: { pausedAt: new Date(), pauseReason: PAUSE_REASON } })
      : { count: 0 }
    return { id: incident.id, hasPaused: count > 0 }
  })
  if (hasPaused) await recordAudit(accountId, 'pet-care.provider.pause', 'pet_provider', reportedId!, { reason: PAUSE_REASON, incidentId: id })
  if (walk && providerId) {
    await markIncident(accountId, orderId).catch((error: unknown) => {
      if (!(error instanceof ApiError)) throw error
    })
  }
  return { id }
}

async function toDtos(rows: PetIncident[]): Promise<IncidentDto[]> {
  const [people, walks, stays, others] = await Promise.all([
    db.account.findMany({ where: { id: { in: rows.map(({ accountId }) => accountId) } } }),
    db.petWalk.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } }, select: { orderId: true } }),
    db.petStay.findMany({ where: { orderId: { in: rows.map(({ orderId }) => orderId) } }, select: { orderId: true } }),
    Promise.all(rows.map(({ orderId }) => aboutOrder(orderId))),
  ])
  return rows.map((row, index) => {
    const person = people.find(({ id }) => id === row.accountId)
    return {
      id: row.id,
      orderId: row.orderId,
      subject: walks.some(({ orderId }) => orderId === row.orderId) ? 'walk' : stays.some(({ orderId }) => orderId === row.orderId) ? 'stay' : (others[index]?.subject ?? 'booking'),
      kind: row.kind as IncidentDto['kind'],
      status: row.status as IncidentDto['status'],
      note: row.note,
      location: row.latitude !== null && row.longitude !== null ? { latitude: row.latitude, longitude: row.longitude } : null,
      reportedBy: { role: person?.role === 'partner' ? 'partner' : 'customer', name: person?.name ?? '', phone: person?.phone ?? '' },
      resolution: row.resolution,
      createdAt: row.createdAt.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
    }
  })
}

export const listAll = async (status?: string) =>
  toDtos(await db.petIncident.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 500 }))

export async function update(staffId: string, id: string, { status, resolution }: UpdateIncident) {
  const { count } = await db.petIncident.updateMany({
    where: { id, status: { in: ['open', 'working'] } }, data: { status, resolution, handledBy: staffId, closedAt: status === 'closed' ? new Date() : null },
  })
  if (!count) {
    if (await db.petIncident.findUnique({ where: { id } })) throw ApiError.conflict('This is already closed.', 'CLOSED')
    throw ApiError.notFound('Incident')
  }
  await recordAudit(staffId, 'pet-care.incident.update', 'pet_incident', id, { status })
  return (await toDtos([await db.petIncident.findUniqueOrThrow({ where: { id } })]))[0]!
}
