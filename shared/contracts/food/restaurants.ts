import { z } from 'zod'
import { phoneSchema } from '../accounts'
import { imageSchema } from '../files'
import { createRestaurantSchema } from './index'

/** Contracts for an admin who adds, changes or removes a restaurant. The list and the approval are in ./index. */

/** Everything an admin can write about a restaurant. Its commission, approval and switch have their own actions. */
export const adminRestaurantInputSchema = createRestaurantSchema.extend({ logo: imageSchema.default('') })
export type AdminRestaurantInput = z.infer<typeof adminRestaurantInputSchema>

/** One that an admin adds is approved at once. `phone` is what customers call; the owner signs in with `ownerPhone`. */
export const adminCreateRestaurantSchema = adminRestaurantInputSchema.extend({ ownerPhone: phoneSchema })
export type AdminCreateRestaurant = z.infer<typeof adminCreateRestaurantSchema>

/** What the details window shows beside the restaurant itself. */
export const restaurantDetailsSchema = z.object({
  owner: z.object({ name: z.string(), phone: z.string(), email: z.string().nullable(), isActive: z.boolean() }),
  /** How many restaurants the same owner has, this one included. */
  ownerRestaurants: z.number().int(),
  items: z.number().int(),
  orders: z.number().int(),
  delivered: z.number().int(),
})
export type RestaurantDetails = z.infer<typeof restaurantDetailsSchema>
