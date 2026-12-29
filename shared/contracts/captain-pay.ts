import { z } from 'zod'
import { paiseSchema } from './orders'

/**
 * What captains get, set once in Global > Captain Commission for every service. Money is whole paise;
 * percentages are bps: 1550 is 15.5%.
 */
const price = paiseSchema.max(10_000_000, 'This amount is too high.')
const bps = z.number().int().min(0).max(10_000)

/** What a captain earns for one delivery, in every module that delivers. A tip is added on top. */
export const deliveryPaySchema = z.object({
  basePaise: price,
  /** Kilometres the base covers. */
  includedKm: z.number().min(0).max(100),
  perKmPaise: price,
  /** Extra on a big order: this share of the goods, once they reach `bonusFromPaise`. 0 is no extra. */
  bonusBps: bps,
  bonusFromPaise: price,
})
export type DeliveryPay = z.infer<typeof deliveryPaySchema>

/** What the platform keeps from every ride and parcel. The captain gets the rest. */
export const rideCommissionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('percent'), bps }),
  z.object({ type: z.literal('flat'), paise: price }),
])
export type RideCommission = z.infer<typeof rideCommissionSchema>

/** Null until an admin saves it: each service then still pays what its own settings say. */
export const captainPaySchema = z.object({
  delivery: deliveryPaySchema.nullable().default(null),
  ride: rideCommissionSchema.nullable().default(null),
})
export type CaptainPay = z.infer<typeof captainPaySchema>

/** Each page saves its own half. */
export const captainPayChangeSchema = z
  .object({ delivery: deliveryPaySchema.optional(), ride: rideCommissionSchema.optional() })
  .strict()

/** The pay for one delivery of this many kilometres, carrying goods of this value. */
export function deliveryPayOf(pay: DeliveryPay, km: number, goodsPaise: number) {
  const trip = Math.round(pay.basePaise + pay.perKmPaise * Math.max(0, km - pay.includedKm))
  const isBig = goodsPaise >= pay.bonusFromPaise
  return trip + (isBig ? Math.round((goodsPaise * pay.bonusBps) / 10_000) : 0)
}
