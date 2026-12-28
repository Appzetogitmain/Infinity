import { slotKinds } from '@contracts/fitness'
import type { BoardDto, InvoiceDto, ReportDto } from '@contracts/fitness/services'
import { serviceNames, serviceOf } from '@contracts/fitness/services'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { DAY, addDays, dayIn, daysFrom, fromDate, startOfDay, toDate } from './rules'
import { onTimetable } from './sessions.service'
import { earnings } from './money.service'

/** The figures of Home, reports for a time, and receipts. */

const LONGEST_REPORT = 92
const sold = { in: ['paid', 'offline'] }
const amount = ({ order }: { order: { totalPaise: bigint } }) => Number(order.totalPaise)
/** All sales of a venue, or of every venue, between two moments. Counted on the day they were made. */
async function salesIn(venueId: string | undefined, createdAt: Prisma.DateTimeFilter) {
  const where = { createdAt, paymentStatus: sold, ...(venueId ? { venueId } : {}) }
  const pick = { createdAt: true, paymentStatus: true, refundPaise: true, order: { select: { totalPaise: true } } } as const
  const [bookings, memberships, packages] = await Promise.all([
    db.fitnessBooking.findMany({ where, select: { ...pick, kind: true, session: { select: { category: true } } } }),
    db.fitnessMembership.findMany({ where, select: { ...pick, venueId: true, startDay: true, order: { select: { totalPaise: true, customerId: true } } } }),
    db.fitnessPackage.findMany({ where, select: { ...pick, service: true } }),
  ])
  return [
    ...bookings.map((row) => ({ ...row, service: row.session ? (serviceOf(row.session.category) ?? 'other') : 'gym_membership' })),
    ...memberships.map((row) => ({ ...row, service: 'gym_membership' })), ...packages,
  ]
}

/** `money`: only for those who may see it. For the others it is 0, and their app does not show it. */
export async function board(venueId: string, hasMoney: boolean, resourceId: string | null): Promise<BoardDto> {
  const today = dayIn(new Date())
  const start = startOfDay(today)
  const day = { gte: start, lt: new Date(start.getTime() + DAY) }
  const own = resourceId ? { uses: { some: { resourceId } } } : {}
  const next = { gte: new Date(), lt: new Date(start.getTime() + 7 * DAY) }
  const hours = (category: string | object, status: string[]) => db.fitnessBooking.count({ where: { venueId, startsAt: next, session: { category, ...own }, order: { status: { in: status } } } })
  const appointments = { in: slotKinds.filter((kind) => kind !== 'court') }
  const [members, attendance, classes, trainings, homeVisits, courts, expiring, requests, sales, money] = await Promise.all([
    db.fitnessMembership.count({ where: { venueId, order: { status: { in: ['active', 'frozen'] } } } }),
    db.fitnessVisit.count({ where: { venueId, createdAt: day } }),
    db.fitnessSession.count({ where: { venueId, ...own, category: { notIn: [...slotKinds] }, status: 'scheduled', startsAt: next } }),
    hours(appointments, ['confirmed']), hours('home', ['requested', 'confirmed']), hours('court', ['confirmed']),
    db.fitnessMembership.count({ where: { venueId, order: { status: 'active' }, endDay: { gte: toDate(today), lte: toDate(addDays(today, 6)) } } }),
    db.fitnessBooking.count({ where: { venueId, session: { ...own }, order: { status: 'requested' } } }),
    hasMoney ? salesIn(venueId, day) : [], hasMoney ? earnings(venueId) : null,
  ])
  const sum = (status: string) => sales.filter((row) => row.paymentStatus === status).reduce((total, row) => total + amount(row), 0)
  return { members, attendance, classes, appointments: trainings, homeVisits, courts, expiring, requests, revenuePaise: sum('paid'), offlinePaise: sum('offline'), duePaise: money?.duePaise ?? 0 }
}

/** `venueId` left out: all venues, for an admin. */
export async function report(venueId: string | undefined, { from, to }: { from: string; to: string }): Promise<ReportDto> {
  if (to < from) throw ApiError.validation({ to: 'The last day is before the first day.' })
  if (daysFrom(from, to) > LONGEST_REPORT) throw ApiError.validation({ to: `Choose at most ${LONGEST_REPORT} days.` })
  const range = { gte: startOfDay(from), lt: new Date(startOfDay(to).getTime() + DAY) }
  const here = venueId ? { venueId } : {}
  const states = (status: string) => db.fitnessBooking.count({ where: { ...here, startsAt: range, order: { status } } })
  const [sales, bookings, cancelled, noShows, visits, members, places] = await Promise.all([
    salesIn(venueId, range), db.fitnessBooking.count({ where: { ...here, startsAt: range, order: { status: { in: ['confirmed', 'checked_in', 'completed', 'no_show'] } } } }), states('cancelled'), states('no_show'),
    db.fitnessVisit.findMany({ where: { ...here, createdAt: range }, select: { createdAt: true } }),
    db.fitnessMembership.findMany({ where: { ...here, createdAt: range, paymentStatus: sold }, select: { venueId: true, startDay: true, order: { select: { customerId: true } } } }),
    db.fitnessSession.aggregate({ where: { ...here, ...onTimetable, batch: { is: null }, status: 'scheduled', startsAt: range }, _sum: { held: true, capacity: true } }),
  ])
  // Someone who was a member here before renews.
  const earlier = members.length
    ? await db.fitnessMembership.findMany({ where: { ...here, paymentStatus: sold, order: { customerId: { in: members.map(({ order }) => order.customerId) } } }, select: { venueId: true, startDay: true, order: { select: { customerId: true } } } })
    : []
  const renewals = members.filter((one) => earlier.some((old) => old.venueId === one.venueId && old.order.customerId === one.order.customerId && old.startDay < one.startDay)).length
  const days = Array.from({ length: daysFrom(from, to) }, (_, i) => ({ day: addDays(from, i), onlinePaise: 0, offlinePaise: 0, visits: 0 }))
  const byDay = new Map(days.map((one) => [one.day, one]))
  const services = new Map<string, { service: string; bookings: number; paise: number }>()
  let refundPaise = 0
  for (const row of sales) {
    const one = byDay.get(dayIn(row.createdAt))
    if (one) one[row.paymentStatus === 'paid' ? 'onlinePaise' : 'offlinePaise'] += amount(row)
    refundPaise += row.refundPaise
    const service = services.get(row.service) ?? { service: serviceNames[row.service as keyof typeof serviceNames] ?? 'Other', bookings: 0, paise: 0 }
    services.set(row.service, { ...service, bookings: service.bookings + 1, paise: service.paise + amount(row) })
  }
  for (const { createdAt } of visits) byDay.get(dayIn(createdAt))!.visits++
  const { held, capacity } = places._sum
  return {
    onlinePaise: days.reduce((sum, one) => sum + one.onlinePaise, 0), offlinePaise: days.reduce((sum, one) => sum + one.offlinePaise, 0), refundPaise, bookings, cancelled, noShows, visits: visits.length,
    newMembers: members.length - renewals, renewals, occupancyBps: capacity ? Math.round(((held ?? 0) * 10_000) / capacity) : 0, days, services: [...services.values()].sort((a, b) => b.paise - a.paise),
  }
}

/** The receipt of something that was paid. Tax is not split: that needs the tax number of each venue. */
export async function invoice(customerId: string, orderId: string): Promise<InvoiceDto> {
  const venue = { select: { name: true, addressLine: true, area: true, city: true, state: true, pincode: true } } as const
  const [booking, membership, bought, coupon] = await Promise.all([
    db.fitnessBooking.findFirst({ where: { orderId, order: { customerId } }, include: { order: true, venue, session: { select: { name: true } } } }),
    db.fitnessMembership.findFirst({ where: { orderId, order: { customerId } }, include: { order: true, venue } }),
    db.fitnessPackage.findFirst({ where: { orderId, order: { customerId } }, include: { order: true, venue } }),
    db.fitnessCouponUse.findUnique({ where: { orderId } }),
  ])
  const row = booking ?? membership ?? bought
  if (!row) throw ApiError.notFound('Receipt')
  if (!['paid', 'offline'].includes(row.paymentStatus)) throw ApiError.conflict('There is a receipt once this is paid.', 'NOT_PAID')
  const totalPaise = Number(row.order.totalPaise)
  const { name, addressLine, area, city, state, pincode } = row.venue
  const discountPaise = coupon?.discountPaise ?? 0
  return {
    number: `FIT-${fromDate(row.createdAt).replaceAll('-', '')}-${orderId.slice(0, 8).toUpperCase()}`, what: booking ? (booking.session?.name ?? 'Day pass') : (membership?.planName ?? bought!.name), venueName: name,
    venueAddress: [addressLine, area, city, state, pincode].filter(Boolean).join(', '), customerName: row.customerName, paidOn: row.createdAt.toISOString(), pricePaise: totalPaise + discountPaise, discountPaise,
    totalPaise, refundPaise: row.refundPaise, method: row.paymentStatus === 'paid' ? 'Paid in Infinity' : 'Paid at the venue',
  }
}
