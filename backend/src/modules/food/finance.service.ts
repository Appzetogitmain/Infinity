import type { Bill } from '@contracts/food'
import {
  reportStates,
  type ExpenseReport,
  type ExpenseReportQuery,
  type FinanceSummary,
  type GatewayStatus,
  type OrderReport,
  type OrderReportQuery,
  type OrderReportRow,
  type Overview,
  type OverviewQuery,
  type ShopReport,
  type ShopReportQuery,
} from '@contracts/food/finance'
import { isInsidePolygon, type ZonePoint } from '@contracts/food/zones'
import { db } from '@/config/database'
import { getAppSettings } from '@/core/settings/app-settings'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { contains, gatewayState, monthsOfYear, periodRange } from './finance'
import { finalStates } from './food.flow'
import { addUp } from './payouts'
import * as payouts from './payouts.service'
import { sum } from './reports.service'
import { indianDay, openStatuses } from './withdrawals'

/** The admin's payment, finance and report pages. Sums are counted in the database over every matching order. */

const module = 'food'
const bill = (name: keyof Bill) => Prisma.sql`COALESCE((f.bill->>${name}::text)::bigint, 0)`
const tax = Prisma.sql`(${bill('gstPaise')} + ${bill('platformFeeGstPaise')})`
const deliveredAt = Prisma.sql`COALESCE(f.delivered_at, f.created_at)`
const minutes = Prisma.sql`EXTRACT(EPOCH FROM f.delivered_at - f.created_at) / 60`
const isDelivered = Prisma.sql`o.module = ${module} AND o.status = 'delivered'`
const from = Prisma.sql`FROM food_orders f JOIN orders o ON o.id = f.order_id JOIN food_restaurants r ON r.id = f.restaurant_id`

/** " AND at >= start AND at < end", with a side left out when it has no limit. */
function within(at: Prisma.Sql, query: { from?: string; to?: string }) {
  const { start, end } = periodRange(query)
  return Prisma.sql`${start ? Prisma.sql`AND ${at} >= ${start}` : Prisma.empty} ${end ? Prisma.sql`AND ${at} < ${end}` : Prisma.empty}`
}

/** The restaurants that stand inside a zone. */
async function inZone(zoneId?: string) {
  if (!zoneId) return Prisma.empty
  const [zone, shops] = await Promise.all([
    db.foodZone.findUnique({ where: { id: zoneId }, select: { polygon: true } }),
    db.foodRestaurant.findMany({ select: { id: true, latitude: true, longitude: true } }),
  ])
  if (!zone) throw ApiError.validation({ zoneId: 'Choose a zone.' })
  // Zones are checked by the contract before they are saved.
  const polygon = zone.polygon as ZonePoint[]
  const ids = shops.filter((shop) => isInsidePolygon(shop, polygon)).map(({ id }) => id)
  return ids.length ? Prisma.sql`AND r.id = ANY(${ids}::uuid[])` : Prisma.sql`AND FALSE`
}

const asRecord = (rows: { name: string; count: number }[]) => {
  const record: Record<string, number> = {}
  for (const { name, count } of rows) record[name] = (record[name] ?? 0) + count
  return record
}

/* ---------- Orders ---------- */

export async function orderReport(query: OrderReportQuery): Promise<OrderReport> {
  const { by, zoneId, restaurantId, state, paymentStatus, channel, search, page, limit } = query
  const wanted = contains(search)
  const base = Prisma.sql`
    WHERE o.module = ${module}
      ${by === 'delivered' ? Prisma.sql`AND o.status = 'delivered' ${within(deliveredAt, query)}` : within(Prisma.sql`o.created_at`, query)}
      ${await inZone(zoneId)}
      ${restaurantId ? Prisma.sql`AND f.restaurant_id = ${restaurantId}::uuid` : Prisma.empty}
      ${channel ? (channel === 'offline' ? Prisma.sql`AND f.payment_method = 'cash'` : Prisma.sql`AND f.payment_method <> 'cash'`) : Prisma.empty}
      ${search ? Prisma.sql`AND (f.number ILIKE ${wanted} OR f.customer_name ILIKE ${wanted} OR f.customer_phone LIKE ${wanted} OR r.name ILIKE ${wanted})` : Prisma.empty}`
  const where = Prisma.sql`${base}
      ${state ? Prisma.sql`AND o.status IN (${Prisma.join([...reportStates[state]])})` : Prisma.empty}
      ${paymentStatus ? Prisma.sql`AND f.payment_status = ${paymentStatus}` : Prisma.empty}`
  const share = (column: Prisma.Sql) => sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN ${column} END`)

  type Sums = { total: number } & OrderReport['totals'] & Omit<OrderReport['earned'], 'orders'> & { deliveredOrders: number }
  type Found = Omit<OrderReportRow, 'createdAt' | 'deliveredAt'> & { createdAt: Date; deliveredAt: Date | null }
  const [rows, [sums], groups] = await Promise.all([
    db.$queryRaw<Found[]>`
      SELECT o.id AS "id", f.number AS "number", o.created_at AS "createdAt", f.delivered_at AS "deliveredAt", o.status AS "status",
        f.customer_name AS "customerName", f.customer_phone AS "customerPhone", r.id AS "restaurantId", r.name AS "restaurantName",
        f.payment_method AS "paymentMethod", f.payment_status AS "paymentStatus",
        ${bill('itemsPaise')}::float8 AS "itemsPaise", ${bill('packagingPaise')}::float8 AS "packagingPaise",
        ${bill('discountPaise')}::float8 AS "discountPaise", ${tax}::float8 AS "taxPaise",
        ${bill('deliveryPaise')}::float8 AS "deliveryPaise", ${bill('platformFeePaise')}::float8 AS "platformFeePaise",
        ${bill('tipPaise')}::float8 AS "tipPaise", o.total_paise::float8 AS "totalPaise"
      ${from} ${where}
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    db.$queryRaw<Sums[]>`
      SELECT COUNT(*)::int AS "total", ${sum(bill('itemsPaise'))} AS "itemsPaise", ${sum(bill('packagingPaise'))} AS "packagingPaise",
        ${sum(bill('discountPaise'))} AS "discountPaise", ${sum(tax)} AS "taxPaise", ${sum(bill('deliveryPaise'))} AS "deliveryPaise",
        ${sum(bill('platformFeePaise'))} AS "platformFeePaise", ${sum(bill('tipPaise'))} AS "tipPaise",
        ${sum(Prisma.sql`o.total_paise`)} AS "totalPaise",
        COUNT(*) FILTER (WHERE o.status = 'delivered')::int AS "deliveredOrders",
        ${share(Prisma.sql`f.platform_paise`)} AS "platformPaise", ${share(Prisma.sql`f.commission_paise`)} AS "commissionPaise",
        ${share(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise", ${share(Prisma.sql`f.rider_pay_paise`)} AS "riderPaise"
      ${from} ${where}`,
    db.$queryRaw<{ status: string; payment: string; count: number }[]>`
      SELECT o.status AS "status", f.payment_status AS "payment", COUNT(*)::int AS "count" ${from} ${base} GROUP BY 1, 2`,
  ])
  // A sum over no orders is still one row.
  const { total, deliveredOrders, platformPaise, commissionPaise, restaurantPaise, riderPaise, ...totals } = sums!
  return {
    rows: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
    })),
    total,
    totals,
    earned: { orders: deliveredOrders, platformPaise, commissionPaise, restaurantPaise, riderPaise },
    byStatus: asRecord(groups.map(({ status, count }) => ({ name: status, count }))),
    byPayment: asRecord(groups.map(({ payment, count }) => ({ name: payment, count }))),
  }
}

/* ---------- Restaurants ---------- */

const noShopMoney: ShopReport['totals'] = {
  orders: 0, dishes: 0, itemsPaise: 0, packagingPaise: 0, discountPaise: 0, gstPaise: 0, platformFeePaise: 0,
  platformFeeGstPaise: 0, totalPaise: 0, commissionPaise: 0, restaurantPaise: 0, platformPaise: 0,
}

export async function shopReport(query: ShopReportQuery): Promise<ShopReport> {
  const { zoneId, isActive, search } = query
  type Found = Omit<ShopReport['rows'][number], 'rating'> & { ratingSum: number }
  const found = await db.$queryRaw<Found[]>`
    SELECT r.id AS "id", r.name AS "name", r.logo AS "logo", r.is_active AS "isActive", r.commission_bps AS "commissionBps",
      r.rating_sum AS "ratingSum", r.rating_count AS "ratingCount", COUNT(f.order_id)::int AS "orders",
      ${sum(Prisma.sql`(SELECT SUM(i.quantity) FROM food_order_items i WHERE i.order_id = f.order_id)`)} AS "dishes",
      ${sum(bill('itemsPaise'))} AS "itemsPaise", ${sum(bill('packagingPaise'))} AS "packagingPaise",
      ${sum(bill('discountPaise'))} AS "discountPaise", ${sum(bill('gstPaise'))} AS "gstPaise",
      ${sum(bill('platformFeePaise'))} AS "platformFeePaise", ${sum(bill('platformFeeGstPaise'))} AS "platformFeeGstPaise",
      ${sum(Prisma.sql`o.total_paise`)} AS "totalPaise", ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise",
      ${sum(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise", ${sum(Prisma.sql`f.platform_paise`)} AS "platformPaise"
    FROM food_restaurants r
    LEFT JOIN (food_orders f JOIN orders o ON o.id = f.order_id AND ${isDelivered})
      ON f.restaurant_id = r.id ${within(deliveredAt, query)}
    WHERE TRUE
      ${await inZone(zoneId)}
      ${isActive === undefined ? Prisma.empty : Prisma.sql`AND r.is_active = ${isActive}`}
      ${search ? Prisma.sql`AND r.name ILIKE ${contains(search)}` : Prisma.empty}
    GROUP BY r.id
    HAVING r.status = 'approved' OR COUNT(f.order_id) > 0
    ORDER BY "totalPaise" DESC, r.name`
  const rows = found.map(({ ratingSum, ...row }) => ({
    ...row,
    rating: row.ratingCount ? Math.round((ratingSum / row.ratingCount) * 10) / 10 : 0,
  }))
  const amounts = rows.map((row) => Object.fromEntries(Object.keys(noShopMoney).map((key) => [key, row[key as keyof typeof noShopMoney]])))
  return { rows, totals: addUp(noShopMoney, amounts as (typeof noShopMoney)[]) }
}

/* ---------- Expenses ---------- */

/**
 * A coupon and a waived delivery fee are paid by the platform: neither lowers the share of the restaurant or
 * the partner. An order with both is two lines.
 */
export async function expenseReport(query: ExpenseReportQuery): Promise<ExpenseReport> {
  const { type, search, page, limit } = query
  const wanted = contains(search)
  const part = (name: ExpenseReport['rows'][number]['type'], amount: Prisma.Sql, note: Prisma.Sql) => Prisma.sql`
    SELECT o.id AS "orderId", f.number AS "number", ${deliveredAt} AS "at", ${name}::text AS "type", ${note} AS "note",
      f.customer_name AS "customerName", ${amount}::float8 AS "amountPaise"
    FROM food_orders f JOIN orders o ON o.id = f.order_id LEFT JOIN food_coupons c ON c.id = f.coupon_id
    WHERE ${isDelivered} AND ${amount} > 0 ${within(deliveredAt, query)}
      ${search ? Prisma.sql`AND (f.number ILIKE ${wanted} OR f.customer_name ILIKE ${wanted})` : Prisma.empty}`
  const all = Prisma.sql`(
    ${part('coupon_discount', bill('discountPaise'), Prisma.sql`COALESCE(c.code, '')`)}
    UNION ALL
    ${part('free_delivery', bill('waivedDeliveryPaise'), Prisma.sql`''`)}) AS e`
  const only = type ? Prisma.sql`WHERE e."type" = ${type}` : Prisma.empty

  const [rows, groups] = await Promise.all([
    db.$queryRaw<(Omit<ExpenseReport['rows'][number], 'at'> & { at: Date })[]>`
      SELECT e.* FROM ${all} ${only} ORDER BY e."at" DESC, e."orderId", e."type" LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    db.$queryRaw<{ type: keyof ExpenseReport['byType']; count: number; paise: number }[]>`
      SELECT e."type" AS "type", COUNT(*)::int AS "count", ${sum(Prisma.sql`e."amountPaise"`)} AS "paise" FROM ${all} GROUP BY 1`,
  ])
  const byType = { coupon_discount: 0, free_delivery: 0 }
  let total = 0
  let totalPaise = 0
  for (const group of groups) {
    byType[group.type] = group.paise
    if (type && type !== group.type) continue
    total += group.count
    totalPaise += group.paise
  }
  return { rows: rows.map((row) => ({ ...row, at: row.at.toISOString() })), total, totalPaise, byType }
}

/* ---------- Overviews ---------- */

export async function overview(query: OverviewQuery): Promise<Overview> {
  const placed = Prisma.sql`o.module = ${module} ${within(Prisma.sql`o.created_at`, query)}`
  const { start, end } = periodRange(query)
  const today = indianDay(Date.now())
  const yearStart = periodRange({ from: `${today.slice(0, 4)}-01-01` }).start
  const customer = { role: 'customer' }
  const items = { isDeleted: false }

  const [groups, [done], [buyers], months, total, blocked, joined, restaurants, restaurantRequests, riders, riderRequests, itemCount, itemRequests, addons, open] =
    await Promise.all([
      db.$queryRaw<{ status: string; payment: string; isCash: boolean; count: number }[]>`
        SELECT o.status AS "status", f.payment_status AS "payment", f.payment_method = 'cash' AS "isCash", COUNT(*)::int AS "count"
        FROM food_orders f JOIN orders o ON o.id = f.order_id WHERE ${placed} GROUP BY 1, 2, 3`,
      db.$queryRaw<Overview['delivered'][]>`
        SELECT COUNT(*)::int AS "orders", ${sum(Prisma.sql`o.total_paise`)} AS "totalPaise", ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise",
          ${sum(bill('platformFeePaise'))} AS "platformFeePaise", ${sum(bill('deliveryPaise'))} AS "deliveryPaise",
          ${sum(bill('tipPaise'))} AS "tipPaise", ${sum(tax)} AS "taxPaise", ${sum(bill('discountPaise'))} AS "discountPaise",
          ${sum(bill('waivedDeliveryPaise'))} AS "waivedDeliveryPaise", ${sum(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise",
          ${sum(Prisma.sql`f.rider_pay_paise`)} AS "riderPaise", ${sum(Prisma.sql`f.platform_paise`)} AS "platformPaise",
          ${sum(minutes)} AS "minutes", COUNT(*) FILTER (WHERE ${minutes} > 60)::int AS "overAnHour", COUNT(DISTINCT f.driver_id)::int AS "riders"
        FROM food_orders f JOIN orders o ON o.id = f.order_id WHERE ${isDelivered} ${within(deliveredAt, query)}`,
      db.$queryRaw<{ ordered: number; repeat: number }[]>`
        SELECT COUNT(*)::int AS "ordered", COUNT(*) FILTER (WHERE times > 1)::int AS "repeat"
        FROM (SELECT COUNT(*) AS times FROM orders o WHERE ${placed} GROUP BY o.customer_id) AS buyers`,
      db.$queryRaw<Overview['months']>`
        SELECT to_char(${deliveredAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS "month", COUNT(*)::int AS "orders",
          ${sum(Prisma.sql`o.total_paise`)} AS "totalPaise"
        FROM food_orders f JOIN orders o ON o.id = f.order_id WHERE ${isDelivered} AND ${deliveredAt} >= ${yearStart} GROUP BY 1`,
      db.account.count({ where: customer }),
      db.account.count({ where: { ...customer, isActive: false } }),
      db.account.count({ where: { ...customer, createdAt: { gte: start, lt: end } } }),
      db.foodRestaurant.count({ where: { status: 'approved' } }),
      db.foodRestaurant.count({ where: { status: 'pending' } }),
      db.driver.count({ where: { status: 'approved' } }),
      db.driver.count({ where: { status: 'pending' } }),
      db.foodItem.count({ where: { ...items, approvalStatus: 'approved' } }),
      db.foodItem.count({ where: { ...items, approvalStatus: 'pending' } }),
      db.foodAddon.count({ where: { ...items, approvalStatus: 'approved' } }),
      db.order.aggregate({
        where: { module, status: { notIn: finalStates }, food: { paymentMethod: 'cash' } },
        _sum: { totalPaise: true },
      }),
    ])
  return {
    byStatus: asRecord(groups.map(({ status, count }) => ({ name: status, count }))),
    byPayment: asRecord(groups.map(({ payment, count }) => ({ name: payment, count }))),
    offlineOrders: groups.reduce((orders, group) => orders + (group.isCash ? group.count : 0), 0),
    delivered: done!,
    customers: { total, active: total - blocked, blocked, joined, ...buyers! },
    now: {
      restaurants,
      restaurantRequests,
      riders,
      riderRequests,
      items: itemCount,
      itemRequests,
      addons,
      toCollectPaise: Number(open._sum.totalPaise ?? 0),
    },
    months: monthsOfYear(today, months),
  }
}

export async function financeSummary(): Promise<FinanceSummary> {
  const [shops, partners, requests, [sums]] = await Promise.all([
    payouts.restaurants(),
    payouts.drivers(),
    db.foodWithdrawal.aggregate({ where: { status: { in: openStatuses } }, _sum: { amountPaise: true }, _count: true }),
    db.$queryRaw<Omit<FinanceSummary, 'restaurants' | 'riders' | 'requests'>[]>`
      SELECT ${sum(Prisma.sql`o.total_paise`)} AS "collectedPaise", ${sum(tax)} AS "taxPaise",
        ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise", ${sum(Prisma.sql`f.platform_paise`)} AS "platformPaise",
        ${sum(Prisma.sql`o.total_paise - COALESCE(f.restaurant_paise, 0) - f.rider_pay_paise - COALESCE(f.platform_paise, 0)`)} AS "differencePaise"
      FROM food_orders f JOIN orders o ON o.id = f.order_id WHERE ${isDelivered}`,
  ])
  const { tripPayPaise, handedInPaise, paidPaise, owesPaise, duePaise } = partners.totals
  return {
    ...sums!,
    restaurants: shops.totals,
    riders: { earnedPaise: tripPayPaise, handedInPaise, paidPaise, holdingPaise: owesPaise, duePaise },
    requests: { count: requests._count, amountPaise: requests._sum.amountPaise ?? 0 },
  }
}

/* ---------- The payment gateway ---------- */

export async function gatewayStatus(): Promise<GatewayStatus> {
  const [{ canSave, keys }, onlineOrders] = await Promise.all([
    getAppSettings(),
    db.foodOrder.count({ where: { paymentMethod: { not: 'cash' } } }),
  ])
  return { canRead: canSave, ...gatewayState(keys), onlineOrders }
}
