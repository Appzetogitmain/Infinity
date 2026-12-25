import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/grocery/partner'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import * as orders from './orders.service'
import * as partner from './partner.service'
import { withdrawalPartnerRoutes } from './withdrawals.routes'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const me = (res: Response) => accountOf(res).id
const shop = (req: Request) => param(req, 'storeId')
const counter = (req: Request, res: Response) => partner.storeScope(shop(req), me(res))
const productBody = (req: Request) => parse(c.storeProductInputSchema, req.body)

/** Everything under one store is only for its owner. */
const ownsStore: RequestHandler = async (req, res, next) => {
  await partner.ownStore(me(res), shop(req))
  next()
}

/** The seller in the Vendor app. Mounted under /grocery/partner. */
export const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/categories', send(() => partner.categories()))
  .get('/stores', send((_req, res) => partner.listOwn(me(res))))
  .post('/stores', send((req, res) => partner.register(me(res), parse(c.registerStoreSchema, req.body)), 201))
  .use('/stores/:storeId', ownsStore)
  .use('/stores/:storeId', withdrawalPartnerRoutes)
  .put('/stores/:storeId', send((req, res) => partner.updateOwn(me(res), shop(req), parse(c.registerStoreSchema, req.body))))
  .patch(
    '/stores/:storeId/accepting',
    send((req, res) => partner.setAccepting(me(res), shop(req), parse(c.acceptingSchema, req.body).isAcceptingOrders))
  )
  .get('/stores/:storeId/summary', send((req) => partner.summary(shop(req))))
  .get(
    '/stores/:storeId/insights',
    send((req) => partner.insights(shop(req), parse(c.storeInsightsQuerySchema, req.query)))
  )
  .get('/stores/:storeId/products', send((req) => partner.products(shop(req))))
  .post('/stores/:storeId/products', send((req) => partner.createProduct(shop(req), productBody(req)), 201))
  .put(
    '/stores/:storeId/products/:id',
    send((req, res) => partner.changeProduct(shop(req), param(req, 'id'), me(res), productBody(req)))
  )
  .patch(
    '/stores/:storeId/products/:id',
    send((req) => partner.setAvailable(shop(req), param(req, 'id'), parse(c.availabilitySchema, req.body).isAvailable))
  )
  .delete('/stores/:storeId/products/:id', send((req) => partner.removeProduct(shop(req), param(req, 'id'))))
  .patch(
    '/stores/:storeId/packs/:id',
    send((req, res) => partner.setStock(shop(req), param(req, 'id'), me(res), parse(c.packStockSchema, req.body).stock))
  )
  .get(
    '/stores/:storeId/orders',
    send((req, res) => partner.listOrders(shop(req), me(res), parse(c.storeOrdersSchema, req.query)))
  )
  .get('/stores/:storeId/orders/:id', send((req, res) => orders.get(counter(req, res), param(req, 'id'))))
  .post(
    '/stores/:storeId/orders/:id/status',
    send((req, res) => orders.changeStatus(counter(req, res), param(req, 'id'), parse(c.storeStatusSchema, req.body)))
  )
  .post('/stores/:storeId/orders/:id/resend', send((req, res) => orders.resend(counter(req, res), param(req, 'id'))))
