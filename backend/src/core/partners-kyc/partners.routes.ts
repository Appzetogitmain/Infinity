import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import * as c from '@contracts/partners'
import { allowsModule } from '@contracts/staff'
import { uploadSingle } from '../../middleware/upload'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { accountOf, requireAccount } from '../auth/accounts'
import { staffOf } from '../auth/auth.routes'
import { changesOnlyOwnLists } from '../staff/staff.reach'
import { accessOf } from '../staff/staff.service'
import * as partners from './partners.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const idOf = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const serviceOf = (req: Request) => parse(z.object({ service: z.enum(c.partnerServices) }), req.params).service
const me = (res: Response) => accountOf(res).id
const staff = (res: Response) => staffOf(res).id

/**
 * Streams the file of a paper. It is never cached or stored by anything on the way: it is someone's PAN card or
 * bank paper.
 */
const sendFile =
  (find: (req: Request, res: Response) => Promise<{ place: string; contentType: string }>): RequestHandler =>
  async (req, res, next) => {
    const { place, contentType } = await find(req, res)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Disposition', 'inline')
    res.type(contentType)
    // dotfiles: the storage folder itself may be under a folder that starts with a dot. Our own names never do.
    res.sendFile(place, { cacheControl: false, dotfiles: 'allow' }, (error) => {
      // The row is there but the file is gone, such as after moving the storage folder.
      if (error && !res.headersSent) next(ApiError.notFound('Document'))
    })
  }

/** The Vendor app: the partner's sign-up. Everything is the signed-in partner's own. */
export const partnerSignupRoutes = Router()
  .use(requireAccount('partner'))
  .get('/signup', send((_req, res) => partners.signup(me(res))))
  .put('/signup/profile', send((req, res) => partners.saveProfile(me(res), parse(c.partnerProfileSchema, req.body))))
  .put(
    '/signup/services/:service',
    send((req, res) => partners.saveApplication(me(res), serviceOf(req), parse(c.applicationInputSchema, req.body)))
  )
  .post('/signup/services/:service/submit', send((req, res) => partners.submit(me(res), serviceOf(req))))
  /** One file in the field "file", with the fields of `uploadPartnerDocumentSchema`. */
  .post(
    '/signup/documents',
    uploadSingle('file', 'document', c.PARTNER_DOCUMENT_MAX_MB),
    send((req, res) => {
      if (!req.file) throw ApiError.validation({ file: 'Choose a file.' })
      return partners.upload(me(res), parse(c.uploadPartnerDocumentSchema, req.body), req.file)
    }, 201)
  )
  .get('/signup/documents/:id/file', sendFile((req, res) => partners.fileOf(idOf(req), me(res))))

/** The admin panel: review what partners sent. Mounted behind the admin sign-in. */
export const adminPartnerRoutes = Router()
  .get('/applications', send((req) => partners.listApplications(parse(c.listApplicationsSchema, req.query))))
  .get('/applications/:id', send((req, res) => partners.viewApplication(idOf(req), staff(res))))
  .post(
    '/applications/:id/decision',
    send((req, res) => partners.decideApplication(idOf(req), staff(res), parse(decisionSchema, req.body), { papersFirst: true }))
  )
  .get('/documents/:id/file', sendFile((req, res) => partners.viewFile(idOf(req), staff(res))))
  .post(
    '/documents/:id/decision',
    send((req, res) =>
      partners.decideDocument(idOf(req), staff(res), parse(decisionSchema, req.body), parse(c.seenPaperSchema, req.body).uploadedAt)
    )
  )
  .get('/document-lists', send(() => partners.documentLists()))
  .put(
    '/document-lists',
    send(async (req, res) => {
      const lists = parse(c.documentListsSchema, req.body)
      const access = await accessOf(staff(res))
      if (!access.unrestricted) {
        const modules = access.permissions.map((item) => item.module).filter((id) => allowsModule(access, id))
        if (!changesOnlyOwnLists(await partners.documentLists(), lists, modules)) {
          throw new ApiError(403, 'Only the main admin changes the documents of other partners.', 'NO_ACCESS')
        }
      }
      return partners.saveDocumentLists(lists, staff(res))
    })
  )
