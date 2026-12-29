import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import * as c from '@contracts/healthcare'
import { recordAudit } from '@/core/audit/audit'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { balanceOf } from '@/core/payments/wallet'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as appointments from './appointments.service'
import { anyAppointment, get, incoming, list, ofCustomer, ofPlace } from './appointments.view'
import { savePhoto } from './photos'
import * as places from './places.service'
import { getSettings, saveSettings } from './settings.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }
const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const id = (req: Request) => param(req, 'id')
const me = (res: Response) => accountOf(res).id
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const statusOf = (req: Request) => parse(z.object({ status: z.enum(c.approvalStatuses).optional() }), req.query).status

/* ---------- Customer: looking around needs no login ---------- */

const customerRoutes = Router()
  .get('/doctors', send((req) => places.browseDoctors(parse(c.browseSchema, req.query))))
  .get('/doctors/:id', send((req) => places.getDoctor(id(req))))
  .get('/doctors/:id/slots', send((req) => appointments.slots(id(req), parse(c.slotsQuerySchema, req.query).date)))
  .get('/doctors/:id/reviews', send((req) => places.reviews(id(req))))
  .get('/places', send((req) => places.browsePlaces(parse(c.browseSchema, req.query))))
  .get('/places/:id', send((req) => places.placePage(id(req))))
  .use('/appointments', requireAccount('customer'))
  .post('/appointments', send((req, res) => appointments.book(me(res), parse(c.bookSchema, req.body), key(req)), 201))
  .get('/appointments', send((req, res) => list(ofCustomer(me(res)), parse(c.listAppointmentsSchema, req.query))))
  .get('/appointments/:id', send((req, res) => appointments.customerAppointment(me(res), id(req))))
  .post('/appointments/:id/cancel', send((req, res) => appointments.cancelAsCustomer(me(res), id(req), parse(c.cancelSchema, req.body ?? {}).reason)))
  .post('/appointments/:id/review', send((req, res) => appointments.review(me(res), id(req), parse(c.reviewInputSchema, req.body)), 201))

/* ---------- Clinic ---------- */

const place = (req: Request) => param(req, 'placeId')
/** Everything under one clinic is only for its owner. */
const ownsPlace: RequestHandler = async (req, res, next) => {
  await places.ownPlace(me(res), place(req))
  next()
}
const placeRoutes = Router({ mergeParams: true })
  .use(ownsPlace)
  .put('/', send((req, res) => places.resubmitPlace(me(res), place(req), parse(c.placeInputSchema, req.body))))
  .patch('/', send((req) => places.updatePlace(place(req), parse(c.placeUpdateSchema, req.body))))
  .get('/doctors', send((req) => places.listDoctors(place(req))))
  .post('/doctors', send((req) => places.saveDoctor(place(req), parse(c.doctorInputSchema, req.body)), 201))
  .put('/doctors/:id', send((req) => places.saveDoctor(place(req), parse(c.doctorInputSchema, req.body), id(req))))
  .get('/appointments', send((req) => list(ofPlace(place(req)), parse(c.listAppointmentsSchema, req.query))))
  .get('/appointments/:id', send((req) => get(ofPlace(place(req)), id(req))))
  .post('/appointments/:id/status', send((req, res) => appointments.partnerStep(me(res), place(req), id(req), parse(c.partnerStepSchema, req.body))))

const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/balance', send(async (_req, res) => ({ balancePaise: await balanceOf(me(res)) })))
  // Asked every few seconds by the open app, for all clinics of the owner at once.
  .get('/incoming', send((_req, res) => incoming(me(res))))
  // Not under one clinic: a new owner adds photos while registering the first one.
  .post(
    '/photos',
    uploadSingle('file', 'image'),
    send(async (req) => {
      if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
      return { path: await savePhoto(req.file.buffer) }
    }, 201)
  )
  .get('/places', send((_req, res) => places.listOwnPlaces(me(res))))
  .post('/places', send((req, res) => places.registerPlace(me(res), parse(c.placeInputSchema, req.body)), 201))
  .use('/places/:placeId', placeRoutes)

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id
const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(parse(c.healthcareSettingsSchema, req.body), staff(res))))
  .get('/places', send((req) => places.listPlaces(statusOf(req))))
  .patch('/places/:id', send((req, res) => places.switchPlace(id(req), staff(res), parse(z.object({ isActive: z.boolean() }), req.body).isActive)))
  .post('/places/:id/decision', send((req, res) => places.decidePlace(id(req), staff(res), parse(decisionSchema, req.body))))
  .get('/doctors', send((req) => places.listAllDoctors(statusOf(req))))
  .post('/doctors/:id/decision', send((req, res) => places.decideDoctor(id(req), staff(res), parse(decisionSchema, req.body))))
  // Who sees which doctor is medical data, so every look is in the audit log.
  .get(
    '/appointments',
    send(async (req, res) => {
      const query = parse(c.listAppointmentsSchema, req.query)
      await recordAudit(staff(res), 'healthcare.appointments.read', 'order', undefined, JSON.parse(JSON.stringify(query)))
      return list(anyAppointment, query)
    })
  )
  .post('/appointments/:id/cancel', send((req, res) => appointments.cancelAsAdmin(staff(res), id(req), parse(c.cancelSchema, req.body ?? {}).reason)))

export const healthcareRoutes = Router().use('/partner', partnerRoutes).use('/admin', adminRoutes).use(customerRoutes)
