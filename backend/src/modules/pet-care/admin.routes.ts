import { Router, type RequestHandler, type Response } from 'express'
import * as a from '@contracts/pet-care/admin'
import { PAPER_MAX_MB, uploadDocumentSchema } from '@contracts/pet-care/partner'
import { listPacksSchema } from '@contracts/pet-care/packs'
import { listStaysSchema } from '@contracts/pet-care/stays'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as bookings from './bookings.service'
import * as earnings from './earnings.service'
import * as incidents from './incidents.service'
import * as packs from './packs.service'
import * as providers from './providers.service'
import * as reviews from './reviews.service'
import { param, send } from './send'
import { getSettings, saveSettings } from './settings.service'
import * as stays from './stays.service'
import { summary } from './summary.service'
import * as walks from './walks.service'

const staff = (res: Response) => staffOf(res).id

/** Streams the file of a paper. Nothing on the way may keep a copy: it is someone's identity paper. */
const documentFile: RequestHandler = async (req, res, next) => {
  const { place, contentType } = await providers.documentFile(param(req, 'id'))
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Disposition', 'inline')
  res.type(contentType)
  // dotfiles: the storage folder itself may be under a folder that starts with a dot. Our own names never do.
  res.sendFile(place, { cacheControl: false, dotfiles: 'allow' }, (error) => {
    if (error && !res.headersSent) next(ApiError.notFound('Document'))
  })
}

/** The Pet Care pages of the admin panel. */
export const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/summary', send(() => summary()))
  .get('/providers', send((req) => providers.listAll(parse(a.listProvidersSchema, req.query).status)))
  .post('/providers/:id/decision', send((req, res) => providers.decide(param(req, 'id'), staff(res), parse(a.decideProviderSchema, req.body))))
  .put('/providers/:id/active', send((req, res) => providers.setActive(param(req, 'id'), staff(res), parse(a.providerActiveSchema, req.body).isActive)))
  .put(
    '/providers/:id/commission',
    send((req, res) => providers.setCommission(param(req, 'id'), staff(res), parse(a.commissionSchema, req.body).commissionBps))
  )
  .post(
    '/providers/:id/documents',
    uploadSingle('file', 'document', PAPER_MAX_MB),
    send((req, res) => providers.sendDocumentFor(staff(res), param(req, 'id'), parse(uploadDocumentSchema, req.body).kind, req.file), 201)
  )
  .get('/documents/:id/file', documentFile)

  .get('/bookings', send((req) => bookings.listForAdmin(parse(a.listBookingsSchema, req.query).status)))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancelForAdmin(staff(res), param(req, 'id'), parse(a.cancelForSchema, req.body))))
  .get('/walks', send((req) => walks.listForAdmin(parse(a.listWalksSchema, req.query).status)))
  .post('/walks/:id/cancel', send((req, res) => walks.cancelForAdmin(staff(res), param(req, 'id'), parse(a.cancelForSchema, req.body))))
  .post('/walks/:id/end', send((req, res) => walks.endForAdmin(staff(res), param(req, 'id'), parse(a.endWalkSchema, req.body).note)))
  .get('/stays', send((req) => stays.listForAdmin(parse(listStaysSchema, req.query).status)))
  .get('/missing-updates', send(() => stays.missingForAdmin()))
  .post('/stays/:id/cancel', send((req, res) => stays.cancelForAdmin(staff(res), param(req, 'id'), parse(a.cancelForSchema, req.body))))
  .post('/stays/:id/end', send((req, res) => stays.endForAdmin(staff(res), param(req, 'id'), parse(a.endWalkSchema, req.body).note)))
  .get('/packs', send((req) => packs.listForAdmin(parse(listPacksSchema, req.query).status)))
  .post('/packs/:id/cancel', send((req, res) => packs.cancelForAdmin(staff(res), param(req, 'id'), parse(a.endWalkSchema, req.body).note)))
  .get('/incidents', send((req) => incidents.listAll(parse(a.listIncidentsSchema, req.query).status)))
  .patch('/incidents/:id', send((req, res) => incidents.update(staff(res), param(req, 'id'), parse(a.updateIncidentSchema, req.body))))
  .get('/reviews', send(() => reviews.listAll()))
  .put('/reviews/:id/hidden', send((req, res) => reviews.setHidden(staff(res), param(req, 'id'), parse(a.hideReviewSchema, req.body).isHidden)))
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(parse(a.petCareSettingsSchema, req.body), staff(res))))
  .get('/money', send(() => earnings.money()))
  .get('/providers/:id/money', send((req) => earnings.earnings(param(req, 'id'))))
  .post('/providers/:id/payouts', send((req, res) => earnings.recordPayout(staff(res), param(req, 'id'), parse(a.recordPayoutSchema, req.body)), 201))
