import { z } from 'zod'

/**
 * What a delivery partner gets, may hold and may ask for in Grocery. Only the pay is used so far: nothing reads
 * the two limits yet.
 */
export const deliveryLimitsSchema = z
  .object({
    /** What a delivery partner gets for one order. Copied onto the order when it is placed. */
    riderPayPaise: z.number().int().min(0).max(10_000_000, 'This amount is too high.').default(0),
    /** The most cash of customers one partner may hold. 0 is no limit. */
    cashLimitPaise: z.number().int().min(0).max(1_000_000_000, 'This amount is too high.').default(0),
    /** The smallest payout a partner can ask for. */
    minWithdrawalPaise: z.number().int().min(0).max(100_000_000, 'This amount is too high.').default(0),
  })
  .strict()
export type DeliveryLimits = z.infer<typeof deliveryLimitsSchema>
