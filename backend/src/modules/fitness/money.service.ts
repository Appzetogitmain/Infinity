import type { AdminSummary, RecordPayout, VenueMoney } from '@contracts/fitness/admin'
import type { Earnings, PlanEarnings, VenueSummary } from '@contracts/fitness/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { DAY, addDays, dayIn, membershipEarned, packageEarned, share, startOfDay, toDate } from './rules'
import { onTimetable, waitingInLine } from './sessions.service'
import { termOf } from './terms'

/** What venues earned and were paid, and the figures of the two dashboards. */

type Sums = { classes: number; dayPasses: number; memberships: number; packages: number; commission: number; later: number; paid: number; plans: Map<string, PlanEarnings> }

/** Counted from the sales themselves every time, so it can never drift away from them. */
async function sumsOf(venueIds: string[], client: Prisma.TransactionClient = db) {
  const sums = new Map(venueIds.map((id) => [id, { classes: 0, dayPasses: 0, memberships: 0, packages: 0, commission: 0, later: 0, paid: 0, plans: new Map() } satisfies Sums as Sums]))
  if (!venueIds.length) return sums
  const [bookings, memberships, payouts, packages, coupons] = await Promise.all([
    // A place is earned when it is over, also when nobody came or it was cancelled too late.
    client.$queryRaw<{ venueId: string; kind: string; paise: number; commission: number }[]>`
      SELECT b.venue_id AS "venueId", b.kind, SUM(o.total_paise - b.refund_paise)::float8 AS paise,
             SUM(ROUND((o.total_paise - b.refund_paise) * b.commission_bps / 10000.0))::float8 AS commission
      FROM fitness_bookings b JOIN orders o ON o.id = b.order_id
      WHERE b.payment_status = 'paid' AND o.status IN ('checked_in', 'completed', 'no_show', 'cancelled') AND b.venue_id = ANY(${venueIds}::uuid[])
      GROUP BY b.venue_id, b.kind`,
    client.fitnessMembership.findMany({
      where: { venueId: { in: venueIds }, paymentStatus: 'paid' }, include: { order: { select: { status: true, totalPaise: true } } },
    }),
    client.fitnessPayout.groupBy({ by: ['venueId'], where: { venueId: { in: venueIds } }, _sum: { amountPaise: true } }),
    client.fitnessPackage.findMany({
      where: { venueId: { in: venueIds }, paymentStatus: 'paid' },
      include: { order: { select: { status: true, totalPaise: true } }, extras: { where: { booking: { order: { status: { in: ['checked_in', 'completed', 'no_show'] } } } }, select: { bookingId: true } }, batch: { select: { sessions: { where: { session: { status: 'scheduled', endsAt: { lt: new Date() } } }, select: { sessionId: true } } } } },
    }),
    // What Infinity pays for its own coupons, for sales that were kept.
    client.fitnessCouponUse.findMany({ where: { venueId: { in: venueIds }, isOurs: true }, select: { orderId: true, venueId: true, discountPaise: true } }),
  ])
  const ours = new Map(coupons.map((one) => [one.orderId, one.discountPaise]))
  for (const { venueId, kind, paise, commission } of bookings) {
    const sum = sums.get(venueId)!
    sum[kind === 'class' ? 'classes' : 'dayPasses'] += paise
    sum.commission += commission
  }
  const today = dayIn(new Date())
  for (const row of memberships) {
    const sum = sums.get(row.venueId)!
    const isEnded = row.order.status === 'cancelled'
    const totalPaise = Number(row.order.totalPaise) + (isEnded ? 0 : (ours.get(row.orderId) ?? 0))
    const earned = isEnded ? totalPaise - row.refundPaise : membershipEarned({ ...termOf(row), totalPaise, joiningFeePaise: row.joiningFeePaise, months: row.months }, today)
    sum.memberships += earned
    sum.commission += share(earned, row.commissionBps)
    const later = isEnded ? 0 : totalPaise - earned
    sum.later += later
    const plan = sum.plans.get(row.planName) ?? { name: row.planName, sold: 0, earnedPaise: 0, laterPaise: 0 }
    sum.plans.set(row.planName, { ...plan, sold: plan.sold + 1, earnedPaise: plan.earnedPaise + earned, laterPaise: plan.laterPaise + later })
  }
  for (const row of packages) {
    const sum = sums.get(row.venueId)!
    const { status } = row.order
    const totalPaise = Number(row.order.totalPaise) + (status === 'cancelled' ? 0 : (ours.get(row.orderId) ?? 0))
    const earned = packageEarned({ totalPaise, refundPaise: row.refundPaise, sessions: row.sessions, done: row.batch?.sessions.length ?? row.extras.length, status })
    sum.packages += earned
    sum.commission += share(earned, row.commissionBps)
    if (status === 'active') sum.later += totalPaise - row.refundPaise - earned
  }
  for (const { venueId, _sum } of payouts) sums.get(venueId)!.paid = _sum.amountPaise ?? 0
  return sums
}

const totals = (sum: Sums) => {
  const earnedPaise = sum.classes + sum.dayPasses + sum.memberships + sum.packages - sum.commission
  return { earnedPaise, commissionPaise: sum.commission, paidPaise: sum.paid, duePaise: Math.max(0, earnedPaise - sum.paid) }
}

export async function earnings(venueId: string): Promise<Earnings> {
  const [sums, payouts] = await Promise.all([
    sumsOf([venueId]),
    db.fitnessPayout.findMany({ where: { venueId }, orderBy: { createdAt: 'desc' }, take: 100 }),
  ])
  const sum = sums.get(venueId)!
  return {
    classesPaise: sum.classes, dayPassesPaise: sum.dayPasses, membershipsPaise: sum.memberships, packagesPaise: sum.packages, laterPaise: sum.later, ...totals(sum),
    plans: [...sum.plans.values()].sort((a, b) => b.earnedPaise - a.earnedPaise || b.laterPaise - a.laterPaise),
    payouts: payouts.map(({ id, amountPaise, reference, note, createdAt }) => ({ id, amountPaise, reference, note, createdAt: createdAt.toISOString() })),
  }
}

/** For the owner's home page. */
export async function summary(venueId: string): Promise<VenueSummary> {
  const today = dayIn(new Date())
  const start = startOfDay(today)
  const day = { gte: start, lt: new Date(start.getTime() + DAY) }
  const members = (status: string, more = {}) => db.fitnessMembership.count({ where: { venueId, order: { status }, ...more } })
  const [classesToday, bookingsToday, visitsToday, activeMembers, frozenMembers, endingSoon] = await Promise.all([
    db.fitnessSession.count({ where: { venueId, ...onTimetable, status: 'scheduled', startsAt: day } }),
    db.fitnessBooking.count({ where: { venueId, startsAt: day, order: { status: { in: ['confirmed', 'checked_in', 'completed', 'no_show'] } } } }),
    db.fitnessVisit.count({ where: { venueId, createdAt: day } }),
    members('active'),
    members('frozen'),
    // Today is the first of the 7 days, as in "days left" on the Members page.
    members('active', { endDay: { gte: toDate(today), lte: toDate(addDays(today, 6)) } }),
  ])
  return { classesToday, bookingsToday, visitsToday, activeMembers, frozenMembers, endingSoon }
}

/* ---------- Admin ---------- */

export async function adminSummary(): Promise<AdminSummary> {
  const isPaid = { paymentStatus: 'paid' }
  const upcoming = { startsAt: { gt: new Date() } }
  const [venues, waitingVenues, waitingServices, activeMembers, upcomingClasses, upcomingBookings, waitlisted, sold, bookings, memberships, packages] = await Promise.all([
    db.fitnessVenue.count({ where: { isActive: true } }),
    db.fitnessVenue.count({ where: { approvalStatus: 'pending' } }),
    db.fitnessVenue.count({ where: { approvalStatus: 'approved', services: { some: { isOn: true, approvalStatus: 'pending' } } } }),
    db.fitnessMembership.count({ where: { order: { status: { in: ['active', 'frozen'] } } } }),
    db.fitnessSession.count({ where: { ...upcoming, ...onTimetable, status: 'scheduled' } }),
    db.fitnessBooking.count({ where: { ...upcoming, order: { status: 'confirmed' } } }),
    db.fitnessBooking.count({ where: { ...upcoming, ...waitingInLine } }),
    db.order.aggregate({ where: { module: 'fitness', OR: [{ fitnessBooking: isPaid }, { fitnessMember: isPaid }, { fitnessPackage: isPaid }] }, _sum: { totalPaise: true } }),
    db.fitnessBooking.aggregate({ where: isPaid, _sum: { refundPaise: true } }),
    db.fitnessMembership.aggregate({ where: isPaid, _sum: { refundPaise: true } }),
    db.fitnessPackage.aggregate({ where: isPaid, _sum: { refundPaise: true } }),
  ])
  const salesPaise = Number(sold._sum.totalPaise ?? 0) - (bookings._sum.refundPaise ?? 0) - (memberships._sum.refundPaise ?? 0) - (packages._sum.refundPaise ?? 0)
  return { venues, waitingVenues, waitingServices, activeMembers, upcomingClasses, upcomingBookings, waitlisted, salesPaise }
}

const moneyOf = { id: true, name: true, ownerName: true, phone: true, city: true }

export async function venueMoney(): Promise<VenueMoney[]> {
  // Also one that was stopped: it can still be owed money.
  const venues = await db.fitnessVenue.findMany({ select: moneyOf, orderBy: { name: 'asc' }, take: 2000 })
  const sums = await sumsOf(venues.map(({ id }) => id))
  return venues.map((venue) => ({ venue, ...totals(sums.get(venue.id)!) }))
}

/** Writes down what was already paid by bank or UPI. Never more than is due. */
export async function recordPayout(venueId: string, staffId: string, input: RecordPayout) {
  await db.$transaction(async (tx) => {
    // One at a time, so two admins cannot both pay the same money.
    const [venue] = await tx.$queryRaw<object[]>`SELECT id FROM fitness_venues WHERE id = ${venueId}::uuid FOR UPDATE`
    if (!venue) throw ApiError.notFound('Venue')
    const { duePaise } = totals((await sumsOf([venueId], tx)).get(venueId)!)
    if (input.amountPaise > duePaise) throw ApiError.validation({ amountPaise: `Only Rs ${(duePaise / 100).toFixed(2)} is due.` })
    await tx.fitnessPayout.create({ data: { ...input, venueId, paidBy: staffId } })
  })
  await recordAudit(staffId, 'fitness.payout.record', 'fitness_venue', venueId, input)
  return earnings(venueId)
}
