import type { AdminBeautyReviewDto, AdminDeliveryDto, BeautyPaymentDto, BeautyReport, paymentViews, ReportRange } from '@contracts/beauty/admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { addDays, startOfDate } from '@/core/booking/hours'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { anySale, askAgain, dueOf, listDeliverySales, findSale } from './sales.service'

/** What the admin reads about Beauty: figures, payments, reviews and deliveries. Days are Indian days. */

type Figures = Pick<BeautyReport['totals'], 'visits' | 'orders' | 'salesPaise' | 'commissionPaise' | 'couponPaise'>
const paise = (value: Prisma.Sql) => Prisma.sql`COALESCE(SUM(${value}), 0)::float8`
const day = Prisma.sql`to_char(done.ended_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`

export async function report({ from, to }: ReportRange): Promise<BeautyReport> {
  const start = new Date(startOfDate(from))
  const end = new Date(startOfDate(addDays(to, 1)))
  const within = { gte: start, lt: end }
  /**
   * One row for each finished visit, product order and course. A visit that ended with a late fee brings commission
   * without a sale, and so do the visits of a package that ran out.
   */
  const done = Prisma.sql`
    SELECT a.salon_id, 'visit' AS kind, o.customer_id, o.status, COALESCE(a.completed_at, a.updated_at) AS ended_at,
      CASE WHEN o.status = 'completed' THEN o.total_paise + a.coupon_paise - a.travel_paise + a.plan_paise ELSE 0 END AS sales,
      a.commission_paise AS commission, CASE WHEN o.status = 'completed' THEN a.coupon_paise ELSE 0 END AS coupon
    FROM beauty_appointments a JOIN orders o ON o.id = a.order_id
    WHERE o.status = 'completed' OR a.commission_paise > 0
    UNION ALL
    SELECT s.salon_id, s.kind, o.customer_id, o.status, COALESCE(s.completed_at, s.updated_at),
      CASE WHEN o.status = 'completed' AND s.kind <> 'plan' THEN o.total_paise + s.coupon_paise - s.delivery_paise ELSE 0 END,
      s.commission_paise, CASE WHEN o.status = 'completed' THEN s.coupon_paise ELSE 0 END
    FROM beauty_sales s JOIN orders o ON o.id = s.order_id
    WHERE (o.status = 'completed' AND s.kind <> 'plan') OR s.commission_paise > 0`
  const rows = Prisma.sql`(SELECT * FROM (${done}) work WHERE work.ended_at >= ${start} AND work.ended_at < ${end}) done`
  const figures = Prisma.sql`
    (COUNT(*) FILTER (WHERE done.kind = 'visit' AND done.status = 'completed'))::int AS "visits",
    (COUNT(*) FILTER (WHERE done.kind IN ('product', 'course') AND done.status = 'completed'))::int AS "orders",
    ${paise(Prisma.sql`done.sales`)} AS "salesPaise", ${paise(Prisma.sql`done.commission`)} AS "commissionPaise", ${paise(Prisma.sql`done.coupon`)} AS "couponPaise"`
  const [[total], days, salons, services, sold, visitRefunds, saleRefunds, delivery, cancelled, noShows] = await Promise.all([
    db.$queryRaw<(Figures & { visitsPaise: number; productsPaise: number; coursesPaise: number; customers: number })[]>`
      SELECT ${figures},
        COALESCE(SUM(done.sales) FILTER (WHERE done.kind = 'visit'), 0)::float8 AS "visitsPaise",
        COALESCE(SUM(done.sales) FILTER (WHERE done.kind = 'product'), 0)::float8 AS "productsPaise",
        COALESCE(SUM(done.sales) FILTER (WHERE done.kind = 'course'), 0)::float8 AS "coursesPaise",
        COUNT(DISTINCT done.customer_id)::int AS "customers"
      FROM ${rows}`,
    db.$queryRaw<BeautyReport['days']>`SELECT ${day} AS "day", ${figures} FROM ${rows} GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<BeautyReport['salons']>`
      SELECT salon.id AS "id", salon.name AS "name", salon.city AS "city", ${figures}
      FROM ${rows} JOIN beauty_salons salon ON salon.id = done.salon_id GROUP BY salon.id ORDER BY "salesPaise" DESC LIMIT 200`,
    db.$queryRaw<BeautyReport['services']>`
      SELECT i.name AS "name", s.category AS "category", COUNT(*)::int AS "count", ${paise(Prisma.sql`i.price_paise`)} AS "salesPaise"
      FROM beauty_appointment_items i JOIN beauty_appointments a ON a.order_id = i.appointment_id
      JOIN orders o ON o.id = a.order_id JOIN beauty_services s ON s.id = i.service_id
      WHERE i.state = 'done' AND o.status = 'completed' AND a.completed_at >= ${start} AND a.completed_at < ${end}
      GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`,
    db.beautySale.aggregate({ where: { kind: 'plan', paidPaise: { gt: 0 }, createdAt: within }, _sum: { paidPaise: true } }),
    db.beautyAppointment.aggregate({ where: { refundPaise: { gt: 0 }, updatedAt: within }, _sum: { refundPaise: true } }),
    db.beautySale.aggregate({ where: { refundPaise: { gt: 0 }, updatedAt: within }, _sum: { refundPaise: true } }),
    db.beautySale.aggregate({
      where: { driverId: { not: null }, completedAt: within, order: { status: 'completed' } }, _sum: { deliveryPaise: true, riderPayPaise: true },
    }),
    db.beautyAppointment.count({ where: { startAt: within, order: { status: { in: ['cancelled', 'declined'] } } } }),
    db.beautyAppointment.count({ where: { startAt: within, order: { status: 'no_show' } } }),
  ])
  return {
    totals: {
      ...total!, packagesSoldPaise: sold._sum.paidPaise ?? 0, refundPaise: (visitRefunds._sum.refundPaise ?? 0) + (saleRefunds._sum.refundPaise ?? 0),
      deliveryPaise: delivery._sum.deliveryPaise ?? 0, riderPayPaise: delivery._sum.riderPayPaise ?? 0, cancelled, noShows,
    },
    days, salons, services,
  }
}

/* ---------- Payments ---------- */

const ROWS = 500

/** The newest visits and orders for which money moved. */
export async function payments(view: (typeof paymentViews)[number]): Promise<BeautyPaymentDto[]> {
  const online = { paidPaise: { gt: 0 } }
  const atSalon = { collectedPaise: { gt: 0 } }
  const where = { all: { OR: [online, atSalon] }, online, salon: atSalon, refunded: { refundPaise: { gt: 0 } } }[view]
  const find = { where, include: { order: true, salon: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: ROWS } as const
  const [visits, sales] = await Promise.all([db.beautyAppointment.findMany(find), db.beautySale.findMany(find)])
  const rows = [
    ...visits.map((row) => ({ ...row, kind: 'visit', walkIn: row.isWalkIn ? { name: row.walkInName, phone: row.walkInPhone } : null })),
    ...sales.map((row) => ({ ...row, walkIn: null })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, ROWS)
  const people = await db.account.findMany({ where: { id: { in: rows.map(({ order }) => order.customerId) } }, select: { id: true, name: true, phone: true } })
  const personOf = new Map(people.map((person) => [person.id, person]))
  return rows.map((row) => {
    const person = row.walkIn ?? personOf.get(row.order.customerId)
    return {
      id: row.orderId, number: row.number, kind: row.kind as BeautyPaymentDto['kind'], salon: row.salon.name, customer: person?.name ?? '', phone: person?.phone ?? '',
      status: row.order.status, totalPaise: Number(row.order.totalPaise), couponPaise: row.couponPaise, onlinePaise: row.paidPaise,
      collectedPaise: row.collectedPaise, collectedBy: row.collectedBy, refundPaise: row.refundPaise, commissionPaise: row.commissionPaise,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

/* ---------- Reviews ---------- */

export async function listReviews(): Promise<AdminBeautyReviewDto[]> {
  const rows = await db.beautyReview.findMany({
    include: { salon: { select: { name: true } }, appointment: { select: { number: true } } }, orderBy: { createdAt: 'desc' }, take: ROWS,
  })
  const people = await db.account.findMany({ where: { id: { in: rows.map(({ customerId }) => customerId) } }, select: { id: true, name: true } })
  const names = new Map(people.map(({ id, name }) => [id, name]))
  return rows.map(({ id, salon, appointment, customerId, rating, comment, createdAt }) => ({
    id, salon: salon.name, customer: names.get(customerId) ?? '', visitNumber: appointment.number, rating, comment, createdAt: createdAt.toISOString(),
  }))
}

/** Takes a review away, for example one with insults, and its stars from the salon. */
export async function removeReview(staffId: string, id: string) {
  const review = await db.$transaction(async (tx) => {
    const row = await tx.beautyReview.findUnique({ where: { id } })
    if (!row || !(await tx.beautyReview.deleteMany({ where: { id } })).count) throw ApiError.notFound('Review')
    await tx.beautySalon.update({ where: { id: row.salonId }, data: { ratingSum: { decrement: row.rating }, ratingCount: { decrement: 1 } } })
    return row
  })
  await recordAudit(staffId, 'beauty.review.delete', 'beauty_review', id, { salonId: review.salonId, rating: review.rating, comment: review.comment })
}

/* ---------- Deliveries ---------- */

/** Home deliveries of products, with what the captain gets and the cash at the door. */
export async function deliveries(): Promise<AdminDeliveryDto[]> {
  return (await listDeliverySales()).map(({ row, dto }) => ({ ...dto, riderPayPaise: row.riderPayPaise, cashPaise: row.collectedPaise || dueOf(row) }))
}
export async function askCaptains(staffId: string, orderId: string) {
  const { salonId } = await findSale(anySale, orderId)
  await askAgain(salonId, orderId)
  await recordAudit(staffId, 'beauty.delivery.ask', 'order', orderId)
}
