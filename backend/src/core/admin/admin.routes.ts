import { Router } from 'express'
import { db } from '../../config/database'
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
  .get('/overview', requireStaff('admin'), async (_req, res) => {
    const [orders, categories, staff, modules] = await Promise.all([
      db.order.count(),
      db.category.count(),
      db.adminUser.count({ where: { isActive: true } }),
      getModuleFlags(),
    ])
    res.json({ success: true, data: { orders, categories, staff, modules } })
  })
