import { z } from 'zod'

/** Money is always whole paise: Rs 499.50 is 49950. */
export const paiseSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

export const orderSchema = z.object({
  id: z.uuid(),
  module: z.string(),
  status: z.string(),
  customerId: z.uuid(),
  totalPaise: paiseSchema,
  createdAt: z.iso.datetime(),
})
export type OrderDto = z.infer<typeof orderSchema>
