import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as prices from '@contracts/grocery/price-runs'
import * as p from '@contracts/grocery/products'
import * as s from '@contracts/grocery/sellers'
import { changeStockSchema, listStockSchema } from '@contracts/grocery/stock'
import { acceptingSchema } from '@contracts/grocery/partner'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as approvals from './approvals.service'
import * as catalog from './catalog.service'
import * as runs from './price-runs.service'
import * as products from './products.service'
import * as sellers from './sellers.service'
import * as stock from './stock.service'
import * as stores from './stores.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id
const productBody = (req: Request) => parse(p.adminProductInputSchema, req.body)

/**
 * The admin's sellers, products, stock and prices.
 * It has no login check of its own: mount it in the admin routes of grocery.routes.ts, after requireStaff('admin').
 */
export const sellerAdminRoutes = Router()
  .get('/sellers', send(() => stores.listAll()))
  .post('/sellers/:id/approve', send((req, res) => sellers.approve(id(req), staff(res))))
  .post('/sellers/:id/reject', send((req, res) => sellers.reject(id(req), staff(res), parse(s.rejectSchema, req.body).reason)))
  .put(
    '/sellers/:id/accepting',
    send((req, res) => sellers.setAccepting(id(req), staff(res), parse(acceptingSchema, req.body).isAcceptingOrders))
  )
  .put(
    '/sellers/:id/commission',
    send((req, res) => sellers.setCommission(id(req), staff(res), parse(s.sellerCommissionSchema, req.body).commissionBps))
  )
  .delete('/sellers/:id', send((req, res) => sellers.remove(id(req), staff(res))))
  .get('/seller-reviews', send(() => sellers.reviews()))
  .get('/sign-up-documents', send(() => sellers.documents()))
  .put('/sign-up-documents', send((req, res) => sellers.saveDocuments(parse(s.signUpDocumentsSchema, req.body), staff(res))))

  .get('/catalog/categories', send(() => products.categories()))
  .delete('/catalog/categories/:id', send((req, res) => products.removeCategory(id(req), staff(res))))
  .get('/catalog/products', send((req) => products.list(parse(p.listAdminProductsSchema, req.query))))
  .post('/catalog/products', send((req, res) => catalog.saveProduct(null, staff(res), productBody(req)), 201))
  .put('/catalog/products/:id', send((req, res) => catalog.saveProduct(id(req), staff(res), productBody(req))))
  .delete('/catalog/products/:id', send((req, res) => products.remove(id(req), staff(res))))

  .get('/product-requests', send(() => approvals.requests()))
  .post('/product-requests/approve-all', send((req, res) => approvals.approveAll(parse(p.approveAllSchema, req.body), staff(res))))
  .post(
    '/product-requests/:id/approve',
    send((req, res) => approvals.approve(id(req), staff(res), parse(p.approveProductSchema, req.body).requestedAt))
  )
  .post(
    '/product-requests/:id/reject',
    send((req, res) => approvals.reject(id(req), staff(res), parse(s.rejectSchema, req.body).reason))
  )

  .get('/stock', send((req) => stock.list(parse(listStockSchema, req.query))))
  .post('/stock', send((req, res) => stock.change(parse(changeStockSchema, req.body), staff(res))))
  .get('/stock/:id/history', send((req) => stock.history(id(req))))

  .get('/price-runs', send(() => runs.history()))
  .post('/price-runs/preview', send((req) => runs.preview(parse(prices.priceScopeSchema, req.body))))
  .post('/price-runs', send((req, res) => runs.apply(parse(prices.applyPricesSchema, req.body), staff(res)), 201))
  .post('/price-runs/:id/revert', send((req, res) => runs.revert(id(req), staff(res))))
