import type { z } from 'zod'
import type { PassengerDto, reportRangeSchema, ReviewDto, TaxiConfig, TaxiDriverDto, TaxiReport } from '@contracts/mobility'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { listInsurancePlans } from './catalog.service'
import { getSettings } from './settings.service'

const DAY = 24 * 60 * 60_000
const INDIA = 5.5 * 60 * 60_000
const dayInIndia = (at: Date) => new Date(at.getTime() + INDIA).toISOString().slice(0, 10)
const startOf = (day: string) => new Date(new Date(`${day}T00:00:00Z`).getTime() - INDIA)

type Amounts = TaxiReport['total']
const sum = (rows: Amounts[]): Amounts => {
  const total = { rides: 0, completed: 0, cancelled: 0, billedPaise: 0, driverPaise: 0, platformPaise: 0, discountPaise: 0, tipPaise: 0 }
  for (const row of rows) for (const key of Object.keys(total) as (keyof Amounts)[]) total[key] += row[key]
  return total
}

/** Money counts on the day the ride was booked, and only for completed rides. */
export async function report({ from, to }: z.infer<typeof reportRangeSchema>): Promise<TaxiReport> {
  const last = to ?? dayInIndia(new Date())
  const first = from ?? dayInIndia(new Date(startOf(last).getTime() - 29 * DAY))
  const days = (startOf(last).getTime() - startOf(first).getTime()) / DAY + 1
  if (days < 1 || days > 366) throw ApiError.validation({ from: 'Choose a range of 1 to 366 days.' })

  const rows = await db.$queryRaw<({ day: string; service: string } & Amounts)[]>(Prisma.sql`
    SELECT to_char(r.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, r.service,
      count(*)::int AS rides,
      (count(*) FILTER (WHERE o.status = 'completed'))::int AS completed,
      (count(*) FILTER (WHERE o.status = 'cancelled'))::int AS cancelled,
      coalesce(sum(o.total_paise) FILTER (WHERE o.status = 'completed'), 0)::float8 AS "billedPaise",
      coalesce(sum(r.driver_paise) FILTER (WHERE o.status = 'completed'), 0)::float8 AS "driverPaise",
      coalesce(sum(o.total_paise - r.driver_paise) FILTER (WHERE o.status = 'completed'), 0)::float8 AS "platformPaise",
      coalesce(sum(r.discount_paise) FILTER (WHERE o.status = 'completed'), 0)::float8 AS "discountPaise",
      coalesce(sum(r.tip_paise) FILTER (WHERE o.status = 'completed'), 0)::float8 AS "tipPaise"
    FROM taxi_rides r JOIN orders o ON o.id = r.order_id
    WHERE r.created_at >= ${startOf(first)} AND r.created_at < ${new Date(startOf(last).getTime() + DAY)}
    GROUP BY 1, 2 ORDER BY 1, 2`)
  const by = (key: 'day' | 'service') =>
    [...new Set(rows.map((row) => row[key]))].map((name) => ({ name, ...sum(rows.filter((row) => row[key] === name)) }))

  const ridesIn = (...status: string[]) => db.taxiRide.count({ where: { order: { status: { in: status } } } })
  const [searching, onTrip, scheduled, driversOnline, driversWaiting, openSos, openTickets] = await Promise.all([
    ridesIn('searching'),
    ridesIn('accepted', 'arriving', 'started', 'arrived'),
    ridesIn('scheduled'),
    db.driver.count({ where: { isOnline: true, status: 'approved', services: { isEmpty: false } } }),
    db.driver.count({ where: { status: 'pending' } }),
    db.taxiSos.count({ where: { status: { not: 'resolved' } } }),
    db.taxiTicket.count({ where: { status: { not: 'closed' } } }),
  ])
  return {
    from: first,
    to: last,
    total: sum(rows),
    days: by('day').map(({ name: day, ...amounts }) => ({ day, ...amounts })),
    services: by('service').map(({ name: service, ...amounts }) => ({ service, ...amounts })),
    now: { searching, onTrip, scheduled, driversOnline, driversWaiting, openSos, openTickets },
  }
}

const balancesOf = async (ids: string[]) => {
  const rows = await db.walletEntry.groupBy({ by: ['accountId'], where: { accountId: { in: ids } }, _sum: { amountPaise: true } })
  return new Map(rows.map((row) => [row.accountId, row._sum.amountPaise ?? 0]))
}

/** Approved drivers with their work, rating and balance. */
export async function listDrivers(): Promise<TaxiDriverDto[]> {
  const drivers = await db.driver.findMany({
    where: { status: 'approved' }, include: { account: true }, orderBy: [{ isOnline: 'desc' }, { createdAt: 'desc' }], take: 500,
  })
  const ids = drivers.map((driver) => driver.accountId)
  const mine = { driverId: { in: ids } }
  const [done, ratings, live, balances] = await Promise.all([
    db.taxiRide.groupBy({ by: ['driverId'], where: { ...mine, completedAt: { not: null } }, _count: true, _sum: { driverPaise: true } }),
    db.taxiRide.groupBy({ by: ['driverId'], where: { ...mine, rating: { not: null } }, _avg: { rating: true } }),
    db.taxiRide.findMany({ where: { liveDriverId: { in: ids } }, select: { orderId: true, liveDriverId: true } }),
    balancesOf(ids),
  ])
  const doneBy = new Map(done.map((row) => [row.driverId, row]))
  const ratingOf = new Map(ratings.map((row) => [row.driverId, row._avg.rating]))
  const rideOf = new Map(live.map((row) => [row.liveDriverId, row.orderId]))
  return drivers.map(({ accountId: id, account, latitude, longitude, ...driver }) => ({
    id,
    name: account.name,
    phone: account.phone,
    vehicleType: driver.vehicleType,
    vehicleNumber: driver.vehicleNumber,
    services: driver.services,
    isOnline: driver.isOnline,
    location: latitude === null || longitude === null ? null : { latitude, longitude },
    locatedAt: driver.locatedAt?.toISOString() ?? null,
    rideId: rideOf.get(id) ?? null,
    completed: doneBy.get(id)?._count ?? 0,
    earnedPaise: doneBy.get(id)?._sum.driverPaise ?? 0,
    rating: ratingOf.get(id) ?? null,
    balancePaise: balances.get(id) ?? 0,
  }))
}

/** Customers who booked at least one ride, the latest first. */
export async function listPassengers(): Promise<PassengerDto[]> {
  const rows = await db.$queryRaw<(Omit<PassengerDto, 'lastRideAt' | 'balancePaise' | 'duePaise'> & { lastRideAt: Date })[]>(Prisma.sql`
    SELECT a.id, a.name, a.phone, count(*)::int AS rides,
      (count(*) FILTER (WHERE o.status = 'cancelled'))::int AS cancelled,
      coalesce(sum(o.total_paise) FILTER (WHERE o.status = 'completed'), 0)::float8 AS "spentPaise",
      max(r.created_at) AS "lastRideAt"
    FROM taxi_rides r JOIN orders o ON o.id = r.order_id JOIN accounts a ON a.id = o.customer_id
    GROUP BY a.id ORDER BY max(r.created_at) DESC LIMIT 500`)
  const ids = rows.map((row) => row.id)
  const [balances, dues] = await Promise.all([
    balancesOf(ids),
    db.taxiDue.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, recoveredByOrderId: null }, _sum: { amountPaise: true } }),
  ])
  const dueOf = new Map(dues.map((row) => [row.customerId, row._sum.amountPaise ?? 0]))
  return rows.map((row) => ({
    ...row, lastRideAt: row.lastRideAt.toISOString(), balancePaise: balances.get(row.id) ?? 0, duePaise: dueOf.get(row.id) ?? 0,
  }))
}

export async function listReviews(): Promise<ReviewDto[]> {
  const rows = await db.taxiRide.findMany({
    where: { rating: { not: null } }, include: { order: true }, orderBy: { completedAt: 'desc' }, take: 200,
  })
  const people = await db.account.findMany({ where: { id: { in: rows.flatMap((row) => [row.order.customerId, row.driverId ?? []].flat()) } } })
  const nameOf = new Map(people.map(({ id, name, phone }) => [id, name || phone]))
  return rows.map((row) => ({
    rideId: row.orderId, driver: nameOf.get(row.driverId ?? '') ?? '', customer: nameOf.get(row.order.customerId) ?? '',
    rating: row.rating!, review: row.review, createdAt: row.createdAt.toISOString(),
  }))
}

/** Free vehicles near a place for the map. No names or ids, and rounded to about 100 metres. */
export async function vehiclesNear({ latitude, longitude }: { latitude: number; longitude: number }) {
  const { maxRadiusKm } = await getSettings()
  const near = maxRadiusKm / 111
  const drivers = await db.driver.findMany({
    where: {
      status: 'approved', isOnline: true, services: { isEmpty: false }, locatedAt: { gte: new Date(Date.now() - 90_000) },
      latitude: { gte: latitude - near, lte: latitude + near }, longitude: { gte: longitude - near, lte: longitude + near },
    },
    take: 50,
  })
  const busy = await db.taxiRide.findMany({ where: { liveDriverId: { in: drivers.map((driver) => driver.accountId) } }, select: { liveDriverId: true } })
  const isBusy = new Set(busy.map((ride) => ride.liveDriverId))
  const round = (degrees: number) => Math.round(degrees * 1000) / 1000
  return drivers
    .filter((driver) => !isBusy.has(driver.accountId))
    .map((driver) => ({ vehicle: driver.vehicleType, latitude: round(driver.latitude!), longitude: round(driver.longitude!) }))
}

/** What an app needs before the first ride: reasons, numbers and offers. */
export async function config(role: 'customer' | 'driver'): Promise<TaxiConfig> {
  const now = new Date()
  const [settings, plans, promos] = await Promise.all([
    getSettings(),
    role === 'customer' ? listInsurancePlans(true) : [],
    role === 'customer'
      ? db.taxiPromo.findMany({
          where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
          orderBy: { createdAt: 'desc' }, take: 20,
        })
      : [],
  ])
  return {
    cancelReasons: role === 'customer' ? settings.customerCancelReasons : settings.driverCancelReasons,
    ticketCategories: settings.ticketCategories,
    emergencyNumber: settings.emergencyNumber,
    insurancePlans: plans.map(({ id, name, description, pricePaise }) => ({ id, name, description, pricePaise })),
    promos: promos.map(({ code, description }) => ({ code, description })),
  }
}
