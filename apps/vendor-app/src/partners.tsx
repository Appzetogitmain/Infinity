import type { ComponentType } from 'react'
import { BeautyPartner } from './modules/beauty'
import { FitnessPartner } from './modules/fitness'
import { Food } from './modules/food'
import { GroceryPartner } from './modules/grocery'
import { PetCarePartner } from './modules/pet-care'

/** Every kind of partner, in the order of the first screen. All but the first two are the id of their module. */
export const partnerTypes = [
  'restaurant', 'seller', 'home-services', 'repairs', 'healthcare', 'fitness', 'pet-care', 'warehousing', 'b2b', 'beauty', 'laundry',
] as const
export type PartnerType = (typeof partnerTypes)[number]

/** What the shell gives to every business module. A module shows the login and "Log out" itself, where it fits. */
export type PartnerModuleProps = {
  /** Who is logged in: the phone number they logged in with, and their name. */
  user: { phone: string; name: string }
  onLogout: () => void
}

/**
 * PLUG A MODULE IN HERE: the kind of partner → the component that runs that business.
 * A kind without a component can already register: `src/apply` sends the details to the admins and shows their answer.
 */
export const partnerModules: Partial<Record<PartnerType, ComponentType<PartnerModuleProps>>> = {
  'pet-care': PetCarePartner,
  fitness: FitnessPartner,
  restaurant: Food,
  seller: GroceryPartner,
  beauty: BeautyPartner,
}
