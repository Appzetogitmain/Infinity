import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { cashbackInputSchema, couponListedSchema, referralSettingsSchema } from '@contracts/food/marketing'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as coupons from './coupons.service'
import * as marketing from './marketing.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id

/** No sign-in check of its own: food.routes.ts mounts it in the admin routes, after `requireStaff('admin')`. */
export const marketingAdminRoutes = Router()
  .delete('/coupons/:id', send((req, res) => coupons.remove(id(req), staff(res))))
  .put(
    '/coupons/:id/listed',
    send((req, res) => coupons.setListed(id(req), staff(res), parse(couponListedSchema, req.body).isListed))
  )
  .get('/cashback', send(() => marketing.cashbackOffers()))
  .post('/cashback', send((req, res) => marketing.saveCashback(null, staff(res), parse(cashbackInputSchema, req.body)), 201))
  .put('/cashback/:id', send((req, res) => marketing.saveCashback(id(req), staff(res), parse(cashbackInputSchema, req.body))))
  .delete('/cashback/:id', send((req, res) => marketing.removeCashback(id(req), staff(res))))
  .get('/referral-settings', send(() => marketing.referralSettings()))
  .put('/referral-settings', send((req, res) => marketing.saveReferral(parse(referralSettingsSchema, req.body), staff(res))))
