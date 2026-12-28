import { Router } from 'express'
import { z } from 'zod'
import { customerActiveSchema, listCustomersSchema, type Customer, type CustomerDetail } from '@contracts/customers'
import { db } from '../../config/database'
import { Prisma } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'

const RECENT_ORDERS = 20
const idSchema = z.object({ id: z.uuid() })

/** A day as it starts and ends in India. */
const onDay = (column: Prisma.Sql, day: string) => {
  const from = new Date(`${day}T00:00:00+05:30`)
  return Prisma.sql`${column} >= ${from} AND ${column} < ${new Date(from.getTime() + 86_400_000)}`
}

/* An account does not link to its orders in the database, so they are joined here. The id comes last, so
 * accounts that are equal never swap between two pages. */
const sorts = {
  newest: Prisma.sql`a.created_at DESC, a.id DESC`,
  name_asc: Prisma.sql`LOWER(a.name), a.id`,
  name_desc: Prisma.sql`LOWER(a.name) DESC, a.id`,
  orders_asc: Prisma.sql`"orders", a.id`,
  orders_desc: Prisma.sql`"orders" DESC, a.id`,
}

type Row = Omit<Customer, 'createdAt'> & { createdAt: Date }

/** The customers who pass every test, with what they ordered in all modules. */
async function withOrders(where: Prisma.Sql, order = sorts.newest, offset = 0, limit = 1): Promise<Customer[]> {
  const rows = await db.$queryRaw<Row[]>`
    SELECT a.id AS "id", a.name AS "name", a.phone AS "phone", a.email AS "email", a.is_active AS "isActive",
      a.created_at AS "createdAt", COUNT(o.id)::int AS "orders",
      COALESCE(SUM(CASE WHEN o.status IN ('delivered', 'completed') THEN o.total_paise END), 0)::float8 AS "spentPaise"
    FROM accounts a LEFT JOIN orders o ON o.customer_id = a.id
    WHERE ${where}
    GROUP BY a.id
    ORDER BY ${order}
    LIMIT ${limit} OFFSET ${offset}`
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))
}

async function detail(id: string): Promise<CustomerDetail> {
  const account = await db.account.findFirst({ where: { id, role: 'customer' } })
  if (!account) throw ApiError.notFound('Customer')
  const [[customer], modules, recent] = await Promise.all([
    withOrders(Prisma.sql`a.id = ${id}::uuid`),
    db.order.groupBy({ by: ['module'], where: { customerId: id }, _count: true, orderBy: { module: 'asc' } }),
    db.order.findMany({ where: { customerId: id }, orderBy: { createdAt: 'desc' }, take: RECENT_ORDERS }),
  ])
  return {
    ...customer!,
    modules: modules.map((group) => ({ module: group.module, orders: group._count })),
    recentOrders: recent.map((order) => ({
      id: order.id,
      module: order.module,
      status: order.status,
      totalPaise: Number(order.totalPaise),
      createdAt: order.createdAt.toISOString(),
    })),
  }
}

/** The admin panel: the customers of the whole platform. Mounted behind the admin sign-in. */
export const adminCustomerRoutes = Router()
  .get('/', async (req, res) => {
    const { status, search, joinedOn, orderedOn, sort, offset, limit } = parse(listCustomersSchema, req.query)
    // "%" and "_" in what was typed are letters here, not wildcards.
    const wanted = `%${search.replace(/[\\%_]/g, '\\$&')}%`
    const tests = [
      Prisma.sql`a.role = 'customer'`,
      ...(status ? [Prisma.sql`a.is_active = ${status === 'active'}`] : []),
      ...(search ? [Prisma.sql`(a.name ILIKE ${wanted} OR a.email ILIKE ${wanted} OR a.phone LIKE ${wanted})`] : []),
      ...(joinedOn ? [onDay(Prisma.sql`a.created_at`, joinedOn)] : []),
      ...(orderedOn
        ? [Prisma.sql`EXISTS (SELECT 1 FROM orders d WHERE d.customer_id = a.id AND ${onDay(Prisma.sql`d.created_at`, orderedOn)})`]
        : []),
    ]
    const where = Prisma.join(tests, ' AND ')
    const [rows, counted] = await Promise.all([
      withOrders(where, sorts[sort], offset, limit),
      db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS "total" FROM accounts a WHERE ${where}`,
    ])
    res.json({ success: true, data: { rows, total: counted[0]?.total ?? 0 } })
  })
  .get('/:id', async (req, res) => {
    res.json({ success: true, data: await detail(parse(idSchema, req.params).id) })
  })
  /** A blocked account is refused on its next request, in every module. */
  .put('/:id/active', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const { isActive } = parse(customerActiveSchema, req.body)
    const { count } = await db.account.updateMany({ where: { id, role: 'customer' }, data: { isActive } })
    if (!count) throw ApiError.notFound('Customer')
    await recordAudit(staffOf(res).id, isActive ? 'customer.unblock' : 'customer.block', 'account', id)
    res.json({ success: true, data: await detail(id) })
  })
