import { Router, type Request, type RequestHandler, type Response } from 'express'
import { bulkRulesSchema, dashboardQuerySchema, orderDeskQuerySchema, profitQuerySchema, trendsQuerySchema } from '@contracts/food/order-desk'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as bulk from './bulk.service'
import * as desk from './order-desk.service'
import { adminScope } from './orders.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    res.json({ success: true, data: (await run(req, res)) ?? null })
  }

/**
 * The dashboard, the order lists, bulk orders and live operations of the admin panel.
 * No sign-in check of its own: mount it in the food admin routes, after `requireStaff('admin')`.
 */
export const orderDeskAdminRoutes = Router()
  .get('/dashboard', send((req) => desk.dashboard(parse(dashboardQuerySchema, req.query))))
  .get('/dashboard/tops', send((req) => desk.tops(parse(dashboardQuerySchema, req.query))))
  .get('/dashboard/profit', send((req) => desk.profit(parse(profitQuerySchema, req.query))))
  .get('/dashboard/trends', send((req) => desk.trends(parse(trendsQuerySchema, req.query))))
  .get('/order-desk', send((req, res) => desk.list(adminScope(staffOf(res).id), parse(orderDeskQuerySchema, req.query))))
  .get('/order-desk/drivers', send(() => desk.drivers()))
  .get('/bulk-orders', send(() => bulk.overview()))
  .put('/bulk-orders', send((req, res) => bulk.saveRules(parse(bulkRulesSchema, req.body), staffOf(res).id)))
