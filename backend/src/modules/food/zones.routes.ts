import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { zoneCheckQuerySchema, zoneInputSchema } from '@contracts/food/zones'
import { staffOf } from '@/core/auth/auth.routes'
import { getAppSettings } from '@/core/settings/app-settings'
import { parse } from '@/utils/parse'
import * as zones from './zones.service'

/* The same two helpers as in food.routes. They are not exported there, and that file mounts this one. */

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id

/** For the admin panel. Mount it under the food admin router, after `requireStaff('admin')`. */
export const zoneAdminRoutes = Router()
  // For the maps of the panel: the key made for browsers, or else the server key, so that one saved key is enough.
  .get(
    '/map-key',
    send(async () => {
      const { keys } = await getAppSettings()
      return { key: keys.GOOGLE_MAPS_API_KEY?.value.trim() || keys.GOOGLE_MAPS_SERVER_API_KEY?.value.trim() || null }
    }),
  )
  .get('/zones', send(() => zones.list()))
  .post('/zones', send((req, res) => zones.save(null, staff(res), parse(zoneInputSchema, req.body)), 201))
  .put('/zones/:id', send((req, res) => zones.save(id(req), staff(res), parse(zoneInputSchema, req.body))))
  .delete('/zones/:id', send((req, res) => zones.remove(id(req), staff(res))))
  .get('/live/drivers', send(() => zones.liveDrivers()))

/** For the customer app, without a login: "do you deliver here?" */
export const zonePublicRoutes = Router().get(
  '/zones/check',
  send((req) => zones.check(parse(zoneCheckQuerySchema, req.query)))
)
