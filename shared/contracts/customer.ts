import { z } from 'zod'

/** Contracts for customer login. */

/** Ten digits without +91 or 0, as stored in the database. */
export const phoneSchema = z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid mobile number.')

export const requestOtpSchema = z.object({ phone: phoneSchema })
export const otpSentSchema = z.object({
  resendAfterSeconds: z.number().int(),
  /** False on test servers, which accept a fixed code instead of sending an SMS. */
  smsSent: z.boolean(),
})

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit OTP.'),
})

export const customerSchema = z.object({
  id: z.uuid(),
  phone: phoneSchema,
  /** Empty until a first-time customer enters it. */
  name: z.string().nullable(),
})
export type Customer = z.infer<typeof customerSchema>

export const customerSessionSchema = z.object({ token: z.string(), customer: customerSchema })
export type CustomerSession = z.infer<typeof customerSessionSchema>

export const updateCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters.').max(40),
})
