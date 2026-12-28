import type { ComponentType } from 'react'
import type { Address } from '@shared/contracts/addresses'
import type { PetDto } from '@shared/contracts/pet-care'
import type { FeatureId } from '@shared/contracts/pet-care/features'
import type { User } from '../../auth'
import { AdoptionPages } from './Adoption'
import { InsurancePages } from './Insurance'
import { LivestockPages } from './Livestock'
import { PacksPages } from './Packs'
import { PhotographyPages } from './Photography'
import { ShopPages } from './Shop'
import type { Basket } from './ShopParts'
import { SittingPages } from './Sitting'
import { TrainingPages } from './Training'
import { TransportPages } from './Transport'
import { icons } from './parts'

/** What the module gives to the pages of a feature. A feature keeps its own pages with `usePages` and `Stack`. */
export type FeatureProps = {
  user: User
  pets: PetDto[]
  /** The pet that was looked at last. Undefined: there is none yet. Show everything, and ask with `onAddPet` when something is booked or bought. */
  pet: PetDto | undefined
  onPetId: (id: string) => void
  /** Opens the profile of a pet, such as to add its weight or a vaccination. */
  onPet: (id: string) => void
  /** Opens the form. After it the page is as it was, now with `pet`. */
  onAddPet: () => void
  /** Reads the pets again, after a feature changed one or added one. */
  onPetsChanged: () => Promise<unknown>
  /** Where searches start. Undefined: ask for an address first. */
  near: { latitude: number; longitude: number } | undefined
  address: Address | undefined
  /** Opens the list of addresses. The one that is picked comes back as `address`. */
  onAddress: () => void
  /** What will be ordered in the shop. It is kept while Pet Care is open. */
  basket: Basket | undefined
  onBasket: (basket: Basket | undefined) => void
  /** Begins with this order, plan or application instead of the first page. */
  startId?: string | undefined
  /** Opens another feature, such as a pack from a training plan, on top of this one. */
  onFeature: (id: FeatureId, startId?: string) => void
  onBack: () => void
  /** After anything was booked, paid or changed, so that the first page shows it. */
  onChanged: () => Promise<unknown>
}

export type Feature = { title: string; icon: number; Pages: ComponentType<FeatureProps> }

/** The later features. */
export const features: Record<FeatureId, Feature> = {
  sitting: { title: 'Pet sitting', icon: icons.house, Pages: SittingPages },
  training: { title: 'Training', icon: icons.star, Pages: TrainingPages },
  packs: { title: 'Packs of days', icon: icons.wallet, Pages: PacksPages },
  transport: { title: 'Pet transport', icon: icons.pin, Pages: TransportPages },
  photography: { title: 'Photo session', icon: icons.camera, Pages: PhotographyPages },
  shop: { title: 'Food and accessories', icon: icons.search, Pages: ShopPages },
  adoption: { title: 'Adopt a pet', icon: icons.paw, Pages: AdoptionPages },
  insurance: { title: 'Pet insurance', icon: icons.shield, Pages: InsurancePages },
  livestock: { title: 'Farm animals', icon: icons.sparkle, Pages: LivestockPages },
}
