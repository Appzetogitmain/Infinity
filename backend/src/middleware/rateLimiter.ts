import { rateLimit } from 'express-rate-limit'

/** General limit per IP address. Milestone 1 adds stricter limits for OTP and login. */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
})
