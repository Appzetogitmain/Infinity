import { z } from 'zod'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'

/** Combos: dishes of one restaurant sold together at one price that is lower than buying them one by one. */

export const comboLimits = { minDishes: 2, maxLines: 10, maxUnits: 20, perRestaurant: 25 }

const lineSchema = z.object({
  itemId: z.uuid('Choose a dish.'),
  /** The size, by name, because the ids of sizes change when a dish is edited. Empty: a dish without sizes. */
  sizeName: z.string().trim().max(60).default(''),
  quantity: z.number().int().min(1).max(comboLimits.maxUnits),
})
export type ComboLine = z.infer<typeof lineSchema>
export const comboLinesSchema = z.array(lineSchema)

export const comboInputSchema = z
  .object({
    restaurantId: z.uuid('Choose a restaurant.'),
    name: z.string().trim().min(2, 'Give the combo a name.').max(120),
    description: z.string().trim().max(1000).default(''),
    image: imageSchema.default(''),
    pricePaise: paiseSchema.min(1, 'Set a price above zero.').max(10_000_000, 'This price is too high.'),
    lines: comboLinesSchema.max(50),
    isActive: z.boolean().default(true),
    /** On sale only between these two moments. Null: no limit on that side. */
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
  })
  .refine((combo) => !combo.startsAt || !combo.endsAt || combo.endsAt > combo.startsAt, {
    path: ['endsAt'],
    message: 'The end must be after the start.',
  })
export type ComboInput = z.infer<typeof comboInputSchema>

const comboPartSchema = lineSchema.extend({
  name: z.string(),
  /** What one costs now when bought alone. */
  pricePaise: paiseSchema,
})

/** A combo as the admin sees it. */
export const comboSchema = z.object({
  id: z.uuid(),
  restaurantId: z.uuid(),
  restaurantName: z.string(),
  name: z.string(),
  description: z.string(),
  image: z.string(),
  pricePaise: paiseSchema,
  /** The dishes bought one by one, at today's prices. */
  separatePaise: paiseSchema,
  lines: z.array(comboPartSchema),
  isActive: z.boolean(),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  /** Why customers cannot have it now, apart from its own switch and dates. Empty: nothing is wrong. */
  problems: z.array(z.string()),
  createdAt: z.iso.datetime(),
})
export type ComboDto = z.infer<typeof comboSchema>

export const comboActiveSchema = z.object({ isActive: z.boolean() })

/** Only the combos of one restaurant. */
export const browseCombosSchema = z.object({ restaurantId: z.uuid().optional() })
/** A combo as customers get it: only those on sale now. It can be shown, but the cart does not take one yet. */
export const publicComboSchema = comboSchema.pick({
  id: true, restaurantId: true, restaurantName: true, name: true, description: true, image: true, pricePaise: true, separatePaise: true, lines: true, endsAt: true,
})
export type PublicComboDto = z.infer<typeof publicComboSchema>
