import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/grocery/marketing'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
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
const coupon = (req: Request) => parse(c.couponInputSchema, req.body)
const banner = (req: Request) => parse(c.bannerInputSchema, req.body)
const campaign = (req: Request) => parse(c.campaignInputSchema, req.body)
const cashback = (req: Request) => parse(c.cashbackInputSchema, req.body)

/** What customers may see. Browsing needs no login: mounted with the customer routes of grocery.routes.ts. */
export const marketingPublicRoutes = Router()
  .get('/campaigns', send(() => marketing.liveCampaigns()))
  .get('/banners', send(() => marketing.liveBanners()))
  .get('/stores/:id/coupons', send((req) => marketing.offers(id(req))))

/** It has no login check of its own: mount it in the admin routes of grocery.routes.ts, after requireStaff('admin'). */
export const marketingAdminRoutes = Router()
  .get('/coupons', send(() => marketing.coupons()))
  .post('/coupons', send((req, res) => marketing.saveCoupon(null, staff(res), coupon(req)), 201))
  .put('/coupons/:id', send((req, res) => marketing.saveCoupon(id(req), staff(res), coupon(req))))
  .delete('/coupons/:id', send((req, res) => marketing.removeCoupon(id(req), staff(res))))
  .get('/banners', send(() => marketing.banners()))
  .post('/banners', send((req, res) => marketing.saveBanner(null, staff(res), banner(req)), 201))
  .put('/banners/:id', send((req, res) => marketing.saveBanner(id(req), staff(res), banner(req))))
  .delete('/banners/:id', send((req, res) => marketing.removeBanner(id(req), staff(res))))
  .get('/campaigns', send((req) => marketing.campaigns(parse(c.listCampaignsSchema, req.query).kind)))
  .post('/campaigns', send((req, res) => marketing.saveCampaign(null, staff(res), campaign(req)), 201))
  .put('/campaigns/:id', send((req, res) => marketing.saveCampaign(id(req), staff(res), campaign(req))))
  .delete('/campaigns/:id', send((req, res) => marketing.removeCampaign(id(req), staff(res))))
  .get('/cashback', send(() => marketing.cashbacks()))
  .post('/cashback', send((req, res) => marketing.saveCashback(null, staff(res), cashback(req)), 201))
  .put('/cashback/:id', send((req, res) => marketing.saveCashback(id(req), staff(res), cashback(req))))
  .delete('/cashback/:id', send((req, res) => marketing.removeCashback(id(req), staff(res))))
