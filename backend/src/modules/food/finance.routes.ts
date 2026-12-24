import { Router, type Request, type RequestHandler } from 'express'
import * as c from '@contracts/food/finance'
import { parse } from '@/utils/parse'
import * as finance from './finance.service'
import * as payouts from './payouts.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    res.json({ success: true, data: await run(req) })
  }

/**
 * The admin's payment, finance and report pages. All of them only read.
 * This router has no sign-in check of its own: it is mounted in the admin routes, after `requireStaff('admin')`.
 */
export const financeAdminRoutes = Router()
  .get('/reports/orders', send((req) => finance.orderReport(parse(c.orderReportQuerySchema, req.query))))
  .get('/reports/restaurants', send((req) => finance.shopReport(parse(c.shopReportQuerySchema, req.query))))
  .get('/reports/expenses', send((req) => finance.expenseReport(parse(c.expenseReportQuerySchema, req.query))))
  .get('/reports/overview', send((req) => finance.overview(parse(c.overviewQuerySchema, req.query))))
  .get('/reports/finance', send(() => finance.financeSummary()))
  /** Payments of every restaurant, or every partner, in one list. */
  .get('/payout-entries', send((req) => payouts.entries(parse(c.payoutEntriesQuerySchema, req.query))))
  /** Yes or no for each key. A key itself never leaves the developer panel. */
  .get('/payment-gateway', send(() => finance.gatewayStatus()))
