import path from 'node:path'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/food/dining'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { saveFile } from '@/core/media/files'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as dining from './dining.service'

/** Tables: booking, the bill and the page about eating there. food.routes.ts mounts these three routers. */

const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })
const shop = (req: Request) => param(req, 'restaurantId')
const id = (req: Request) => param(req, 'id')
const me = (res: Response) => accountOf(res).id

/** Looking around needs no login. Bookings do. They come first, so "bookings" is never read as a restaurant. */
export const diningCustomerRoutes = Router()
  .use('/dining/bookings', requireAccount('customer'))
  .get('/dining/bookings', send((_req, res) => dining.list(dining.ofCustomer(me(res)))))
  .post(
    '/dining/bookings',
    send((req, res) => {
      const { 'idempotency-key': key } = parse(keySchema, req.headers)
      return dining.book(accountOf(res), parse(c.bookTableSchema, req.body), key)
    }, 201)
  )
  .get('/dining/bookings/:id', send((req, res) => dining.get(dining.ofCustomer(me(res)), id(req))))
  .post('/dining/bookings/:id/cancel', send((req, res) => dining.cancel(me(res), id(req))))
  .post('/dining/bookings/:id/review', send((req, res) => dining.review(me(res), id(req), parse(c.tableReviewSchema, req.body)), 201))
  .get('/dining', send((req) => dining.browse(parse(c.browseDiningSchema, req.query))))
  .get('/dining/:restaurantId', send((req) => dining.getPlace(shop(req))))
  .get('/dining/:restaurantId/time', send((req) => dining.checkTime(shop(req), parse(c.tableTimeQuerySchema, req.query))))

/** Mounted at /partner/restaurants/:restaurantId, after the check that the restaurant is the partner's own. */
export const diningPartnerRoutes = Router({ mergeParams: true })
  .get('/dining', send((req) => dining.getSetup(shop(req))))
  .post('/dining/request', send((req) => dining.requestAccess(shop(req))))
  .patch('/dining', send((req) => dining.saveSetup(shop(req), parse(c.diningChangesSchema, req.body))))
  /** One photo in the field "file". It shows nowhere until its path is saved with PATCH. */
  .post(
    '/dining/photos',
    uploadSingle('file', 'image', c.PHOTO_MAX_MB),
    send(async (req) => {
      if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
      await dining.needAccess(shop(req))
      return { path: await saveFile('food/dining', req.file.buffer, path.extname(req.file.originalname)) }
    }, 201)
  )
  .get('/dining/bookings', send((req) => dining.list(dining.ofRestaurant(shop(req)))))
  .post('/dining/bookings/:id/status', send((req, res) => dining.answer(shop(req), me(res), id(req), parse(c.tableStatusSchema, req.body))))
  .put('/dining/bookings/:id/bill', send((req, res) => dining.sendBill(shop(req), me(res), id(req), parse(c.tableBillSchema, req.body))))
  /** The guest paid at the restaurant. */
  .post('/dining/bookings/:id/paid', send((req, res) => dining.paidAtRestaurant(shop(req), me(res), id(req))))

const staff = (res: Response) => staffOf(res).id

/** Mounted in the admin routes, after `requireStaff('admin')`. */
export const diningAdminRoutes = Router()
  .get('/dining', send(() => dining.adminPlaces()))
  .get('/dining/bookings', send(() => dining.adminBookings()))
  .get('/dining/settings', send(() => dining.getSettings()))
  .put('/dining/settings', send((req, res) => dining.saveSettings(staff(res), parse(c.diningSettingsSchema, req.body))))
  .put(
    '/dining/bookings/:id/review-hidden',
    send((req, res) => dining.hideReview(staff(res), id(req), parse(c.hideTableReviewSchema, req.body).isHidden))
  )
  .post('/dining/:restaurantId/answer', send((req, res) => dining.answerRequest(staff(res), shop(req), parse(c.answerDiningSchema, req.body))))
  .patch('/dining/:restaurantId', send((req, res) => dining.adminSave(staff(res), shop(req), parse(c.adminDiningChangesSchema, req.body))))
