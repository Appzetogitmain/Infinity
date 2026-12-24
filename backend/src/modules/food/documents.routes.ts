import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import * as c from '@contracts/food/documents'
import { accountOf } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import type { Owner } from './documents.rules'
import * as documents from './documents.service'

/**
 * The papers of restaurants and delivery partners. food.routes.ts mounts these three routers
 * behind its own sign-in checks; none of them is reachable without one.
 */

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string

/**
 * Streams the file of a paper. `owner` limits it to that owner's papers; without one it is for the admin.
 * The file is never cached or stored by anything on the way: it is someone's licence or PAN card.
 */
const sendDocument =
  (owner?: (req: Request, res: Response) => Owner): RequestHandler =>
  async (req, res, next) => {
    const { place, contentType } = await documents.fileOf(param(req, 'id'), owner?.(req, res))
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Disposition', 'inline')
    res.type(contentType)
    // dotfiles: the storage folder itself may be under a folder that starts with a dot. Our own names never do.
    res.sendFile(place, { cacheControl: false, dotfiles: 'allow' }, (error) => {
      // The row is there but the file is gone, such as after moving the storage folder.
      if (error && !res.headersSent) next(ApiError.notFound('Document'))
    })
  }

/* ---------- Restaurant owner and driver: the same routes, only whose papers they are differs ---------- */

const ownerRoutes = (owner: (req: Request, res: Response) => Owner) =>
  // mergeParams: the restaurant's id is in the address this router is mounted at.
  Router({ mergeParams: true })
    .get('/documents', send((req, res) => documents.listRequired(owner(req, res))))
    /** One file in the field "file", with the fields of `uploadDocumentSchema`. */
    .post(
      '/documents',
      uploadSingle('file', 'document', c.DOCUMENT_MAX_MB),
      send((req, res) => {
        if (!req.file) throw ApiError.validation({ file: 'Choose a file.' })
        return documents.upload(owner(req, res), parse(c.uploadDocumentSchema, req.body), req.file)
      }, 201)
    )
    .get('/documents/:id/file', sendDocument(owner))

/** Mounted at /partner/restaurants/:restaurantId, after the check that the restaurant is the partner's own. */
export const documentPartnerRoutes = ownerRoutes((req) => ({ kind: 'restaurant', id: param(req, 'restaurantId') }))

/** Mounted in the driver routes, after `requireAccount('driver')`. A driver's papers go by their account. */
export const documentDriverRoutes = ownerRoutes((_req, res) => ({ kind: 'driver', id: accountOf(res).id }))

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id

/** Mounted in the admin routes, after `requireStaff('admin')`. */
export const documentAdminRoutes = Router()
  .get('/document-types', send((req) => documents.listTypes(parse(c.listDocumentTypesSchema, req.query).ownerKind)))
  .post(
    '/document-types',
    send((req, res) => documents.createType(staff(res), parse(c.documentTypeInputSchema, req.body)), 201)
  )
  // Before the route with an id, which would take "order" for one.
  .put('/document-types/order', send((req, res) => documents.orderTypes(staff(res), parse(c.documentTypeOrderSchema, req.body))))
  .put(
    '/document-types/:id',
    send((req, res) => documents.updateType(param(req, 'id'), staff(res), parse(c.documentTypeUpdateSchema, req.body)))
  )
  .delete('/document-types/:id', send((req, res) => documents.removeType(param(req, 'id'), staff(res))))
  /** The papers of one restaurant, with those that are still missing. */
  .get('/restaurants/:id/documents', send((req) => documents.listRequired({ kind: 'restaurant', id: param(req, 'id') })))
  .post(
    '/restaurants/:id/documents',
    uploadSingle('file', 'document', c.DOCUMENT_MAX_MB),
    send((req, res) => {
      if (!req.file) throw ApiError.validation({ file: 'Choose a file.' })
      return documents.uploadAsAdmin(staff(res), param(req, 'id'), parse(c.uploadDocumentSchema, req.body), req.file)
    }, 201)
  )
  .get('/documents', send((req) => documents.listAll(parse(c.listDocumentsSchema, req.query))))
  .post(
    '/documents/:id/decision',
    send((req, res) =>
      documents.decide(
        param(req, 'id'),
        staff(res),
        parse(decisionSchema, req.body),
        parse(c.seenDocumentSchema, req.body).uploadedAt
      )
    )
  )
  .get('/documents/:id/file', sendDocument())
