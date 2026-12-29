import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/grocery/withdrawals'
import { accountOf } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as withdrawals from './withdrawals.service'

/** Paying sellers. Neither router has a login check of its own: see where each one must be mounted. */

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const id = (req: Request) => param(req, 'id')
const shop = (req: Request) => param(req, 'storeId')
const staff = (res: Response) => staffOf(res).id
const methodBody = (req: Request) => parse(c.withdrawMethodInputSchema, req.body)

/**
 * Mounted at /partner/stores/:storeId in partner.routes.ts, after `ownsStore`, which checks that the store is the
 * caller's own. Everything below is limited to that store.
 */
export const withdrawalPartnerRoutes =
  // mergeParams: the store's id is in the address this router is mounted at.
  Router({ mergeParams: true })
    .get('/withdrawals', send((req) => withdrawals.overview(shop(req))))
    .post(
      '/withdrawals',
      send((req, res) => withdrawals.request(shop(req), accountOf(res).id, parse(c.withdrawalInputSchema, req.body)), 201)
    )
    .post('/withdrawals/:id/cancel', send((req, res) => withdrawals.cancel(shop(req), accountOf(res).id, id(req))))

/** Mounted in the admin routes of grocery.routes.ts, after `requireStaff('admin')`. */
export const withdrawalAdminRoutes = Router()
  .get('/withdrawals', send((req) => withdrawals.list(parse(c.listWithdrawalsSchema, req.query))))
  .post('/withdrawals/:id/approve', send((req, res) => withdrawals.approve(id(req), staff(res))))
  .post(
    '/withdrawals/:id/reject',
    send((req, res) => withdrawals.reject(id(req), staff(res), parse(c.rejectWithdrawalSchema, req.body).reason))
  )
  .post(
    '/withdrawals/:id/pay',
    send((req, res) => withdrawals.pay(id(req), staff(res), parse(c.payWithdrawalSchema, req.body).reference))
  )
  .get('/withdrawal-settings', send(() => withdrawals.getSettings()))
  .put(
    '/withdrawal-settings',
    send((req, res) => withdrawals.saveSettings(parse(c.sellerWithdrawalSettingsSchema, req.body), staff(res)))
  )
  .get('/settlements', send(() => withdrawals.settlements()))
  .get('/settlements/:storeId', send((req) => withdrawals.paymentsOf(shop(req))))
  .post(
    '/settlements/:storeId',
    send((req, res) => withdrawals.recordPayment(shop(req), staff(res), parse(c.sellerPaymentSchema, req.body)), 201)
  )
  .post(
    '/seller-payments/:id/reverse',
    send((req, res) => withdrawals.reversePayment(id(req), staff(res), parse(c.rejectWithdrawalSchema, req.body).reason))
  )
  .get('/withdraw-methods', send(() => withdrawals.methods()))
  .post('/withdraw-methods', send((req, res) => withdrawals.saveMethod(null, staff(res), methodBody(req)), 201))
  .put('/withdraw-methods/:id', send((req, res) => withdrawals.saveMethod(id(req), staff(res), methodBody(req))))
