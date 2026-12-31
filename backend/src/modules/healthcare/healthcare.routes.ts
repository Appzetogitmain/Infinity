import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import * as c from '@contracts/healthcare'
import * as a from '@contracts/healthcare/admin'
import * as cp from '@contracts/healthcare/coupons'
import { listHistorySchema } from '@contracts/healthcare/history'
import { intakeInputSchema, prescriptionInputSchema } from '@contracts/healthcare/medical'
import { recordAudit } from '@/core/audit/audit'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { balanceOf } from '@/core/payments/wallet'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as ambulances from './ambulances.service'
import * as appointments from './appointments.service'
import { anyAppointment, getForPlace, incoming, list, listForPlace, listOwn, ofCustomer, ofPlace } from './appointments.view'
import { joinCall } from './calls.service'
import { readChat, sendMessage, whileChatIsOn } from './chat.service'
import * as coupons from './coupons.service'
import { getFeatures } from './features'
import { placeHistory } from './history.service'
import * as medical from './medical.service'
import * as offers from './offers.service'
import { savePhoto } from './photos'
import * as places from './places.service'
import * as records from './records.service'
import * as reports from './reports.service'
import { getBanners, getHome, getSettings, homePage, saveBanners, saveHome, saveSettings } from './settings.service'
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
const me = (res: Response) => accountOf(res).id
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
/** Left out by an older app, which then gets only what needs an answer. */
const since = (req: Request) => {
  const at = parse(z.object({ since: z.iso.datetime().optional() }), req.query).since
  return at ? new Date(at) : undefined
}
const statusOf = (req: Request) => parse(z.object({ status: z.enum(c.approvalStatuses).optional() }), req.query).status

/* ---------- Customer: looking around needs no login ---------- */

const recordRoutes = Router()
  .use(records.whileRecordsAreOn)
  // Before the login check: the viewer of the phone opens it.
  .get('/file/:token', (req, res) => records.sendRecord(res, parse(z.object({ token: z.string().max(1000) }), req.params).token))
  .use(requireAccount('customer'))
  .get('/', send((_req, res) => records.listRecords(me(res))))
  .post(
    '/',
    uploadSingle('file', 'document', 10),
    send((req, res) => records.addRecord(me(res), parse(c.recordInputSchema, req.body), req.file?.buffer), 201)
  )
  .delete('/:id', send((req, res) => records.deleteRecord(me(res), id(req))))
  .get('/:id/log', send((req, res) => records.recordLog(me(res), id(req))))
  .post('/:id/link', send((req, res) => records.openAsCustomer(me(res), id(req)), 201))
  .post('/:id/shares', send((req, res) => records.shareRecord(me(res), id(req), parse(c.shareRecordSchema, req.body).appointmentId), 201))
  .delete('/:id/shares/:appointmentId', send((req, res) => records.unshareRecord(me(res), id(req), param(req, 'appointmentId'))))

const customerRoutes = Router()
  .get('/features', send(() => getFeatures()))
  .get('/home', send(() => homePage()))
  .get('/ambulances', send((req) => ambulances.browseAmbulances(parse(c.nearSchema, req.query))))
  .get('/offers', send((req) => offers.browseOffers(parse(c.browseOffersSchema, req.query))))
  .get('/offers/:id', send((req) => offers.getOffer(id(req))))
  .get('/offers/:id/slots', send((req) => appointments.offerSlots(id(req), parse(c.slotsQuerySchema, req.query).date)))
  .get('/offers/:id/reviews', send((req) => offers.offerReviews(id(req))))
  .use('/records', recordRoutes)
  .get('/doctors', send((req) => places.browseDoctors(parse(c.browseSchema, req.query))))
  .get('/doctors/:id', send((req) => places.getDoctor(id(req))))
  .get('/doctors/:id/slots', send((req) => appointments.slots(id(req), parse(c.slotsQuerySchema, req.query).date)))
  .get('/doctors/:id/reviews', send((req) => places.reviews(id(req))))
  .get('/places', send((req) => places.browsePlaces(parse(c.browseSchema, req.query))))
  .get('/places/:id', send((req) => places.placePage(id(req))))
  // Before the login check: the browser of the phone opens it.
  .get('/prescriptions/:token', records.whileRecordsAreOn, (req, res) => medical.sendPrescription(res, parse(z.object({ token: z.string().max(1000) }), req.params).token))
  .use(['/appointments', '/coupons', '/patients'], requireAccount('customer'))
  .get('/patients', send((_req, res) => medical.earlierPatients(me(res))))
  .use(['/appointments/:id/intake', '/appointments/:id/prescription'], records.whileRecordsAreOn)
  .get('/appointments/:id/intake', send((req, res) => medical.ownIntake(me(res), id(req))))
  .put('/appointments/:id/intake', send((req, res) => medical.saveIntake(me(res), id(req), parse(intakeInputSchema, req.body))))
  .delete('/appointments/:id/intake', send((req, res) => medical.deleteIntake(me(res), id(req))))
  .get('/appointments/:id/prescription', send((req, res) => medical.ownPrescription(me(res), id(req))))
  .post('/appointments/:id/prescription/link', send((req, res) => medical.linkToPrescription(me(res), id(req)), 201))
  .get(
    '/coupons',
    send((req) => {
      const { placeId, usedFor } = parse(cp.listHealthCouponsSchema, req.query)
      return coupons.listOffers(placeId, usedFor)
    })
  )
  .post('/coupons/check', send((req, res) => coupons.checkCoupon(me(res), parse(cp.checkCouponSchema, req.body))))
  .post('/appointments', send((req, res) => appointments.book(me(res), parse(c.bookSchema, req.body), key(req)), 201))
  .get('/appointments', send((req, res) => listOwn(me(res), parse(c.listAppointmentsSchema, req.query))))
  .get('/appointments/:id', send((req, res) => appointments.customerAppointment(me(res), id(req))))
  .post('/appointments/:id/cancel', send((req, res) => appointments.cancelAsCustomer(me(res), id(req), parse(c.cancelSchema, req.body ?? {}).reason)))
  .post('/appointments/:id/call', send((req, res) => joinCall(ofCustomer(me(res)), 'customer', id(req))))
  .get('/appointments/:id/messages', whileChatIsOn, send((req, res) => readChat(ofCustomer(me(res)), 'customer', id(req))))
  .post('/appointments/:id/messages', whileChatIsOn, send((req, res) => sendMessage(ofCustomer(me(res)), 'customer', id(req), parse(c.chatInputSchema, req.body)), 201))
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
  .get('/offers', send((req) => offers.listOffers(place(req))))
  .post('/offers', send((req) => offers.saveOffer(place(req), parse(c.offerInputSchema, req.body)), 201))
  .put('/offers/:id', send((req) => offers.saveOffer(place(req), parse(c.offerInputSchema, req.body), id(req))))
  .get('/ambulances', send((req) => ambulances.listAmbulances(place(req))))
  .post('/ambulances', send((req) => ambulances.saveAmbulance(place(req), parse(c.ambulanceInputSchema, req.body)), 201))
  .put('/ambulances/:id', send((req) => ambulances.saveAmbulance(place(req), parse(c.ambulanceInputSchema, req.body), id(req))))
  .get('/appointments', send((req) => listForPlace(place(req), parse(c.listAppointmentsSchema, req.query))))
  .get('/history', send((req) => placeHistory(place(req), parse(listHistorySchema, req.query))))
  .get('/appointments/:id', send((req) => getForPlace(place(req), id(req))))
  .post('/appointments/:id/call', send((req) => joinCall(ofPlace(place(req)), 'clinic', id(req))))
  .get('/appointments/:id/messages', whileChatIsOn, send((req) => readChat(ofPlace(place(req)), 'clinic', id(req))))
  .post('/appointments/:id/messages', whileChatIsOn, send((req) => sendMessage(ofPlace(place(req)), 'clinic', id(req), parse(c.chatInputSchema, req.body)), 201))
  .get('/appointments/:id/patient', records.whileRecordsAreOn, send((req, res) => medical.patientFile(me(res), place(req), id(req))))
  .put('/appointments/:id/prescription', records.whileRecordsAreOn, send((req, res) => medical.savePrescription(me(res), place(req), id(req), parse(prescriptionInputSchema, req.body))))
  .get('/appointments/:id/records', records.whileRecordsAreOn, send((req) => records.sharedRecords(place(req), id(req))))
  .post(
    '/appointments/:id/records/:recordId/link',
    records.whileRecordsAreOn,
    send((req, res) => records.openAsClinic(me(res), place(req), id(req), param(req, 'recordId')), 201)
  )
  .post('/appointments/:id/status', send((req, res) => appointments.partnerStep(me(res), place(req), id(req), parse(c.partnerStepSchema, req.body))))

const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/balance', send(async (_req, res) => ({ balancePaise: await balanceOf(me(res)) })))
  .get('/withdrawals', send((_req, res) => withdrawals.ownerMoney(me(res))))
  .post('/withdrawals', send((req, res) => withdrawals.askWithdrawal(me(res), parse(a.askWithdrawalSchema, req.body)), 201))
  .post('/withdrawals/:id/cancel', send((req, res) => withdrawals.cancelWithdrawal(me(res), id(req))))
  // Asked every few seconds by the open app, for all clinics of the owner at once.
  .get('/incoming', send((req, res) => incoming(me(res), since(req))))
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
  .get('/home', send(() => getHome()))
  .put('/home', send((req, res) => saveHome(parse(c.healthcareHomeSchema, req.body), staff(res))))
  .get('/banners', send(() => getBanners()))
  .put('/banners', send((req, res) => saveBanners(parse(c.healthcareBannersSchema, req.body), staff(res))))
  .get('/places', send((req) => places.listPlaces(statusOf(req))))
  .patch('/places/:id', send((req, res) => places.switchPlace(id(req), staff(res), parse(z.object({ isActive: z.boolean() }), req.body).isActive)))
  .post('/places/:id/decision', send((req, res) => places.decidePlace(id(req), staff(res), parse(decisionSchema, req.body))))
  .get('/doctors', send((req) => places.listAllDoctors(statusOf(req))))
  .post('/doctors/:id/decision', send((req, res) => places.decideDoctor(id(req), staff(res), parse(decisionSchema, req.body))))
  .get('/offers', send((req) => offers.listAllOffers(statusOf(req))))
  .post('/offers/:id/decision', send((req, res) => offers.decideOffer(id(req), staff(res), parse(decisionSchema, req.body))))
  .get('/ambulances', send((req) => ambulances.listAllAmbulances(statusOf(req))))
  .post('/ambulances/:id/decision', send((req, res) => ambulances.decideAmbulance(id(req), staff(res), parse(decisionSchema, req.body))))
  .get('/report', send((req) => reports.report(parse(a.reportRangeSchema, req.query))))
  .get('/payments', send((req, res) => reports.payments(staff(res), parse(a.listPaymentsSchema, req.query).view)))
  .get('/settlements', send(() => withdrawals.settlements()))
  .get('/withdrawals', send((req, res) => withdrawals.listWithdrawals(staff(res), parse(a.listHealthWithdrawalsSchema, req.query).status)))
  .post('/withdrawals/:id/answer', send((req, res) => withdrawals.answerWithdrawal(staff(res), id(req), parse(a.answerWithdrawalSchema, req.body))))
  .get('/reviews', send((_req, res) => reports.listReviews(staff(res))))
  .delete('/reviews/:id', send((req, res) => reports.removeReview(staff(res), id(req))))
  .get('/coupons', send(() => coupons.listCoupons()))
  .post('/coupons', send((req, res) => coupons.saveCoupon(null, staff(res), parse(cp.healthCouponInputSchema, req.body)), 201))
  .put('/coupons/:id', send((req, res) => coupons.saveCoupon(id(req), staff(res), parse(cp.healthCouponInputSchema, req.body))))
  .delete('/coupons/:id', send((req, res) => coupons.removeCoupon(id(req), staff(res))))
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
