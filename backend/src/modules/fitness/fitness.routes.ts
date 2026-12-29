import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/fitness'
import * as a from '@contracts/fitness/admin'
import * as s from '@contracts/fitness/services'
import * as r from '@contracts/fitness/resources'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import { listActivities, saveActivities, shownActivities } from './activities.service'
import * as batches from './batches.service'
import * as bookings from './bookings.service'
import * as coupons from './coupons.service'
import * as door from './door.service'
import * as memberships from './memberships.service'
import * as money from './money.service'
import * as packages from './packages.service'
import * as progress from './progress.service'
import * as reports from './reports.service'
import * as services from './services.service'
import { partnerRoutes } from './partner.routes'
import * as resources from './resources.service'
import { send } from './send'
import * as sessions from './sessions.service'
import * as venues from './venues.service'
import { pointOf } from './venues.service'

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const reason = (req: Request) => parse(c.cancelSchema, req.body ?? {}).reason

/* ---------- Customer: looking around needs no login ---------- */

const me = (res: Response) => accountOf(res).id
const mine = (res: Response) => ({ customerId: me(res) })
const quoteSchema = z.object({ planId: z.uuid(), startDay: c.daySchema, upgradeFrom: z.uuid().optional() })

const near = { latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional(), venueId: z.uuid().optional() }
const offersQuery = z.object({ ...near, service: z.enum(s.serviceIds).optional(), trial: z.enum(['0', '1']).optional() })
const batchesQuery = z.object({ ...near, category: z.enum(c.categories).optional() })

const customerRoutes = Router()
  .get('/activities', send(() => shownActivities()))
  .get('/venues', send((req) => venues.browse(parse(c.browseVenuesSchema, req.query))))
  .get('/venues/:id', send((req) => venues.page(id(req))))
  .get('/venues/:id/reviews', send((req) => venues.reviews(id(req))))
  .get('/sessions', send((req) => sessions.browse(parse(c.browseSessionsSchema, req.query))))
  .get('/resources', send((req) => resources.browse(parse(r.browseResourcesSchema, req.query))))
  .get('/resources/:id', send((req) => resources.get(id(req))))
  .get('/resources/:id/slots', send((req) => resources.slots(id(req), parse(r.slotsQuerySchema, req.query).day)))
  .get('/offers', send((req) => {
    const { trial, service, venueId, ...place } = parse(offersQuery, req.query)
    return packages.browseOffers({ service, venueId, isTrial: trial === undefined ? undefined : trial === '1', from: pointOf(place) })
  }))
  .get('/batches', send((req) => {
    const { category, venueId, ...place } = parse(batchesQuery, req.query)
    return batches.browse({ category, venueId, from: pointOf(place) })
  }))
  .get('/batches/:id', send((req) => batches.get(id(req))))
  .use(['/slot-bookings', '/bookings', '/day-passes', '/memberships', '/entry-code', '/packages', '/enrolments', '/progress', '/coupons', '/invoices'], requireAccount('customer'))
  .get('/bookings', send((_req, res) => bookings.list(mine(res))))
  .post('/bookings', send((req, res) => bookings.bookClass(accountOf(res), parse(c.bookClassSchema, req.body), key(req)), 201))
  .get('/bookings/:id', send((req, res) => bookings.get(mine(res), id(req))))
  .post('/slot-bookings/quote', send(async (req, res) => {
    const { totalPaise, travelFeePaise, purpose } = await bookings.slotPrice(me(res), parse(r.bookSlotSchema, req.body))
    return { totalPaise, travelFeePaise, needsAcceptance: purpose.needsAcceptance }
  }))
  .post('/slot-bookings', send((req, res) => bookings.bookSlot(accountOf(res), parse(r.bookSlotSchema, req.body), key(req)), 201))
  .post('/bookings/:id/repeat', send((req, res) => bookings.repeatWeekly(accountOf(res), id(req), parse(c.repeatSchema, req.body).weeks)))
  .post('/bookings/:id/join', send((req, res) => bookings.join(me(res), id(req))))
  .post('/bookings/:id/accept', send((req, res) => bookings.acceptOffer(me(res), id(req))))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancelOwn(me(res), id(req), reason(req))))
  .post('/bookings/:id/review', send((req, res) => bookings.review(me(res), id(req), parse(c.reviewInputSchema, req.body)), 201))
  .post('/bookings/:id/reschedule', send((req, res) => bookings.reschedule(me(res), id(req), parse(s.rescheduleSchema, req.body))))
  .post('/bookings/:id/answer', send((req, res) => bookings.answerVisit(me(res), id(req), parse(s.visitAnswerSchema, req.body))))
  .get('/invoices/:id', send((req, res) => reports.invoice(me(res), id(req))))
  .get('/coupons/quote', send((req, res) => {
    const { code, venueId, pricePaise } = parse(s.askCouponSchema, req.query)
    return coupons.quote(me(res), code, venueId, pricePaise)
  }))
  .get('/packages', send((_req, res) => packages.list(mine(res))))
  .post('/packages', send((req, res) => packages.buy(accountOf(res), parse(s.buyOfferSchema, req.body), key(req)), 201))
  .get('/packages/:id', send((req, res) => packages.get(mine(res), id(req))))
  .post('/packages/:id/cancel', send((req, res) => packages.cancelOwn(me(res), id(req), reason(req))))
  .post('/enrolments', send((req, res) => batches.enrol(accountOf(res), parse(s.enrolSchema, req.body), key(req)), 201))
  .get('/progress', send((_req, res) => progress.progress(me(res))))
  .put('/progress/profile', send((req, res) => progress.saveProfile(me(res), parse(s.profileSchema, req.body))))
  .post('/progress/measurements', send((req, res) => progress.addOwn(me(res), parse(s.measurementInputSchema, req.body)), 201))
  .delete('/progress/measurements/:id', send((req, res) => progress.removeOwn(me(res), id(req))))
  .put('/progress/shares/:id', send((req, res) => progress.share(me(res), id(req), parse(z.object({ isShared: z.boolean() }), req.body).isShared)))
  .post('/day-passes', send((req, res) => bookings.buyDayPass(accountOf(res), parse(c.buyDayPassSchema, req.body), key(req)), 201))
  .get('/memberships', send((_req, res) => memberships.list(mine(res))))
  .get(
    '/memberships/quote',
    send((req, res) => {
      const { planId, startDay, upgradeFrom } = parse(quoteSchema, req.query)
      return memberships.quote(me(res), planId, startDay, upgradeFrom)
    })
  )
  .post('/memberships', send((req, res) => memberships.buy(accountOf(res), parse(c.buyMembershipSchema, req.body), key(req)), 201))
  .get('/memberships/:id', send((req, res) => memberships.get(mine(res), id(req))))
  .post('/memberships/:id/freeze', send((req, res) => memberships.freeze(me(res), id(req), parse(c.freezeSchema, req.body))))
  .post('/memberships/:id/resume', send((req, res) => memberships.resume(me(res), id(req))))
  .post('/memberships/:id/cancel', send((req, res) => memberships.cancelOwn(me(res), id(req), reason(req))))
  .post('/entry-code', send((req, res) => door.entryCode(me(res), parse(c.askEntryCodeSchema, req.body)), 201))

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id

const serviceIn = (req: Request) => parse(z.object({ service: z.enum(s.serviceIds) }), req.params).service

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/summary', send(() => money.adminSummary()))
  .get('/activities', send(() => listActivities()))
  .put('/activities', send((req, res) => saveActivities(parse(c.activitiesSchema, req.body), staff(res))))
  .post('/venues/:id/services/approve', send((req, res) => services.approveSeen(id(req), staff(res), parse(s.approveServicesSchema, req.body).services)))
  .post('/venues/:id/services/:service/answer', send((req, res) => services.answer(id(req), serviceIn(req), staff(res), parse(s.answerServiceSchema, req.body))))
  .put('/venues/:id/services/:service/commission', send((req, res) => services.setCommission(id(req), serviceIn(req), staff(res), parse(s.serviceCommissionSchema, req.body).commissionBps)))
  .get('/coupons', send(() => coupons.list(null)))
  .post('/coupons', send((req, res) => coupons.save(null, staff(res), null, parse(s.couponInputSchema, req.body)), 201))
  .put('/coupons/:id', send((req, res) => coupons.save(null, staff(res), id(req), parse(s.couponInputSchema, req.body))))
  .get('/packages', send(() => packages.list('all')))
  .post('/packages/:id/end', send((req, res) => packages.endFor('all', id(req), staff(res), parse(a.endMembershipSchema, req.body).reason)))
  .get('/report', send((req) => {
    const { venueId, ...days } = parse(z.object({ from: c.daySchema, to: c.daySchema, venueId: z.uuid().optional() }), req.query)
    return reports.report(venueId, days)
  }))
  .get('/venues', send(() => venues.listAll()))
  .post('/venues/:id/approve', send((req, res) => venues.approve(id(req), staff(res))))
  .post('/venues/:id/reject', send((req, res) => venues.reject(id(req), staff(res), parse(a.rejectVenueSchema, req.body).reason)))
  .put('/venues/:id/active', send((req, res) => venues.setActive(id(req), staff(res), parse(a.venueActiveSchema, req.body).isActive)))
  .put('/venues/:id/commission', send((req, res) => venues.setCommission(id(req), staff(res), parse(a.commissionSchema, req.body).commissionBps)))
  .get('/trainers', send(() => resources.trainers()))
  .post('/trainers/:id/approve', send((req, res) => resources.decide(id(req), staff(res), parse(r.approveTrainerSchema, req.body))))
  .post('/trainers/:id/reject', send((req, res) => resources.decide(id(req), staff(res), parse(a.rejectVenueSchema, req.body))))
  .get('/bookings', send((req) => bookings.list('all', parse(a.listBookingsSchema, req.query).status)))
  .get('/memberships', send((req) => memberships.list('all', parse(a.listMembershipsSchema, req.query).status)))
  .post('/memberships/:id/end', send((req, res) => memberships.endFor(id(req), staff(res), parse(a.endMembershipSchema, req.body).reason)))
  .get('/money', send(() => money.venueMoney()))
  .get('/money/:id', send((req) => money.earnings(id(req))))
  .post('/money/:id/payouts', send((req, res) => money.recordPayout(id(req), staff(res), parse(a.recordPayoutSchema, req.body)), 201))

export const fitnessRoutes = Router().use('/admin', adminRoutes).use('/partner', partnerRoutes).use(customerRoutes)
