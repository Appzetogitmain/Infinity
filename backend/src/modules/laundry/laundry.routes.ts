import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/laundry'
import * as a from '@contracts/laundry/admin'
import * as b from '@contracts/laundry/board'
import * as d from '@contracts/laundry/driver'
import { saveCouponSchema } from '@contracts/laundry/partner'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { uploadSingle } from '@/middleware/upload'
import { parse } from '@/utils/parse'
import * as admin from './admin.service'
import * as board from './board.service'
import { match, preview } from './cart.service'
import * as claims from './claims.service'
import * as coupons from './coupons.service'
import * as dispatch from './dispatch.service'
import * as measurements from './measurements.service'
import { captainMoney, earnings, recordPayout, shopMoney } from './money.service'
import * as orders from './orders.service'
import { partnerRoutes } from './partner.routes'
import * as plans from './plans.service'
import { idOf, keyOf, savePhoto, send } from './send'
import { getSettings, saveSettings } from './settings.service'
import * as shops from './shops.service'

/** The API of Laundry & Lifestyle (M12), under /api/v1/laundry. */

const me = (res: Response) => accountOf(res).id
const staff = (res: Response) => staffOf(res).id
const point = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) })
const reason = (req: Request) => parse(c.reasonSchema, req.body).reason
const isOn = z.object({ isOn: z.boolean() })
const isOpen = z.object({ group: z.enum(['open', 'closed']).default('open') })

const customerRoutes = Router()
  .use(requireAccount('customer'))
  .get('/home', send((_req, res) => orders.home(me(res))))
  .get('/shops', send((req, res) => shops.find(me(res), parse(c.findShopsSchema, req.query))))
  .get('/match', send((req, res) => match(me(res), parse(c.matchQuerySchema, req.query))))
  .get('/shops/:id', send((req, res) => shops.page(me(res), idOf(req), point.safeParse(req.query).data)))
  .put('/shops/:id/favourite', send((req, res) => shops.setFavourite(me(res), idOf(req), parse(isOn, req.body).isOn)))
  .post('/preview', send((req, res) => preview(me(res), parse(c.cartSchema, req.body))))
  .post('/photos', uploadSingle('file', 'image'), savePhoto('orders'))
  .get('/orders', send((req, res) => orders.list(me(res), parse(c.listOrdersSchema, req.query).group)))
  .post('/orders', send((req, res) => orders.book(me(res), parse(c.bookSchema, req.body), keyOf(req)), 201))
  .get('/orders/:id', send((req, res) => orders.get(me(res), idOf(req))))
  .post('/orders/:id/cancel', send((req, res) => orders.cancel(me(res), idOf(req), reason(req))))
  .post('/orders/:id/ask-back', send((req, res) => orders.askBack(me(res), idOf(req), reason(req))))
  .get('/orders/:id/windows', send((req, res) => orders.windows(me(res), idOf(req))))
  .post('/orders/:id/move', send((req, res) => orders.move(me(res), idOf(req), parse(c.moveOrderSchema, req.body).start)))
  .post('/orders/:id/address', send((req, res) => orders.changeAddress(me(res), idOf(req), parse(c.changeAddressSchema, req.body))))
  .post('/orders/:id/split', send((req, res) => orders.agreeToSplit(me(res), idOf(req))))
  .post('/orders/:id/quotes/:version', send((req, res) => {
    const { version } = parse(z.object({ version: z.coerce.number().int().min(1) }), req.params)
    return orders.answerQuote(me(res), idOf(req), version, parse(c.answerQuoteSchema, req.body))
  }))
  .post('/orders/:id/claims', send((req, res) => claims.make(me(res), idOf(req), parse(c.makeClaimSchema, req.body)), 201))
  .post('/orders/:id/review', send((req, res) => orders.review(me(res), idOf(req), parse(c.rateOrderSchema, req.body)), 201))
  .get('/claims', send((_req, res) => claims.listFor({ customerId: me(res), order: { order: { customerId: me(res) } } })))
  .post('/claims/:id/review', send((req, res) => claims.askReview(me(res), idOf(req), parse(c.askReviewSchema, req.body)), 201))
  .post('/plans/:id/buy', send((req, res) => plans.buy(me(res), idOf(req), parse(c.buyPlanSchema, req.body), keyOf(req)), 201))
  .get('/subscriptions', send((_req, res) => plans.list(me(res))))
  .get('/subscriptions/:id', send((req, res) => plans.get(me(res), idOf(req))))
  .put('/subscriptions/:id/schedule', send((req, res) => plans.schedule(me(res), idOf(req), parse(c.scheduleSchema, req.body))))
  .post('/subscriptions/:id/skip', send((req, res) => {
    const { day, isSkipped } = parse(c.skipSchema, req.body)
    return plans.skip(me(res), idOf(req), day, isSkipped)
  }))
  .post('/subscriptions/:id/pause', send((req, res) => plans.pause(me(res), idOf(req))))
  .post('/subscriptions/:id/resume', send((req, res) => plans.resume(me(res), idOf(req))))
  .post('/subscriptions/:id/cancel', send(async (req, res) => {
    await plans.cancel(idOf(req), { customerId: me(res) }, me(res), reason(req))
    return plans.get(me(res), idOf(req))
  }))
  .get('/measurements', send((_req, res) => measurements.list(me(res))))
  .post('/measurements', send((req, res) => measurements.save(me(res), null, parse(c.saveMeasurementSchema, req.body)), 201))
  .put('/measurements/:id', send((req, res) => measurements.save(me(res), idOf(req), parse(c.saveMeasurementSchema, req.body))))
  .delete('/measurements/:id', send((req, res) => measurements.remove(me(res), idOf(req))))

/** A captain. The addresses have the shape of the other deliveries, and the id is that of the journey. */
const driverRoutes = Router()
  .use(requireAccount('driver'))
  .get('/offers', send((_req, res) => dispatch.offers(me(res))))
  .get('/orders', send((req, res) => dispatch.listTasks({ driverId: me(res) }, parse(d.listTasksSchema, req.query))))
  .get('/orders/:id', send((req, res) => dispatch.getTask({ driverId: me(res) }, idOf(req))))
  .post('/orders/:id/accept', send((req, res) => dispatch.accept(me(res), idOf(req))))
  .post('/orders/:id/move', send((req, res) => dispatch.moveTask({ driverId: me(res) }, idOf(req), parse(d.moveTaskSchema, req.body))))
  .post('/orders/:id/fail', send((req, res) => dispatch.fail({ driverId: me(res) }, idOf(req), parse(d.failTaskSchema, req.body))))
  .post('/orders/:id/release', send((req, res) => dispatch.release({ driverId: me(res) }, idOf(req), parse(d.releaseTaskSchema, req.body).reason)))
  .post('/photos', uploadSingle('file', 'image'), savePhoto('orders'))

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/board', send((req) => board.board(parse(b.boardQuerySchema, req.query))))
  .get('/board/trends', send((req) => board.trends(parse(b.trendsQuerySchema, req.query).city)))
  .get('/board/profit', send((req) => board.profit(parse(b.profitQuerySchema, req.query))))
  .get('/payments', send((req) => board.payments(parse(b.paymentsQuerySchema, req.query))))
  .get('/shops', send(() => shops.adminList()))
  .post('/shops/:id/answer', send((req, res) => shops.answer(idOf(req), staff(res), parse(a.answerShopSchema, req.body))))
  .post('/shops/:id/services/:service', send((req, res) => {
    const { service } = parse(z.object({ service: z.enum(c.serviceIds) }), { service: req.params.service })
    return shops.answerService(idOf(req), service, staff(res), parse(a.answerServiceSchema, req.body))
  }))
  .get('/orders', send((req) => admin.orders(parse(a.adminListSchema, req.query))))
  .get('/orders/:id', send((req, res) => admin.order(staff(res), idOf(req))))
  .post('/orders/:id/handover', send((req, res) => admin.supportHandover(staff(res), idOf(req), parse(a.supportHandoverSchema, req.body))))
  .get('/tasks', send(() => admin.tasks()))
  .get('/tasks/history', send((req) => admin.taskHistory(parse(a.taskHistoryQuerySchema, req.query))))
  .get('/tasks/:id/drivers', send((req) => admin.freeDrivers(idOf(req))))
  .post('/tasks/:id/assign', send((req, res) => {
    const { driverId, note } = parse(a.assignTaskSchema, req.body)
    return admin.assignTask(staff(res), idOf(req), driverId, note)
  }))
  .post('/tasks/:id/ask', send((req, res) => admin.askAgain(staff(res), idOf(req))))
  .get('/claims', send((req, res) => claims.adminList(staff(res), parse(isOpen, req.query).group === 'open')))
  .post('/claims/:id/take', send((req, res) => claims.take(staff(res), idOf(req))))
  .post('/claims/:id/decide', send((req, res) => claims.decide(staff(res), idOf(req), parse(a.decideClaimSchema, req.body))))
  .post('/claims/:id/close', send((req, res) => claims.close(staff(res), idOf(req))))
  .get('/money', send(() => shopMoney()))
  .get('/money/:id', send((req) => earnings(idOf(req))))
  .post('/money/:id/payouts', send((req, res) => recordPayout(idOf(req), staff(res), parse(a.recordPayoutSchema, req.body)), 201))
  .get('/captains', send((req) => {
    const { from, to } = parse(a.rangeSchema, req.query)
    return captainMoney(from, to)
  }))
  .get('/subscriptions', send(() => admin.subscriptions()))
  .post('/subscriptions/:id/cancel', send(async (req, res) => {
    await plans.cancel(idOf(req), {}, staff(res), reason(req))
    return admin.subscriptions()
  }))
  .get('/coupons', send(() => coupons.list(null)))
  .post('/coupons', send((req, res) => coupons.save(null, staff(res), null, parse(saveCouponSchema, req.body)), 201))
  .put('/coupons/:id', send((req, res) => coupons.save(null, staff(res), idOf(req), parse(saveCouponSchema, req.body))))
  .get('/reviews', send(() => admin.reviews()))
  .post('/reviews/:id/hide', send((req, res) => admin.hideReview(staff(res), idOf(req), parse(a.hideSchema, req.body).isHidden)))
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(staff(res), parse(a.settingsSchema, req.body))))

export const laundryRoutes = Router().use('/partner', partnerRoutes).use('/driver', driverRoutes).use('/admin', adminRoutes).use(customerRoutes)
