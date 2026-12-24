import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { minimumWithdrawalSchema } from '@contracts/food/finance'
import * as c from '@contracts/food/withdrawals'
import { accountOf } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as withdrawals from './withdrawals.service'

/**
 * Payout requests of restaurants, and the owner's month of sales and tax. food.routes.ts mounts these two
 * routers behind its own sign-in checks; neither is reachable without one.
 */

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string

/* ---------- Restaurant owner ---------- */

const shop = (req: Request) => param(req, 'restaurantId')

/**
 * Mounted at /partner/restaurants/:restaurantId, after the check that the restaurant is the partner's own.
 * Every query below is limited to that restaurant.
 */
export const withdrawalPartnerRoutes =
  // mergeParams: the restaurant's id is in the address this router is mounted at.
  Router({ mergeParams: true })
    /** What is due, what can be asked for, and the requests so far. */
    .get('/withdrawals', send((req) => withdrawals.overview(shop(req))))
    .post(
      '/withdrawals',
      send((req, res) => withdrawals.request(shop(req), accountOf(res).id, parse(c.withdrawalInputSchema, req.body)), 201)
    )
    .post('/withdrawals/:id/cancel', send((req, res) => withdrawals.cancel(shop(req), accountOf(res).id, param(req, 'id'))))
    /** One month of delivered orders: sales, tax, commission and the restaurant's share. */
    .get('/tax-summary', send((req) => withdrawals.taxSummary(shop(req), parse(c.taxSummaryQuerySchema, req.query))))

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id

/** Mounted in the admin routes, after `requireStaff('admin')`. */
export const withdrawalAdminRoutes = Router()
  .get('/withdrawals', send((req) => withdrawals.list(parse(c.listWithdrawalsSchema, req.query))))
  /** The smallest payout a restaurant can ask for. */
  .get('/withdrawals/minimum', send(() => withdrawals.minimum()))
  .put('/withdrawals/minimum', send((req, res) => withdrawals.saveMinimum(parse(minimumWithdrawalSchema, req.body), staff(res))))
  .post('/withdrawals/:id/approve', send((req, res) => withdrawals.approve(param(req, 'id'), staff(res))))
  .post(
    '/withdrawals/:id/reject',
    send((req, res) => withdrawals.reject(param(req, 'id'), staff(res), parse(c.rejectWithdrawalSchema, req.body).reason))
  )
  /** The admin paid outside the app: this adds the payout to the ledger and closes the request. */
  .post(
    '/withdrawals/:id/pay',
    send((req, res) => withdrawals.pay(param(req, 'id'), staff(res), parse(c.payWithdrawalSchema, req.body)))
  )
