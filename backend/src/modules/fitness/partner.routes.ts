import path from 'node:path'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/fitness'
import * as p from '@contracts/fitness/partner'
import * as r from '@contracts/fitness/resources'
import * as s from '@contracts/fitness/services'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { saveFile } from '@/core/media/files'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as batches from './batches.service'
import * as bookings from './bookings.service'
import * as closures from './closures.service'
import * as coupons from './coupons.service'
import * as desk from './desk.service'
import * as door from './door.service'
import * as memberships from './memberships.service'
import * as money from './money.service'
import * as packages from './packages.service'
import * as progress from './progress.service'
import * as reports from './reports.service'
import * as resources from './resources.service'
import { send } from './send'
import * as services from './services.service'
import * as sessions from './sessions.service'
import * as staff from './staff.service'
import { accessOf, knowsVenue, needs } from './staff.service'
import * as venues from './venues.service'

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const me = (res: Response) => accountOf(res).id
const venue = (req: Request) => param(req, 'venueId')
const id = (req: Request) => param(req, 'id')
const reason = (req: Request) => parse(p.cancelSessionSchema, req.body).reason

/** What this person may read here. A trainer reads and changes only what is on their own timetable. */
const mine = (req: Request, res: Response): bookings.Scope => {
  const { resourceId } = accessOf(res)
  return { venueId: venue(req), ...(resourceId ? { session: { uses: { some: { resourceId } } } } : {}) }
}
const own = (res: Response) => accessOf(res).resourceId
const person = (res: Response) => ({ id: me(res), name: accountOf(res).name })
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const saleQuery = z.object({ from: c.daySchema, to: c.daySchema })

/** Reception reads what it sold, and the accountant what was taken. */
const sellsOrCounts: RequestHandler = (_req, res, next) => {
  const { role } = accessOf(res)
  if (!s.can(role, 'sell') && !s.can(role, 'money')) throw new ApiError(403, 'Your role at this venue does not allow this.', 'NOT_ALLOWED')
  next()
}

/** Every route says what the role must allow. The owner may do everything except read progress that is not shared. */
const venueRoutes = Router({ mergeParams: true })
  .use(knowsVenue)
  // Business
  .put('/', needs('own'), send((req, res) => venues.updateOwn(me(res), venue(req), parse(c.venueInputSchema, req.body))))
  .get('/setup', needs('view'), send((req, res) => services.setup(venue(req), accessOf(res).role)))
  .put('/setup', needs('own'), send((req, res) => services.saveSetup(venue(req), me(res), parse(s.setupInputSchema, req.body))))
  .put('/services/:service', needs('own'), send((req, res) => {
    const { service } = parse(z.object({ service: z.enum(s.serviceIds) }), req.params)
    return services.flip(venue(req), me(res), service, parse(s.flipServiceSchema, req.body).isOn)
  }))
  .get('/board', needs('view'), send((req, res) => reports.board(venue(req), s.can(accessOf(res).role, 'money'), own(res))))
  .get('/summary', needs('view'), send((req) => money.summary(venue(req))))
  .get('/earnings', needs('money'), send((req) => money.earnings(venue(req))))
  .get('/report', needs('money'), send((req) => reports.report(venue(req), parse(saleQuery, req.query))))
  .get('/reviews', needs('view'), send((req) => venues.reviews(venue(req))))
  .get('/staff', needs('manage'), send((req) => staff.list(venue(req))))
  .post('/staff', needs('manage'), send((req, res) => staff.invite(venue(req), me(res), parse(s.staffInputSchema, req.body)), 201))
  .post('/staff/:id/remove', needs('manage'), send((req, res) => staff.remove(venue(req), me(res), id(req))))
  .get('/coupons', needs('manage'), send((req) => coupons.list(venue(req))))
  .post('/coupons', needs('manage'), send((req, res) => coupons.save(venue(req), me(res), null, parse(s.couponInputSchema, req.body)), 201))
  .put('/coupons/:id', needs('manage'), send((req, res) => coupons.save(venue(req), me(res), id(req), parse(s.couponInputSchema, req.body))))
  // What is sold
  .get('/plans', needs('desk'), send((req) => venues.plans(venue(req))))
  .post('/plans', needs('manage'), send((req, res) => venues.savePlan(venue(req), me(res), null, parse(c.planInputSchema, req.body)), 201))
  .put('/plans/:id', needs('manage'), send((req, res) => venues.savePlan(venue(req), me(res), id(req), parse(c.planInputSchema, req.body))))
  .get('/offers', needs('desk'), send((req) => packages.listOffers(venue(req))))
  .post('/offers', needs('manage'), send((req) => packages.saveOffer(venue(req), null, parse(s.offerInputSchema, req.body)), 201))
  .put('/offers/:id', needs('manage'), send((req) => packages.saveOffer(venue(req), id(req), parse(s.offerInputSchema, req.body))))
  .get('/offline-sales', needs('view'), sellsOrCounts, send((req) => desk.sales(venue(req))))
  .post('/offline-sales', needs('sell'), send((req, res) => desk.sell(venue(req), me(res), parse(s.offlineSaleInputSchema, req.body), key(req)), 201))
  // Members and packages
  .get('/members', needs('sell'), send((req) => memberships.list({ venueId: venue(req) })))
  .get('/members/:id', needs('sell'), send((req) => memberships.get({ venueId: venue(req) }, id(req))))
  .post('/members/:id/end', needs('manage'), send((req, res) => memberships.endByVenue(venue(req), id(req), me(res), parse(p.endMembershipSchema, req.body).reason)))
  .post('/members/:id/check-in', needs('desk'), needs('sell'), send((req, res) => desk.letIn(venue(req), me(res), id(req), reason(req)), 201))
  .get('/packages', needs('sell'), send((req) => packages.list({ venueId: venue(req) })))
  .post('/packages/:id/end', needs('manage'), send((req, res) => packages.endFor({ venueId: venue(req) }, id(req), me(res), reason(req))))
  // Batches
  .get('/batches', needs('desk'), send((req) => batches.listOwn(venue(req))))
  .post('/batches', needs('schedule'), send((req) => batches.add(venue(req), parse(s.batchInputSchema, req.body)), 201))
  .get('/batches/:id', needs('desk'), send((req) => batches.roster(venue(req), id(req))))
  .post('/batches/:id/marks', needs('desk'), send((req, res) => batches.mark(venue(req), id(req), me(res), parse(s.markSchema, req.body))))
  .post('/batches/:id/cancel', needs('manage'), send((req, res) => batches.cancelBatch(venue(req), id(req), me(res), reason(req))))
  // Closed days
  .get('/closures', needs('view'), send((req) => closures.list(venue(req))))
  .post('/closures', needs('manage'), send((req, res) => closures.add(venue(req), me(res), parse(p.closureInputSchema, req.body)), 201))
  .post('/closures/:id/end', needs('manage'), send((req, res) => closures.end(venue(req), me(res), id(req))))
  // Timetable
  .get('/sessions', needs('view'), send((req, res) => sessions.timetable(venue(req), parse(p.timetableSchema, req.query), own(res))))
  .post('/sessions', needs('schedule'), send((req) => sessions.add(venue(req), parse(p.sessionInputSchema, req.body)), 201))
  .get(
    '/sessions/:id', needs('desk'),
    send(async (req, res) => ({ session: await sessions.getOwn(venue(req), id(req), own(res)), bookings: await bookings.list({ sessionId: id(req) }) }))
  )
  .patch('/sessions/:id', needs('schedule'), send((req) => bookings.changeSession(venue(req), id(req), parse(p.changeSessionSchema, req.body))))
  .post('/sessions/:id/cancel', needs('schedule'), send((req, res) => bookings.cancelSession(venue(req), id(req), reason(req), me(res))))
  // Courts and trainers
  .get('/resources', needs('desk'), send((req) => resources.listOwn(venue(req))))
  .post('/resources', needs('schedule'), send((req) => resources.save(venue(req), null, parse(r.resourceInputSchema, req.body)), 201))
  .put('/resources/:id', needs('schedule'), send((req) => resources.save(venue(req), id(req), parse(r.resourceInputSchema, req.body))))
  .get(
    '/resources/:id/day', needs('desk'),
    send(async (req, res) => {
      const { day } = parse(r.slotsQuerySchema, req.query)
      if (own(res) && own(res) !== id(req)) throw ApiError.notFound('Court or trainer')
      return { ...(await resources.day(venue(req), id(req), day)), bookings: await bookings.ofResource(id(req), day) }
    })
  )
  .post(
    '/resources/:id/close', needs('schedule'),
    send(async (req, res) => {
      const input = parse(r.closeSchema, req.body)
      for (const sessionId of await resources.close(venue(req), id(req), input)) await bookings.cancelSession(venue(req), sessionId, input.reason, me(res))
    })
  )
  .post('/resources/:id/closures/:closureId/reopen', needs('schedule'), send((req) => resources.reopen(venue(req), id(req), param(req, 'closureId'))))
  // The desk
  .get('/bookings', needs('desk'), send((req, res) => bookings.list(mine(req, res), parse(z.object({ status: z.enum(c.bookingStates).optional() }), req.query).status)))
  .get('/bookings/:id', needs('desk'), send((req, res) => bookings.get(mine(req, res), id(req))))
  .get('/day-passes', needs('sell'), send((req) => bookings.dayPasses(venue(req), parse(p.timetableSchema, req.query))))
  .get('/visits', needs('desk'), send((req) => door.visitsToday(venue(req))))
  .post('/check-ins', needs('desk'), send((req, res) => door.checkIn(venue(req), me(res), parse(p.checkInSchema, req.body).code), 201))
  .post('/bookings/:id/check-in', needs('desk'), send((req, res) => door.markPresent(mine(req, res), me(res), id(req)), 201))
  .post('/bookings/:id/no-show', needs('desk'), send((req, res) => bookings.markMissed(mine(req, res), id(req), me(res))))
  .post('/bookings/:id/cancel', needs('desk'), send((req, res) => bookings.cancelFor(mine(req, res), id(req), reason(req), me(res))))
  .post('/bookings/:id/accept', needs('desk'), send((req, res) => bookings.answerRequest(mine(req, res), id(req), me(res), true, '')))
  .post('/bookings/:id/decline', needs('desk'), send((req, res) => bookings.answerRequest(mine(req, res), id(req), me(res), false, reason(req))))
  .post(
    '/bookings/:id/step', needs('desk'),
    send((req, res) => {
      const { step, note } = parse(s.visitStepSchema, req.body)
      return bookings.visitStep(mine(req, res), id(req), me(res), step, note)
    })
  )
  // Clients and their progress
  .get('/clients', needs('desk'), send((req, res) => progress.clients(venue(req), own(res))))
  .get('/clients/:id/progress', needs('coach'), send((req, res) => progress.clientProgress(venue(req), me(res), own(res), id(req))))
  .post('/clients/:id/progress', needs('coach'), send((req, res) => progress.assess(venue(req), person(res), own(res), id(req), parse(s.measurementInputSchema, req.body)), 201))

/** The owner of a gym or studio in the Vendor app. Mounted under /fitness/partner. */
export const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/venues', send((_req, res) => venues.listOwn(accountOf(res))))
  .get('/invites', send((_req, res) => staff.invites(accountOf(res).phone)))
  .post('/invites/:id/accept', send((req, res) => staff.accept(accountOf(res).phone, id(req))))
  .post('/venues', send((req, res) => venues.register(me(res), parse(c.venueInputSchema, req.body)), 201))
  // The photo of a gym, also before it is registered. The answer is the path to save with it.
  .post(
    '/photos',
    uploadSingle('file', 'image'),
    send(async (req) => {
      if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
      return { path: await saveFile('fitness/venues', req.file.buffer, path.extname(req.file.originalname)) }
    }, 201)
  )
  .use('/venues/:venueId', venueRoutes)
