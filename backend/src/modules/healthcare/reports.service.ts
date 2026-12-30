import type { HealthcareState } from '@contracts/healthcare'
import type { AdminHealthReviewDto, HealthPaymentDto, HealthReport, paymentViews, ReportRange } from '@contracts/healthcare/admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { addDays, startOfDate } from '@/core/booking/hours'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** What the admin reads about Healthcare. Who went to which clinic is medical data, so every look at names is in the audit log. */

type Figures = Pick<HealthReport['totals'], 'appointments' | 'feesPaise' | 'commissionPaise' | 'couponPaise'>
const paise = (value: Prisma.Sql) => Prisma.sql`COALESCE(SUM(${value}), 0)::float8`

/** Figures only. Days are Indian days. */
export async function report({ from, to }: ReportRange): Promise<HealthReport> {
  const start = new Date(startOfDate(from))
  const end = new Date(startOfDate(addDays(to, 1)))
  const within = { gte: start, lt: end }
  // One that ended with a late fee brings commission without a fee.
  const rows = Prisma.sql`(
    SELECT * FROM (
      SELECT a.place_id, a.mode, COALESCE(a.doctor_id, a.offer_id) AS provider_id, o.customer_id, o.status,
        COALESCE(a.completed_at, a.updated_at) AS ended_at, a.commission_paise AS commission,
        CASE WHEN o.status = 'completed' THEN o.total_paise + a.coupon_paise ELSE 0 END AS fees,
        CASE WHEN o.status = 'completed' THEN a.coupon_paise ELSE 0 END AS coupon
      FROM health_appointments a JOIN orders o ON o.id = a.order_id
      WHERE o.status = 'completed' OR a.commission_paise > 0
    ) work WHERE work.ended_at >= ${start} AND work.ended_at < ${end}) done`
  const figures = Prisma.sql`
    (COUNT(*) FILTER (WHERE done.status = 'completed'))::int AS "appointments", ${paise(Prisma.sql`done.fees`)} AS "feesPaise",
    ${paise(Prisma.sql`done.commission`)} AS "commissionPaise", ${paise(Prisma.sql`done.coupon`)} AS "couponPaise"`
  const [[total], days, modes, places, providers, refunds, cancelled, noShows] = await Promise.all([
    db.$queryRaw<(Figures & { customers: number })[]>`SELECT ${figures}, COUNT(DISTINCT done.customer_id)::int AS "customers" FROM ${rows}`,
    db.$queryRaw<HealthReport['days']>`
      SELECT to_char(done.ended_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS "day", ${figures} FROM ${rows} GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<HealthReport['modes']>`SELECT done.mode AS "mode", ${figures} FROM ${rows} GROUP BY 1 ORDER BY 2 DESC`,
    db.$queryRaw<HealthReport['places']>`
      SELECT p.id AS "id", p.name AS "name", p.city AS "city", ${figures}
      FROM ${rows} JOIN health_places p ON p.id = done.place_id GROUP BY p.id ORDER BY "feesPaise" DESC LIMIT 200`,
    db.$queryRaw<HealthReport['providers']>`
      SELECT done.provider_id AS "id", COALESCE(MAX(d.name), MAX(f.name), '') AS "name", MAX(p.name) AS "place", ${figures}
      FROM ${rows} JOIN health_places p ON p.id = done.place_id
      LEFT JOIN health_doctors d ON d.id = done.provider_id LEFT JOIN health_offers f ON f.id = done.provider_id
      GROUP BY 1 ORDER BY "feesPaise" DESC LIMIT 200`,
    db.healthAppointment.aggregate({ where: { refundPaise: { gt: 0 }, updatedAt: within }, _sum: { refundPaise: true } }),
    db.healthAppointment.count({ where: { startAt: within, order: { status: { in: ['cancelled', 'declined'] } } } }),
    db.healthAppointment.count({ where: { startAt: within, order: { status: 'no_show' } } }),
  ])
  return { totals: { ...total!, refundPaise: refunds._sum.refundPaise ?? 0, cancelled, noShows }, days, modes, places, providers }
}

const ROWS = 500
const namesOf = async (ids: string[]) =>
  new Map((await db.account.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true } })).map((one) => [one.id, one]))

/** The newest appointments for which money moved. */
export async function payments(staffId: string, view: (typeof paymentViews)[number]): Promise<HealthPaymentDto[]> {
  const online = { paidPaise: { gt: 0 } }
  const atClinic = { collectedPaise: { gt: 0 } }
  const where = { all: { OR: [online, atClinic] }, online, clinic: atClinic, refunded: { refundPaise: { gt: 0 } } }[view]
  await recordAudit(staffId, 'healthcare.payments.read', 'order', undefined, { view })
  const rows = await db.healthAppointment.findMany({ where, include: { order: true, place: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: ROWS })
  const people = await namesOf(rows.map(({ order }) => order.customerId))
  return rows.map((row) => {
    const person = people.get(row.order.customerId)
    return {
      id: row.orderId, number: row.number, place: row.place.name, customer: person?.name ?? '', phone: person?.phone ?? '',
      status: row.order.status as HealthcareState, totalPaise: Number(row.order.totalPaise), couponPaise: row.couponPaise, onlinePaise: row.paidPaise,
      collectedPaise: row.collectedPaise, collectedBy: row.collectedBy, refundPaise: row.refundPaise, commissionPaise: row.commissionPaise,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

export async function listReviews(staffId: string): Promise<AdminHealthReviewDto[]> {
  await recordAudit(staffId, 'healthcare.reviews.read', 'health_review')
  const rows = await db.healthReview.findMany({
    include: { doctor: { select: { name: true } }, offer: { select: { name: true } }, appointment: { select: { place: { select: { name: true } } } } },
    orderBy: { createdAt: 'desc' }, take: ROWS,
  })
  const people = await namesOf(rows.map(({ customerId }) => customerId))
  return rows.map(({ id, appointment, doctor, offer, customerId, rating, comment, createdAt }) => ({
    id, place: appointment.place.name, title: doctor?.name ?? offer?.name ?? '', customer: people.get(customerId)?.name ?? '', rating, comment,
    createdAt: createdAt.toISOString(),
  }))
}

/** Takes a review away, for example one with insults or details of an illness, and its stars. The words are not kept in the audit log. */
export async function removeReview(staffId: string, id: string) {
  const { rating } = await db.$transaction(async (tx) => {
    const row = await tx.healthReview.findUnique({ where: { id } })
    if (!row || !(await tx.healthReview.deleteMany({ where: { id } })).count) throw ApiError.notFound('Review')
    const data = { ratingSum: { decrement: row.rating }, ratingCount: { decrement: 1 } }
    if (row.doctorId) await tx.healthDoctor.update({ where: { id: row.doctorId }, data })
    if (row.offerId) await tx.healthOffer.update({ where: { id: row.offerId }, data })
    return row
  })
  await recordAudit(staffId, 'healthcare.review.delete', 'health_review', id, { rating })
}
