import type { z } from 'zod'
import type { Bill, GroceryState } from '@contracts/grocery'
import type { DeskList, DeskMonth, DeskSummary, findOrdersSchema, OrderPage, SellerSales, statusCountsQuerySchema } from '@contracts/grocery/admin-desk'
import type { DayRange, GroceryReport } from '@contracts/grocery/reports'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { fillMonths, lastMonths } from './desk.rules'
import { cancelledStates, finalStates } from './grocery.flow'
import * as orders from './orders.service'
import { averageRating, dayRange, taxSplit, toStoreSales, totals } from './totals'

const module = 'grocery'

/* ---------- Order lists ---------- */

const inStatus = (status: GroceryState): Prisma.GroceryOrderWhereInput => ({ order: { status } })
const lists: Record<DeskList, Prisma.GroceryOrderWhereInput> = {
  all: {},
  live: { order: { status: { notIn: finalStates } } },
  created: inStatus('created'),
  confirmed: inStatus('confirmed'),
  preparing: inStatus('preparing'),
  ready_for_pickup: inStatus('ready_for_pickup'),
  with_delivery_partner: inStatus('reached_pickup'),
  picked_up: { order: { status: { in: ['picked_up', 'reached_drop'] } } },
  delivered: inStatus('delivered'),
  cancelled: { order: { status: { in: cancelledStates } } },
  cancelled_by_customer: inStatus('cancelled_by_customer'),
  payment_due: { paymentStatus: 'due' },
  paid: { paymentStatus: 'paid' },
  cash: { paymentMethod: 'cash' },
  payment_failed: { paymentStatus: 'failed' },
  refund_pending: { paymentStatus: 'refund_pending' },
  refunded: { paymentStatus: 'refunded' },
  free_delivery: { order: { status: 'delivered' }, bill: { path: ['waivedDeliveryPaise'], gt: 0 } },
}

/** One page of a list with the admin's filters on it. */
export function findOrders(
  staffId: string,
  { list, search, storeId, paymentStatus, minPaise, maxPaise, page, limit, ...days }: z.infer<typeof findOrdersSchema>
): Promise<OrderPage> {
  const contains = { contains: search, mode: 'insensitive' } as const
  const where: Prisma.GroceryOrderWhereInput = {
    AND: [
      lists[list],
      { storeId, paymentStatus, order: { createdAt: dayRange(days), totalPaise: { gte: minPaise, lte: maxPaise } } },
      search
        ? { OR: [{ number: contains }, { customerName: contains }, { customerPhone: contains }, { store: { name: contains } }] }
        : {},
    ],
  }
  return orders.listPage({ ...orders.adminScope(staffId), where }, page, limit)
}

/* ---------- Report ---------- */

/** Paise add up as whole numbers and leave as a double, which is exact far beyond any total here. */
const sum = (value: Prisma.Sql) => Prisma.sql`COALESCE(SUM(${value}), 0)::float8`
const line = (name: keyof Bill) => sum(Prisma.sql`(g.bill->>${name}::text)::bigint`)

/** How many orders placed in the period are in each status. */
export async function statusCounts({ storeId, ...days }: z.infer<typeof statusCountsQuerySchema>): Promise<Record<string, number>> {
  const rows = await db.order.groupBy({
    by: ['status'],
    where: { module, createdAt: dayRange(days), ...(storeId ? { grocery: { storeId } } : {}) },
    _count: true,
  })
  return Object.fromEntries(rows.map(({ status, _count }) => [status, _count]))
}

/** Money and numbers for the admin's reports. Money is counted from delivered orders placed in the period. */
export async function report(days: DayRange): Promise<GroceryReport> {
  const { gte, lt } = dayRange(days)
  const [byStatus, stores] = await Promise.all([
    statusCounts(days),
    db.$queryRaw<Parameters<typeof toStoreSales>[0][]>`
      SELECT s.id AS "id", s.name AS "name", s.rating_sum AS "ratingSum", s.rating_count AS "ratingCount",
        COUNT(*)::int AS "orders",
        ${sum(Prisma.sql`(SELECT SUM(i.quantity) FROM grocery_order_items i WHERE i.order_id = g.order_id)`)} AS "units",
        ${line('itemsPaise')} AS "itemsPaise", ${line('gstPaise')} AS "gstPaise",
        ${line('deliveryPaise')} AS "deliveryPaise", ${line('waivedDeliveryPaise')} AS "waivedDeliveryPaise",
        ${line('platformFeePaise')} AS "platformFeePaise", ${line('platformFeeGstPaise')} AS "platformFeeGstPaise",
        ${line('roundOffPaise')} AS "roundOffPaise", ${line('totalPaise')} AS "totalPaise",
        ${line('discountPaise')} AS "discountPaise",
        ${sum(Prisma.sql`g.commission_paise`)} AS "commissionPaise"
      FROM grocery_orders g
      JOIN orders o ON o.id = g.order_id
      JOIN grocery_stores s ON s.id = g.store_id
      WHERE o.module = ${module} AND o.status = 'delivered'
        ${gte ? Prisma.sql`AND o.created_at >= ${gte}` : Prisma.empty}
        ${lt ? Prisma.sql`AND o.created_at < ${lt}` : Prisma.empty}
      GROUP BY s.id
      ORDER BY "totalPaise" DESC`,
  ])
  const sums = totals(stores)
  return { byStatus, stores: stores.map(toStoreSales), totals: sums, tax: taxSplit(sums) }
}

/** Every approved store with what it sold in the period, by name. */
export async function sellerSales(days: DayRange): Promise<SellerSales[]> {
  const [{ stores: sold }, stores] = await Promise.all([
    report(days),
    db.groceryStore.findMany({ where: { approvalStatus: 'approved' }, include: { _count: { select: { products: true } } }, orderBy: { name: 'asc' }, take: 1000 }),
  ])
  const byId = new Map(sold.map((store) => [store.id, store]))
  return stores.map((store) => ({
    ...totals([]),
    id: store.id,
    name: store.name,
    rating: averageRating(store.ratingSum, store.ratingCount),
    ratingCount: store.ratingCount,
    ...byId.get(store.id),
    image: store.image,
    isActive: store.isActive,
    products: store._count.products,
  }))
}

/* ---------- Dashboard ---------- */

const MONTHS = 12

async function byMonth(): Promise<DeskMonth[]> {
  const months = lastMonths(new Date(), MONTHS)
  const rows = await db.$queryRaw<DeskMonth[]>`
    SELECT TO_CHAR(o.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS "month", COUNT(*)::int AS "orders",
      ${sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN o.total_paise END`)} AS "revenuePaise",
      ${sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN g.commission_paise END`)} AS "commissionPaise"
    FROM orders o
    JOIN grocery_orders g ON g.order_id = o.id
    WHERE o.module = ${module} AND o.created_at >= ${dayRange({ from: `${months[0]}-01` }).gte}
    GROUP BY 1`
  return fillMonths(months, rows, { orders: 0, revenuePaise: 0, commissionPaise: 0 })
}

export async function dashboard(days: DayRange): Promise<DeskSummary> {
  const [sales, months, stores, storeRequests, drivers, driverRequests, products, outOfStock, customers, recent] = await Promise.all([
    report(days),
    byMonth(),
    db.groceryStore.count({ where: { approvalStatus: 'approved' } }),
    db.groceryStore.count({ where: { approvalStatus: 'pending' } }),
    db.driver.count({ where: { status: 'approved' } }),
    db.driver.count({ where: { status: 'pending' } }),
    db.groceryProduct.count({ where: { approvalStatus: 'approved' } }),
    db.groceryPack.count({ where: { stock: 0 } }),
    db.order.groupBy({ by: ['customerId'], where: { module } }),
    db.groceryOrder.findMany({ include: { order: true }, orderBy: { createdAt: 'desc' }, take: 8 }),
  ])
  return {
    byStatus: sales.byStatus,
    totals: sales.totals,
    months,
    now: { stores, storeRequests, drivers, driverRequests, products, outOfStock, customers: customers.length },
    recent: recent.map((row) => ({
      id: row.orderId,
      number: row.number,
      status: row.order.status as GroceryState,
      customerName: row.customerName,
      totalPaise: Number(row.order.totalPaise),
      createdAt: row.createdAt.toISOString(),
    })),
  }
}
