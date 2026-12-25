import { z } from 'zod'
import { locationSchema } from './accounts'

/** Contracts for finding a place by name or by its point on the map. */
export const foundPlaceSchema = locationSchema.extend({ name: z.string(), address: z.string() })
export type FoundPlace = z.infer<typeof foundPlaceSchema>

const near = { latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) }
export const searchPlacesSchema = z.object({ q: z.string().trim().min(3, 'Type at least 3 letters.').max(100), ...near })
export const placeAtSchema = z.object(near)

/** The Google Maps key the apps draw the map with. Null until it is saved in the developer panel. */
export const mapKeySchema = z.object({ key: z.string().nullable() })
