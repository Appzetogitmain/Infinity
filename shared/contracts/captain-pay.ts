import { z } from 'zod'
import { paiseSchema } from './orders'

/**
 * What a captain earns for a delivery, set once in Global > Captain Commission for every service. Rides are not
 * here: each taxi fare has its own commission. Money is whole paise; percentages are bps: 1550 is 15.5%.
 */
const price = paiseSchema.max(10_000_000, 'This amount is too high.')
const bps = z.number().int().min(0).max(10_000)

/** What a captain earns for one delivery, in every module that delivers. A tip is added on top. */
export const deliveryPaySchema = z.object({
  basePaise: price,
  /** Kilometres the base covers. */
  includedKm: z.number().min(0).max(100),
  perKmPaise: price,
  /** Extra on a big order: this share of the goods, once they reach the amount. */
  incentive: z.object({ isEnabled: z.boolean(), minOrderPaise: price, bps }),
})
export type DeliveryPay = z.infer<typeof deliveryPaySchema>

/** Null until an admin saves it: each service then still pays what its own settings say. */
export const captainPaySchema = z.object({ delivery: deliveryPaySchema.nullable().default(null) })
export type CaptainPay = z.infer<typeof captainPaySchema>

export const captainPayChangeSchema = z.object({ delivery: deliveryPaySchema }).strict()

/** The pay for one delivery of this many kilometres, carrying goods of this value. */
export function deliveryPayOf({ basePaise, includedKm, perKmPaise, incentive }: DeliveryPay, km: number, goodsPaise: number) {
  const trip = Math.round(basePaise + perKmPaise * Math.max(0, km - includedKm))
  const isBig = incentive.isEnabled && goodsPaise >= incentive.minOrderPaise
  return trip + (isBig ? Math.round((goodsPaise * incentive.bps) / 10_000) : 0)
}
