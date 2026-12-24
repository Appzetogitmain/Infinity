import type { z } from 'zod'
import type { Bill } from '@contracts/grocery'
import {
  LIST_CAP,
  type DayRange,
  type GroceryCustomerList,
  type GroceryOrderList,
  type GroceryReport,
  type listGroceryCustomersSchema,
  type listGroceryOrdersSchema,
  type OrderList,
} from '@contracts/grocery/reports'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { cancelledStates } from './grocery.flow'
import * as orders from './orders.service'
import { dayRange, taxSplit, toStoreSales, totals } from './totals'

const module = 'grocery'

/* ---------- Order lists ---------- */

const lists: Record<OrderList, Prisma.GroceryOrderWhereInput> = {
  all: {},
  delivered: { order: { status: 'delivered' } },
  with_delivery_partner: { order: { status: 'reached_pickup' } },
  cancelled: { order: { status: { in: cancelledStates } } },
  cancelled_by_customer: { order: { status: 'cancelled_by_customer' } },
  payment_due: { paymentStatus: 'due' },
  paid: { paymentStatus: 'paid' },
  cash: { paymentMethod: 'cash' },
  free_delivery: { order: { status: 'delivered' }, bill: { path: ['waivedDeliveryPaise'], gt: 0 } },
}

/** The newest orders of one list. One more than the cap is read, to know whether some are left out. */
export async function orderList(
  staffId: string,
  { list, ...days }: z.infer<typeof listGroceryOrdersSchema>
): Promise<GroceryOrderList> {
  const where = { AND: [lists[list], { order: { createdAt: dayRange(days) } }] }
  const rows = await orders.list({ ...orders.adminScope(staffId), where }, { limit: LIST_CAP + 1 })
  return { orders: rows.slice(0, LIST_CAP), hasMore: rows.length > LIST_CAP }
}

/* ---------- Report ---------- */

/** Paise add up as whole numbers and leave as a double, which is exact far beyond any total here. */
const sum = (value: Prisma.Sql) => Prisma.sql`COALESCE(SUM(${value}), 0)::float8`
const line = (name: keyof Bill) => sum(Prisma.sql`(g.bill->>${name}::text)::bigint`)

/** Money and numbers for the admin's reports. Money is counted from delivered orders placed in the period. */
export async function report(days: DayRange): Promise<GroceryReport> {
  const { gte, lt } = dayRange(days)
  const [statuses, stores] = await Promise.all([
    db.order.groupBy({ by: ['status'], where: { module, createdAt: dayRange(days) }, _count: true }),
    db.$queryRaw<Parameters<typeof toStoreSales>[0][]>`
      SELECT s.id AS "id", s.name AS "name", s.rating_sum AS "ratingSum", s.rating_count AS "ratingCount",
        COUNT(*)::int AS "orders",
        ${sum(Prisma.sql`(SELECT SUM(i.quantity) FROM grocery_order_items i WHERE i.order_id = g.order_id)`)} AS "units",
        ${line('itemsPaise')} AS "itemsPaise", ${line('gstPaise')} AS "gstPaise",
        ${line('deliveryPaise')} AS "deliveryPaise", ${line('waivedDeliveryPaise')} AS "waivedDeliveryPaise",
        ${line('platformFeePaise')} AS "platformFeePaise", ${line('platformFeeGstPaise')} AS "platformFeeGstPaise",
        ${line('roundOffPaise')} AS "roundOffPaise", ${line('totalPaise')} AS "totalPaise",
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
  return {
    byStatus: Object.fromEntries(statuses.map(({ status, _count }) => [status, _count])),
    stores: stores.map(toStoreSales),
    totals: sums,
    tax: taxSplit(sums),
  }
}

/* ---------- Customers ---------- */

type CustomerRow = Omit<GroceryCustomerList['customers'][number], 'firstOrderAt'> & { firstOrderAt: Date }

/**
 * Customers who ordered groceries. An account may have no name yet, so the name on the latest order is used then.
 * The search is over the finished rows, so it never changes what is counted for a customer.
 */
export async function customers({ search }: z.infer<typeof listGroceryCustomersSchema>): Promise<GroceryCustomerList> {
  const wanted = `%${search.replace(/[\\%_]/g, '\\$&')}%`
  const rows = await db.$queryRaw<CustomerRow[]>`
    SELECT * FROM (
      SELECT a.id AS "id", a.phone AS "phone",
        COALESCE(NULLIF(a.name, ''), (ARRAY_AGG(g.customer_name ORDER BY o.created_at DESC))[1]) AS "name",
        COUNT(*)::int AS "orders",
        ${sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN o.total_paise END`)} AS "spentPaise",
        MIN(o.created_at) AS "firstOrderAt"
      FROM orders o
      JOIN grocery_orders g ON g.order_id = o.id
      JOIN accounts a ON a.id = o.customer_id
      WHERE o.module = ${module}
      GROUP BY a.id
    ) AS c
    ${search ? Prisma.sql`WHERE c."name" ILIKE ${wanted} OR c."phone" LIKE ${wanted}` : Prisma.empty}
    ORDER BY c."firstOrderAt" DESC
    LIMIT ${LIST_CAP + 1}`
  return {
    customers: rows.slice(0, LIST_CAP).map((row) => ({ ...row, firstOrderAt: row.firstOrderAt.toISOString() })),
    hasMore: rows.length > LIST_CAP,
  }
}
