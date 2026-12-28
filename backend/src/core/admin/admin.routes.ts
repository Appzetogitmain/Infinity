import { Router } from 'express'
import { overallReportFilterSchema } from '@contracts/admin'
import { db } from '../../config/database'
import { parse } from '../../utils/parse'
import { authRoutes, requireStaff } from '../auth/auth.routes'
import { categoryRoutes } from '../catalog/categories.routes'
import { adminCustomerRoutes } from '../customers/customers.routes'
import { adminDriverRoutes } from '../partners-kyc/drivers'
import { adminPartnerRoutes } from '../partners-kyc/partners.routes'
import { adminWalletRoutes, adminWithdrawalRoutes } from '../payments/withdrawals'
import { getModuleFlags } from '../settings/module-flags'

export const adminRoutes = Router()
  .use(authRoutes('admin'))
  .use('/categories', requireStaff('admin'), categoryRoutes)
  .use('/customers', requireStaff('admin'), adminCustomerRoutes)
  .use('/drivers', requireStaff('admin'), adminDriverRoutes)
  .use('/partners', requireStaff('admin'), adminPartnerRoutes)
  .use('/withdrawals', requireStaff('admin'), adminWithdrawalRoutes)
  .use('/wallets', requireStaff('admin'), adminWalletRoutes)
  .get('/reports/overall', requireStaff('admin'), async (req, res) => {
    const { from, to } = parse(overallReportFilterSchema, req.query)
    const startOf = (day: string) => new Date(`${day}T00:00:00+05:30`)
    const createdAt = {
      ...(from && { gte: startOf(from) }),
      ...(to && { lt: new Date(startOf(to).getTime() + 86_400_000) }),
    }
    const groups = await db.order.groupBy({ by: ['module', 'status'], where: { createdAt }, _count: true, _sum: { totalPaise: true } })
    const modules = [...new Set(groups.map((group) => group.module))].sort().map((module) => {
      const own = groups.filter((group) => group.module === module)
      const done = own.filter((group) => group.status === 'delivered' || group.status === 'completed')
      return {
        module,
        orders: own.reduce((total, group) => total + group._count, 0),
        completed: done.reduce((total, group) => total + group._count, 0),
        cancelled: own.filter((group) => group.status.includes('cancel')).reduce((total, group) => total + group._count, 0),
        salesPaise: done.reduce((total, group) => total + Number(group._sum.totalPaise ?? 0), 0),
      }
    })
    res.json({ success: true, data: { modules } })
  })
  .get('/overview', requireStaff('admin'), async (_req, res) => {
    const [orders, categories, staff, modules] = await Promise.all([
      db.order.count(),
      db.category.count(),
      db.adminUser.count({ where: { isActive: true } }),
      getModuleFlags(),
    ])
    res.json({ success: true, data: { orders, categories, staff, modules } })
  })
