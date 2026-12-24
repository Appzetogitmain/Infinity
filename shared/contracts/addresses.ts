import { z } from 'zod'
import { locationSchema } from './accounts'

const text = (max: number) => z.string().trim().max(max)

/** Where a customer wants something delivered or done. Food, Grocery and Home Service use the same one. */
export const addressSchema = z.object({
  label: text(40).default(''),
  line: text(200).min(3, 'Enter the address.'),
  landmark: text(100).default(''),
  city: text(80).min(2, 'Enter the city.'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  location: locationSchema,
})
export type Address = z.infer<typeof addressSchema>
