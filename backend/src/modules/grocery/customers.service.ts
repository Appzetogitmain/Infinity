import type { z } from 'zod'
import type { Address } from '@contracts/grocery'
import type { CustomerChange, CustomerDetail, DeskCustomer, findCustomersSchema } from '@contracts/grocery/admin-desk'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { likeText, uniqueAddresses } from './desk.rules'
import { dayRange } from './totals'

/** The customers who ordered groceries. The account itself belongs to the whole app. */

const module = 'grocery'
type Row = Omit<DeskCustomer, 'joinedAt'> & { joinedAt: Date }
const toDto = (row: Row): DeskCustomer => ({ ...row, joinedAt: row.joinedAt.toISOString() })

/** One row for each customer. An account may have no name yet, so the name on the latest order is used then. */
const everyone = Prisma.sql`
  SELECT a.id AS "id", a.phone AS "phone", COALESCE(a.email, '') AS "email", a.is_active AS "isActive",
    COALESCE(NULLIF(a.name, ''), (ARRAY_AGG(g.customer_name ORDER BY o.created_at DESC))[1]) AS "name",
    EXISTS (SELECT 1 FROM grocery_cash_blocks b WHERE b.customer_id = a.id) AS "isCashBlocked",
    COUNT(*)::int AS "orders",
    COALESCE(SUM(CASE WHEN o.status = 'delivered' THEN o.total_paise END), 0)::float8 AS "spentPaise",
    a.created_at AS "joinedAt"
  FROM orders o
  JOIN grocery_orders g ON g.order_id = o.id
  JOIN accounts a ON a.id = o.customer_id
  WHERE o.module = ${module}
  GROUP BY a.id`

const sorts = {
  newest: Prisma.sql`c."joinedAt" DESC`,
  name_asc: Prisma.sql`LOWER(c."name"), c."id"`,
  name_desc: Prisma.sql`LOWER(c."name") DESC, c."id"`,
  orders_asc: Prisma.sql`c."orders", c."id"`,
  orders_desc: Prisma.sql`c."orders" DESC, c."id"`,
}

const between = (column: Prisma.Sql, day: string) => {
  const { gte, lt } = dayRange({ from: day, to: day })
  return Prisma.sql`${column} >= ${gte} AND ${column} < ${lt}`
}

/** The filters are over the finished rows, so they never change what is counted for a customer. */
export async function find({ search, orderedOn, joinedOn, status, sort, first }: z.infer<typeof findCustomersSchema>) {
  const wanted = likeText(search)
  const tests = [
    Prisma.sql`TRUE`,
    ...(search ? [Prisma.sql`(c."name" ILIKE ${wanted} OR c."phone" LIKE ${wanted} OR c."email" ILIKE ${wanted})`] : []),
    ...(status ? [Prisma.sql`c."isActive" = ${status === 'active'}`] : []),
    ...(joinedOn ? [between(Prisma.sql`c."joinedAt"`, joinedOn)] : []),
    ...(orderedOn
      ? [
          Prisma.sql`EXISTS (SELECT 1 FROM orders d WHERE d.customer_id = c."id" AND d.module = ${module}
            AND ${between(Prisma.sql`d.created_at`, orderedOn)})`,
        ]
      : []),
  ]
  const matching = Prisma.sql`FROM (${everyone}) AS c WHERE ${Prisma.join(tests, ' AND ')}`
  const [rows, counted] = await Promise.all([
    db.$queryRaw<Row[]>`SELECT c.* ${matching} ORDER BY ${sorts[sort]} LIMIT ${first}`,
    db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS "total" ${matching}`,
  ])
  return { customers: rows.map(toDto), total: counted[0]?.total ?? 0 }
}

export async function detail(id: string): Promise<CustomerDetail> {
  const [rows, orders] = await Promise.all([
    db.$queryRaw<Row[]>`SELECT c.* FROM (${everyone}) AS c WHERE c."id" = ${id}::uuid`,
    db.groceryOrder.findMany({
      where: { order: { customerId: id } },
      include: { order: true, store: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ])
  const row = rows[0]
  if (!row) throw ApiError.notFound('Customer')
  return {
    ...toDto(row),
    addresses: uniqueAddresses(orders.map((order) => order.address as Address)),
    recent: orders.slice(0, 5).map((order) => ({
      id: order.orderId,
      number: order.number,
      store: order.store.name,
      status: order.order.status,
      totalPaise: Number(order.order.totalPaise),
      createdAt: order.createdAt.toISOString(),
    })),
  }
}

/** Only a customer who ordered groceries can be changed here. */
export async function change(id: string, staffId: string, { isActive, isCashBlocked }: CustomerChange) {
  await detail(id)
  await db.$transaction(async (tx) => {
    if (isActive !== undefined) await tx.account.update({ where: { id, role: 'customer' }, data: { isActive } })
    if (isCashBlocked === true) {
      await tx.groceryCashBlock.createMany({ data: [{ customerId: id, blockedBy: staffId }], skipDuplicates: true })
    }
    if (isCashBlocked === false) await tx.groceryCashBlock.deleteMany({ where: { customerId: id } })
  })
  await recordAudit(staffId, 'grocery.customer.update', 'account', id, {
    ...(isActive === undefined ? {} : { isActive }),
    ...(isCashBlocked === undefined ? {} : { isCashBlocked }),
  })
  return detail(id)
}
