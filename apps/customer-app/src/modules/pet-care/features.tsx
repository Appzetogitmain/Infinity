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
import { SittingPages } from './Sitting'
import { TrainingPages } from './Training'
import { TransportPages } from './Transport'
import { icons } from './parts'

/** What the module gives to the pages of a feature. A feature keeps its own pages with `usePages` and `Stack`. */
export type FeatureProps = {
  user: User
  pets: PetDto[]
  /** The pet that was looked at last. Undefined only in a feature that needs no pet. */
  pet: PetDto | undefined
  onPetId: (id: string) => void
  /** Opens the profile of a pet, such as to add its weight or a vaccination. */
  onPet: (id: string) => void
  onAddPet: () => void
  /** Reads the pets again, after a feature changed one or added one. */
  onPetsChanged: () => Promise<unknown>
  /** Where searches start. Undefined: ask for an address first. */
  near: { latitude: number; longitude: number } | undefined
  address: Address | undefined
  /** Opens the list of addresses. The one that is picked comes back as `address`. */
  onAddress: () => void
  /** Begins with this order, plan or application instead of the first page. */
  startId?: string | undefined
  /** Opens another feature, such as a pack from a training plan, on top of this one. */
  onFeature: (id: FeatureId, startId?: string) => void
  onBack: () => void
  /** After anything was booked, paid or changed, so that the first page shows it. */
  onChanged: () => Promise<unknown>
}

export type Feature = { title: string; about: string; icon: number; needsPet: boolean; group: 'care' | 'more'; Pages: ComponentType<FeatureProps> }

/** The later features, in the order of the first page. */
export const features: Record<FeatureId, Feature> = {
  sitting: { title: 'Pet sitting', about: 'A checked sitter comes to your home while you are away', icon: icons.house, needsPet: true, group: 'care', Pages: SittingPages },
  training: { title: 'Training', about: 'An assessment first, then a plan with lessons and homework', icon: icons.star, needsPet: true, group: 'care', Pages: TrainingPages },
  packs: { title: 'Packs of days', about: 'Pay for several daycare days at once', icon: icons.wallet, needsPet: true, group: 'care', Pages: PacksPages },
  transport: { title: 'Pet transport', about: 'To the vet, the groomer or a new home, with a live map', icon: icons.pin, needsPet: true, group: 'care', Pages: TransportPages },
  photography: { title: 'Photo session', about: 'In a studio, at home or outdoors, with edited photos', icon: icons.camera, needsPet: true, group: 'care', Pages: PhotographyPages },
  shop: { title: 'Food and accessories', about: 'Several sellers for each product, with allergy and size checks', icon: icons.search, needsPet: true, group: 'more', Pages: ShopPages },
  adoption: { title: 'Adopt a pet', about: 'Animals of checked shelters that look for a home', icon: icons.paw, needsPet: false, group: 'more', Pages: AdoptionPages },
  insurance: { title: 'Pet insurance', about: 'What it covers, and companies that are allowed to offer it', icon: icons.shield, needsPet: false, group: 'more', Pages: InsurancePages },
  livestock: { title: 'Farm animals', about: 'A registered vet visits your cattle, goats or poultry', icon: icons.sparkle, needsPet: false, group: 'more', Pages: LivestockPages },
}
export const featureList = Object.entries(features) as [FeatureId, Feature][]
