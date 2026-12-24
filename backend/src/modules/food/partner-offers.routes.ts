import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { couponSwitchSchema, restaurantCouponSchema } from '@contracts/food/partner-offers'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import * as offers from './partner-offers.service'

/**
 * The coupons of one restaurant, for its owner. food.routes.ts mounts this under
 * /partner/restaurants/:restaurantId, after its check that the restaurant is the caller's.
 * Nothing here is reachable without that check.
 */

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const shop = (req: Request) => param(req, 'restaurantId')
const coupon = (req: Request) => parse(restaurantCouponSchema(shop(req)), req.body)

// mergeParams: the restaurant's id is in the path this router is mounted on.
export const partnerOfferRoutes = Router({ mergeParams: true })
  .get('/coupons', send((req) => offers.list(shop(req))))
  .post('/coupons', send((req, res) => offers.save(shop(req), null, accountOf(res).id, coupon(req)), 201))
  .put('/coupons/:id', send((req, res) => offers.save(shop(req), param(req, 'id'), accountOf(res).id, coupon(req))))
  .patch(
    '/coupons/:id',
    send((req, res) =>
      offers.setActive(shop(req), param(req, 'id'), accountOf(res).id, parse(couponSwitchSchema, req.body).isActive)
    )
  )
