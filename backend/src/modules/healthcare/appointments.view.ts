import { addressSchema } from '@contracts/addresses'
import { isOnline, type AppointmentDto, type AppointmentMode, type HealthcareState, type ListAppointments, type OfferKind, type Specialty } from '@contracts/healthcare'
import { db } from '@/config/database'
import { addDays, startOfDate } from '@/core/booking/hours'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { customerCanCancel } from './healthcare.flow'
import { callWindow, dueOf, lateFee } from './rules'

export const parts = { order: true, place: true, doctor: true, offer: true, review: { select: { id: true } } } as const satisfies Prisma.HealthAppointmentInclude
export type AppointmentRow = Prisma.HealthAppointmentGetPayload<{ include: typeof parts }>

/** Whose appointments somebody may see. Another person's is "not found". */
export type Scope = Prisma.HealthAppointmentWhereInput
export const ofCustomer = (customerId: string): Scope => ({ order: { customerId } })
export const ofPlace = (placeId: string): Scope => ({ placeId })
export const anyAppointment: Scope = {}

/** The call of an online consultation, while it is still to come or going on. */
function callOf(row: AppointmentRow): AppointmentDto['call'] {
  if (!isOnline(row.mode as AppointmentMode) || !['confirmed', 'arrived'].includes(row.order.status)) return null
  const { from, until } = callWindow(row)
  return { from: from.toISOString(), until: until.toISOString(), isClinicIn: row.clinicJoinedAt !== null }
}

export function toDto(row: AppointmentRow): AppointmentDto {
  const status = row.order.status as HealthcareState
  const feePaise = Number(row.order.totalPaise)
  const { doctor, offer, place } = row
  return {
    id: row.orderId,
    number: row.number,
    status,
    mode: row.mode as AppointmentMode,
    title: doctor?.name ?? offer?.name ?? '',
    doctor: doctor && { id: doctor.id, name: doctor.name, photo: doctor.photo, qualification: doctor.qualification, specialties: doctor.specialties as Specialty[] },
    offer: offer && { id: offer.id, kind: offer.kind as OfferKind, name: offer.name, tests: offer.tests, preparation: offer.preparation },
    address: row.address === null ? null : addressSchema.parse(row.address),
    call: callOf(row),
    place: { id: place.id, name: place.name, phone: place.phone, addressLine: place.addressLine, location: { latitude: place.latitude, longitude: place.longitude } },
    patient: { name: row.patientName, age: row.patientAge, phone: row.patientPhone },
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    payBy: row.payBy as AppointmentDto['payBy'],
    feePaise,
    couponCode: row.couponCode,
    couponPaise: row.couponPaise,
    paidPaise: row.paidPaise + row.collectedPaise,
    duePaise: dueOf(status, feePaise, row.paidPaise, row.collectedPaise),
    refundPaise: row.refundPaise,
    cancelFeePaise: customerCanCancel(status) ? lateFee(row, status) : null,
    freeCancelHours: row.freeCancelHours,
    answerBy: row.answerBy?.toISOString() ?? null,
    reason: row.reason,
    isReviewed: row.review !== null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function find(scope: Scope, orderId: string): Promise<AppointmentRow> {
  const row = await db.healthAppointment.findFirst({ where: { AND: [scope, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Appointment')
  return row
}
export const get = async (scope: Scope, orderId: string) => toDto(await find(scope, orderId))

export async function list(scope: Scope, { status, date, before, limit }: ListAppointments) {
  const rows = await db.healthAppointment.findMany({
    where: {
      AND: [
        scope,
        status ? { order: { status } } : {},
        date ? { startAt: { gte: new Date(startOfDate(date)), lt: new Date(startOfDate(addDays(date, 1))) } } : {},
        before ? { startAt: { lt: new Date(before) } } : {},
      ],
    },
    include: parts,
    // A day is read from the morning on, a history from the latest.
    orderBy: { startAt: date ? 'asc' : 'desc' },
    take: limit,
  })
  return rows.map(toDto)
}

/**
 * What the owner has to look at now, in all their clinics, the oldest first: requests to answer and, with `since`,
 * later bookings that a clinic confirmed by itself.
 */
export async function incoming(ownerId: string, since?: Date) {
  const rows = await db.healthAppointment.findMany({
    where: {
      place: { ownerId },
      OR: [
        { order: { status: 'requested' } },
        ...(since ? [{ order: { status: 'confirmed' }, place: { autoConfirm: true }, createdAt: { gt: since }, startAt: { gt: new Date() } }] : []),
      ],
    },
    include: parts, orderBy: { createdAt: 'asc' }, take: 50,
  })
  return rows.map(toDto)
}
