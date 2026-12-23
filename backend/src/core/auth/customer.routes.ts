import { Router, type RequestHandler, type Response } from 'express'
import {
  requestOtpSchema,
  updateCustomerSchema,
  verifyOtpSchema,
  type Customer,
} from '@contracts/customer'
import { otpLimiter, otpVerifyLimiter } from '../../middleware/rateLimiter'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { tokenOf } from './auth.routes'
import { findCustomer, logoutCustomer, renameCustomer, requestOtp, verifyOtp } from './customers'

/** Lets a request through only for a signed-in customer. */
export const requireCustomer: RequestHandler = async (req, res, next) => {
  const token = tokenOf(req)
  const customer = token ? await findCustomer(token) : undefined
  if (!customer) throw new ApiError(401, 'Please log in again.', 'UNAUTHENTICATED')
  res.locals.customer = customer
  next()
}

export const customerOf = (res: Response) => res.locals.customer as Customer

export const customerRoutes = Router()
  .post('/auth/otp', otpLimiter, async (req, res) => {
    const { phone } = parse(requestOtpSchema, req.body)
    res.json({ success: true, data: await requestOtp(phone) })
  })
  .post('/auth/verify', otpVerifyLimiter, async (req, res) => {
    const { phone, code } = parse(verifyOtpSchema, req.body)
    res.json({ success: true, data: await verifyOtp(phone, code) })
  })
  .post('/auth/logout', async (req, res) => {
    await logoutCustomer(tokenOf(req))
    res.json({ success: true, data: null })
  })
  .get('/me', requireCustomer, (_req, res) => {
    res.json({ success: true, data: customerOf(res) })
  })
  .patch('/me', requireCustomer, async (req, res) => {
    const { name } = parse(updateCustomerSchema, req.body)
    res.json({ success: true, data: await renameCustomer(customerOf(res).id, name) })
  })
