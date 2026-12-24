import { Router, type Request, type RequestHandler, type Response } from 'express'
import * as c from '@contracts/grocery/reports'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as reports from './reports.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.json({ success: true, data })
  }

/**
 * The admin's lists and reports, read from the orders that exist. Nothing here changes anything.
 * It has no login check of its own: mount it in the admin routes of grocery.routes.ts, after requireStaff('admin').
 */
export const adminListRoutes = Router()
  .get('/report', send((req) => reports.report(parse(c.dayRangeSchema, req.query))))
  .get(
    '/lists/orders',
    send((req, res) => reports.orderList(staffOf(res).id, parse(c.listGroceryOrdersSchema, req.query)))
  )
  .get('/lists/customers', send((req) => reports.customers(parse(c.listGroceryCustomersSchema, req.query))))
