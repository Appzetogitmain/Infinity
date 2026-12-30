import type { AppointmentDto, BeautyState, ListVisits } from '@contracts/beauty'
import { db } from '@/config/database'
import { wholeDay } from './planner.service'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { customerCanCancel } from './beauty.flow'
import { allergyMatches, lateFee } from './rules'

export const visitParts = {
  order: true,
  salon: true,
  review: { select: { id: true } },
  items: { orderBy: { sortOrder: 'asc' }, include: { staff: true, chair: true, service: true } },
} as const satisfies Prisma.BeautyAppointmentInclude
export type VisitRow = Prisma.BeautyAppointmentGetPayload<{ include: typeof visitParts }>

/** Whose visits somebody may see. Another person's visit is "not found". */
export type Scope = { viewer: 'customer' | 'salon' | 'admin'; where: Prisma.BeautyAppointmentWhereInput }
export const customerScope = (customerId: string): Scope => ({
  viewer: 'customer',
  where: { isWalkIn: false, order: { customerId } },
})
export const ownerScope = (salonId: string): Scope => ({ viewer: 'salon', where: { salonId } })
export const adminScope: Scope = { viewer: 'admin', where: {} }

/** A service that belongs to the bill. */
export const isLive = ({ state }: { state: string }) => state !== 'proposed' && state !== 'refused'

/** What must be paid before the visit is booked: everything, or only the advance. */
export const payFirst = (visit: { payBy: string; advancePaise: number }, totalPaise: number) =>
  visit.payBy === 'online' ? totalPaise : visit.advancePaise

/** What is still to be paid now. */
export function dueOf(visit: { paidPaise: number; collectedPaise: number; payBy: string; advancePaise: number }, totalPaise: number, status: string) {
  if (status === 'awaiting_payment') return Math.max(0, payFirst(visit, totalPaise) - visit.paidPaise)
  const isOpen = ['requested', 'confirmed', 'rescheduled', 'on_the_way', 'checked_in', 'in_service'].includes(status)
  return isOpen ? Math.max(0, totalPaise - visit.paidPaise - visit.collectedPaise) : 0
}

/** Nothing is kept while the salon has not confirmed, or when it was the salon that wants another time. */
export function feeNow(visit: VisitRow, status: BeautyState, now = new Date()) {
  if (status !== 'confirmed') return 0
  return lateFee({ ...visit, totalPaise: Number(visit.order.totalPaise) }, now)
}

function toDto(row: VisitRow, person: { name: string; phone: string } | undefined, { viewer }: Scope): AppointmentDto {
  const status = row.order.status as BeautyState
  const totalPaise = Number(row.order.totalPaise)
  const health = row.health as AppointmentDto['health']
  const isStaff = viewer !== 'customer'
  return {
    id: row.orderId,
    number: row.number,
    status,
    salon: {
      id: row.salon.id, name: row.salon.name, addressLine: row.salon.addressLine, phone: row.salon.phone,
      location: { latitude: row.salon.latitude, longitude: row.salon.longitude },
    },
    customer: row.isWalkIn ? { name: row.walkInName, phone: row.walkInPhone } : { name: person?.name ?? '', phone: person?.phone ?? '' },
    isWalkIn: row.isWalkIn,
    isRepair: row.repairOfItemId !== null,
    place: row.place as AppointmentDto['place'],
    address: row.address as AppointmentDto['address'],
    travelPaise: row.travelPaise,
    advancePaise: row.advancePaise,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    items: row.items.map((item) => ({
      id: item.id,
      serviceId: item.serviceId,
      category: item.service.category as AppointmentDto['items'][number]['category'],
      name: item.name,
      option: item.option,
      addons: item.addons,
      staff: { id: item.staff.id, name: item.staff.name },
      chair: item.chair?.name ?? '',
      startAt: item.startAt.toISOString(),
      endAt: item.endAt.toISOString(),
      pricePaise: item.pricePaise,
      isFromPlan: item.sessionId !== null,
      state: item.state as AppointmentDto['items'][number]['state'],
      replacesId: item.replacesId,
      needsPatchTest: item.needsPatchTest,
      patchTest: item.patchResult
        ? { result: item.patchResult as 'passed', note: isStaff ? item.patchNote : '' }
        : null,
      safetyCheck: item.safetyCheck as AppointmentDto['items'][number]['safetyCheck'],
      allergyWarnings: isStaff ? allergyMatches(health.allergies ?? '', item.service.products) : [],
      products: item.usedProducts as { name: string; batch: string }[],
      aftercare: item.aftercare,
      repairUntil: item.repairUntil?.toISOString() ?? null,
    })),
    totalPaise,
    couponCode: row.couponCode,
    couponPaise: row.couponPaise,
    paidPaise: row.paidPaise + row.collectedPaise,
    duePaise: dueOf(row, totalPaise, status),
    payBy: row.payBy as AppointmentDto['payBy'],
    refundPaise: row.refundPaise,
    cancelFeePaise: customerCanCancel(status) ? feeNow(row, status) : null,
    answerBy: row.answerBy?.toISOString() ?? null,
    health: {
      allergies: health.allergies ?? '', recentTreatments: health.recentTreatments ?? '',
      skinType: health.skinType ?? '', pastColour: health.pastColour ?? '',
    },
    note: row.note,
    isForChild: row.isForChild,
    movedBy: status === 'rescheduled' ? (row.movedBy as AppointmentDto['movedBy']) : '',
    mayKeepNotes: row.mayKeepNotes,
    reason: row.reason,
    suggestedNextDate: row.suggestedNextDate?.toISOString().slice(0, 10) ?? null,
    isReviewed: row.review !== null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function toDtos(rows: VisitRow[], scope: Scope) {
  const ids = rows.filter((row) => !row.isWalkIn).map((row) => row.order.customerId)
  const people = await db.account.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true } })
  const byId = new Map(people.map((person) => [person.id, person]))
  return rows.map((row) => toDto(row, byId.get(row.order.customerId), scope))
}

/**
 * What the owner has to look at now, in all their salons, the oldest first: bookings and new times to answer, and
 * those made after `since` that a salon confirmed by itself.
 */
export async function incomingVisits(ownerId: string, since: Date) {
  const scope: Scope = { viewer: 'salon', where: { isWalkIn: false, salon: { ownerId } } }
  const rows = await db.beautyAppointment.findMany({
    where: {
      AND: [scope.where],
      OR: [
        { order: { status: 'requested' } },
        { order: { status: 'rescheduled' }, movedBy: 'customer' },
        { order: { status: 'confirmed' }, salon: { autoConfirm: true }, createdAt: { gt: since }, startAt: { gt: new Date() } },
      ],
    },
    include: visitParts,
    orderBy: { createdAt: 'asc' },
    take: 50,
  })
  return toDtos(rows, scope)
}

export async function findVisit(scope: Scope, orderId: string): Promise<VisitRow> {
  const row = await db.beautyAppointment.findFirst({ where: { AND: [scope.where, { orderId }] }, include: visitParts })
  if (!row) throw ApiError.notFound('Visit')
  return row
}
export const getVisit = async (scope: Scope, orderId: string) => (await toDtos([await findVisit(scope, orderId)], scope))[0]!

export async function listVisits(scope: Scope, { status, date, salonId, before, limit }: ListVisits) {
  const day = date ? wholeDay(date) : null
  const rows = await db.beautyAppointment.findMany({
    where: {
      AND: [
        scope.where,
        status ? { order: { status } } : {},
        salonId ? { salonId } : {},
        day ? { startAt: { gte: new Date(day.start), lt: new Date(day.end) } } : {},
        before ? { startAt: { lt: new Date(before) } } : {},
      ],
    },
    include: visitParts,
    // A day is read from the morning on, a history from the latest.
    orderBy: { startAt: date ? 'asc' : 'desc' },
    take: limit,
  })
  return toDtos(rows, scope)
}
