import { z } from 'zod'
import { approvalStatuses, categoryEditSchema, categoryInputSchema, foodCategorySchema } from './index'

/** The admin's side of the menu categories: the shared ones, and those that restaurants made. */

export const dietScopes = ['veg', 'non_veg', 'both'] as const
export type DietScope = (typeof dietScopes)[number]

export const adminCategoryInputSchema = categoryInputSchema.extend({
  /** Which dishes fit in it. */
  dietScope: z.enum(dietScopes).default('both'),
  /** The delivery zone that sees it. null: every zone. */
  zoneId: z.uuid().nullable().default(null),
  /** Makes it a sub-category. Only two levels. */
  parentId: z.uuid().nullable().default(null),
})
export type AdminCategoryInput = z.infer<typeof adminCategoryInputSchema>

export const adminCategorySchema = foodCategorySchema.extend({
  dietScope: z.enum(dietScopes),
  zoneId: z.uuid().nullable(),
  zoneName: z.string(),
  parentId: z.uuid().nullable(),
  parentName: z.string(),
  subCount: z.number(),
  /** Dishes on a menu that are in it. */
  itemCount: z.number(),
  /** The restaurant that made it, also after it was shared. Empty for one of an admin. */
  createdByName: z.string(),
  approvalStatus: z.enum(approvalStatuses),
  pendingEdit: categoryEditSchema.nullable(),
})
export type AdminCategoryDto = z.infer<typeof adminCategorySchema>

export const categoryActiveSchema = z.object({ isActive: z.boolean() })

/** Where the customer is. Without it, only the categories of every zone are given. */
export const browseCategoriesSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
})
