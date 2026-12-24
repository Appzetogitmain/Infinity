import type { z } from 'zod'
import type { Bill, FoodCustomer, FoodReport, listFoodCustomersSchema } from '@contracts/food'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { finalStates } from './food.flow'
import { closedReason } from './hours'

const module = 'food'
const HOUR = 60 * 60_000
const DAY = 24 * HOUR

/** Paise add up as whole numbers and leave as a double, which is exact far beyond any total here. */
export const sum = (value: Prisma.Sql) => Prisma.sql`COALESCE(SUM(${value}), 0)::float8`
const line = (name: keyof Bill) => sum(Prisma.sql`(f.bill->>${name}::text)::bigint`)
const minutes = Prisma.sql`EXTRACT(EPOCH FROM f.delivered_at - f.created_at) / 60`

/** Money and numbers for the admin's reports, counted from delivered orders. */
export async function report(days?: number): Promise<FoodReport> {
  const since = days ? new Date(Date.now() - days * DAY) : new Date(0)
  const delivered = Prisma.sql`o.module = ${module} AND o.status = 'delivered' AND o.created_at >= ${since}`
  const live = { module, status: { notIn: finalStates } }

  const [statuses, restaurants, riders, buyers, customers, newCustomers, due, late, ridersOnline, shops] = await Promise.all([
    db.order.groupBy({ by: ['status'], where: { module, createdAt: { gte: since } }, _count: true }),
    db.$queryRaw<FoodReport['restaurants']>`
      SELECT f.restaurant_id AS "id", r.name AS "name", COUNT(*)::int AS "orders",
        ${sum(Prisma.sql`(SELECT SUM(i.quantity) FROM food_order_items i WHERE i.order_id = f.order_id)`)} AS "dishes",
        ${line('itemsPaise')} AS "itemsPaise", ${line('packagingPaise')} AS "packagingPaise",
        ${line('discountPaise')} AS "discountPaise",
        ${line('gstPaise')} AS "gstPaise", ${line('deliveryPaise')} AS "deliveryPaise",
        ${line('waivedDeliveryPaise')} AS "waivedDeliveryPaise", ${line('platformFeePaise')} AS "platformFeePaise",
        ${line('platformFeeGstPaise')} AS "platformFeeGstPaise", ${line('totalPaise')} AS "totalPaise",
        ${sum(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise", ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise",
        ${sum(Prisma.sql`f.platform_paise`)} AS "platformPaise"
      FROM food_orders f
      JOIN orders o ON o.id = f.order_id
      JOIN food_restaurants r ON r.id = f.restaurant_id
      WHERE ${delivered}
      GROUP BY f.restaurant_id, r.name
      ORDER BY "totalPaise" DESC`,
    db.$queryRaw<FoodReport['riders']>`
      SELECT a.id AS "id", a.name AS "name", a.phone AS "phone", COUNT(*)::int AS "deliveries",
        ${sum(Prisma.sql`f.rider_pay_paise`)} AS "earnedPaise",
        ${sum(Prisma.sql`CASE WHEN f.payment_method = 'cash' THEN o.total_paise END`)} AS "cashPaise",
        ${sum(minutes)} AS "minutes",
        COUNT(*) FILTER (WHERE ${minutes} > 60)::int AS "overAnHour"
      FROM food_orders f
      JOIN orders o ON o.id = f.order_id
      JOIN accounts a ON a.id = f.driver_id
      WHERE ${delivered}
      GROUP BY a.id
      ORDER BY "deliveries" DESC`,
    db.$queryRaw<{ ordered: number; repeat: number }[]>`
      SELECT COUNT(*)::int AS "ordered", COUNT(*) FILTER (WHERE times > 1)::int AS "repeat"
      FROM (SELECT COUNT(*) AS times FROM orders o WHERE ${delivered} GROUP BY o.customer_id) AS buyers`,
    db.account.count({ where: { role: 'customer' } }),
    db.account.count({ where: { role: 'customer', createdAt: { gte: since } } }),
    db.order.aggregate({ where: live, _sum: { totalPaise: true } }),
    db.order.count({ where: { ...live, createdAt: { lt: new Date(Date.now() - HOUR) } } }),
    db.driver.count({ where: { status: 'approved', isOnline: true } }),
    db.foodRestaurant.findMany({ where: { status: 'approved', isActive: true } }),
  ])

  return {
    byStatus: Object.fromEntries(statuses.map(({ status, _count }) => [status, _count])),
    restaurants,
    riders,
    customers: { total: customers, new: newCustomers, ordered: buyers[0]?.ordered ?? 0, repeat: buyers[0]?.repeat ?? 0 },
    now: {
      cashDuePaise: Number(due._sum.totalPaise ?? 0),
      overAnHour: late,
      ridersOnline,
      restaurantsOpen: shops.filter((shop) => !closedReason(shop)).length,
    },
  }
}

/** Everyone with a customer account, with what they ordered here. */
export const customers = ({ blocked, search, before, limit }: z.infer<typeof listFoodCustomersSchema>) => {
  const wanted = `%${search.replace(/[\\%_]/g, '\\$&')}%`
  return db.$queryRaw<(Omit<FoodCustomer, 'createdAt'> & { createdAt: Date })[]>`
    SELECT a.id AS "id", a.name AS "name", a.phone AS "phone", a.is_active AS "isActive", a.created_at AS "createdAt",
      COUNT(o.id)::int AS "orders",
      ${sum(Prisma.sql`CASE WHEN o.status = 'delivered' THEN o.total_paise END`)} AS "spentPaise"
    FROM accounts a
    LEFT JOIN orders o ON o.customer_id = a.id AND o.module = ${module}
    WHERE a.role = 'customer'
      ${blocked ? Prisma.sql`AND NOT a.is_active` : Prisma.empty}
      ${search ? Prisma.sql`AND (a.name ILIKE ${wanted} OR a.phone LIKE ${wanted})` : Prisma.empty}
      ${before ? Prisma.sql`AND a.created_at < ${new Date(before)}` : Prisma.empty}
    GROUP BY a.id
    ORDER BY a.created_at DESC
    LIMIT ${limit}`
}
