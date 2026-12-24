import { z } from 'zod'

/**
 * What a delivery partner may hold and ask for in Grocery. Stores deliver their own orders today, so nothing
 * reads these two numbers yet. They are kept for the day a grocery order can be given to a delivery partner.
 */
export const deliveryLimitsSchema = z
  .object({
    /** The most cash of customers one partner may hold. 0 is no limit. */
    cashLimitPaise: z.number().int().min(0).max(1_000_000_000, 'This amount is too high.').default(0),
    /** The smallest payout a partner can ask for. */
    minWithdrawalPaise: z.number().int().min(0).max(100_000_000, 'This amount is too high.').default(0),
  })
  .strict()
export type DeliveryLimits = z.infer<typeof deliveryLimitsSchema>
