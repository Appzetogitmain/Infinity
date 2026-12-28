import { cancelSchema, reviewInputSchema } from '@contracts/pet-care'
import { cancelForSchema, endWalkSchema } from '@contracts/pet-care/admin'
import * as l from '@contracts/pet-care/livestock'
import { cashSchema, declineSchema } from '@contracts/pet-care/partner'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import type { PetFeature } from './features'
import * as farm from './livestock.service'
import { reviewOf } from './reviews.service'
import { featureRouter, keyOf, me, param, provider, send, staff } from './send'

const customer = featureRouter()
  .get('/farm-offers', send((req) => farm.offers(parse(l.farmOffersQuerySchema, req.query))))
  .get('/farm-visits', send((_req, res) => farm.listVisits(me(res))))
  .post('/farm-visits', send((req, res) => farm.request(accountOf(res), parse(l.requestFarmVisitSchema, req.body), keyOf(req)), 201))
  .get('/farm-visits/:id', send((req, res) => farm.getVisit(me(res), param(req, 'id'))))
  .post('/farm-visits/:id/cancel', send((req, res) => farm.cancelOwn(me(res), param(req, 'id'), parse(cancelSchema, req.body).reason)))
  .post('/farm-visits/:id/review', send((req, res) => reviewOf(me(res), param(req, 'id'), parse(reviewInputSchema, req.body)), 201))

const partner = featureRouter()
  .get('/farm-services', send((req) => farm.listServices(provider(req))))
  .post('/farm-services', send((req) => farm.saveService(provider(req), null, parse(l.farmServiceInputSchema, req.body)), 201))
  .put('/farm-services/:id', send((req) => farm.saveService(provider(req), param(req, 'id'), parse(l.farmServiceInputSchema, req.body))))
  .get('/farm-visits', send((req) => farm.listForPartner(provider(req))))
  .get('/farm-visits/:id', send((req) => farm.getForPartner(provider(req), param(req, 'id'))))
  .post('/farm-visits/:id/confirm', send((req, res) => farm.confirm(me(res), provider(req), param(req, 'id'), parse(l.confirmFarmVisitSchema, req.body).startsAt)))
  .post('/farm-visits/:id/decline', send((req, res) => farm.decline(me(res), provider(req), param(req, 'id'), parse(declineSchema, req.body).reason)))
  .post('/farm-visits/:id/cancel', send((req, res) => farm.cancelForPartner(me(res), provider(req), param(req, 'id'), parse(declineSchema, req.body).reason)))
  .post('/farm-visits/:id/arrive', send((req, res) => farm.arrive(me(res), provider(req), param(req, 'id'), parse(l.arriveFarmSchema, req.body))))
  .post('/farm-visits/:id/refuse', send((req, res) => farm.refuse(me(res), provider(req), param(req, 'id'), parse(l.refuseFarmSchema, req.body))))
  .post('/farm-visits/:id/no-show', send((req, res) => farm.noShow(me(res), provider(req), param(req, 'id'))))
  /** One treatment. Sent again after a bad network, it is saved once. */
  .post('/farm-visits/:id/notes', send((req, res) => farm.addNote(me(res), provider(req), param(req, 'id'), parse(l.treatmentInputSchema, req.body)), 201))
  .post('/farm-visits/:id/finish', send((req, res) => farm.finish(me(res), provider(req), param(req, 'id'), parse(l.finishFarmSchema, req.body))))
  .post('/farm-visits/:id/cash', send((req, res) => farm.takeCash(me(res), provider(req), param(req, 'id'), parse(cashSchema, req.body).amountPaise)))

const admin = featureRouter()
  .get('/farm-visits', send((req) => farm.listForAdmin(parse(l.listFarmVisitsSchema, req.query).status)))
  .post('/farm-visits/:id/cancel', send((req, res) => farm.cancelForAdmin(staff(res), param(req, 'id'), parse(cancelForSchema, req.body))))
  .post('/farm-visits/:id/end', send((req, res) => farm.endForAdmin(staff(res), param(req, 'id'), parse(endWalkSchema, req.body).note)))
  .post('/farm-visits/:id/words', send((req, res) => farm.wordsForAdmin(staff(res), param(req, 'id'), parse(l.readFarmWordsSchema, req.body).reason)))
  .post('/farm-visits/:id/outbreak', send((req, res) => farm.handleOutbreak(staff(res), param(req, 'id'), parse(l.outbreakHandledSchema, req.body).note)))

export const livestock: PetFeature = {
  id: 'livestock',
  customer, partner, admin,
  order: { subject: 'Farm visit', is: farm.isVisit, due: farm.visitDue, paid: farm.onVisitPaid, about: farm.about, canRate: ['completed'], earned: farm.earned },
  busy: farm.busy, going: farm.going, work: farm.work, alerts: farm.alerts, keepLimits: farm.keepLimits,
}
