import { z } from 'zod'
import { imageSchema } from '../files'
import { addonSchema, itemSchema } from './index'

/** The admin's side of the menus: dishes and add-ons of every restaurant, and the 99 Store. */

/** The most dishes, and the most add-ons, that one list holds. The newest changes come first. */
export const menuListLimit = 2000

export const adminItemSchema = itemSchema.extend({
  categoryName: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type AdminItemDto = z.infer<typeof adminItemSchema>

export const adminAddonSchema = addonSchema.extend({
  restaurantId: z.uuid(),
  restaurantName: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type AdminAddonDto = z.infer<typeof adminAddonSchema>

/** What only an admin sets on a dish. Sent beside the fields of `itemInputSchema`. */
export const itemMarksSchema = z.object({
  isAvailable: z.boolean().default(true),
  isFreeDelivery: z.boolean().default(false),
  isRecommended: z.boolean().default(false),
  inStore99: z.boolean().default(false),
  brandId: z.uuid().nullable().default(null),
})
export type ItemMarks = z.infer<typeof itemMarksSchema>

/** For a new dish or add-on. It keeps its restaurant for good. */
export const forRestaurantSchema = z.object({ restaurantId: z.uuid('Choose a restaurant.') })

/** Approves everything that waits, or everything of one restaurant. */
export const approveAllSchema = z.object({ restaurantId: z.uuid().optional() })
export const approvedAllSchema = z.object({ approved: z.number().int() })

/* ---------- The 99 Store ---------- */

export const store99InputSchema = z.object({
  name: z.string().trim().min(2, 'The name must be 2 to 60 characters.').max(60),
  description: z.string().trim().max(300).default(''),
  banner: imageSchema.default(''),
  isActive: z.boolean(),
  /** A dish can join the shelf up to this price. Whole rupees, up to Rs 10,000. */
  maxPricePaise: z
    .number()
    .int()
    .min(100, 'Enter a price from ₹1 to ₹10,000.')
    .max(1_000_000, 'Enter a price from ₹1 to ₹10,000.')
    .multipleOf(100, 'Enter whole rupees.'),
})
export type Store99Input = z.infer<typeof store99InputSchema>

/** Before an admin saves it for the first time there is no price ceiling. */
export const store99Schema = store99InputSchema.extend({
  name: z.string().default('99 Store'),
  isActive: z.boolean().default(true),
  maxPricePaise: z.number().int().nullable().default(null),
})
export type Store99 = z.infer<typeof store99Schema>
