import type { RequestHandler } from 'express'
import { cancelSchema } from '@contracts/pet-care'
import { decisionSchema } from '@contracts/accounts'
import { declineSchema, PAPER_MAX_MB } from '@contracts/pet-care/partner'
import type { Going } from '@contracts/pet-care/features'
import * as c from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import { accountOf } from '@/core/auth/accounts'
import { uploadSingle } from '@/middleware/upload'
import { parse } from '@/utils/parse'
import { momentOf, plusMinutes, today } from './days'
import type { PetFeature } from './features'
import { sendPaper } from './files'
import { featureRouter, keyOf, me, param, provider, send, staff } from './send'
import * as browse from './shop.browse'
import * as notes from './shop.notes'
import * as offers from './shop.offers'
import * as orders from './shop.orders'
import * as products from './shop.products'
import * as returns from './shop.returns'
import * as safety from './shop.safety'
import { statusOf } from './shop.view'

/** Pet food (M08-F08) and accessories (M08-F09): the routes, and what the first pages show. */

const customer = featureRouter()
  .get('/shop/products', send((req, res) => browse.browse(me(res), parse(c.browseProductsSchema, req.query))))
  .get('/shop/products/:id', send((req, res) => browse.productPage(me(res), param(req, 'id'), parse(c.productPageQuerySchema, req.query).petId)))
  .get('/shop/vet-notes', send((req, res) => notes.listNotes(me(res), parse(c.vetNotesQuerySchema, req.query).petId)))
  .post(
    '/shop/vet-notes',
    uploadSingle('file', 'document', PAPER_MAX_MB),
    send((req, res) => notes.addNote(me(res), parse(c.uploadVetNoteSchema, req.body), req.file), 201)
  )
  .post('/shop/quote', send((req, res) => browse.quote(me(res), parse(c.quoteShopSchema, req.body))))
  .post('/shop/orders', send((req, res) => orders.buy(accountOf(res), parse(c.buyProductsSchema, req.body), keyOf(req)), 201))
  .get('/shop/orders', send((_req, res) => orders.listOrders({ customerId: me(res) })))
  .get('/shop/orders/:id', send((req, res) => orders.getOrder(param(req, 'id'), { customerId: me(res) })))
  .post('/shop/orders/:id/cancel', send((req, res) => orders.cancelOwn(me(res), param(req, 'id'), parse(cancelSchema, req.body).reason)))
  .post('/shop/orders/:id/return', send((req, res) => returns.ask(me(res), param(req, 'id'), parse(c.askReturnSchema, req.body))))
  .post('/shop/orders/:id/safety', send((req, res) => safety.report(me(res), param(req, 'id'), parse(c.safetyReportInputSchema, req.body)), 201))
  .post('/shop/orders/:id/review', send((req, res) => orders.review(me(res), param(req, 'id'), parse(c.shopReviewSchema, req.body)), 201))

const step = (req: Parameters<typeof provider>[0], res: Parameters<typeof me>[0]) => ({ actorId: me(res), providerId: provider(req), id: param(req, 'id') })
const sellerNote: RequestHandler = async (req, res, next) => sendPaper(res, next, await orders.noteFile(me(res), param(req, 'id'), { providerId: provider(req) }))
const partner = featureRouter()
  .get('/shop/terms', send((req) => offers.getTerms(provider(req))))
  .put('/shop/terms', send((req) => offers.saveTerms(provider(req), parse(c.shopTermsSchema, req.body))))
  .get('/shop/catalogue', send((req) => products.catalogue(provider(req), parse(c.catalogueQuerySchema, req.query))))
  .post('/shop/products', send((req) => products.suggest(provider(req), parse(c.productInputSchema, req.body)), 201))
  .get('/shop/offers', send((req) => offers.listOffers(provider(req))))
  .put('/shop/offers', send((req) => offers.saveOffer(provider(req), parse(c.offerInputSchema, req.body))))
  .post('/shop/offers/:id/batches', send((req) => offers.addBatch(provider(req), param(req, 'id'), parse(c.batchInputSchema, req.body)), 201))
  .put('/shop/batches/:id', send((req) => offers.changeBatch(provider(req), param(req, 'id'), parse(c.changeBatchSchema, req.body))))
  .get('/shop/orders', send((req) => orders.listOrders({ providerId: provider(req) }, parse(c.listShopOrdersSchema, req.query).status)))
  .get('/shop/orders/:id', send((req) => orders.getOrder(param(req, 'id'), { providerId: provider(req) })))
  /** The button of the push card. The order is packed in the app. */
  .post('/shop/orders/:id/seen', send((req) => orders.getOrder(param(req, 'id'), { providerId: provider(req) })))
  .get('/shop/orders/:id/vet-note', sellerNote)
  .post('/shop/orders/:id/pack', send((req, res) => orders.pack(step(req, res), parse(c.packOrderSchema, req.body))))
  .post('/shop/orders/:id/ship', send((req, res) => orders.ship(step(req, res), parse(c.shipOrderSchema, req.body))))
  .post('/shop/orders/:id/delivered', send((req, res) => orders.delivered(step(req, res))))
  /** The carrier brought it back without delivering it. */
  .post('/shop/orders/:id/came-back', send((req, res) => orders.cameBack(step(req, res), parse(declineSchema, req.body).reason)))
  .post('/shop/orders/:id/reject', send((req, res) => orders.giveUp(step(req, res), 'rejected', parse(declineSchema, req.body).reason)))
  .post('/shop/orders/:id/cancel', send((req, res) => orders.giveUp(step(req, res), 'cancelled', parse(declineSchema, req.body).reason)))
  .post('/shop/orders/:id/answer-return', send((req, res) => returns.answer(me(res), provider(req), param(req, 'id'), parse(c.answerReturnSchema, req.body))))
  .get('/shop/returns', send((req) => returns.stats(provider(req))))

const adminNote: RequestHandler = async (req, res, next) => sendPaper(res, next, await orders.noteFile(staff(res), param(req, 'id'), null))
const admin = featureRouter()
  .get('/shop/products', send((req) => products.listForAdmin(parse(c.listProductsSchema, req.query).status)))
  .post('/shop/products', send((req, res) => products.addForAdmin(staff(res), parse(c.productInputSchema, req.body)), 201))
  .put('/shop/products/:id', send((req, res) => products.changeForAdmin(staff(res), param(req, 'id'), parse(c.productInputSchema, req.body))))
  .post('/shop/products/:id/decision', send((req, res) => products.decide(staff(res), param(req, 'id'), parse(decisionSchema, req.body))))
  .get('/shop/orders', send((req) => orders.listOrders(null, parse(c.listShopOrdersSchema, req.query).status)))
  .post('/shop/orders/:id/cancel', send((req, res) => orders.cancelForAdmin(staff(res), param(req, 'id'), parse(c.endShopOrderSchema, req.body))))
  .get('/shop/orders/:id/vet-note', adminNote)
  .get('/shop/safety', send(() => safety.listReports()))
  .post('/shop/safety/:id/close', send((req, res) => safety.closeReport(staff(res), param(req, 'id'), parse(c.closeReportSchema, req.body).resolution)))
  .post('/shop/batches/:id/stop', send((req, res) => offers.stopBatch(staff(res), param(req, 'id'), parse(c.stopBatchSchema, req.body))))

/* ---------- The first pages ---------- */

const words: Record<c.ShopOrderState, string> = {
  awaiting_payment: 'Waiting for the payment', placed: 'Paid', packed: 'Packed', shipped: 'On the way', delivered: 'Delivered', return_requested: 'Return asked', returned: 'Returned',
  completed: 'Finished', rejected: 'Seller could not send it', cancelled: 'Cancelled',
}
const date = (at: Date) => at.toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const titleOf = (lines: { name: string }[]) => `${lines[0]?.name ?? 'Shop order'}${lines.length > 1 ? ` and ${lines.length - 1} more` : ''}`
const tones: Partial<Record<c.ShopOrderState, Going['tone']>> = { delivered: 'done', completed: 'done', returned: 'done', rejected: 'off', cancelled: 'off' }

async function going(customerId: string): Promise<Going[]> {
  const rows = await db.petShopOrder.findMany({ where: { order: { customerId } }, include: { order: true, provider: true, lines: true }, orderBy: { createdAt: 'desc' }, take: 100 })
  return rows.map((row) => {
    const status = statusOf(row)
    const tone = tones[status] ?? 'live'
    const isUnpaid = status === 'awaiting_payment' && !row.paidOnlinePaise
    return {
      feature: 'shop', id: row.orderId, title: titleOf(row.lines), line: `${row.provider.name} · ${date(row.createdAt)}`, label: words[status], at: row.createdAt.toISOString(), tone,
      isCurrent: tone === 'live', ask: isUnpaid ? `${rupees(Number(row.order.totalPaise))} to pay` : '',
    }
  })
}

const open = ['placed', 'packed', 'shipped', 'return_requested'] as const
async function work(providerId: string) {
  const [rows, ended] = await Promise.all([
    db.petShopOrder.findMany({
      where: { providerId, order: { status: { in: [...open] } } }, include: { order: true, lines: true, shopReturn: true }, orderBy: { createdAt: 'asc' }, take: 200,
    }),
    db.petShopOrder.findMany({ where: { providerId, deliveredAt: { gte: momentOf(today(), '00:00') }, order: { status: 'delivered' } }, include: { order: true, lines: true, shopReturn: true }, take: 50 }),
  ])
  return [...rows, ...ended].map((row) => {
    const status = statusOf(row)
    const back = status === 'return_requested' ? row.shopReturn : null
    const asks = back?.status === 'requested'
    return {
      feature: 'shop' as const, id: row.orderId, title: titleOf(row.lines), line: `${row.customerName} · ${date(row.createdAt)}`, at: row.createdAt.toISOString(),
      label: { placed: 'Pack it', packed: 'Send it', shipped: 'On the way', delivered: 'Delivered' }[status as string] ?? (asks ? 'Answer the return' : 'Waiting for the item'),
      tone: status === 'placed' || asks ? ('warning' as const) : status === 'delivered' ? ('success' as const) : ('info' as const),
      needsAnswer: status === 'placed' || asks,
      isToday: status !== 'shipped' && !(back && !asks),
    }
  })
}

/** An order that is on the way for so long is lost, or its seller forgot to say that it arrived. */
const LOST_DAYS = 14
async function alerts() {
  const [waiting, reports, lost] = await Promise.all([
    db.petProduct.count({ where: { status: 'pending' } }), db.petSafetyReport.count({ where: { status: 'open' } }),
    db.petShopOrder.count({ where: { shippedAt: { lte: plusMinutes(new Date(), -LOST_DAYS * 24 * 60) }, order: { status: 'shipped' } } }),
  ])
  return [
    { feature: 'shop' as const, title: 'Products to check', helper: 'Suggested by sellers', value: waiting, page: 'shop-products', isUrgent: false },
    { feature: 'shop' as const, title: 'Safety reports', helper: 'Food and accessories', value: reports, page: 'shop-orders', isUrgent: true },
    { feature: 'shop' as const, title: 'Late deliveries', helper: `On the way for over ${LOST_DAYS} days`, value: lost, page: 'shop-orders', isUrgent: true },
  ]
}

export const shop: PetFeature = {
  id: 'shop', customer, partner, admin, going, work, alerts,
  order: {
    subject: 'Shop order', is: orders.isShopOrder, due: orders.shopDue, paid: orders.onShopPaid, canRate: ['delivered', 'completed'], earned: orders.shopEarned,
    about: async (id) => {
      const row = await db.petShopOrder.findUnique({ where: { orderId: id }, include: { order: true } })
      return row && { providerId: row.providerId, customerId: row.order.customerId, customerName: row.customerName, status: row.order.status }
    },
  },
  keepLimits: async () => {
    await orders.keepOrderLimits()
    await returns.keepReturnLimits()
  },
}
