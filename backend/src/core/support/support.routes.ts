import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { accountRoles } from '@contracts/accounts'
import {
  enquirySchema,
  listOwnTicketsSchema,
  listTicketsSchema,
  openTicketSchema,
  replySchema,
  supportSummaryFilterSchema,
  updateTicketSchema,
} from '@contracts/support'
import { parse } from '../../utils/parse'
import { accountOf, requireAccount } from '../auth/accounts'
import { requireStaff, staffOf } from '../auth/auth.routes'
import * as support from './support.service'

const idSchema = z.object({ id: z.uuid() })

/** The contact form needs no login, so one address can send only a few messages an hour. */
const enquiryLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many messages. Please try again later.', code: 'RATE_LIMITED' },
})

/** Mounted at /api/v1/support. A customer, partner or driver sees and answers only their own tickets. */
export const supportRoutes = Router()
  .post('/enquiries', enquiryLimiter, async (req, res) => {
    const data = await support.openEnquiry(parse(enquirySchema, req.body))
    res.status(201).json({ success: true, data })
  })
  .use(requireAccount(...accountRoles))
  .get('/tickets', async (req, res) => {
    const data = await support.listOwn(accountOf(res).id, parse(listOwnTicketsSchema, req.query))
    res.json({ success: true, data })
  })
  .post('/tickets', async (req, res) => {
    const data = await support.openTicket(accountOf(res), parse(openTicketSchema, req.body))
    res.status(201).json({ success: true, data })
  })
  .get('/tickets/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    res.json({ success: true, data: await support.getOwn(accountOf(res).id, id) })
  })
  .post('/tickets/:id/messages', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const data = await support.replyOwn(accountOf(res), id, parse(replySchema, req.body))
    res.status(201).json({ success: true, data })
  })

/** Mounted at /api/v1/admin/support. Staff see the tickets of everyone. */
export const adminSupportRoutes = Router()
  .use(requireStaff('admin'))
  .get('/summary', async (req, res) => {
    res.json({ success: true, data: await support.summary(parse(supportSummaryFilterSchema, req.query)) })
  })
  .get('/tickets', async (req, res) => {
    res.json({ success: true, data: await support.listAll(parse(listTicketsSchema, req.query)) })
  })
  .get('/tickets/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    res.json({ success: true, data: await support.getAny(id) })
  })
  .post('/tickets/:id/messages', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const data = await support.replyAsStaff(staffOf(res), id, parse(replySchema, req.body))
    res.status(201).json({ success: true, data })
  })
  .put('/tickets/:id', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    res.json({ success: true, data: await support.updateTicket(staffOf(res), id, parse(updateTicketSchema, req.body)) })
  })
