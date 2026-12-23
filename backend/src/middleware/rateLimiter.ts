import { rateLimit } from 'express-rate-limit'

/** General limit per IP address. */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
})

/** Slows down password guessing. Only failed attempts count. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again later.', code: 'RATE_LIMITED' },
})

// Many people share one address on Indian mobile networks, so these two are not too strict.
// Each mobile number also has its own limits in core/auth/customers.ts.
const otpLimit = {
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again later.', code: 'RATE_LIMITED' },
} as const

export const otpLimiter = rateLimit(otpLimit)

/** Slows down OTP guessing. Only failed attempts count. */
export const otpVerifyLimiter = rateLimit({ ...otpLimit, skipSuccessfulRequests: true })
