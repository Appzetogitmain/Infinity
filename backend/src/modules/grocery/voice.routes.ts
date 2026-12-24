import { Router, type Request, type RequestHandler, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { accountRoles } from '@contracts/accounts'
import * as c from '@contracts/grocery/voice'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as voice from './voice.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id

const anHour = {
  windowMs: 60 * 60_000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many messages. Please try again later.', code: 'RATE_LIMITED' },
} as const
/** Needs no login, so it counts by address. */
const subscribeLimiter = rateLimit({ ...anHour, limit: 5 })
/** Counts by account: people who share one mobile network address must never block each other's safety report. */
const byAccount = (limit: number) => rateLimit({ ...anHour, limit, keyGenerator: (_req, res) => accountOf(res as Response).id })
const signedIn = requireAccount(...accountRoles)

/** For the apps. Mount it at the top of the Grocery routes. The login check is on each route, so it blocks nothing after it. */
export const voiceRoutes = Router()
  .post('/subscribers', subscribeLimiter, send((req) => voice.subscribe(parse(c.subscribeSchema, req.body).email), 201))
  .post(
    '/feedback',
    signedIn,
    byAccount(10),
    send((req, res) => voice.addFeedback(accountOf(res), parse(c.feedbackInputSchema, req.body)), 201)
  )
  .post(
    '/safety-reports',
    signedIn,
    byAccount(20),
    send((req, res) => voice.reportSafety(accountOf(res), parse(c.safetyInputSchema, req.body)), 201)
  )

/** For the admin. It has no login check of its own: admin-lists.routes.ts mounts it, after requireStaff('admin'). */
export const voiceAdminRoutes = Router()
  .get('/subscribers', send((req) => voice.subscribers(parse(c.listSubscribersSchema, req.query))))
  .get('/feedback', send((req) => voice.feedback(parse(c.listFeedbackSchema, req.query))))
  .delete('/feedback/:id', send((req, res) => voice.removeFeedback(id(req), staffOf(res).id)))
  .get('/safety-reports', send((req) => voice.safetyReports(parse(c.listSafetySchema, req.query))))
  .patch('/safety-reports/:id', send((req, res) => voice.changeSafety(id(req), staffOf(res).id, parse(c.safetyChangeSchema, req.body))))
  .delete('/safety-reports/:id', send((req, res) => voice.removeSafety(id(req), staffOf(res).id)))
