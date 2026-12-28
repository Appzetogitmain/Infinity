import { cancelSchema, reviewInputSchema } from '@contracts/pet-care'
import { cancelForSchema } from '@contracts/pet-care/admin'
import { declineSchema } from '@contracts/pet-care/partner'
import * as c from '@contracts/pet-care/sitting'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import type { PetFeature } from './features'
import { reviewOf } from './reviews.service'
import { featureRouter, keyOf, me, param, provider, send, staff } from './send'
import * as claims from './sitting.claims'
import * as desk from './sitting.desk'
import * as offers from './sitting.offers'
import * as replace from './sitting.replace'
import * as sittings from './sitting.service'
import * as visits from './sitting.visits'

const customer = featureRouter()
  // The place and the pets are in the body, so that they are in no address.
  .post('/sittings/search', send((req, res) => offers.search(me(res), parse(c.searchSittersSchema, req.body))))
  .get('/sittings', send((_req, res) => sittings.listSittings(me(res))))
  .post('/sittings', send((req, res) => sittings.request(accountOf(res), parse(c.requestSittingSchema, req.body), keyOf(req)), 201))
  .get('/sittings/:id', send((req, res) => sittings.getSitting(me(res), param(req, 'id'))))
  .post('/sittings/:id/cancel', send((req, res) => sittings.cancelOwn(me(res), param(req, 'id'), parse(cancelSchema, req.body).reason)))
  .post('/sittings/:id/end', send((req, res) => sittings.endOwn(me(res), param(req, 'id'), parse(cancelSchema, req.body).reason)))
  .post('/sittings/:id/confirm', send((req, res) => sittings.confirmEnd(me(res), param(req, 'id'), parse(c.confirmSittingSchema, req.body).isKeyBack)))
  .put('/sittings/:id/access', send((req, res) => sittings.saveAccess(me(res), param(req, 'id'), parse(c.accessInputSchema, req.body))))
  .post('/sittings/:id/key', send((req, res) => visits.confirmKey(me(res), param(req, 'id'), parse(c.confirmKeySchema, req.body))))
  .post('/sittings/:id/visits/:visitId/arrived', send((req, res) => visits.confirmArrival(me(res), param(req, 'id'), param(req, 'visitId'))))
  .post(
    '/sittings/:id/replacements/:replacementId',
    send((req, res) => replace.answerFor(me(res), param(req, 'id'), param(req, 'replacementId'), parse(c.answerReplacementSchema, req.body).approve))
  )
  .post('/sittings/:id/claims', send((req, res) => claims.add({ accountId: me(res), customerId: me(res) }, param(req, 'id'), parse(c.claimInputSchema, req.body)), 201))
  .post(
    '/sittings/:id/claims/:claimId/answer',
    send((req, res) => claims.answer({ accountId: me(res), customerId: me(res) }, param(req, 'id'), param(req, 'claimId'), parse(c.answerClaimSchema, req.body)))
  )
  .post('/sittings/:id/review', send((req, res) => reviewOf(me(res), param(req, 'id'), parse(reviewInputSchema, req.body)), 201))

const partner = featureRouter()
  .get('/sitting-services', send((req) => offers.listServices(provider(req))))
  .post('/sitting-services', send((req) => offers.saveService(provider(req), null, parse(c.sittingServiceInputSchema, req.body)), 201))
  .put('/sitting-services/:id', send((req) => offers.saveService(provider(req), param(req, 'id'), parse(c.sittingServiceInputSchema, req.body))))
  .get('/sittings', send((req) => sittings.listForPartner(provider(req), parse(c.listSittingsSchema, req.query).status)))
  .get('/sittings/:id', send((req) => sittings.getForPartner(provider(req), param(req, 'id'))))
  .post('/sittings/:id/accept', send((req, res) => sittings.accept(me(res), provider(req), param(req, 'id'))))
  .post('/sittings/:id/decline', send((req, res) => sittings.decline(me(res), provider(req), param(req, 'id'), parse(declineSchema, req.body).reason)))
  .post('/sittings/:id/cancel', send((req, res) => sittings.cancelForPartner(me(res), provider(req), param(req, 'id'), parse(declineSchema, req.body).reason)))
  .post('/sittings/:id/ready', send((req, res) => sittings.ready(me(res), provider(req), param(req, 'id'), parse(c.sittingNoteSchema, req.body).note)))
  .post('/sittings/:id/emergency', send((req, res) => sittings.emergency(me(res), provider(req), param(req, 'id'), parse(c.sittingNoteSchema, req.body).note)))
  .post('/sittings/:id/emergency-over', send((req, res) => sittings.emergencyOver(me(res), provider(req), param(req, 'id'))))
  .post('/sittings/:id/key', send((req, res) => visits.noteKey(me(res), provider(req), param(req, 'id'), parse(c.keyStepSchema, req.body).step)))
  .post('/sittings/:id/visits/:visitId/check-in', send((req, res) => visits.checkIn(me(res), provider(req), param(req, 'id'), param(req, 'visitId'), parse(c.visitCheckInSchema, req.body))))
  .put('/sittings/:id/visits/:visitId/tasks', send((req) => visits.saveTasks(provider(req), param(req, 'id'), param(req, 'visitId'), parse(c.visitTasksSchema, req.body))))
  .post('/sittings/:id/visits/:visitId/finish', send((req, res) => visits.finish(me(res), provider(req), param(req, 'id'), param(req, 'visitId'), parse(c.finishVisitSchema, req.body))))
  .post(
    '/sittings/:id/visits/:visitId/no-entry',
    send((req, res) => visits.cannotEnter(me(res), provider(req), param(req, 'id'), param(req, 'visitId'), parse(c.sittingNoteSchema, req.body).note))
  )
  /** A POST, because each look is written down. */
  .post(
    '/sittings/:id/visits/:visitId/access',
    send((req, res) => {
      res.setHeader('Cache-Control', 'private, no-store')
      return visits.access(me(res), provider(req), param(req, 'id'), param(req, 'visitId'))
    })
  )
  .post('/sittings/:id/claims', send((req, res) => claims.add({ accountId: me(res), providerId: provider(req) }, param(req, 'id'), parse(c.claimInputSchema, req.body)), 201))
  .post(
    '/sittings/:id/claims/:claimId/answer',
    send((req, res) => claims.answer({ accountId: me(res), providerId: provider(req) }, param(req, 'id'), param(req, 'claimId'), parse(c.answerClaimSchema, req.body)))
  )
  .post('/sittings/:id/stop', send((req) => replace.stop(provider(req), param(req, 'id'), parse(declineSchema, req.body).reason)))
  /** A phone number is in the body, so that it is in no address. */
  .post('/sittings/:id/find-sitters', send((req) => replace.choices(provider(req), param(req, 'id'), parse(c.findSittersSchema, req.body).phone)))
  .post('/sittings/:id/replacements', send((req) => replace.propose(provider(req), param(req, 'id'), parse(c.proposeSitterSchema, req.body)), 201))
  .get('/sitting-offers', send((req) => replace.offersFor(provider(req))))
  .post('/sitting-offers/:id/accept', send((req) => replace.answerOffer(provider(req), param(req, 'id'), true)))
  .post('/sitting-offers/:id/decline', send((req) => replace.answerOffer(provider(req), param(req, 'id'), false)))

const admin = featureRouter()
  .get('/sittings', send((req) => sittings.listForAdmin(parse(c.listSittingsSchema, req.query).status)))
  .post('/sittings/:id/cancel', send((req, res) => sittings.cancelForAdmin(staff(res), param(req, 'id'), parse(cancelForSchema, req.body))))
  .post('/sittings/:id/end', send((req, res) => sittings.endForAdmin(staff(res), param(req, 'id'), parse(c.endSittingSchema, req.body))))
  .post('/sittings/:id/emergency-over', send((req, res) => sittings.emergencyOverForAdmin(staff(res), param(req, 'id'))))
  .post('/sittings/:id/claims/:claimId/settle', send((req, res) => claims.settle(staff(res), param(req, 'id'), param(req, 'claimId'), parse(c.settleClaimSchema, req.body))))

/** Pet sitting at the home of the owner (M08-F11). */
export const sitting: PetFeature = {
  id: 'sitting',
  customer, partner, admin,
  order: { subject: 'pet sitting', is: sittings.isSitting, due: sittings.due, paid: sittings.onPaid, about: desk.about, canRate: ['completed'], earned: desk.earned },
  busy: offers.busy,
  going: desk.going,
  work: desk.work,
  alerts: desk.alerts,
  keepLimits: sittings.keepSittingLimits,
}
