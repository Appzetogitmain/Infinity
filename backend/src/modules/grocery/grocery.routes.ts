import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/grocery'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import { adminListRoutes } from './admin-lists.routes'
import { deliveryAdminRoutes } from './delivery.routes'
import { marketingAdminRoutes, marketingPublicRoutes } from './marketing.routes'
import { partnerExtraRoutes } from './partner-extra.routes'
import { partnerRoutes } from './partner.routes'
import * as catalog from './catalog.service'
import * as extras from './extras.service'
import * as orders from './orders.service'
import { sellerAdminRoutes } from './sellers.routes'
import { getSettings, saveSettings } from './settings.service'
import * as stores from './stores.service'
import { voiceRoutes } from './voice.routes'
import { withdrawalAdminRoutes } from './withdrawals.routes'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })
const storeFilter = z.object({ storeId: z.uuid().optional() })

/* ---------- Customer: browsing needs no login ---------- */

const customer = (res: Response) => orders.customerScope(accountOf(res).id)

const customerRoutes = Router()
  .get('/categories', send(() => catalog.browseCategories()))
  .get('/stores', send((req) => stores.browse(parse(c.browseStoresSchema, req.query))))
  .get('/stores/:id', send((req) => catalog.shelf(id(req))))
  .get('/stores/:id/reviews', send((req) => extras.reviews(id(req))))
  .use(['/quote', '/orders', '/favorites'], requireAccount('customer'))
  .get('/favorites', send((_req, res) => extras.favorites(accountOf(res).id)))
  .put('/favorites', send((req, res) => extras.saveFavorite(accountOf(res).id, parse(c.favoriteSchema, req.body))))
  .delete(
    '/favorites/:kind/:id',
    send((req, res) => extras.removeFavorite(accountOf(res).id, parse(c.favoriteSchema, req.params)))
  )
  .post(
    '/orders/:id/review',
    send((req, res) => extras.addReview(accountOf(res).id, id(req), parse(c.reviewInputSchema, req.body)), 201)
  )
  .post('/quote', send(async (req, res) => (await orders.priceCart(parse(c.cartSchema, req.body), accountOf(res).id)).quote))
  .post(
    '/orders',
    send((req, res) => {
      const { 'idempotency-key': key } = parse(keySchema, req.headers)
      return orders.place(accountOf(res), parse(c.placeGroceryOrderSchema, req.body), key)
    }, 201)
  )
  .get('/orders', send((req, res) => orders.list(customer(res), parse(c.listOrdersSchema, req.query))))
  .get('/orders/:id', send((req, res) => orders.get(customer(res), id(req))))
  .post(
    '/orders/:id/cancel',
    send((req, res) => {
      const { reason } = parse(c.cancelOrderSchema, req.body ?? {})
      return orders.changeStatus(customer(res), id(req), { to: 'cancelled_by_customer', reason })
    })
  )

/* ---------- Delivery partner ---------- */

const driver = (res: Response) => orders.driverScope(accountOf(res).id)

const driverRoutes = Router()
  .use(requireAccount('driver'))
  .get('/offers', send((_req, res) => orders.offers(accountOf(res).id)))
  .post('/orders/:id/accept', send((req, res) => orders.accept(accountOf(res).id, id(req))))
  .get('/orders', send((req, res) => orders.list(driver(res), parse(c.listOrdersSchema, req.query))))
  .get('/orders/:id', send((req, res) => orders.get(driver(res), id(req))))
  .post(
    '/orders/:id/status',
    send((req, res) => orders.changeStatus(driver(res), id(req), parse(c.changeGroceryStatusSchema, req.body)))
  )
  .post(
    '/orders/:id/release',
    send((req, res) => orders.release(accountOf(res).id, id(req), parse(c.cancelOrderSchema, req.body ?? {}).reason))
  )

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id
const admin = (res: Response) => orders.adminScope(staff(res))
const storeBody = (req: Request) => parse(c.storeInputSchema, req.body)
const categoryBody = (req: Request) => parse(c.categoryInputSchema, req.body)
const productBody = (req: Request) => parse(c.productInputSchema, req.body)

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .use(adminListRoutes)
  .use(sellerAdminRoutes)
  .use(deliveryAdminRoutes)
  .use(marketingAdminRoutes)
  .use(withdrawalAdminRoutes)
  .get('/summary', send(() => orders.summary()))
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(parse(c.grocerySettingsSchema, req.body), staff(res))))
  .get('/stores', send(() => stores.listAll()))
  .post('/stores', send((req, res) => stores.save(null, staff(res), storeBody(req)), 201))
  .put('/stores/:id', send((req, res) => stores.save(id(req), staff(res), storeBody(req))))
  .get('/categories', send(() => catalog.allCategories()))
  .post('/categories', send((req, res) => catalog.saveCategory(null, staff(res), categoryBody(req)), 201))
  .put('/categories/:id', send((req, res) => catalog.saveCategory(id(req), staff(res), categoryBody(req))))
  .get('/products', send((req) => catalog.listProducts(parse(storeFilter, req.query).storeId)))
  .post('/products', send((req, res) => catalog.saveProduct(null, staff(res), productBody(req)), 201))
  .put('/products/:id', send((req, res) => catalog.saveProduct(id(req), staff(res), productBody(req))))
  .get('/orders', send((req, res) => orders.list(admin(res), parse(c.listOrdersSchema, req.query))))
  .get('/orders/:id', send((req, res) => orders.get(admin(res), id(req))))
  .post(
    '/orders/:id/status',
    send((req, res) => orders.changeStatus(admin(res), id(req), parse(c.changeGroceryStatusSchema, req.body)))
  )

export const groceryRoutes = Router()
  .use('/admin', adminRoutes)
  .use('/partner', partnerRoutes)
  .use('/partner', partnerExtraRoutes)
  .use('/driver', driverRoutes)
  .use(marketingPublicRoutes)
  .use(voiceRoutes)
  .use(customerRoutes)
