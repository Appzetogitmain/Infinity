import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { addonInputSchema, availabilitySchema, itemInputSchema } from '@contracts/food'
import { browseCombosSchema, comboActiveSchema, comboInputSchema } from '@contracts/food/combos'
import { approveAllSchema, forRestaurantSchema, itemMarksSchema, store99InputSchema } from '@contracts/food/menu-admin'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as combos from './combos.service'
import * as admin from './menu-admin.service'
import { ownerMenu } from './menu.service'
import { getStore99, saveStore99 } from './store99.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id
const shop = (req: Request) => parse(forRestaurantSchema, req.body).restaurantId

/**
 * Menus of restaurants, the 99 Store and combos, for the admin panel.
 * It has NO sign-in check of its own: mount it in the admin routes, after `requireStaff('admin')`.
 */
export const menuAdminRoutes = Router()
  /** The categories, dishes and add-ons of one restaurant, to fill the forms. */
  .get('/menus/:id', send((req) => ownerMenu(id(req))))
  .post(
    '/items',
    send((req, res) => admin.createItem(shop(req), staff(res), parse(itemInputSchema, req.body), parse(itemMarksSchema, req.body)), 201)
  )
  .put(
    '/items/:id',
    send((req, res) => admin.updateItem(id(req), staff(res), parse(itemInputSchema, req.body), parse(itemMarksSchema, req.body)))
  )
  .put(
    '/items/:id/availability',
    send((req, res) => admin.setItemAvailable(id(req), staff(res), parse(availabilitySchema, req.body).isAvailable))
  )
  .delete('/items/:id', send((req, res) => admin.removeItem(id(req), staff(res))))
  .post('/addons', send((req, res) => admin.createAddon(shop(req), staff(res), parse(addonInputSchema, req.body)), 201))
  .put(
    '/addons/:id',
    send((req, res) => admin.updateAddon(id(req), staff(res), parse(addonInputSchema.extend(availabilitySchema.shape), req.body)))
  )
  .delete('/addons/:id', send((req, res) => admin.removeAddon(id(req), staff(res))))
  /** Approves every dish, add-on and change that waits. */
  .post('/approvals/approve-all', send((req, res) => admin.approveAll(staff(res), parse(approveAllSchema, req.body ?? {}).restaurantId)))
  .get('/store99', send(() => getStore99()))
  .put('/store99', send((req, res) => saveStore99(parse(store99InputSchema, req.body), staff(res))))
  .get('/combos', send(() => combos.list()))
  .post('/combos', send((req, res) => combos.save(null, staff(res), parse(comboInputSchema, req.body)), 201))
  .put('/combos/:id', send((req, res) => combos.save(id(req), staff(res), parse(comboInputSchema, req.body))))
  .patch('/combos/:id', send((req, res) => combos.setActive(id(req), staff(res), parse(comboActiveSchema, req.body).isActive)))
  .delete('/combos/:id', send((req, res) => combos.remove(id(req), staff(res))))

/** For the customer app, without a login. Mount it before the routes that need one. */
export const menuPublicRoutes = Router()
  /** The combos on sale now, of every restaurant or of one. */
  .get('/combos', send((req) => combos.browse(parse(browseCombosSchema, req.query).restaurantId)))
  /** The name, words, banner and price ceiling of the 99 Store, and whether it is open. */
  .get('/store99', send(() => getStore99()))
