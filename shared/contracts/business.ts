import { z } from 'zod'
import { imageSchema } from './files'

/** The business behind Infinity: one for all modules. Admins write it in Global > Settings. */
const text = (max: number) => z.string().trim().max(max)
const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email.')]).default('')

const logos = {
  /** The brand logo: the admin panel, and every place below that has none of its own. */
  logoUrl: imageSchema.default(''),
  userLogoUrl: imageSchema.default(''),
  /** The Vendor app and the partner panel: restaurants and every other partner. */
  partnerLogoUrl: imageSchema.default(''),
  captainLogoUrl: imageSchema.default(''),
  faviconUrl: imageSchema.default(''),
}

export const businessSetupSchema = z.object({
  ...logos,
  brandName: text(80).default(''),
  supportEmail: optionalEmail,
  supportPhone: text(20).default(''),
  companyName: text(120).default(''),
  email: optionalEmail,
  phone: text(20).default(''),
  region: text(80).default(''),
  address: text(300).default(''),
  state: text(80).default(''),
  pincode: text(10).default(''),
})
export type BusinessSetup = z.infer<typeof businessSetupSchema>

/** What anyone may read before signing in: the logos the panels and the apps show. */
export const publicBrandSchema = z.object(logos)
export type PublicBrand = z.infer<typeof publicBrandSchema>

/** What each place shows: its own logo, or the brand logo when it has none. Nothing else of the form is in it. */
export const logosToShow = (saved: PublicBrand): PublicBrand => ({
  logoUrl: saved.logoUrl,
  userLogoUrl: saved.userLogoUrl || saved.logoUrl,
  partnerLogoUrl: saved.partnerLogoUrl || saved.logoUrl,
  captainLogoUrl: saved.captainLogoUrl || saved.logoUrl,
  faviconUrl: saved.faviconUrl || saved.logoUrl,
})
