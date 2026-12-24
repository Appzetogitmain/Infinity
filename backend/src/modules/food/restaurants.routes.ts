import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { adminCreateRestaurantSchema, adminRestaurantInputSchema } from '@contracts/food/restaurants'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as restaurants from './restaurants-admin.service'

/* The same small helpers as in food.routes. They are not exported there, and that file mounts this one. */

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id

/** For the admin panel. It has no login check of its own: food.routes mounts it after `requireStaff('admin')`. */
export const restaurantAdminRoutes = Router()
  .post('/restaurants', send((req, res) => restaurants.create(staff(res), parse(adminCreateRestaurantSchema, req.body)), 201))
  .get('/restaurants/:id/details', send((req) => restaurants.details(id(req))))
  .put('/restaurants/:id', send((req, res) => restaurants.update(id(req), staff(res), parse(adminRestaurantInputSchema, req.body))))
  .delete('/restaurants/:id', send((req, res) => restaurants.remove(id(req), staff(res))))
