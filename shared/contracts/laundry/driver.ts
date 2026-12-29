import { z } from 'zod'
import { addressSchema } from '../addresses'
import { locationSchema } from '../accounts'
import { onePhotoSchema, photosSchema, text } from './index'
import { legs, taskStates } from './states'

/** One journey as its rider sees it. A captain and the shop's own rider get the same. No price of the cleaning is in it. */
export const laundryTaskSchema = z.object({
  id: z.uuid(), orderId: z.uuid(), number: z.string(), leg: z.enum(legs), attempt: z.number().int(), status: z.enum(taskStates),
  /** The order was called back: the things go to the customer as they came. */
  isUnprocessed: z.boolean(),
  windowAt: z.iso.datetime(), distanceKm: z.number(), payPaise: z.number().int(), bags: z.number().int(), bagCodes: z.array(z.string()), rack: z.string(), note: z.string(),
  shop: z.object({ name: z.string(), address: z.string(), phone: z.string(), location: locationSchema }),
  /** The phone number is null until the journey is theirs. */
  customer: z.object({ name: z.string(), phone: z.string().nullable() }), address: addressSchema,
  /** Cash to take at the door, read from the bill of now. */
  cashPaise: z.number().int(), failReason: z.string(), askedAt: z.iso.datetime(), createdAt: z.iso.datetime(), doneAt: z.iso.datetime().nullable(),
})
export type LaundryTaskDto = z.infer<typeof laundryTaskSchema>

/** The same questions as in Food, Grocery and Beauty: what runs now, what was brought, or the latest of all. */
export const listTasksSchema = z.object({ group: z.enum(['live']).optional(), status: z.enum(['delivered']).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) })
export type ListTasks = z.infer<typeof listTasksSchema>

/** Every step is repeated safely: the same operation is saved once. */
export const moveTaskSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('arrived') }),
  /** Collection: the bags get their labels at the door. Return: the labels that the shop packed. */
  z.object({ to: z.literal('carrying'), bagCodes: z.array(text(20).toUpperCase().min(1)).min(1, 'Scan every bag.').max(60), code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.').optional(), photo: onePhotoSchema.default(''), operation: z.uuid() }),
  z.object({ to: z.literal('done'), code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.').optional(), cashPaise: z.number().int().min(0).default(0), photo: onePhotoSchema.default(''), operation: z.uuid() }),
])
export type MoveTask = z.infer<typeof moveTaskSchema>

export const failReasons = ['customer_absent', 'wrong_address', 'cash_refused', 'package_damaged', 'shop_closed', 'too_heavy', 'vehicle', 'other'] as const
export const failTaskSchema = z.object({ reason: z.enum(failReasons), note: text(300).default(''), photos: photosSchema.default([]) })
export type FailTask = z.infer<typeof failTaskSchema>
export const releaseTaskSchema = z.object({ reason: text(300).min(3, 'Enter a reason.') })
