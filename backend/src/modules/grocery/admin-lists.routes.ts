import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/grocery/admin-desk'
import { dayRangeSchema } from '@contracts/grocery/reports'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as customers from './customers.service'
import * as live from './live.service'
import * as reports from './reports.service'
import { getBusiness, saveBusiness } from './settings.service'
import { voiceAdminRoutes } from './voice.routes'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id

/**
 * The admin's dashboard, live page, lists, reports, customers and store details.
 * It has no login check of its own: mount it in the admin routes of grocery.routes.ts, after requireStaff('admin').
 */
export const adminListRoutes = Router()
  .get('/dashboard', send((req) => reports.dashboard(parse(dayRangeSchema, req.query))))
  .get('/report', send((req) => reports.report(parse(dayRangeSchema, req.query))))
  .get('/report/statuses', send((req) => reports.statusCounts(parse(c.statusCountsQuerySchema, req.query))))
  .get('/report/sellers', send((req) => reports.sellerSales(parse(dayRangeSchema, req.query))))
  .get('/lists/orders', send((req, res) => reports.findOrders(staff(res), parse(c.findOrdersSchema, req.query))))
  .get('/live', send(() => live.live()))
  .put(
    '/live/stores/:id',
    send((req, res) => live.setAccepting(id(req), staff(res), parse(c.acceptingSchema, req.body).isAcceptingOrders))
  )
  .get('/customers', send((req) => customers.find(parse(c.findCustomersSchema, req.query))))
  .get('/customers/:id', send((req) => customers.detail(id(req))))
  .patch('/customers/:id', send((req, res) => customers.change(id(req), staff(res), parse(c.customerChangeSchema, req.body))))
  .get('/business', send(() => getBusiness()))
  .put('/business', send((req, res) => saveBusiness(parse(c.businessSchema, req.body), staff(res))))
  .use(voiceAdminRoutes)
