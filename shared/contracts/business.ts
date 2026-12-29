import { z } from 'zod'
import { imageSchema } from './files'

/** The business behind Infinity: one for all modules. Admins write it in Global > Settings. */
const text = (max: number) => z.string().trim().max(max)
const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email.')]).default('')

export const businessSetupSchema = z.object({
  companyName: text(120).default(''),
  email: optionalEmail,
  phone: text(20).default(''),
  region: text(80).default(''),
  address: text(300).default(''),
  state: text(80).default(''),
  pincode: text(10).default(''),
})
export type BusinessSetup = z.infer<typeof businessSetupSchema>

export const brandContactSchema = z.object({
  brandName: text(80).default(''),
  logoUrl: imageSchema.default(''),
  supportEmail: optionalEmail,
  supportPhone: text(20).default(''),
  address: text(300).default(''),
})
export type BrandContact = z.infer<typeof brandContactSchema>
