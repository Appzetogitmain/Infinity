import { Router, type Request, type RequestHandler, type Response } from 'express'
import { loginSchema, type Staff } from '@contracts/admin'
import { loginLimiter } from '../../middleware/rateLimiter'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { findSessionUser, login, logout, type Panel } from './sessions'

export const tokenOf = (req: Request) => req.headers.authorization?.replace(/^Bearer /, '') ?? ''

/** Lets a request through only with a valid session for this panel. */
export const requireStaff =
  (panel: Panel): RequestHandler =>
  async (req, res, next) => {
    const token = tokenOf(req)
    const user = token ? await findSessionUser(panel, token) : undefined
    if (!user) throw new ApiError(401, 'Please sign in again.', 'UNAUTHENTICATED')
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
