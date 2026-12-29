import { z } from 'zod'

/**
 * The ways to pay that the admin allows, for every service (Global > Settings > Payment Modes). `online` is
 * Razorpay; `cash` is paying in person, on delivery or at the place; `wallet` is the Infinity wallet.
 */
export const paymentModesSchema = z.object({
  online: z.boolean().default(true),
  cash: z.boolean().default(true),
  wallet: z.boolean().default(true),
})
export type PaymentModes = z.infer<typeof paymentModesSchema>
export type PaymentMode = keyof PaymentModes

export const paymentModesChangeSchema = z
  .strictObject({ online: z.boolean(), cash: z.boolean(), wallet: z.boolean() })
  .refine((modes) => modes.online || modes.cash || modes.wallet, { message: 'Keep at least one way to pay on.' })
