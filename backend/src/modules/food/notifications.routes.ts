import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import {
  channelsInputSchema, findRecipientsSchema, notificationInputSchema, orderMessagesInputSchema,
} from '@contracts/food/notifications'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import { inbox } from './inbox.service'
import * as notifications from './notifications.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const staff = (res: Response) => staffOf(res).id
const own = send((_req, res) => inbox(accountOf(res)))

/** The inbox in the apps. Each address checks the sign-in itself and gives only the caller's own messages. */
export const notificationAccountRoutes = Router()
  .get('/notifications', requireAccount('customer'), own)
  .get('/partner/notifications', requireAccount('partner'), own)
  .get('/driver/notifications', requireAccount('driver'), own)

/** No sign-in check of its own: food.routes.ts mounts it in the admin routes, after `requireStaff('admin')`. */
export const notificationAdminRoutes = Router()
  .get('/notifications', send(() => notifications.list()))
  .post('/notifications', send((req, res) => notifications.sendMessage(staff(res), parse(notificationInputSchema, req.body)), 201))
  .get('/notifications/recipients', send((req) => notifications.recipients(parse(findRecipientsSchema, req.query).search)))
  .delete('/notifications/:id', send((req, res) => notifications.removeMessage(id(req), staff(res))))
  .get('/order-messages', send(() => notifications.words()))
  .put('/order-messages', send((req, res) => notifications.saveWords(parse(orderMessagesInputSchema, req.body), staff(res))))
  .get('/notification-channels', send(() => notifications.channelList()))
  .put('/notification-channels', send((req, res) => notifications.saveChannels(parse(channelsInputSchema, req.body), staff(res))))
