import type { AppointmentDto, HealthcareState, ListAppointments, Specialty } from '@contracts/healthcare'
import { db } from '@/config/database'
import { addDays, startOfDate } from '@/core/booking/hours'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { customerCanCancel } from './healthcare.flow'
import { dueOf, lateFee } from './rules'

export const parts = { order: true, place: true, doctor: true, review: { select: { id: true } } } as const satisfies Prisma.HealthAppointmentInclude
export type AppointmentRow = Prisma.HealthAppointmentGetPayload<{ include: typeof parts }>

/** Whose appointments somebody may see. Another person's is "not found". */
export type Scope = Prisma.HealthAppointmentWhereInput
export const ofCustomer = (customerId: string): Scope => ({ order: { customerId } })
export const ofPlace = (placeId: string): Scope => ({ placeId })
export const anyAppointment: Scope = {}

export function toDto(row: AppointmentRow): AppointmentDto {
  const status = row.order.status as HealthcareState
  const feePaise = Number(row.order.totalPaise)
  const { doctor, place } = row
  return {
    id: row.orderId,
    number: row.number,
    status,
    doctor: { id: doctor.id, name: doctor.name, photo: doctor.photo, qualification: doctor.qualification, specialties: doctor.specialties as Specialty[] },
    place: { id: place.id, name: place.name, phone: place.phone, addressLine: place.addressLine, location: { latitude: place.latitude, longitude: place.longitude } },
    patient: { name: row.patientName, age: row.patientAge, phone: row.patientPhone },
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    payBy: row.payBy as AppointmentDto['payBy'],
    feePaise,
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

/** What the clinics of this owner have to answer now, the oldest first. */
export async function incoming(ownerId: string) {
  const rows = await db.healthAppointment.findMany({
    where: { place: { ownerId }, order: { status: 'requested' } }, include: parts, orderBy: { createdAt: 'asc' }, take: 50,
  })
  return rows.map(toDto)
}
