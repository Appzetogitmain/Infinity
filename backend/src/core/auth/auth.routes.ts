import { Router, type RequestHandler, type Response } from 'express'
import { loginSchema, type Staff } from '@contracts/admin'
import { loginLimiter } from '../../middleware/rateLimiter'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { keepToOwnModules } from '../staff/staff.gate'
import { findSessionUser, login, logout, type Panel } from './sessions'
import { tokenOf } from './tokens'

/**
 * Lets a request through only with a valid session for this panel. On the admin panel an admin with a role is
 * also held to the modules of that role (see `staff.gate.ts`).
 */
export const requireStaff =
  (panel: Panel): RequestHandler =>
  async (req, res, next) => {
    const token = tokenOf(req)
    const user = token ? await findSessionUser(panel, token) : undefined
    if (!user) throw new ApiError(401, 'Please sign in again.', 'UNAUTHENTICATED')
    if (panel === 'admin') await keepToOwnModules(req, user.id)
    res.locals.staff = user
    next()
  }

export const staffOf = (res: Response) => res.locals.staff as Staff

/** Sign-in, sign-out and "who am I" for one panel. */
export const authRoutes = (panel: Panel) =>
  Router()
    .post('/auth/login', loginLimiter, async (req, res) => {
      res.json({ success: true, data: await login(panel, parse(loginSchema, req.body)) })
    })
    .post('/auth/logout', async (req, res) => {
      await logout(tokenOf(req))
      res.json({ success: true, data: null })
    })
    .get('/me', requireStaff(panel), (_req, res) => {
      res.json({ success: true, data: staffOf(res) })
    })
