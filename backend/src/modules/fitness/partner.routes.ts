import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/fitness'
import * as p from '@contracts/fitness/partner'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import * as bookings from './bookings.service'
import * as door from './door.service'
import * as memberships from './memberships.service'
import * as money from './money.service'
import { send } from './send'
import * as sessions from './sessions.service'
import * as venues from './venues.service'

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const me = (res: Response) => accountOf(res).id
const venue = (req: Request) => param(req, 'venueId')
const id = (req: Request) => param(req, 'id')
const reason = (req: Request) => parse(p.cancelSessionSchema, req.body).reason

/** Everything under one venue is only for its owner. */
const ownsVenue: RequestHandler = async (req, res, next) => {
  await venues.ownVenue(me(res), venue(req))
  next()
}

const venueRoutes = Router({ mergeParams: true })
  .use(ownsVenue)
  .put('/', send((req, res) => venues.updateOwn(me(res), venue(req), parse(c.venueInputSchema, req.body))))
  .get('/summary', send((req) => money.summary(venue(req))))
  .get('/earnings', send((req) => money.earnings(venue(req))))
  .get('/reviews', send((req) => venues.reviews(venue(req))))
  .get('/plans', send((req) => venues.plans(venue(req))))
  .post('/plans', send((req) => venues.savePlan(venue(req), null, parse(c.planInputSchema, req.body)), 201))
  .put('/plans/:id', send((req) => venues.savePlan(venue(req), id(req), parse(c.planInputSchema, req.body))))
  .get('/members', send((req) => memberships.list({ venueId: venue(req) })))
  .get('/sessions', send((req) => sessions.timetable(venue(req), parse(p.timetableSchema, req.query))))
  .post('/sessions', send((req) => sessions.add(venue(req), parse(p.sessionInputSchema, req.body)), 201))
  .get(
    '/sessions/:id',
    send(async (req) => ({ session: await sessions.getOwn(venue(req), id(req)), bookings: await bookings.list({ sessionId: id(req) }) }))
  )
  .patch('/sessions/:id', send((req) => sessions.change(venue(req), id(req), parse(p.changeSessionSchema, req.body))))
  .post('/sessions/:id/cancel', send((req, res) => bookings.cancelSession(venue(req), id(req), reason(req), me(res))))
  .get('/visits', send((req) => door.visitsToday(venue(req))))
  .post('/check-ins', send((req, res) => door.checkIn(venue(req), me(res), parse(p.checkInSchema, req.body).code), 201))
  .post('/bookings/:id/check-in', send((req, res) => door.markPresent(venue(req), me(res), id(req)), 201))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancelFor({ venueId: venue(req) }, id(req), reason(req), me(res))))

/** The owner of a gym or studio in the Vendor app. Mounted under /fitness/partner. */
export const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/venues', send((_req, res) => venues.listOwn(me(res))))
  .post('/venues', send((req, res) => venues.register(me(res), parse(c.venueInputSchema, req.body)), 201))
  .use('/venues/:venueId', venueRoutes)
