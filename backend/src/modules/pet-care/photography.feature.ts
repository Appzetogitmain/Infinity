import type { Request } from 'express'
import { cancelForSchema } from '@contracts/pet-care/admin'
import { cancelSchema, reviewInputSchema } from '@contracts/pet-care'
import { declineSchema } from '@contracts/pet-care/partner'
import * as c from '@contracts/pet-care/photography'
import { accountOf } from '@/core/auth/accounts'
import { uploadSingle } from '@/middleware/upload'
import { parse } from '@/utils/parse'
import type { PetFeature } from './features'
import { sendPaper } from './files'
import * as catalog from './photography.catalog'
import * as photos from './photography.photos'
import * as shoots from './photography.service'
import { reviewOf } from './reviews.service'
import { featureRouter, keyOf, me, param, provider, send, staff } from './send'

const id = (req: Request) => param(req, 'id')
const photoId = (req: Request) => param(req, 'photoId')
const dayOf = (req: Request) => parse(c.shootSlotsSchema, req.query).day

const customer = featureRouter()
  .get('/photographers', send((req, res) => catalog.find(me(res), parse(c.findShootsSchema, req.query))))
  .get('/photographers/:id', send((req) => catalog.photographerPage(id(req))))
  .get('/shoot-packages/:id/slots', send((req) => catalog.packageSlots(id(req), dayOf(req))))
  .get('/shoots', send((_req, res) => shoots.list({ customerId: me(res) })))
  .post('/shoots', send((req, res) => shoots.ask(accountOf(res), parse(c.askShootSchema, req.body), keyOf(req)), 201))
  .get('/shoots/:id', send((req, res) => shoots.read(id(req), { customerId: me(res) })))
  .get('/shoots/:id/slots', send((req, res) => shoots.slotsFor(id(req), { customerId: me(res) }, dayOf(req))))
  .post('/shoots/:id/date', send((req, res) => shoots.changeDate(id(req), { customerId: me(res) }, parse(c.moveShootSchema, req.body))))
  .post('/shoots/:id/cancel', send((req, res) => shoots.cancelOwn(me(res), id(req), parse(cancelSchema, req.body).reason)))
  .post('/shoots/:id/offer', send((req, res) => shoots.answerOffer(me(res), id(req), parse(c.answerOfferSchema, req.body))))
  .put('/shoots/:id/marketing', send((req, res) => photos.setMarketing(me(res), id(req), parse(c.marketingSchema, req.body).isAllowed)))
  .post('/shoots/:id/choice', send((req, res) => photos.choose(me(res), id(req), parse(c.choosePhotosSchema, req.body))))
  .post('/shoots/:id/review', send((req, res) => reviewOf(me(res), id(req), parse(reviewInputSchema, req.body))))
  .get('/shoots/:id/photos/:photoId/preview', async (req, res, next) => sendPaper(res, next, await photos.fileOf(id(req), photoId(req), { customerId: me(res) }, 'preview')))
  .get('/shoots/:id/photos/:photoId/final', async (req, res, next) => sendPaper(res, next, await photos.fileOf(id(req), photoId(req), { customerId: me(res) }, 'final')))

const partner = featureRouter()
  .get('/photography/packages', send((req) => catalog.listPackages(provider(req))))
  .post('/photography/packages', send((req) => catalog.savePackage(provider(req), null, parse(c.shootPackageInputSchema, req.body)), 201))
  .put('/photography/packages/:id', send((req) => catalog.savePackage(provider(req), id(req), parse(c.shootPackageInputSchema, req.body))))
  .get('/photography/portfolio', send((req) => catalog.listPortfolio(provider(req))))
  .post('/photography/portfolio', send((req) => catalog.addToPortfolio(provider(req), parse(c.portfolioInputSchema, req.body)), 201))
  .delete('/photography/portfolio/:id', send((req) => catalog.removeFromPortfolio(provider(req), id(req))))
  .get('/photography/shoots', send((req) => shoots.list({ providerId: provider(req) })))
  .get('/photography/shoots/:id', send((req) => shoots.read(id(req), { providerId: provider(req) })))
  .get('/photography/shoots/:id/slots', send((req) => shoots.slotsFor(id(req), { providerId: provider(req) }, dayOf(req))))
  .post('/photography/shoots/:id/confirm', send((req, res) => shoots.confirm(me(res), provider(req), id(req))))
  .post('/photography/shoots/:id/decline', send((req, res) => shoots.decline(me(res), provider(req), id(req), parse(declineSchema, req.body).reason)))
  .post('/photography/shoots/:id/cancel', send((req, res) => shoots.cancelForPartner(me(res), provider(req), id(req), parse(declineSchema, req.body).reason)))
  .post('/photography/shoots/:id/date', send((req) => shoots.changeDate(id(req), { providerId: provider(req) }, parse(c.moveShootSchema, req.body))))
  .post('/photography/shoots/:id/start', send((req, res) => shoots.start(me(res), provider(req), id(req), parse(c.startShootSchema, req.body))))
  .post('/photography/shoots/:id/no-show', send((req, res) => shoots.noShow(me(res), provider(req), id(req))))
  .post('/photography/shoots/:id/break', send((req) => shoots.rest(provider(req), id(req), true)))
  .post('/photography/shoots/:id/go-on', send((req) => shoots.rest(provider(req), id(req), false)))
  .post('/photography/shoots/:id/finish', send((req) => shoots.finish(provider(req), id(req))))
  .post('/photography/shoots/:id/offer', send((req) => shoots.offer(provider(req), id(req), parse(c.offerShootSchema, req.body))))
  .post('/photography/shoots/:id/photos', uploadSingle('file', 'image', c.PREVIEW_MAX_MB), send((req) => photos.addPreview(provider(req), id(req), req.file), 201))
  .delete('/photography/shoots/:id/photos/:photoId', send((req) => photos.removePreview(provider(req), id(req), photoId(req))))
  .post('/photography/shoots/:id/previews', send((req) => photos.sendPreviews(provider(req), id(req))))
  .get('/photography/shoots/:id/photos/:photoId/preview', async (req, res, next) => sendPaper(res, next, await photos.fileOf(id(req), photoId(req), { providerId: provider(req) }, 'preview')))
  .post('/photography/shoots/:id/photos/:photoId/final', uploadSingle('file', 'image', c.FINAL_MAX_MB), send((req) => photos.addFinal(provider(req), id(req), photoId(req), req.file), 201))
  .post('/photography/shoots/:id/deliver', send((req, res) => photos.deliver(me(res), provider(req), id(req))))
  .post(
    '/photography/shoots/:id/photos/:photoId/portfolio',
    send((req) => photos.publish(provider(req), id(req), photoId(req), parse(c.publishPhotoSchema, req.body).words))
  )

const admin = featureRouter()
  .get('/photography/shoots', send((req) => shoots.list(null, parse(c.listShootsSchema, req.query).status)))
  .get('/photography/shoots/:id', send((req) => shoots.read(id(req), null)))
  .post('/photography/shoots/:id/cancel', send((req, res) => shoots.cancelForAdmin(staff(res), id(req), parse(cancelForSchema, req.body))))

export const photography: PetFeature = {
  id: 'photography',
  customer,
  partner,
  admin,
  order: { subject: 'Photo session', is: shoots.isShoot, due: shoots.shootDue, paid: shoots.onShootPaid, about: photos.aboutShoot, canRate: ['completed'], earned: photos.earnedShoots },
  busy: catalog.busyShoots,
  going: shoots.goingFor,
  work: shoots.workFor,
  alerts: async () => {
    const [late, forgotten] = await Promise.all([photos.countLate(), photos.countForgotten()])
    return [
      { feature: 'photography', title: 'Late photos', helper: 'The last day for the photographer is over', value: late, page: 'photography', isUrgent: true },
      { feature: 'photography', title: 'Photo sessions not started', helper: 'The time was more than a day ago', value: forgotten, page: 'photography', isUrgent: false },
    ]
  },
  keepLimits: photos.keepShootLimits,
}
