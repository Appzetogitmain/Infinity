import { Router, type RequestHandler } from 'express'
import { incidentInputSchema } from '@contracts/pet-care'
import * as p from '@contracts/pet-care/partner'
import * as k from '@contracts/pet-care/packs'
import * as s from '@contracts/pet-care/stays'
import { requireAccount } from '@/core/auth/accounts'
import { uploadSingle } from '@/middleware/upload'
import { parse } from '@/utils/parse'
import * as bookings from './bookings.service'
import * as earnings from './earnings.service'
import { features, fromAll } from './features'
import { savePhoto } from './files'
import * as incidents from './incidents.service'
import * as packs from './packs.service'
import * as providers from './providers.service'
import { me, param, provider, send } from './send'
import * as services from './services.service'
import * as spaces from './spaces.service'
import * as stays from './stays.service'
import * as walks from './walks.service'

/** Everything under one business is only for its owner. */
const ownsProvider: RequestHandler = async (req, res, next) => {
  await providers.ownProvider(me(res), provider(req))
  next()
}

const providerRoutes = Router({ mergeParams: true })
  .use(ownsProvider)
  .put('/', send((req, res) => providers.updateOwn(me(res), provider(req), parse(p.providerInputSchema, req.body))))
  .put('/accepting', send((req) => providers.setAccepting(provider(req), parse(p.acceptingSchema, req.body).isAccepting)))
  .get('/documents', send((req) => providers.documents(provider(req))))
  /** One file in the field "file", with the words of `uploadDocumentSchema`. */
  .post(
    '/documents',
    uploadSingle('file', 'document', p.PAPER_MAX_MB),
    send((req) => providers.sendDocument(provider(req), parse(p.uploadDocumentSchema, req.body).kind, req.file), 201)
  )

  .get('/summary', send((req) => earnings.summaryOf(provider(req))))
  .get('/earnings', send((req) => earnings.earnings(provider(req))))
  .get('/services', send((req) => services.listServices(provider(req))))
  .post('/services', send((req) => services.saveService(provider(req), null, parse(p.serviceInputSchema, req.body)), 201))
  .put('/services/:id', send((req) => services.saveService(provider(req), param(req, 'id'), parse(p.serviceInputSchema, req.body))))
  .get('/hours', send((req) => services.getHours(provider(req))))
  .put('/hours', send((req) => services.saveHours(provider(req), parse(p.hoursSchema, req.body))))

  .get('/bookings', send((req) => bookings.listForPartner(provider(req), parse(p.listBookingsSchema, req.query))))
  .get('/bookings/:id', send((req) => bookings.getForPartner(provider(req), param(req, 'id'))))
  .get('/bookings/:id/health', send((req, res) => bookings.healthForPartner(me(res), provider(req), param(req, 'id'))))
  .post('/bookings/:id/confirm', send((req, res) => bookings.confirm(me(res), provider(req), param(req, 'id'))))
  .post('/bookings/:id/decline', send((req, res) => bookings.decline(me(res), provider(req), param(req, 'id'), parse(p.declineSchema, req.body).reason)))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancelForPartner(me(res), provider(req), param(req, 'id'), parse(p.declineSchema, req.body).reason)))
  .post('/bookings/:id/check-in', send((req, res) => bookings.checkIn(me(res), provider(req), param(req, 'id'), parse(p.checkInSchema, req.body))))
  .post('/bookings/:id/refuse', send((req, res) => bookings.refuse(me(res), provider(req), param(req, 'id'), parse(p.refuseSchema, req.body))))
  .post('/bookings/:id/no-show', send((req, res) => bookings.noShow(me(res), provider(req), param(req, 'id'))))
  .post('/bookings/:id/start', send((req, res) => bookings.begin(me(res), provider(req), param(req, 'id'))))
  .post('/bookings/:id/extras', send((req) => bookings.addExtra(provider(req), param(req, 'id'), parse(p.addExtraSchema, req.body)), 201))
  .post('/bookings/:id/finish', send((req, res) => bookings.finish(me(res), provider(req), param(req, 'id'), parse(p.finishBookingSchema, req.body))))
  .post('/bookings/:id/cash', send((req, res) => bookings.takeCash(me(res), provider(req), param(req, 'id'), parse(p.cashSchema, req.body).amountPaise)))

  .get('/walk-offers', send((req) => walks.offersFor(provider(req))))
  .get('/walks', send((req) => walks.listForWalker(provider(req))))
  .get('/walks/:id', send((req) => walks.getForWalker(provider(req), param(req, 'id'))))
  .post('/walks/:id/accept', send((req, res) => walks.accept(me(res), provider(req), param(req, 'id'))))
  .post('/walks/:id/give-back', send((req, res) => walks.giveBack(me(res), provider(req), param(req, 'id'))))
  .post('/walks/:id/no-show', send((req, res) => walks.noShow(me(res), provider(req), param(req, 'id'))))
  .post('/walks/:id/receive', send((req, res) => walks.receive(me(res), provider(req), param(req, 'id'), parse(p.receivePetSchema, req.body))))
  /** Also goes on after an incident. */
  .post('/walks/:id/start', send((req, res) => walks.begin(me(res), provider(req), param(req, 'id'))))
  .post('/walks/:id/points', send((req) => walks.addPoints(provider(req), param(req, 'id'), parse(p.walkPointsSchema, req.body))))
  .post('/walks/:id/events', send((req) => walks.addEvent(provider(req), param(req, 'id'), parse(p.addWalkEventSchema, req.body))))
  .post('/walks/:id/return', send((req, res) => walks.giveToOwner(me(res), provider(req), param(req, 'id'), parse(p.returnPetSchema, req.body))))
  .post('/walks/:id/cash', send((req, res) => walks.takeCash(me(res), provider(req), param(req, 'id'), parse(p.cashSchema, req.body).amountPaise)))

  .get('/spaces', send((req) => spaces.listSpaces(provider(req))))
  .post('/spaces', send((req) => spaces.saveSpace(provider(req), null, parse(s.spaceInputSchema, req.body)), 201))
  .put('/spaces/:id', send((req) => spaces.saveSpace(provider(req), param(req, 'id'), parse(s.spaceInputSchema, req.body))))
  .get('/pack-offers', send((req) => packs.listOffers(provider(req))))
  .post('/pack-offers', send((req) => packs.saveOffer(provider(req), null, parse(k.packOfferInputSchema, req.body)), 201))
  .put('/pack-offers/:id', send((req) => packs.saveOffer(provider(req), param(req, 'id'), parse(k.packOfferInputSchema, req.body))))
  .get('/packs', send((req) => packs.listForPartner(provider(req))))
  .post('/packs/:id/cancel', send((req, res) => packs.cancelForPartner(me(res), provider(req), param(req, 'id'), parse(p.declineSchema, req.body).reason)))
  .get('/calendar', send((req) => spaces.calendar(provider(req), parse(s.calendarQuerySchema, req.query).from)))
  .get('/stays', send((req) => stays.listForPartner(provider(req), parse(s.listStaysSchema, req.query).status)))
  .get('/stays/:id', send((req) => stays.getForPartner(provider(req), param(req, 'id'))))
  .get('/stays/:id/health', send((req, res) => stays.healthForPartner(me(res), provider(req), param(req, 'id'))))
  .post('/stays/:id/accept', send((req, res) => stays.accept(me(res), provider(req), param(req, 'id'))))
  .post('/stays/:id/decline', send((req, res) => stays.decline(me(res), provider(req), param(req, 'id'), parse(p.declineSchema, req.body).reason)))
  .post('/stays/:id/cancel', send((req, res) => stays.cancelForPartner(me(res), provider(req), param(req, 'id'), parse(p.declineSchema, req.body).reason)))
  .post('/stays/:id/check-in', send((req, res) => stays.checkIn(me(res), provider(req), param(req, 'id'), parse(s.checkInStaySchema, req.body))))
  .post('/stays/:id/not-taken', send((req, res) => stays.notTaken(me(res), provider(req), param(req, 'id'), parse(s.notTakenSchema, req.body))))
  .post('/stays/:id/updates', send((req, res) => stays.addUpdate(me(res), provider(req), param(req, 'id'), parse(s.stayUpdateInputSchema, req.body)), 201))
  .post('/stays/:id/trial', send((req, res) => stays.saveTrial(me(res), provider(req), param(req, 'id'), parse(s.trialInputSchema, req.body))))
  .post('/stays/:id/emergency', send((req, res) => stays.emergency(me(res), provider(req), param(req, 'id'), parse(s.stayEmergencySchema, req.body).note)))
  .post('/stays/:id/emergency-over', send((req, res) => stays.emergencyOver(me(res), provider(req), param(req, 'id'))))
  .post('/stays/:id/extras', send((req) => stays.addExtra(provider(req), param(req, 'id'), parse(s.stayExtraSchema, req.body)), 201))
  .post('/stays/:id/ready', send((req, res) => stays.ready(me(res), provider(req), param(req, 'id'), parse(s.readyStaySchema, req.body))))
  .post('/stays/:id/return', send((req, res) => stays.giveBack(me(res), provider(req), param(req, 'id'), parse(s.returnStaySchema, req.body))))

  .post(
    '/incidents',
    send((req, res) => incidents.report({ accountId: me(res), providerId: provider(req) }, parse(incidentInputSchema, req.body)), 201)
  )

  /** What waits and what is planned in the later features. */
  .get('/work', send((req) => fromAll(({ work }) => work?.(provider(req)))))

for (const { partner } of features) if (partner) providerRoutes.use(partner)

/** Any partner of Pet Care in the Vendor app. */
export const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/providers', send((_req, res) => providers.listOwn(me(res))))
  .post('/providers', send((req, res) => providers.register(me(res), parse(p.providerInputSchema, req.body)), 201))
  .post('/photo', uploadSingle('file', 'image'), send((req) => savePhoto('providers', req.file), 201))
  .use('/providers/:providerId', providerRoutes)
