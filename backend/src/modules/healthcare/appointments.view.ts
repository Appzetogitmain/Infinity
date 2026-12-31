import { addressSchema } from '@contracts/addresses'
import { bookedForKinds, genders, isOnline, type AppointmentDto, type AppointmentMode, type HealthcareState, type ListAppointments, type OfferKind, type Specialty } from '@contracts/healthcare'
import { db } from '@/config/database'
import { addDays, startOfDate } from '@/core/booking/hours'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { customerCanCancel } from './healthcare.flow'
import { callWindow, dueOf, lateFee } from './rules'

export const parts = { order: true, place: true, doctor: true, offer: true, review: { select: { id: true } }, intake: { select: { appointmentId: true } }, prescription: { select: { appointmentId: true } } } as const satisfies Prisma.HealthAppointmentInclude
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
    patient: {
      name: row.patientName, age: row.patientAge, phone: row.patientPhone,
      gender: genders.find((one) => one === row.patientGender) ?? null, bookedFor: bookedForKinds.find((one) => one === row.bookedFor) ?? null,
    },
    isFollowUp: row.isFollowUp,
    arrivalCode: '',
    hasArrivalCode: row.arrivalCode !== '',
    isArrivalChecked: row.isArrivalChecked,
    hasIntake: row.intake !== null,
    hasPrescription: row.prescription !== null,
    customer: null,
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

/** For the customer, who says the code at the desk. The clinic must not see it, or it would prove nothing. */
export const toCustomerDto = (row: AppointmentRow): AppointmentDto => ({ ...toDto(row), arrivalCode: row.order.status === 'confirmed' ? row.arrivalCode : '' })

/** For the clinic: with how reliable each customer was. Numbers only, never where else they went. */
async function toPartnerDtos(rows: AppointmentRow[]): Promise<AppointmentDto[]> {
  const ids = [...new Set(rows.map(({ order }) => order.customerId))]
  if (!ids.length) return []
  const counts = await db.$queryRaw<{ customerId: string; placeId: string; visits: number; missed: number }[]>`
    SELECT o.customer_id AS "customerId", a.place_id AS "placeId", (COUNT(*) FILTER (WHERE o.status = 'completed'))::int AS "visits",
      (COUNT(*) FILTER (WHERE o.status = 'no_show' AND a.start_at > now() - interval '1 year'))::int AS "missed"
    FROM health_appointments a JOIN orders o ON o.id = a.order_id
    WHERE o.customer_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) AND o.status IN ('completed', 'no_show')
    GROUP BY 1, 2`
  return rows.map((row) => {
    const own = counts.filter(({ customerId }) => customerId === row.order.customerId)
    const { status } = row.order
    return {
      ...toDto(row),
      customer: {
        visits: Math.max(0, (own.find(({ placeId }) => placeId === row.placeId)?.visits ?? 0) - (status === 'completed' ? 1 : 0)),
        missed: Math.max(0, own.reduce((sum, { missed }) => sum + missed, 0) - (status === 'no_show' ? 1 : 0)),
      },
    }
  })
}

export async function find(scope: Scope, orderId: string): Promise<AppointmentRow> {
  const row = await db.healthAppointment.findFirst({ where: { AND: [scope, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Appointment')
  return row
}
export const get = async (scope: Scope, orderId: string) => toDto(await find(scope, orderId))
export const getOwn = async (customerId: string, orderId: string) => toCustomerDto(await find(ofCustomer(customerId), orderId))
export const getForPlace = async (placeId: string, orderId: string) => (await toPartnerDtos([await find(ofPlace(placeId), orderId)]))[0]!

export const list = async (scope: Scope, query: ListAppointments) => (await rowsOf(scope, query)).map(toDto)
export const listOwn = async (customerId: string, query: ListAppointments) => (await rowsOf(ofCustomer(customerId), query)).map(toCustomerDto)
export const listForPlace = async (placeId: string, query: ListAppointments) => toPartnerDtos(await rowsOf(ofPlace(placeId), query))

const rowsOf = (scope: Scope, { status, date, before, limit }: ListAppointments) =>
  db.healthAppointment.findMany({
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
  return toPartnerDtos(rows)
}
