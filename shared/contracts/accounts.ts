import { z } from 'zod'

/** Contracts for phone login in the apps. Staff use shared/contracts/admin.ts. */
export const accountRoles = ['customer', 'partner', 'driver'] as const
export type AccountRole = (typeof accountRoles)[number]

export const OTP_LENGTH = 6

/** Accepts "+91 98765 43210" or "098765 43210" and keeps the 10 digits, so one person never gets two accounts. */
export const phoneSchema = z
  .string()
  .max(20)
  .transform((text) => text.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit phone number.'))

export const requestOtpSchema = z.object({ phone: phoneSchema })
export const otpSentSchema = z.object({
  expiresInSeconds: z.number().int(),
  resendAfterSeconds: z.number().int(),
})

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
})

export const accountSchema = z.object({
  id: z.uuid(),
  role: z.enum(accountRoles),
  phone: z.string(),
  name: z.string(),
  email: z.string().nullable(),
})
export type AccountDto = z.infer<typeof accountSchema>

export const accountSessionSchema = z.object({
  token: z.string(),
  account: accountSchema,
  /** True on the first login, so the app can ask for a name. */
  isNew: z.boolean(),
})

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name.').max(80),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email.')).nullable(),
  })
  .partial()

export const driverStatuses = ['pending', 'approved', 'rejected'] as const

/**
 * The jobs a captain can take. They choose them in the Driver app, without another approval.
 * Rides and deliveries are two fields of the driver, because installed apps refuse a ride service they do not know.
 */
export const driverServices = ['ride', 'parcel', 'outstation'] as const
/** A new kind of delivery is added here. "beauty" are the products of salons, "laundry" is collected and brought back. */
export const deliveryServices = ['food', 'grocery', 'beauty', 'laundry'] as const
export type DeliveryService = (typeof deliveryServices)[number]
export const driverJobs = [...driverServices, ...deliveryServices] as const
export type DriverJob = (typeof driverJobs)[number]
export const driverJobsSchema = z.object({ jobs: z.array(z.enum(driverJobs)) })

export const driverApplicationSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(80),
  vehicleType: z.enum(['bicycle', 'scooter', 'motorcycle', 'auto', 'car']),
  vehicleNumber: z.string().trim().toUpperCase().max(15).default(''),
  vehicleModel: z.string().trim().max(60).default(''),
  licenceNumber: z.string().trim().toUpperCase().max(20).default(''),
  licenceUntil: z.iso.date().nullable().default(null),
  insuranceUntil: z.iso.date().nullable().default(null),
})

export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

export const driverPresenceSchema = z.object({
  isOnline: z.boolean(),
  location: locationSchema.optional(),
})

export const driverSchema = z.object({
  accountId: z.uuid(),
  name: z.string(),
  phone: z.string(),
  vehicleType: z.string(),
  vehicleNumber: z.string(),
  vehicleModel: z.string(),
  licenceNumber: z.string(),
  licenceUntil: z.string().nullable(),
  insuranceUntil: z.string().nullable(),
  status: z.enum(driverStatuses),
  rejectionReason: z.string(),
  services: z.array(z.enum(driverServices)),
  /**
   * A name this app does not know yet is left out, so a later kind of delivery never breaks an installed app.
   * A server from before captains chose their jobs sends none, and offers Food and Grocery to everyone.
   */
  deliveries: z
    .array(z.string())
    .default(['food', 'grocery'])
    .transform((list) => deliveryServices.filter((job) => list.includes(job))),
  isOnline: z.boolean(),
  createdAt: z.iso.datetime(),
})
export type DriverDto = z.infer<typeof driverSchema>

/** An admin's answer to an application or a change. A refusal needs a reason the person will see. */
export const decisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }),
  z.object({ decision: z.literal('reject'), reason: z.string().trim().min(3, 'Enter a reason.').max(300) }),
])
export type Decision = z.infer<typeof decisionSchema>
