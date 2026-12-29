import { z } from 'zod'
import { locationSchema } from '@contracts/accounts'
import type { Bill, FoodOrderDto, FoodState } from '@contracts/food'
import type {
  DashboardQuery, DeskDriver, DeskOrder, FoodDashboard, OrderDeskQuery, OrderGroup,
} from '@contracts/food/order-desk'
import { isInsidePolygon } from '@contracts/food/zones'
import { db } from '@/config/database'
import { Prisma, type FoodBulkOrder } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { cancelledStates, finalStates, waitingForDriver } from './food.flow'
import { dayEnd, dayStart, periodStart, yearStart } from './order-desk'
import { listByIds, summary, type Scope } from './orders.service'
import { sum } from './reports.service'

/* ---------- The order lists ---------- */

const inStates = (states: FoodState[]) => Prisma.sql`o.status IN (${Prisma.join(states)})`

const groups: Record<OrderGroup, Prisma.Sql> = {
  all: Prisma.sql`TRUE`,
  live: Prisma.sql`NOT ${inStates(finalStates)}`,
  /** The restaurant has not answered. */
  pending: inStates(['created']),
  delivered: inStates(['delivered']),
  cancelled: inStates(cancelledStates),
  /** A driver took it and has not left the restaurant with it. */
  assigned: Prisma.sql`f.driver_id IS NOT NULL AND ${inStates([...waitingForDriver, 'reached_pickup'])}`,
  bulk: Prisma.sql`b.order_id IS NOT NULL`,
  bulk_waiting: Prisma.sql`b.approval_minutes IS NOT NULL AND ${inStates(['created'])}`,
  bulk_no_rider: Prisma.sql`b.order_id IS NOT NULL AND f.driver_id IS NULL AND NOT f.is_takeaway AND ${inStates(waitingForDriver)}`,
}

function conditions(q: OrderDeskQuery) {
  const and = [Prisma.sql`o.module = 'food'`, groups[q.group]]
  if (q.status) and.push(inStates([q.status]))
  if (q.paymentStatus) and.push(Prisma.sql`f.payment_status = ${q.paymentStatus}`)
  if (q.minPaise !== undefined) and.push(Prisma.sql`o.total_paise >= ${q.minPaise}::bigint`)
  if (q.maxPaise !== undefined) and.push(Prisma.sql`o.total_paise <= ${q.maxPaise}::bigint`)
  if (q.from) and.push(Prisma.sql`f.created_at >= ${dayStart(q.from)}`)
  if (q.to) and.push(Prisma.sql`f.created_at < ${dayEnd(q.to)}`)
  if (q.restaurantId) and.push(Prisma.sql`f.restaurant_id = ${q.restaurantId}::uuid`)
  if (q.search) {
    const wanted = `%${q.search.replace(/[\\%_]/g, '\\$&')}%`
    and.push(
      Prisma.sql`(f.number ILIKE ${wanted} OR f.customer_name ILIKE ${wanted} OR f.customer_phone LIKE ${wanted} OR r.name ILIKE ${wanted})`
    )
  }
  return Prisma.join(and, ' AND ')
}

function toBulk(row: FoodBulkOrder | undefined, { status, driver, isTakeaway }: FoodOrderDto): DeskOrder['bulk'] {
  if (!row) return null
  const waitsForRestaurant = status === 'created' && row.approvalMinutes !== null
  const waitsForDriver = !driver && !isTakeaway && waitingForDriver.includes(status)
  return {
    reason: row.reason as 'amount' | 'quantity',
    approvalMinutes: row.approvalMinutes,
    vehicleTypes: row.vehicleTypes,
    waitsFor: waitsForRestaurant ? 'restaurant' : waitsForDriver ? 'driver' : null,
  }
}

export async function list(scope: Scope, q: OrderDeskQuery) {
  const from = Prisma.sql`
    FROM food_orders f
    JOIN orders o ON o.id = f.order_id
    JOIN food_restaurants r ON r.id = f.restaurant_id
    LEFT JOIN food_bulk_orders b ON b.order_id = f.order_id
    WHERE ${conditions(q)}`
  const [found, ids] = await Promise.all([
    db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS "total" ${from}`,
    db.$queryRaw<{ id: string }[]>`
      SELECT f.order_id AS "id" ${from}
      ORDER BY f.created_at DESC, f.order_id DESC
      LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
  ])
  const wanted = ids.map((row) => row.id)
  const [orders, bulk] = await Promise.all([
    listByIds(scope, wanted),
    db.foodBulkOrder.findMany({ where: { orderId: { in: wanted } } }),
  ])
  const bulkOf = new Map(bulk.map((row) => [row.orderId, row]))
  return {
    total: found[0]?.total ?? 0,
    orders: orders.map((order): DeskOrder => ({ ...order, bulk: toBulk(bulkOf.get(order.id), order) })),
  }
}

/* ---------- Dashboard and overview ---------- */

const cornersSchema = z.array(locationSchema)

/** The restaurants that stand in a zone now. */
async function restaurantsIn(zoneId: string) {
  const zone = await db.foodZone.findUnique({ where: { id: zoneId }, select: { polygon: true } })
  if (!zone) throw ApiError.notFound('Zone')
  const corners = cornersSchema.safeParse(zone.polygon).data ?? []
  const places = await db.foodRestaurant.findMany({ select: { id: true, latitude: true, longitude: true } })
  return places.filter((place) => isInsidePolygon(place, corners)).map((place) => place.id)
}

const line = (name: keyof Bill) => Prisma.sql`(f.bill->>${name}::text)::bigint`

export async function dashboard({ period, zoneId }: DashboardQuery): Promise<FoodDashboard> {
  const now = Date.now()
  const since = periodStart(period, now)
  const shops = zoneId ? await restaurantsIn(zoneId) : null
  const from = Prisma.sql`
    FROM food_orders f JOIN orders o ON o.id = f.order_id
    WHERE o.module = 'food' ${shops ? Prisma.sql`AND f.restaurant_id = ANY(${shops}::uuid[])` : Prisma.empty}`
  const inPeriod = since ? Prisma.sql`AND o.created_at >= ${since}` : Prisma.empty
  const delivered = (value: Prisma.Sql) => sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN ${value} END`)

  const [statuses, money, months, recent, all] = await Promise.all([
    db.$queryRaw<{ status: FoodState; orders: number }[]>`
      SELECT o.status AS "status", COUNT(*)::int AS "orders" ${from} ${inPeriod} GROUP BY o.status`,
    db.$queryRaw<FoodDashboard['money'][]>`
      SELECT ${sum(line('totalPaise'))} AS "revenuePaise", ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise",
        ${sum(line('deliveryPaise'))} AS "deliveryPaise", ${sum(line('platformFeePaise'))} AS "platformFeePaise",
        ${sum(Prisma.sql`${line('gstPaise')} + ${line('platformFeeGstPaise')}`)} AS "gstPaise",
        ${sum(Prisma.sql`f.rider_pay_paise`)} AS "riderPayPaise", ${sum(Prisma.sql`f.platform_paise`)} AS "platformPaise"
      ${from} ${inPeriod} AND o.status = 'delivered'`,
    db.$queryRaw<FoodDashboard['months']>`
      SELECT EXTRACT(MONTH FROM o.created_at AT TIME ZONE 'Asia/Kolkata')::int AS "month", COUNT(*)::int AS "orders",
        ${delivered(line('totalPaise'))} AS "revenuePaise", ${delivered(Prisma.sql`f.commission_paise`)} AS "commissionPaise"
      ${from} AND o.created_at >= ${yearStart(now)}
      GROUP BY 1`,
    db.$queryRaw<(Omit<FoodDashboard['recent'][number], 'createdAt'> & { createdAt: Date })[]>`
      SELECT o.id AS "id", f.number AS "number", o.status AS "status", f.customer_name AS "customerName",
        o.total_paise::float8 AS "totalPaise", o.created_at AS "createdAt"
      ${from}
      ORDER BY o.created_at DESC
      LIMIT 8`,
    summary(),
  ])

  const byMonth = new Map(months.map((row) => [row.month, row]))
  return {
    byStatus: Object.fromEntries(statuses.map(({ status, orders }) => [status, orders])),
    money: money[0]!,
    totals: {
      restaurants: all.restaurants,
      restaurantRequests: all.restaurantRequests,
      drivers: all.drivers,
      driverRequests: all.driverRequests,
      items: all.items,
      addons: all.addons,
      customers: all.customers,
    },
    months: Array.from({ length: 12 }, (_, i) => byMonth.get(i + 1) ?? { month: i + 1, orders: 0, revenuePaise: 0, commissionPaise: 0 }),
    recent: recent.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
  }
}

/* ---------- Live operations ---------- */

/** Every approved driver, the ones who are online first. Drivers are shared by all modules; the orders are Food's. */
export async function drivers(): Promise<DeskDriver[]> {
  const rows = await db.driver.findMany({
    where: { status: 'approved' },
    include: { account: true },
    orderBy: [{ isOnline: 'desc' }, { createdAt: 'desc' }],
    take: 500,
  })
  const carried = await db.foodOrder.findMany({
    where: { driverId: { in: rows.map((row) => row.accountId) }, order: { status: { notIn: finalStates } } },
    select: { driverId: true, number: true },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map(({ accountId, account, latitude, longitude, locatedAt, vehicleType, vehicleNumber, isOnline }) => ({
    id: accountId,
    name: account.name,
    phone: account.phone,
    vehicleType,
    vehicleNumber,
    isOnline,
    location: latitude === null || longitude === null ? null : { latitude, longitude },
    locatedAt: locatedAt?.toISOString() ?? null,
    orders: carried.filter((order) => order.driverId === accountId).map((order) => order.number),
  }))
}
