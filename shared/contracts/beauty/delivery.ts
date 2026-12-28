import { z } from 'zod'
import { addressSchema } from '../addresses'
import { locationSchema } from '../accounts'

/** A product order as its delivery partner sees it, with the same words as in Food and Grocery. */
export const beautyDeliveryStates = ['ready_for_pickup', 'reached_pickup', 'picked_up', 'reached_drop', 'delivered', 'cancelled'] as const
export type BeautyDeliveryState = (typeof beautyDeliveryStates)[number]

export const beautyDeliverySchema = z.object({
  id: z.uuid(),
  number: z.string(),
  status: z.enum(beautyDeliveryStates),
  store: z.object({ name: z.string(), address: z.string(), phone: z.string(), location: locationSchema }),
  /** The phone number is null until the order is theirs. */
  customer: z.object({ name: z.string(), phone: z.string().nullable() }),
  address: addressSchema,
  distanceKm: z.number(),
  lines: z.array(z.object({ name: z.string(), quantity: z.number().int() })),
  totalPaise: z.number().int(),
  /** Cash to take at the door, or that was taken. 0: paid online. */
  cashPaise: z.number().int(),
  riderPayPaise: z.number().int(),
  /** When delivery partners were last asked to take it. */
  askedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  events: z.array(z.object({ status: z.string(), reason: z.string().nullable(), at: z.iso.datetime() })),
})
export type BeautyDeliveryDto = z.infer<typeof beautyDeliverySchema>

export const listDeliveriesSchema = z.object({
  group: z.enum(['live']).optional(),
  status: z.enum(['delivered']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
})
export type ListDeliveries = z.infer<typeof listDeliveriesSchema>
export const moveDeliverySchema = z.object({
  to: z.enum(['reached_pickup', 'picked_up', 'reached_drop', 'delivered']),
  otp: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.').optional(),
})
export type MoveDelivery = z.infer<typeof moveDeliverySchema>
export const releaseDeliverySchema = z.object({ reason: z.string().trim().min(3, 'Enter a reason.').max(300) })
