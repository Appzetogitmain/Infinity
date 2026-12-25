import { z } from 'zod'

/** The sound that rings for a new order. A developer chooses it in the developer panel. */

/** The sound that comes with the apps. It needs no download and cannot be deleted. */
export const BUILT_IN_SOUND = 'infinity'

export const orderSoundSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** "/files/public/sounds/…". Null for the built-in sound. */
  path: z.string().nullable(),
})
export type OrderSound = z.infer<typeof orderSoundSchema>

/** What the developer panel shows: every sound, the built-in one first, and which one rings. */
export const orderSoundListSchema = z.object({ activeId: z.string(), sounds: z.array(orderSoundSchema) })
export type OrderSoundList = z.infer<typeof orderSoundListSchema>

export const newOrderSoundSchema = z.object({ name: z.string().trim().min(2, 'Give the sound a name.').max(40) })
export const activeOrderSoundSchema = z.object({ id: z.string() })
