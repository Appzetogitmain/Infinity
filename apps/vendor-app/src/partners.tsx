import type { ComponentType } from 'react'
import { Food } from './modules/food'
import { GroceryPartner } from './modules/grocery'

export type PartnerType = 'restaurant' | 'seller' | 'service'

/** What the shell gives to every business module. A module shows the login and "Log out" itself, where it fits. */
export type PartnerModuleProps = {
  /** Who is logged in: the phone number they logged in with, and their name. */
  user: { phone: string; name: string }
  onLogout: () => void
}

/**
 * PLUG A MODULE IN HERE: the kind of partner → the component that runs that business.
 * A kind with a component can be chosen on the first screen; the others say "Coming soon".
 * The service provider module goes in as `service`. A module takes `PartnerModuleProps`.
 */
export const partnerModules: Partial<Record<PartnerType, ComponentType<PartnerModuleProps>>> = {
  restaurant: Food,
  seller: GroceryPartner,
}
