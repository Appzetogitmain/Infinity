import type { ComponentType } from 'react'
import { partnerServices } from '@shared/contracts/partners'
import type { PartnerService } from '@shared/contracts/partners'
import { B2bPartner } from './modules/b2b'
import { BeautyPartner } from './modules/beauty'
import { FitnessPartner } from './modules/fitness'
import { Food } from './modules/food'
import { GroceryPartner } from './modules/grocery'
import { HealthcarePartner } from './modules/healthcare'
import { HomeServicesPartner } from './modules/home-services'
import { LaundryPartner } from './modules/laundry'
import { PetCarePartner } from './modules/pet-care'
import { WarehousePartner } from './modules/warehousing'
import type { Prefill } from './signup/model'

/** Every kind of partner: the services of the shared contract, so the server and the app have one list. */
export const partnerTypes = partnerServices
export type PartnerType = PartnerService

/** What the shell gives to every business module. A module shows the login and "Log out" itself, where it fits. */
export type PartnerModuleProps = {
  /** Who is logged in: the phone number they logged in with, and their name. */
  user: { phone: string; name: string }
  onLogout: () => void
  /** Goes to "My services", to open another business or add one. */
  onServices: () => void
  /** What the partner typed at sign-up, so the module's first form does not ask for it again. */
  prefill: Prefill | undefined
}

/**
 * PLUG A MODULE IN HERE: the kind of partner → the component that runs that business.
 * A kind without a component can already sign up: `src/signup` collects the papers and an admin approves them.
 */
export const partnerModules: Partial<Record<PartnerType, ComponentType<PartnerModuleProps>>> = {
  'pet-care': PetCarePartner,
  fitness: FitnessPartner,
  restaurant: Food,
  seller: GroceryPartner,
  b2b: B2bPartner,
  beauty: BeautyPartner,
  healthcare: HealthcarePartner,
  'home-services': HomeServicesPartner,
  laundry: LaundryPartner,
  warehousing: WarehousePartner,
}
