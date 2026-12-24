import { Router, type Request, type RequestHandler } from 'express'
import { z } from 'zod'
import * as c from '@contracts/food/people'
import { parse } from '@/utils/parse'
import * as people from './people.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    res.json({ success: true, data: await run(req) })
  }

const idOf = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id

/**
 * Delivery partners, customers and reviews for the admin. It has no sign-in check of its own: food.routes.ts
 * mounts it in the admin routes, after `requireStaff('admin')`. It only reads.
 */
export const peopleAdminRoutes = Router()
  .get('/people/delivery-partners', send((req) => people.deliveryPartners(parse(c.listDeliveryPartnersSchema, req.query).status)))
  .get('/people/delivery-partners/:id/orders', send((req) => people.deliveryPartnerOrders(idOf(req))))
  .get('/people/customers', send((req) => people.customers(parse(c.listPeopleCustomersSchema, req.query))))
  .get('/people/customers/:id', send((req) => people.customer(idOf(req))))
  .get('/people/reviews', send((req) => people.reviews(parse(c.listPeopleReviewsSchema, req.query))))
