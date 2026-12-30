import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/b2b'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as admin from './admin.service'
import * as buyers from './buyers.service'
import * as catalog from './catalog.service'
import * as orders from './orders.service'
import * as promotions from './promotions.service'
import * as purchases from './purchases.service'
import * as rfqs from './rfqs.service'
import * as stock from './stock.service'
import * as suppliers from './suppliers.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const me = (res: Response) => accountOf(res).id
const staff = (res: Response) => staffOf(res).id

/* ---------- The buyer, in the Customer app. Looking around needs no login. ---------- */

const buyerRoutes = Router()
  .get('/home', send(() => catalog.home()))
  .get('/config', send(() => catalog.config()))
  .get('/categories', send(() => catalog.categories(true)))
  .get('/products', send((req) => catalog.products(parse(c.b2bProductQuerySchema, req.query))))
  .get('/products/:id', send((req) => catalog.product(id(req))))
  .get('/suppliers', send((req) => catalog.suppliers(parse(c.b2bSupplierQuerySchema, req.query))))
  .get('/suppliers/:id', send((req) => catalog.supplierPage(id(req))))
  .post('/cart', send((req) => orders.priced(parse(c.b2bCartSchema, req.body))))
  .use(['/buyer', '/orders', '/rfqs', '/quotes'], requireAccount('customer'))
  .get('/buyer', send((_req, res) => buyers.myBuyer(me(res))))
  .put('/buyer', send((req, res) => buyers.saveBuyer(accountOf(res), parse(c.b2bBuyerInputSchema, req.body))))
  .get('/orders', send((_req, res) => orders.buyerOrders(me(res))))
  .post('/orders', send((req, res) => orders.place(me(res), parse(c.b2bPlaceOrderSchema, req.body), key(req)), 201))
  .get('/orders/:id', send((req, res) => orders.buyerOrder(me(res), id(req))))
  .post('/orders/:id/cancel', send((req, res) => orders.buyerCancel(me(res), id(req), parse(c.b2bReasonSchema, req.body).reason)))
  .post('/orders/:id/transfer', send((req, res) => orders.submitTransfer(me(res), id(req), parse(c.b2bTransferSchema, req.body).reference)))
  .post('/orders/:id/received', send((req, res) => orders.received(me(res), id(req))))
  .post('/orders/:id/problem', send((req, res) => orders.notReceived(me(res), id(req), parse(c.b2bReasonSchema, req.body).reason)))
  .post('/orders/:id/review', send((req, res) => orders.review(me(res), id(req), parse(c.b2bReviewInputSchema, req.body))))
  .get('/rfqs', send((_req, res) => rfqs.buyerRfqs(me(res))))
  .post('/rfqs', send((req, res) => rfqs.ask(me(res), parse(c.b2bRfqInputSchema, req.body)), 201))
  .get('/rfqs/:id', send((req, res) => rfqs.buyerRfq(me(res), id(req))))
  .post('/rfqs/:id/close', send((req, res) => rfqs.close(me(res), id(req))))
  .post('/quotes/:id/counter', send((req, res) => rfqs.counter(me(res), id(req), parse(c.b2bCounterSchema, req.body))))
  .post('/quotes/:id/refuse', send((req, res) => rfqs.refuse(me(res), id(req))))
  .post('/quotes/:id/accept', send((req, res) => rfqs.acceptQuote(me(res), id(req), parse(c.b2bAcceptQuoteSchema, req.body), key(req)), 201))

/* ---------- The supplier, in the Vendor app ---------- */

const looking = (res: Response) => suppliers.supplierOf(accountOf(res))
const working = (res: Response) => suppliers.activeSupplier(accountOf(res))

const supplierRoutes = Router()
  .use(requireAccount('partner'))
  .get('/me', send((_req, res) => suppliers.me(accountOf(res))))
  .put('/me', send((req, res) => suppliers.saveMe(accountOf(res), parse(c.b2bSupplierInputSchema, req.body))))
  .post(
    '/photos',
    uploadSingle('file', 'image'),
    send(async (req, res) => {
      await working(res)
      if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
      return suppliers.savePhoto(req.file.buffer)
    }, 201)
  )
  .get('/categories', send(() => catalog.categories(true)))
  .get('/products', send(async (_req, res) => suppliers.products((await looking(res)).id)))
  .put('/products/:id', send(async (req, res) => suppliers.saveListing(await working(res), id(req), parse(c.b2bListingInputSchema, req.body))))
  .get('/shop', send(async (_req, res) => (await looking(res), stock.shop())))
  .post('/shop/cart', send(async (req, res) => (await looking(res), purchases.priced(parse(c.b2bSupplyCartSchema, req.body).items))))
  .get('/purchases', send(async (_req, res) => purchases.mine((await looking(res)).id)))
  .post('/purchases', send(async (req, res) => purchases.place(await working(res), parse(c.b2bPlacePurchaseSchema, req.body), key(req)), 201))
  .get('/purchases/:id', send(async (req, res) => purchases.one((await looking(res)).id, id(req))))
  .post('/purchases/:id/pay', send(async (req, res) => purchases.payFromBalance(await looking(res), id(req))))
  .post('/purchases/:id/transfer', send(async (req, res) => purchases.submitTransfer((await looking(res)).id, id(req), parse(c.b2bTransferSchema, req.body).reference)))
  .post('/purchases/:id/received', send(async (req, res) => purchases.received(await looking(res), id(req))))
  .post('/purchases/:id/problem', send(async (req, res) => purchases.notReceived(await looking(res), id(req), parse(c.b2bReasonSchema, req.body).reason)))
  .post('/purchases/:id/cancel', send(async (req, res) => purchases.cancel(await looking(res), id(req), parse(c.b2bReasonSchema, req.body).reason)))
  .get('/offers', send(async (_req, res) => promotions.list((await looking(res)).id)))
  .post('/offers', send(async (req, res) => promotions.save((await working(res)).id, parse(c.b2bPromotionInputSchema, req.body)), 201))
  .put('/offers/:id', send(async (req, res) => promotions.save((await working(res)).id, parse(c.b2bPromotionInputSchema, req.body), id(req))))
  .delete('/offers/:id', send(async (req, res) => promotions.remove((await working(res)).id, id(req))))
  .get('/rfqs', send(async (_req, res) => rfqs.supplierRfqs((await looking(res)).id)))
  .get('/rfqs/:id', send(async (req, res) => rfqs.supplierRfq((await looking(res)).id, id(req))))
  .put('/rfqs/:id/quote', send(async (req, res) => rfqs.sendQuote(await working(res), id(req), parse(c.b2bQuoteInputSchema, req.body))))
  .post('/rfqs/:id/decline', send(async (req, res) => rfqs.decline(await working(res), id(req))))
  .get('/orders', send(async (_req, res) => orders.supplierOrders((await looking(res)).id)))
  .get('/orders/:id', send(async (req, res) => orders.supplierOrder((await looking(res)).id, id(req))))
  .post('/orders/:id/accept', send(async (req, res) => orders.accept(await working(res), id(req))))
  .post('/orders/:id/refuse', send(async (req, res) => orders.supplierRefuse(await working(res), id(req), parse(c.b2bReasonSchema, req.body).reason)))
  .post('/orders/:id/pack', send(async (req, res) => orders.pack(await working(res), id(req))))
  .post('/orders/:id/arrived', send(async (req, res) => orders.arrived(await working(res), id(req))))
  .post('/orders/:id/dispatch', send(async (req, res) => orders.dispatch(await working(res), id(req), parse(c.b2bDispatchSchema, req.body))))
  .get('/earnings', send((_req, res) => suppliers.earnings(accountOf(res))))
  .post(
    '/withdraw',
    send((req, res) => {
      const { amountPaise, payTo } = parse(c.b2bWithdrawSchema, req.body)
      return suppliers.withdraw(accountOf(res), amountPaise, payTo)
    })
  )

/* ---------- Admin panel ---------- */

const daysSchema = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) })

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/dashboard', send((req) => admin.dashboard(parse(daysSchema, req.query).days)))
  .get('/categories', send(() => catalog.categories()))
  .post('/categories', send((req, res) => catalog.saveCategory(staff(res), parse(c.b2bCategoryInputSchema, req.body)), 201))
  .post('/categories/start', send((_req, res) => catalog.addStartCategories(staff(res))))
  .put('/categories/:id', send((req, res) => catalog.saveCategory(staff(res), parse(c.b2bCategoryInputSchema, req.body), id(req))))
  .get('/banners', send(() => catalog.banners()))
  .post('/banners', send((req, res) => catalog.saveBanner(staff(res), parse(c.b2bBannerInputSchema, req.body)), 201))
  .put('/banners/:id', send((req, res) => catalog.saveBanner(staff(res), parse(c.b2bBannerInputSchema, req.body), id(req))))
  .delete('/banners/:id', send((req, res) => catalog.removeBanner(staff(res), id(req))))
  .get('/buyers', send(() => admin.buyers()))
  .post('/buyers/:id/decision', send((req, res) => admin.decideBuyer(staff(res), id(req), parse(c.b2bDecisionSchema, req.body))))
  .get('/suppliers', send(() => admin.suppliers()))
  .put('/suppliers/:id', send((req, res) => admin.saveSupplier(staff(res), id(req), parse(c.b2bSupplierRulesSchema, req.body))))
  .get('/products', send(() => admin.products()))
  .put('/products/:id', send((req, res) => admin.saveProduct(staff(res), id(req), parse(c.b2bProductRulesSchema, req.body))))
  .get('/stock', send(() => stock.items()))
  .post('/stock', send((req, res) => stock.saveItem(staff(res), parse(c.b2bStockItemInputSchema, req.body)), 201))
  .put('/stock/:id', send((req, res) => stock.saveItem(staff(res), parse(c.b2bStockItemInputSchema, req.body), id(req))))
  .get('/purchases', send(() => purchases.all()))
  .post('/purchases/:id/status', send((req, res) => purchases.adminStatus(staff(res), id(req), parse(c.b2bPurchaseStatusSchema, req.body))))
  .post('/purchases/:id/transfer', send((req, res) => purchases.answerTransfer(staff(res), id(req), parse(c.b2bTransferAnswerSchema, req.body).received)))
  .get('/offers', send(() => promotions.list(null)))
  .post('/offers', send((req, res) => promotions.save(null, parse(c.b2bPromotionInputSchema, req.body), undefined, staff(res)), 201))
  .put('/offers/:id', send((req, res) => promotions.save(null, parse(c.b2bPromotionInputSchema, req.body), id(req), staff(res))))
  .delete('/offers/:id', send((req, res) => promotions.remove(null, id(req), staff(res))))
  .get('/rfqs', send(() => rfqs.adminRfqs()))
  .get('/orders', send(() => orders.adminOrders()))
  .get('/orders/:id', send((req) => orders.adminOrder(id(req))))
  .post(
    '/orders/:id/status',
    send((req, res) => {
      const { to, reason } = parse(c.b2bAdminStatusSchema, req.body)
      return orders.adminStatus(staff(res), id(req), to, reason)
    })
  )
  .post('/orders/:id/transfer', send((req, res) => orders.answerTransfer(staff(res), id(req), parse(c.b2bTransferAnswerSchema, req.body).received)))
  .get('/withdrawals', send((_req, res) => admin.withdrawals(staff(res))))
  .post('/withdrawals/:id', send((req, res) => admin.answerWithdrawal(staff(res), id(req), parse(c.b2bWithdrawalAnswerSchema, req.body))))
  .get('/settings', send(() => catalog.getSettings()))
  .put('/settings', send((req, res) => catalog.saveSettings(staff(res), parse(c.b2bSettingsSchema, req.body))))

export const b2bRoutes = Router().use('/admin', adminRoutes).use('/partner', supplierRoutes).use(buyerRoutes)
