import './register'
import { Router } from 'express'
import * as c from '@contracts/pet-care'
import * as k from '@contracts/pet-care/packs'
import * as s from '@contracts/pet-care/stays'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { uploadSingle } from '@/middleware/upload'
import { parse } from '@/utils/parse'
import { adminRoutes } from './admin.routes'
import * as bookings from './bookings.service'
import * as consents from './consents.service'
import * as discover from './discover.service'
import { features, fromAll } from './features'
import { savePhoto } from './files'
import * as incidents from './incidents.service'
import { partnerRoutes } from './partner.routes'
import * as packs from './packs.service'
import * as pets from './pets.service'
import { reviewOf } from './reviews.service'
import { keyOf, me, param, send } from './send'
import * as spaces from './spaces.service'
import * as stays from './stays.service'
import * as walks from './walks.service'

/** The owner of a pet, in the Customer app. */
const customerRoutes = Router()
  .use(requireAccount('customer'))
  .get('/pets', send((_req, res) => pets.list(me(res))))
  .post('/pets', send((req, res) => pets.add(me(res), parse(c.petInputSchema, req.body)), 201))
  /** One photo in the field "file". The answer is the path to save with the pet. */
  .post('/pets/photo', uploadSingle('file', 'image'), send((req) => savePhoto('pets', req.file), 201))
  .get('/pets/:id', send((req, res) => pets.get(me(res), param(req, 'id'))))
  .put('/pets/:id', send((req, res) => pets.update(me(res), param(req, 'id'), parse(c.petInputSchema, req.body))))
  .delete('/pets/:id', send((req, res) => pets.remove(me(res), param(req, 'id'))))
  .get('/pets/:id/health', send((req, res) => pets.health(me(res), param(req, 'id'))))
  .post(
    '/pets/:id/health',
    send((req, res) => pets.saveHealth(me(res), param(req, 'id'), null, parse(c.healthRecordInputSchema, req.body)), 201)
  )
  .put(
    '/pets/:id/health/:recordId',
    send((req, res) => pets.saveHealth(me(res), param(req, 'id'), param(req, 'recordId'), parse(c.healthRecordInputSchema, req.body)))
  )
  .delete('/pets/:id/health/:recordId', send((req, res) => pets.removeHealth(me(res), param(req, 'id'), param(req, 'recordId'))))
  .get('/pets/:id/consents', send((req, res) => consents.list(me(res), param(req, 'id'))))
  .post('/pets/:id/consents', send((req, res) => consents.grant(me(res), param(req, 'id'), parse(c.consentInputSchema, req.body)), 201))
  .delete('/pets/:id/consents/:providerId', send((req, res) => consents.revoke(me(res), param(req, 'id'), param(req, 'providerId'))))

  .get('/providers', send((req) => discover.browse(parse(c.browseProvidersSchema, req.query))))
  .get('/providers/emergency', send((req) => discover.emergency(parse(c.emergencySchema, req.query))))
  .get('/providers/:id', send((req) => discover.providerPage(param(req, 'id'))))
  .get('/providers/:id/slots', send((req) => discover.slots(param(req, 'id'), parse(c.slotsQuerySchema, req.query))))
  .post('/providers/:id/quote', send((req, res) => discover.quote(me(res), param(req, 'id'), parse(c.quoteBookingSchema, req.body))))
  .post(
    '/providers/:id/bookings',
    send((req, res) => bookings.book(accountOf(res), param(req, 'id'), parse(c.bookServiceSchema, req.body), keyOf(req)), 201)
  )

  .get('/bookings', send((_req, res) => bookings.listBookings(me(res))))
  .get('/bookings/:id', send((req, res) => bookings.getBooking(me(res), param(req, 'id'))))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancelOwn(me(res), param(req, 'id'), parse(c.cancelSchema, req.body).reason)))
  .post(
    '/bookings/:id/extras/:lineId',
    send((req, res) => bookings.answerExtra(me(res), param(req, 'id'), param(req, 'lineId'), parse(c.answerExtraSchema, req.body).approve))
  )
  .post('/bookings/:id/review', send((req, res) => reviewOf(me(res), param(req, 'id'), parse(c.reviewInputSchema, req.body)), 201))

  .get('/walks/prices', send(() => walks.prices()))
  .get('/walks', send((_req, res) => walks.listWalks(me(res))))
  .post('/walks', send((req, res) => walks.request(accountOf(res), parse(c.requestWalkSchema, req.body), keyOf(req)), 201))
  .get('/walks/:id', send((req, res) => walks.getWalk(me(res), param(req, 'id'))))
  .get('/walks/:id/live', send((req, res) => walks.live(me(res), param(req, 'id'))))
  .post('/walks/:id/cancel', send((req, res) => walks.cancelOwn(me(res), param(req, 'id'), parse(c.cancelSchema, req.body).reason)))
  .post('/walks/:id/review', send((req, res) => reviewOf(me(res), param(req, 'id'), parse(c.reviewInputSchema, req.body)), 201))

  .get('/stays/search', send((req, res) => spaces.search(me(res), parse(s.searchStaysSchema, req.query))))
  .post('/providers/:id/stays', send((req, res) => stays.request(accountOf(res), param(req, 'id'), parse(s.requestStaySchema, req.body), keyOf(req)), 201))
  .get('/stays', send((_req, res) => stays.listStays(me(res))))
  .get('/stays/:id', send((req, res) => stays.getStay(me(res), param(req, 'id'))))
  .put('/stays/:id/contacts', send((req, res) => stays.saveContacts(me(res), param(req, 'id'), parse(s.contactsSchema, req.body))))
  .post('/stays/:id/cancel', send((req, res) => stays.cancelOwn(me(res), param(req, 'id'), parse(c.cancelSchema, req.body).reason)))
  .post(
    '/stays/:id/extras/:lineId',
    send((req, res) => stays.answerExtra(me(res), param(req, 'id'), param(req, 'lineId'), parse(c.answerExtraSchema, req.body).approve))
  )
  .post('/stays/:id/confirm-return', send((req, res) => stays.confirmReturn(me(res), param(req, 'id'))))
  .post('/stays/:id/review', send((req, res) => reviewOf(me(res), param(req, 'id'), parse(c.reviewInputSchema, req.body)), 201))

  .get('/pack-offers', send((req, res) => packs.offersFor(me(res), parse(k.packOffersQuerySchema, req.query).petId)))
  .get('/packs', send((_req, res) => packs.listPacks(me(res))))
  .post('/packs', send((req, res) => packs.buy(accountOf(res), parse(k.buyPackSchema, req.body), keyOf(req)), 201))
  .get('/packs/:id', send((req, res) => packs.getPack(me(res), param(req, 'id'))))
  .post('/packs/:id/cancel', send((req, res) => packs.cancelOwn(me(res), param(req, 'id'), parse(c.cancelSchema, req.body).reason)))

  .post('/incidents', send((req, res) => incidents.report({ accountId: me(res) }, parse(c.incidentInputSchema, req.body)), 201))

  /** Everything this customer has in the later features, for the first page and the history. */
  .get('/going', send((_req, res) => fromAll(({ going }) => going?.(me(res)))))

for (const { customer } of features) if (customer) customerRoutes.use(customer)

export const petCareRoutes = Router().use('/admin', adminRoutes).use('/partner', partnerRoutes).use(customerRoutes)
