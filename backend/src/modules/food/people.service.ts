import type { z } from 'zod'
import type { FoodState } from '@contracts/food'
import type {
  CustomerDetail,
  DeliveryPartnerDto,
  ListPeopleCustomers,
  ListPeopleReviews,
  PeopleCustomer,
  peopleCustomersSchema,
  peopleReviewsSchema,
  PersonOrder,
} from '@contracts/food/people'
import { zoneAt, zoneSchema } from '@contracts/food/zones'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { finalStates } from './food.flow'
import { dayRange, driverBalance } from './payouts'
import { drivers as driverMoney } from './payouts.service'
import { likeText, placesOf, reviewSummary } from './people'
import { sum } from './reports.service'

/**
 * Reads for the admin's pages about people. Accounts and drivers are shared by every module, so nothing is
 * changed here: an application is answered at /admin/drivers, and a review is hidden in feed.service.
 */

const module = 'food'
const PARTNERS = 1000
const RECENT_PARTNER_ORDERS = 10
const RECENT_CUSTOMER_ORDERS = 5

const orderParts = {
  restaurant: { select: { name: true } },
  order: { select: { status: true, totalPaise: true } },
} satisfies Prisma.FoodOrderInclude

const toOrder = (row: Prisma.FoodOrderGetPayload<{ include: typeof orderParts }>): PersonOrder => ({
  id: row.orderId,
  number: row.number,
  restaurantName: row.restaurant.name,
  status: row.order.status as FoodState,
  totalPaise: Number(row.order.totalPaise),
  createdAt: row.createdAt.toISOString(),
})

/* ---------- Delivery partners ---------- */

const noMoney = driverBalance({ cashPaise: 0, tripPayPaise: 0, handedInPaise: 0, paidPaise: 0 })

async function zones() {
  const rows = await db.foodZone.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } })
  // A stored shape that cannot be read contains no place.
  return rows.map(({ id, name, polygon }) => ({ id, name, polygon: zoneSchema.shape.polygon.safeParse(polygon).data ?? [] }))
}

/** Accepted orders of each driver. */
const orderCounts = async (where: Prisma.FoodOrderWhereInput = {}) => {
  const groups = await db.foodOrder.groupBy({ by: ['driverId'], where: { driverId: { not: null }, ...where }, _count: true })
  return new Map(groups.map((group) => [group.driverId, group._count]))
}

/** Delivery partners with one status, the newest first, with what they did and hold in Food. */
export async function deliveryPartners(status: string): Promise<DeliveryPartnerDto[]> {
  const [rows, areas, balances, orders, open] = await Promise.all([
    db.driver.findMany({ where: { status }, include: { account: true }, orderBy: { createdAt: 'desc' }, take: PARTNERS }),
    zones(),
    driverMoney(),
    orderCounts(),
    orderCounts({ order: { status: { notIn: finalStates } } }),
  ])
  const moneyOf = new Map(balances.rows.map((row) => [row.id, row]))
  return rows.map(({ accountId, account, latitude, longitude, ...driver }) => {
    const { cashPaise, tripPayPaise, handedInPaise, paidPaise, owesPaise, duePaise } = moneyOf.get(accountId) ?? noMoney
    return {
      accountId,
      name: account.name,
      phone: account.phone,
      email: account.email,
      isActive: account.isActive,
      createdAt: driver.createdAt.toISOString(),
      vehicleType: driver.vehicleType,
      vehicleNumber: driver.vehicleNumber,
      status: driver.status as DeliveryPartnerDto['status'],
      rejectionReason: driver.rejectionReason,
      isOnline: driver.isOnline,
      locatedAt: driver.locatedAt?.toISOString() ?? null,
      zoneName: latitude === null || longitude === null ? null : (zoneAt(areas, { latitude, longitude })?.name ?? null),
      orders: orders.get(accountId) ?? 0,
      openOrders: open.get(accountId) ?? 0,
      deliveries: moneyOf.get(accountId)?.deliveries ?? 0,
      cashPaise,
      tripPayPaise,
      handedInPaise,
      paidPaise,
      owesPaise,
      duePaise,
    }
  })
}

/** The newest Food orders a delivery partner accepted. */
export const deliveryPartnerOrders = async (driverId: string) =>
  (
    await db.foodOrder.findMany({
      where: { driverId },
      include: orderParts,
      orderBy: { createdAt: 'desc' },
      take: RECENT_PARTNER_ORDERS,
    })
  ).map(toOrder)

/* ---------- Customers ---------- */

const customerOrder = {
  newest: Prisma.sql`a.created_at DESC`,
  name_asc: Prisma.sql`LOWER(a.name)`,
  name_desc: Prisma.sql`LOWER(a.name) DESC`,
  orders_asc: Prisma.sql`"orders"`,
  orders_desc: Prisma.sql`"orders" DESC`,
} satisfies Record<ListPeopleCustomers['sort'], Prisma.Sql>

const onDay = (column: Prisma.Sql, day: string) => {
  const { start, end } = dayRange(day, day)
  return Prisma.sql`${column} >= ${start} AND ${column} < ${end}`
}

const customerRows = (where: Prisma.Sql, tail: Prisma.Sql) => db.$queryRaw<(Omit<PeopleCustomer, 'createdAt'> & { createdAt: Date })[]>`
  SELECT a.id AS "id", a.name AS "name", a.phone AS "phone", a.email AS "email", a.is_active AS "isActive",
    a.created_at AS "createdAt", COUNT(o.id)::int AS "orders",
    ${sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN o.total_paise END`)} AS "spentPaise"
  FROM accounts a
  LEFT JOIN orders o ON o.customer_id = a.id AND o.module = ${module}
  WHERE a.role = 'customer' ${where}
  GROUP BY a.id
  ${tail}`

const toCustomer = (row: Awaited<ReturnType<typeof customerRows>>[number]): PeopleCustomer => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
})

/** Everyone with a customer account, with what they ordered in Food. */
export async function customers(query: ListPeopleCustomers): Promise<z.infer<typeof peopleCustomersSchema>> {
  const { status, search, orderedOn, joinedOn, sort, offset, limit } = query
  const wanted = likeText(search)
  const where = Prisma.sql`
    ${status ? Prisma.sql`AND a.is_active = ${status === 'active'}` : Prisma.empty}
    ${search ? Prisma.sql`AND (a.name ILIKE ${wanted} OR a.email ILIKE ${wanted} OR a.phone LIKE ${wanted})` : Prisma.empty}
    ${joinedOn ? Prisma.sql`AND ${onDay(Prisma.sql`a.created_at`, joinedOn)}` : Prisma.empty}
    ${
      orderedOn
        ? Prisma.sql`AND EXISTS (
            SELECT 1 FROM orders d
            WHERE d.customer_id = a.id AND d.module = ${module} AND ${onDay(Prisma.sql`d.created_at`, orderedOn)})`
        : Prisma.empty
    }`
  const [rows, totals] = await Promise.all([
    // The id comes last, so customers with the same name or count never swap between two pages.
    customerRows(where, Prisma.sql`ORDER BY ${customerOrder[sort]}, a.id LIMIT ${limit} OFFSET ${offset}`),
    db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS "total" FROM accounts a WHERE a.role = 'customer' ${where}`,
  ])
  return { rows: rows.map(toCustomer), total: totals[0]?.total ?? 0 }
}

export async function customer(id: string): Promise<CustomerDetail> {
  const [found, statuses, recent] = await Promise.all([
    customerRows(Prisma.sql`AND a.id = ${id}::uuid`, Prisma.empty),
    db.order.groupBy({ by: ['status'], where: { module, customerId: id }, _count: true }),
    // More than are shown, to find the different places they order to.
    db.foodOrder.findMany({
      where: { order: { customerId: id } },
      include: orderParts,
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ])
  if (!found[0]) throw ApiError.notFound('Customer')
  const countOf = (matches: (status: string) => boolean) =>
    statuses.reduce((total, group) => total + (matches(group.status) ? group._count : 0), 0)
  return {
    ...toCustomer(found[0]),
    delivered: countOf((status) => status === 'delivered'),
    cancelled: countOf((status) => status.startsWith('cancelled')),
    addresses: placesOf(recent.map((order) => order.address)),
    recentOrders: recent.slice(0, RECENT_CUSTOMER_ORDERS).map(toOrder),
  }
}

/* ---------- Reviews ---------- */

/** One page of reviews, with how all of them are spread over the stars. */
export async function reviews(query: ListPeopleReviews): Promise<z.infer<typeof peopleReviewsSchema>> {
  const { hidden, rating, search, offset, limit } = query
  const text = { contains: search, mode: 'insensitive' } as const
  const where: Prisma.FoodReviewWhereInput = {
    isHidden: hidden,
    ...(search
      ? { OR: [{ customerName: text }, { comment: text }, { restaurant: { name: text } }, { order: { number: text } }] }
      : {}),
  }
  const [groups, rows] = await Promise.all([
    db.foodReview.groupBy({ by: ['rating'], where, _count: true }),
    db.foodReview.findMany({
      where: { ...where, rating },
      include: { restaurant: { select: { name: true } }, order: { select: { number: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: limit,
    }),
  ])
  const summary = reviewSummary(groups.map((group) => ({ rating: group.rating, count: group._count })))
  return {
    rows: rows.map((row) => ({
      id: row.id,
      customerName: row.customerName,
      rating: row.rating,
      comment: row.comment,
      createdAt: row.createdAt.toISOString(),
      restaurantId: row.restaurantId,
      restaurantName: row.restaurant.name,
      orderNumber: row.order.number,
      isHidden: row.isHidden,
    })),
    total: rating ? (summary.levels.find((level) => level.stars === rating)?.count ?? 0) : summary.total,
    summary,
  }
}
