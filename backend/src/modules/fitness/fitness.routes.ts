import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/fitness'
import * as a from '@contracts/fitness/admin'
import * as r from '@contracts/fitness/resources'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import { listActivities, saveActivities, shownActivities } from './activities.service'
import * as bookings from './bookings.service'
import * as door from './door.service'
import * as memberships from './memberships.service'
import * as money from './money.service'
import { partnerRoutes } from './partner.routes'
import * as resources from './resources.service'
import { send } from './send'
import * as sessions from './sessions.service'
import * as venues from './venues.service'

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const reason = (req: Request) => parse(c.cancelSchema, req.body ?? {}).reason

/* ---------- Customer: looking around needs no login ---------- */

const me = (res: Response) => accountOf(res).id
const mine = (res: Response) => ({ customerId: me(res) })
const quoteSchema = z.object({ planId: z.uuid(), startDay: c.daySchema, upgradeFrom: z.uuid().optional() })

const customerRoutes = Router()
  .get('/activities', send(() => shownActivities()))
  .get('/venues', send((req) => venues.browse(parse(c.browseVenuesSchema, req.query))))
  .get('/venues/:id', send((req) => venues.page(id(req))))
  .get('/venues/:id/reviews', send((req) => venues.reviews(id(req))))
  .get('/sessions', send((req) => sessions.browse(parse(c.browseSessionsSchema, req.query))))
  .get('/resources', send((req) => resources.browse(parse(r.browseResourcesSchema, req.query))))
  .get('/resources/:id', send((req) => resources.get(id(req))))
  .get('/resources/:id/slots', send((req) => resources.slots(id(req), parse(r.slotsQuerySchema, req.query).day)))
  .use(['/slot-bookings', '/bookings', '/day-passes', '/memberships', '/entry-code'], requireAccount('customer'))
  .get('/bookings', send((_req, res) => bookings.list(mine(res))))
  .post('/bookings', send((req, res) => bookings.bookClass(accountOf(res), parse(c.bookClassSchema, req.body), key(req)), 201))
  .get('/bookings/:id', send((req, res) => bookings.get(mine(res), id(req))))
  .post('/slot-bookings', send((req, res) => bookings.bookSlot(accountOf(res), parse(r.bookSlotSchema, req.body), key(req)), 201))
  .post('/bookings/:id/repeat', send((req, res) => bookings.repeatWeekly(accountOf(res), id(req), parse(c.repeatSchema, req.body).weeks)))
  .post('/bookings/:id/join', send((req, res) => bookings.join(me(res), id(req))))
  .post('/bookings/:id/accept', send((req, res) => bookings.acceptOffer(me(res), id(req))))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancelOwn(me(res), id(req), reason(req))))
  .post('/bookings/:id/review', send((req, res) => bookings.review(me(res), id(req), parse(c.reviewInputSchema, req.body)), 201))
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

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/summary', send(() => money.adminSummary()))
  .get('/activities', send(() => listActivities()))
  .put('/activities', send((req, res) => saveActivities(parse(c.activitiesSchema, req.body), staff(res))))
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
