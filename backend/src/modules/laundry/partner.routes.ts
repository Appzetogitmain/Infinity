import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { reasonSchema, serviceIds } from '@contracts/laundry'
import * as d from '@contracts/laundry/driver'
import * as p from '@contracts/laundry/partner'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { uploadSingle } from '@/middleware/upload'
import { parse } from '@/utils/parse'
import { acceptInvite, accessOf, invites, knowsShop, listStaff, needs, removeStaff, saveStaff } from './access'
import * as admin from './admin.service'
import * as claims from './claims.service'
import * as counter from './counter.service'
import * as coupons from './coupons.service'
import * as dispatch from './dispatch.service'
import { earnings } from './money.service'
import { report } from './figures'
import { idOf, keyOf, param, savePhoto, send } from './send'
import * as plans from './plans.service'
import * as shops from './shops.service'
import * as work from './work.service'

/** The Vendor app and `/vendor`. Every route says what the role must allow; the shop itself is checked by `knowsShop`. */

const shop = (req: Request) => param(req, 'shopId')
const reason = (req: Request) => parse(reasonSchema, req.body).reason
const code = z.object({ count: z.number().int().min(1).max(30), operation: z.uuid() })
const search = z.object({ search: z.string().trim().max(60).default('') })
/** A rider of the shop has journeys of their own. The owner and the managers have none. */
const rider = (res: Response) => ({ staffId: accessOf(res).staffId ?? accessOf(res).accountId })

const shopRoutes = Router({ mergeParams: true })
  .use(knowsShop)
  // The business
  .get('/', send((req, res) => shops.getOwn(shop(req), accessOf(res).role)))
  .put('/', needs('own'), send((req, res) => shops.update(shop(req), accessOf(res).accountId, accessOf(res).role, parse(p.saveShopSchema, req.body))))
  .post('/submit', needs('own'), send((req, res) => shops.submit(shop(req), accessOf(res).role)))
  .post('/open', needs('manage'), send((req, res) => shops.setOpen(shop(req), accessOf(res).role, parse(p.switchSchema, req.body).isOn)))
  .put('/services', needs('own'), send((req, res) => shops.saveServices(shop(req), accessOf(res).accountId, accessOf(res).role, parse(p.saveServicesSchema, req.body))))
  .get('/rates', needs('orders', 'visit', 'manage'), send((req) => shops.listRates(shop(req))))
  .post('/rates', needs('manage'), send((req) => shops.saveRate(shop(req), null, parse(p.saveRateSchema, req.body)), 201))
  .put('/rates/:id', needs('manage'), send((req) => shops.saveRate(shop(req), idOf(req), parse(p.saveRateSchema, req.body))))
  .get('/plans', needs('orders', 'manage'), send((req) => shops.listPlans(shop(req))))
  .post('/plans', needs('own'), send((req) => shops.savePlan(shop(req), null, parse(p.savePlanSchema, req.body)), 201))
  .put('/plans/:id', needs('own'), send((req) => shops.savePlan(shop(req), idOf(req), parse(p.savePlanSchema, req.body))))
  .post('/plans/:id/sell', needs('counter'), send(async (req, res) => {
    await plans.sell(accessOf(res), idOf(req), parse(p.sellPlanSchema, req.body), keyOf(req))
    return counter.subscribers(shop(req))
  }, 201))
  .get('/closures', needs('orders', 'manage'), send((req) => shops.closures(shop(req))))
  .post('/closures', needs('manage'), send((req) => {
    const { day, reason: why } = parse(p.addClosureSchema, req.body)
    return shops.closeDay(shop(req), day, why)
  }, 201))
  .delete('/closures/:id', needs('manage'), send((req) => shops.openDay(shop(req), idOf(req))))
  .get('/staff', needs('manage'), send((req) => listStaff(shop(req))))
  .post('/staff', needs('manage'), send((req, res) => saveStaff(shop(req), accessOf(res), parse(p.saveStaffSchema, req.body)), 201))
  .delete('/staff/:id', needs('manage'), send((req, res) => removeStaff(shop(req), accessOf(res), idOf(req))))
  .get('/coupons', needs('manage'), send((req) => coupons.list(shop(req))))
  .post('/coupons', needs('own'), send((req, res) => coupons.save(shop(req), accessOf(res).accountId, null, parse(p.saveCouponSchema, req.body)), 201))
  .put('/coupons/:id', needs('own'), send((req, res) => coupons.save(shop(req), accessOf(res).accountId, idOf(req), parse(p.saveCouponSchema, req.body))))
  // The day
  .get('/board', send((_req, res) => counter.board(accessOf(res))))
  .get('/customers', needs('orders'), send((req) => counter.customers(shop(req), parse(search, req.query).search)))
  .get('/subscribers', needs('orders'), send((req) => counter.subscribers(shop(req))))
  .get('/earnings', needs('money'), send((req) => earnings(shop(req))))
  .get('/report', needs('money', 'manage'), send((req) => report(shop(req), parse(p.calendarQuerySchema, req.query))))
  .get('/work', needs('work'), send((_req, res) => work.workboard(accessOf(res))))
  .get('/calendar', needs('visit', 'orders'), send((req, res) => work.calendar(accessOf(res), parse(p.calendarQuerySchema, req.query))))
  .get('/reviews', needs('orders', 'money'), send((req) => shops.reviewsOf(shop(req), 100)))
  .post('/reviews/:id/reply', needs('manage'), send(async (req) => {
    await admin.replyToReview(shop(req), idOf(req), parse(p.shopAnswerSchema, req.body).answer)
    return shops.reviewsOf(shop(req), 100)
  }))
  .get('/claims', needs('orders'), send((req) => claims.listFor({ order: { shopId: shop(req) } })))
  .post('/claims/:id/answer', needs('manage', 'quality'), send((req) => claims.answerByShop(shop(req), idOf(req), parse(p.shopAnswerSchema, req.body).answer)))
  // Orders
  .get('/orders', needs('orders', 'work', 'visit', 'ride'), send((req, res) => work.list(accessOf(res), parse(p.shopListSchema, req.query))))
  .post('/orders', needs('counter'), send((req, res) => counter.walkIn(accessOf(res), parse(p.walkInSchema, req.body), keyOf(req)), 201))
  .get('/orders/:id', needs('orders', 'work', 'visit', 'ride'), send((req, res) => work.get(accessOf(res), idOf(req))))
  .post('/orders/:id/accept', needs('counter', 'manage'), send((req, res) => work.accept(accessOf(res), idOf(req))))
  .post('/orders/:id/decline', needs('counter', 'manage'), send((req, res) => work.decline(accessOf(res), idOf(req), reason(req))))
  .post('/orders/:id/receive', needs('counter', 'inspect'), send((req, res) => {
    const { count, operation } = parse(code, req.body)
    return work.receiveAtCounter(accessOf(res), idOf(req), count, operation)
  }))
  .post('/orders/:id/inspect', needs('inspect', 'visit'), send((req, res) => work.inspect(accessOf(res), idOf(req), parse(p.inspectSchema, req.body))))
  .post('/orders/:id/found', needs('inspect', 'work', 'counter', 'quality'), send((req, res) => work.addFound(accessOf(res), idOf(req), parse(p.addFoundSchema, req.body)), 201))
  .post('/orders/:id/give-back', needs('manage', 'inspect'), send((req, res) => work.giveBack(accessOf(res), idOf(req), reason(req))))
  .post('/orders/:id/start', needs('work', 'inspect'), send((req, res) => work.start(accessOf(res), idOf(req))))
  .post('/orders/:id/items/:itemId/move', needs('work'), send((req, res) => work.moveItem(accessOf(res), idOf(req), param(req, 'itemId'), parse(p.moveItemSchema, req.body))))
  .post('/orders/:id/items/:itemId/check', needs('quality'), send((req, res) => work.checkItem(accessOf(res), idOf(req), param(req, 'itemId'), parse(p.checkItemSchema, req.body))))
  .post('/orders/:id/pack', needs('quality'), send((req, res) => work.pack(accessOf(res), idOf(req), parse(p.packSchema, req.body))))
  .post('/orders/:id/send', needs('counter', 'quality'), send((req, res) => work.sendOut(accessOf(res), idOf(req), parse(p.sendOutSchema, req.body))))
  .post('/orders/:id/due', needs('manage', 'counter'), send((req, res) => {
    const { due, reason: why } = parse(p.newDueSchema, req.body)
    return work.newDue(accessOf(res), idOf(req), due, why)
  }))
  .post('/orders/:id/money', needs('counter', 'visit'), send((req, res) => work.takeMoney(accessOf(res), idOf(req), parse(p.takeMoneySchema, req.body))))
  // Visits and fittings
  .post('/orders/:id/assign', needs('manage'), send((req, res) => work.assign(accessOf(res), idOf(req), parse(p.assignSchema, req.body).staffId)))
  .post('/orders/:id/arrive', needs('visit'), send((req, res) => work.arrive(accessOf(res), idOf(req))))
  .post('/orders/:id/start-visit', needs('visit'), send((req, res) => work.startVisit(accessOf(res), idOf(req), parse(p.startVisitSchema, req.body).code)))
  .post('/orders/:id/finish-visit', needs('visit'), send((req, res) => work.finishVisit(accessOf(res), idOf(req), parse(p.finishVisitSchema, req.body))))
  .post('/orders/:id/appointments', needs('visit', 'counter'), send((req, res) => work.addAppointment(accessOf(res), idOf(req), parse(p.addAppointmentSchema, req.body)), 201))
  .post('/orders/:id/appointments/:appointmentId/close', needs('visit'), send((req, res) => work.closeAppointment(accessOf(res), idOf(req), param(req, 'appointmentId'), parse(p.closeAppointmentSchema, req.body))))
  // Journeys, seen from the shop
  .post('/tasks/:id/give', needs('manage', 'counter'), send((req, res) => work.giveTask(accessOf(res), idOf(req), parse(p.assignSchema, req.body).staffId)))
  .post('/tasks/:id/ask', needs('manage', 'counter'), send((req, res) => work.askAgain(accessOf(res), idOf(req))))
  .post('/tasks/:id/take-in', needs('counter', 'inspect'), send((req, res) => work.takeIn(accessOf(res), idOf(req), parse(p.scanSchema, req.body))))
  .post('/tasks/:id/hand-out', needs('counter', 'quality'), send((req, res) => work.handOut(accessOf(res), idOf(req), parse(p.scanSchema, req.body))))
  .post('/tasks/:id/release', needs('counter'), send((req, res) => {
    const { code: said, operation } = parse(p.releaseSchema, req.body)
    return work.releaseAtCounter(accessOf(res), idOf(req), said, operation)
  }))
  // Journeys of the shop's own rider
  .get('/journeys', needs('ride'), send((req, res) => dispatch.listTasks(rider(res), parse(d.listTasksSchema, req.query))))
  .get('/journeys/:id', needs('ride'), send((req, res) => dispatch.getTask(rider(res), idOf(req))))
  .post('/journeys/:id/move', needs('ride'), send((req, res) => dispatch.moveTask(rider(res), idOf(req), parse(d.moveTaskSchema, req.body))))
  .post('/journeys/:id/fail', needs('ride'), send((req, res) => dispatch.fail(rider(res), idOf(req), parse(d.failTaskSchema, req.body))))
  .post('/journeys/:id/release', needs('ride'), send((req, res) => dispatch.release(rider(res), idOf(req), parse(d.releaseTaskSchema, req.body).reason)))

/** Mounted under /laundry/partner. */
export const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/shops', send((_req, res) => shops.listOwn(accountOf(res))))
  .post('/shops', send((req, res) => shops.create(accountOf(res).id, parse(p.saveShopSchema, req.body)), 201))
  .get('/invites', send((_req, res) => invites(accountOf(res).phone)))
  .post('/invites/:id/accept', send((req, res) => acceptInvite(accountOf(res).phone, idOf(req))))
  .get('/services', send(async () => serviceIds))
  .post('/photos', uploadSingle('file', 'image'), savePhoto('shops'))
  .use('/shops/:shopId', shopRoutes)
