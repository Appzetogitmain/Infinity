import { Router } from 'express'
import { z } from 'zod'
import { customerActiveSchema, listCustomersSchema, type Customer, type CustomerDetail } from '@contracts/customers'
import { db } from '../../config/database'
import type { Prisma } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'

const RECENT_ORDERS = 20
const idSchema = z.object({ id: z.uuid() })

/** An account does not link to its orders in the database, so they are counted beside it. */
async function withOrders(accounts: Prisma.AccountGetPayload<object>[]): Promise<Customer[]> {
  const counts = await db.order.groupBy({
    by: ['customerId'],
    where: { customerId: { in: accounts.map(({ id }) => id) } },
    _count: true,
  })
  return accounts.map(({ id, name, phone, email, isActive, createdAt }) => ({
    id, name, phone, email, isActive,
    createdAt: createdAt.toISOString(),
    orders: counts.find((count) => count.customerId === id)?._count ?? 0,
  }))
}

async function detail(id: string): Promise<CustomerDetail> {
  const account = await db.account.findFirst({ where: { id, role: 'customer' } })
  if (!account) throw ApiError.notFound('Customer')
  const [[customer], modules, recent] = await Promise.all([
    withOrders([account]),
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
    const { status, search, offset, limit } = parse(listCustomersSchema, req.query)
    const text = { contains: search, mode: 'insensitive' } as const
    const where: Prisma.AccountWhereInput = {
      role: 'customer',
      ...(status ? { isActive: status === 'active' } : {}),
      ...(search ? { OR: [{ name: text }, { email: text }, { phone: { contains: search } }] } : {}),
    }
    const [accounts, total] = await Promise.all([
      // The id comes last, so accounts made at the same moment never swap between two pages.
      db.account.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: offset, take: limit }),
      db.account.count({ where }),
    ])
    res.json({ success: true, data: { rows: await withOrders(accounts), total } })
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
