import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import * as c from '@contracts/beauty'
import * as a from '@contracts/beauty/admin'
import * as cp from '@contracts/beauty/coupons'
import * as d from '@contracts/beauty/delivery'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as booking from './booking.service'
import * as coupons from './coupons.service'
import * as delivery from './delivery.service'
import { savePhoto } from './photos'
import { tellSalon } from './push'
import * as reports from './reports.service'
import * as sales from './sales.service'
import * as salons from './salons.service'
import { activeBanners, getBanners, getSettings, saveBanners, saveSettings } from './settings.service'
import * as shops from './shop.service'
import * as visits from './visits.service'
import { adminScope, customerScope, getVisit, incomingVisits, listVisits, ownerScope } from './visits.view'
import * as withdrawals from './withdrawals.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }
const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const id = (req: Request) => param(req, 'id')
const item = (req: Request) => param(req, 'itemId')
const me = (res: Response) => accountOf(res).id
const key = (req: Request) =>
  parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const since = (req: Request) => new Date(parse(z.object({ since: z.iso.datetime() }), req.query).since)
const dateSchema = z.object({ date: z.iso.date() })
const statusFilter = z.object({ status: z.enum(c.approvalStatuses).optional() })

/** The phone of the salon rings for every new booking, also when it is confirmed at once. One that waits for a payment rings when it is paid. */
const askSalon = <T extends c.AppointmentDto>(visit: T) => {
  if (visit.status === 'requested' || visit.status === 'confirmed') void tellSalon(visit.id)
  return visit
}

/* ---------- Customer: looking around needs no login ---------- */

const customerRoutes = Router()
  .get('/banners', send(() => activeBanners()))
  .get('/salons', send((req) => salons.browse(parse(c.browseSalonsSchema, req.query))))
  .get('/market', send(async (req) => shops.market(await salons.browse(parse(c.browseSalonsSchema, req.query)))))
  .get('/salons/:id', send((req) => salons.page(id(req))))
  .get('/salons/:id/shop', send((req) => shops.publicShop(id(req))))
  .get('/salons/:id/reviews', send((req) => salons.reviews(id(req))))
  .post('/slots/search', send((req) => booking.searchSlots(parse(c.slotSearchSchema, req.body))))
  .use(['/appointments', '/repairs', '/favorites', '/sales', '/coupons'], requireAccount('customer'))
  .get(
    '/coupons',
    send((req) => {
      const { salonId, usedFor } = parse(cp.listBeautyOffersSchema, req.query)
      return coupons.listOffers(salonId, usedFor)
    })
  )
  .post('/coupons/check', send((req, res) => coupons.checkCoupon(me(res), parse(cp.checkCouponSchema, req.body))))
  .get('/favorites', send((_req, res) => salons.favorites(me(res))))
  .put('/favorites/:id', send((req, res) => salons.saveFavorite(me(res), id(req))))
  .delete('/favorites/:id', send((req, res) => salons.removeFavorite(me(res), id(req))))
  .post(
    '/appointments',
    send(async (req, res) => askSalon(await booking.book(me(res), parse(c.bookVisitSchema, req.body), key(req))), 201)
  )
  // The same search, with the package of this customer.
  .post('/appointments/slots', send((req, res) => booking.searchSlots(parse(c.slotSearchSchema, req.body), me(res))))
  .post('/sales', send((req, res) => sales.buy(me(res), parse(c.buySchema, req.body), key(req)), 201))
  .get('/sales', send((req, res) => sales.listSales(sales.saleOfCustomer(me(res)), parse(c.listSalesSchema, req.query), true)))
  .get('/sales/:id', send((req, res) => sales.getSale(sales.saleOfCustomer(me(res)), id(req), true)))
  .post('/sales/:id/cancel', send((req, res) => sales.cancelSaleAsCustomer(me(res), id(req), parse(c.cancelVisitSchema, req.body ?? {}).reason)))
  .get('/appointments', send((req, res) => listVisits(customerScope(me(res)), parse(c.listVisitsSchema, req.query))))
  .get('/appointments/:id', send((req, res) => visits.customerVisit(me(res), id(req))))
  .get(
    '/appointments/:id/slots',
    send(async (req, res) => {
      await getVisit(customerScope(me(res)), id(req))
      return booking.moveSlots(id(req), parse(dateSchema, req.query).date)
    })
  )
  .post(
    '/appointments/:id/cancel',
    send((req, res) => visits.cancelAsCustomer(me(res), id(req), parse(c.cancelVisitSchema, req.body ?? {}).reason))
  )
  .post(
    '/appointments/:id/move',
    send((req, res) => visits.moveAsCustomer(me(res), id(req), parse(c.moveVisitSchema, req.body)))
  )
  .post(
    '/appointments/:id/move/answer',
    send((req, res) => visits.answerMove(me(res), id(req), parse(c.answerItemSchema, req.body).isAccepted))
  )
  .post(
    '/appointments/:id/items/:itemId/answer',
    send((req, res) => visits.answerItem(me(res), id(req), item(req), parse(c.answerItemSchema, req.body).isAccepted))
  )
  .post(
    '/appointments/:id/review',
    send((req, res) => salons.addReview(me(res), id(req), parse(c.beautyReviewInputSchema, req.body)), 201)
  )
  .post('/repairs/slots', send((req, res) => booking.repairSlots(me(res), parse(c.repairSlotsSchema, req.body))))
  .post('/repairs', send((req, res) => booking.bookRepair(me(res), parse(c.bookRepairSchema, req.body), key(req)), 201))

/* ---------- Salon owner ---------- */

const shop = (req: Request) => param(req, 'salonId')
/** Everything under one salon is only for its owner. */
const ownsSalon: RequestHandler = async (req, res, next) => {
  await salons.ownSalon(me(res), shop(req))
  next()
}

const salonRoutes = Router({ mergeParams: true })
  .use(ownsSalon)
  .put('/', send((req, res) => salons.resubmit(me(res), shop(req), parse(c.salonInputSchema, req.body))))
  .patch('/', send((req) => salons.updateOwn(shop(req), parse(c.salonUpdateSchema, req.body))))
  .put('/clinic', send((req, res) => salons.saveClinic(me(res), shop(req), parse(c.clinicInputSchema, req.body))))
  .get('/shop', send((req) => shops.ownShop(shop(req))))
  .post('/plans', send((req) => shops.savePlan(shop(req), parse(c.planInputSchema, req.body)), 201))
  .put('/plans/:id', send((req) => shops.savePlan(shop(req), parse(c.planInputSchema, req.body), id(req))))
  .post('/products', send((req) => shops.saveProduct(shop(req), parse(c.productInputSchema, req.body)), 201))
  .put('/products/:id', send((req) => shops.saveProduct(shop(req), parse(c.productInputSchema, req.body), id(req))))
  .post('/courses', send((req) => shops.saveCourse(shop(req), parse(c.courseInputSchema, req.body)), 201))
  .put('/courses/:id', send((req) => shops.saveCourse(shop(req), parse(c.courseInputSchema, req.body), id(req))))
  .get('/sales', send((req) => sales.listSales(sales.saleOfSalon(shop(req)), parse(c.listSalesSchema, req.query))))
  .post('/sales/:id/ready', send((req, res) => sales.markReady(me(res), shop(req), id(req))))
  .post('/sales/:id/ask-riders', send((req) => sales.askAgain(shop(req), id(req))))
  .post(
    '/sales/:id/hand-over',
    send((req, res) => {
      const { paidBy, otp } = parse(c.handOverSchema, req.body ?? {})
      return sales.handOver(me(res), shop(req), id(req), paidBy, otp)
    })
  )
  .post('/sales/:id/cancel', send((req, res) => sales.cancelSaleAsSalon(me(res), shop(req), id(req), parse(c.endSaleSchema, req.body).reason)))
  .get('/services', send((req) => salons.listServices(shop(req))))
  .post('/services', send((req) => salons.createService(shop(req), parse(c.serviceInputSchema, req.body)), 201))
  .put('/services/:id', send((req) => salons.updateService(shop(req), id(req), parse(c.serviceInputSchema, req.body))))
  .get('/chairs', send((req) => salons.listChairs(shop(req))))
  .post('/chairs', send((req) => salons.saveChair(shop(req), parse(c.chairInputSchema, req.body)), 201))
  .put('/chairs/:id', send((req) => salons.saveChair(shop(req), parse(c.chairInputSchema, req.body), id(req))))
  .get('/staff', send((req) => salons.listStaff(shop(req))))
  .post('/staff', send((req) => salons.saveStaff(shop(req), parse(c.staffInputSchema, req.body)), 201))
  .put('/staff/:id', send((req) => salons.saveStaff(shop(req), parse(c.staffInputSchema, req.body), id(req))))
  .put(
    '/staff/:id/availability',
    send((req) => salons.setAvailability(shop(req), id(req), parse(c.staffAvailabilitySchema, req.body)))
  )
  .post('/walk-ins', send((req, res) => booking.walkIn(me(res), shop(req), parse(c.walkInSchema, req.body), key(req)), 201))
  .post('/close-day', send((req, res) => visits.closeDay(me(res), shop(req), parse(c.closeDaySchema, req.body))))
  .get('/day', send((req) => visits.salonDay(shop(req), parse(dateSchema, req.query).date)))
  .get('/visits', send((req) => listVisits(ownerScope(shop(req)), parse(c.listVisitsSchema, req.query))))
  .get('/visits/:id', send((req) => getVisit(ownerScope(shop(req)), id(req))))
  .get(
    '/visits/:id/slots',
    send(async (req) => {
      await getVisit(ownerScope(shop(req)), id(req))
      return booking.moveSlots(id(req), parse(dateSchema, req.query).date)
    })
  )
  .post('/visits/:id/status', send((req, res) => visits.salonStep(me(res), shop(req), id(req), parse(c.salonStepSchema, req.body))))
  .post('/visits/:id/move', send((req, res) => visits.moveAsSalon(me(res), shop(req), id(req), parse(c.moveVisitSchema, req.body))))
  .post('/visits/:id/bill', send((req, res) => visits.closeBill(me(res), shop(req), id(req), parse(c.closeBillSchema, req.body))))
  .get('/visits/:id/note', send((req, res) => visits.readNote(me(res), shop(req), id(req))))
  .put('/visits/:id/note', send((req, res) => visits.saveNote(me(res), shop(req), id(req), parse(c.clientNoteInputSchema, req.body))))
  .post('/visits/:id/items', send((req) => visits.proposeItem(shop(req), id(req), parse(c.proposeItemSchema, req.body)), 201))
  .post(
    '/visits/:id/items/:itemId/patch-test',
    send((req, res) => visits.savePatchTest(me(res), shop(req), id(req), item(req), parse(c.patchTestSchema, req.body)))
  )
  .post(
    '/visits/:id/items/:itemId/start',
    send((req, res) => visits.startItem(me(res), shop(req), id(req), item(req), parse(c.startItemSchema, req.body ?? {})))
  )
  .post(
    '/visits/:id/items/:itemId/finish',
    send((req) => visits.finishItem(shop(req), id(req), item(req), parse(c.finishItemSchema, req.body ?? {})))
  )
  .post(
    '/visits/:id/items/:itemId/drop',
    send((req, res) => visits.dropItem(me(res), shop(req), id(req), item(req), parse(c.cancelVisitSchema, req.body ?? {}).reason))
  )

const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/balance', send((_req, res) => visits.ownerBalance(me(res))))
  .get('/withdrawals', send((_req, res) => withdrawals.ownerMoney(me(res))))
  .post('/withdrawals', send((req, res) => withdrawals.askWithdrawal(me(res), parse(a.askWithdrawalSchema, req.body)), 201))
  .post('/withdrawals/:id/cancel', send((req, res) => withdrawals.cancelWithdrawal(me(res), id(req))))
  // Asked every few seconds by the open app, for all salons of the owner at once.
  .get('/incoming', send((req, res) => incomingVisits(me(res), since(req))))
  .get('/incoming/orders', send((req, res) => sales.incomingOrders(me(res), since(req))))
  // Not under one salon: a new owner adds photos while registering the first one.
  .post(
    '/photos',
    uploadSingle('file', 'image'),
    send(async (req) => {
      if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
      return { path: await savePhoto(req.file.buffer) }
    }, 201)
  )
  .get('/salons', send((_req, res) => salons.listOwn(me(res))))
  .post('/salons', send((req, res) => salons.register(me(res), parse(c.salonInputSchema, req.body)), 201))
  .use('/salons/:salonId', salonRoutes)

/* ---------- Delivery partner ---------- */

const driverRoutes = Router()
  .use(requireAccount('driver'))
  .get('/offers', send((_req, res) => delivery.offers(me(res))))
  .get('/orders', send((req, res) => delivery.listDeliveries(me(res), parse(d.listDeliveriesSchema, req.query))))
  .get('/orders/:id', send((req, res) => delivery.getDelivery(me(res), id(req))))
  .post('/orders/:id/accept', send((req, res) => delivery.accept(me(res), id(req))))
  .post('/orders/:id/status', send((req, res) => delivery.move(me(res), id(req), parse(d.moveDeliverySchema, req.body))))
  .post('/orders/:id/release', send((req, res) => delivery.release(me(res), id(req), parse(d.releaseDeliverySchema, req.body).reason)))

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id
const itemKind = z.object({ kind: z.enum(c.saleKinds) })
const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(parse(c.beautySettingsSchema, req.body), staff(res))))
  .get('/banners', send(() => getBanners()))
  .put('/banners', send((req, res) => saveBanners(parse(c.beautyBannersSchema, req.body), staff(res))))
  .get('/salons', send((req) => salons.listAll(parse(statusFilter, req.query).status)))
  .patch('/salons/:id', send((req, res) => salons.updateAsAdmin(id(req), staff(res), parse(c.adminSalonUpdateSchema, req.body))))
  .post('/salons/:id/decision', send((req, res) => salons.decide(id(req), staff(res), parse(decisionSchema, req.body))))
  .post('/salons/:id/clinic', send((req, res) => salons.decideClinic(id(req), staff(res), parse(decisionSchema, req.body))))
  .get('/items', send(() => shops.listItems()))
  .patch(
    '/items/:kind/:id',
    send((req, res) => shops.describeItem(staff(res), parse(itemKind, req.params).kind, id(req), parse(c.shopItemUpdateSchema, req.body).description))
  )
  .get('/sales', send((req) => sales.listSales(sales.anySale, parse(c.listSalesSchema, req.query))))
  .post('/sales/:id/cancel', send((req, res) => sales.cancelSaleAsAdmin(staff(res), id(req), parse(c.endSaleSchema, req.body).reason)))
  .get('/report', send((req) => reports.report(parse(a.reportRangeSchema, req.query))))
  .get('/payments', send((req) => reports.payments(parse(a.listPaymentsSchema, req.query).view)))
  .get('/settlements', send(() => withdrawals.settlements()))
  .get('/withdrawals', send((req, res) => withdrawals.listWithdrawals(staff(res), parse(a.listBeautyWithdrawalsSchema, req.query).status)))
  .post('/withdrawals/:id/answer', send((req, res) => withdrawals.answerWithdrawal(staff(res), id(req), parse(a.answerWithdrawalSchema, req.body))))
  .get('/reviews', send(() => reports.listReviews()))
  .delete('/reviews/:id', send((req, res) => reports.removeReview(staff(res), id(req))))
  .get('/deliveries', send(() => reports.deliveries()))
  .post('/deliveries/:id/ask-captains', send((req, res) => reports.askCaptains(staff(res), id(req))))
  .get('/coupons', send(() => coupons.listCoupons()))
  .post('/coupons', send((req, res) => coupons.saveCoupon(null, staff(res), parse(cp.beautyCouponInputSchema, req.body)), 201))
  .put('/coupons/:id', send((req, res) => coupons.saveCoupon(id(req), staff(res), parse(cp.beautyCouponInputSchema, req.body))))
  .delete('/coupons/:id', send((req, res) => coupons.removeCoupon(id(req), staff(res))))
  .get('/visits', send((req) => listVisits(adminScope, parse(c.listVisitsSchema, req.query))))
  .get('/visits/:id', send((req) => getVisit(adminScope, id(req))))
  .post(
    '/visits/:id/cancel',
    send((req, res) => visits.cancelAsAdmin(staff(res), id(req), parse(c.cancelVisitSchema, req.body ?? {}).reason))
  )

export const beautyRoutes = Router().use('/partner', partnerRoutes).use('/driver', driverRoutes).use('/admin', adminRoutes).use(customerRoutes)
