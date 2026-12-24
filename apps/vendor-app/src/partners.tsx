import type { ComponentType, ReactNode } from 'react'
import { Food } from './modules/food'

export type PartnerType = 'restaurant' | 'seller' | 'service'

/** What the shell gives to every business module. */
export type PartnerModuleProps = {
  /** The phone number the partner logged in with. */
  phone: string
  /** A card with the login and a "Log out" button, for pages shown before the module has its own menu. */
  account: ReactNode
  onLogout: () => void
}

/**
 * PLUG A MODULE IN HERE: the kind of partner → the component that runs that business.
 * A kind with a component can be chosen on the first screen; the others say "Coming soon".
 * The store or seller module (Grocery, `src/modules/grocery`) goes in as `seller`,
 * and the service provider module as `service`. A module takes `PartnerModuleProps`.
 */
export const partnerModules: Partial<Record<PartnerType, ComponentType<PartnerModuleProps>>> = {
  restaurant: Food,
}
