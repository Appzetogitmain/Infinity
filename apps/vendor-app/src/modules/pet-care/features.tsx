import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { BackHandler } from 'react-native'
import type { Work } from '@shared/contracts/pet-care'
import type { FeatureId } from '@shared/contracts/pet-care/features'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { Camera, Car, GraduationCap, HandHeart, HousePlus, ShieldCheck, ShoppingBag, Ticket, Tractor } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { AdoptionWork } from './Adoption'
import { InsuranceWork } from './Insurance'
import { LivestockWork } from './Livestock'
import { PacksWork } from './Packs'
import { PhotographyWork } from './Photography'
import { ShopWork } from './Shop'
import { SittingWork } from './Sitting'
import { TrainingWork } from './Training'
import { TransportWork } from './Transport'

/** What the tabs give to the pages of a feature. A feature keeps its own pages with `useRoutes`. */
export type PartnerFeatureProps = {
  /** "/pet-care/partner/providers/<id>" */
  path: string
  provider: OwnedProviderDto
  /** Begins with this order, plan or application instead of the first page. */
  startId?: string | undefined
  onBack: () => void
  /** After anything changed, so that the first page and the ringing know it. */
  onChanged: () => Promise<unknown>
}
export type PartnerFeature = { works: readonly Work[]; title: string; sub: string; icon: LucideIcon; Pages: ComponentType<PartnerFeatureProps> }

/** The later features. A partner sees those for the work they do. */
export const partnerFeatures: Record<FeatureId, PartnerFeature> = {
  sitting: { works: ['sitting'], title: 'Sitting', sub: 'Requests, visits, and what you offer', icon: HousePlus, Pages: SittingWork },
  training: { works: ['training'], title: 'Training plans', sub: 'Plans, skills and homework', icon: GraduationCap, Pages: TrainingWork },
  packs: { works: ['daycare', 'training'], title: 'Packs', sub: 'Days and lessons that are paid before', icon: Ticket, Pages: PacksWork },
  transport: { works: ['transport'], title: 'Pet transport', sub: 'Trips to take, your trips and your vehicles', icon: Car, Pages: TransportWork },
  photography: { works: ['photography'], title: 'Photo sessions', sub: 'Requests, photos to deliver, and your packages', icon: Camera, Pages: PhotographyWork },
  shop: { works: ['shop'], title: 'Shop', sub: 'Orders, products, stock and returns', icon: ShoppingBag, Pages: ShopWork },
  livestock: { works: ['livestock'], title: 'Farm visits', sub: 'Requests, treatments and what you offer', icon: Tractor, Pages: LivestockWork },
  adoption: { works: ['adoption'], title: 'Adoption', sub: 'Your animals and the applications', icon: HandHeart, Pages: AdoptionWork },
  insurance: { works: ['insurance'], title: 'Insurance', sub: 'Your page and the people who asked for contact', icon: ShieldCheck, Pages: InsuranceWork },
}
export const featuresOf = (works: readonly Work[]) =>
  (Object.entries(partnerFeatures) as [FeatureId, PartnerFeature][]).filter(([, feature]) => feature.works.some((work) => works.includes(work)))

/** The pages a feature has opened, the newest last. The back button of the phone closes the last one, and then the feature. */
export function useRoutes<Route>(first: Route, onClose: () => void) {
  const [pages, setPages] = useState<Route[]>([first])
  const depth = pages.length
  const back = useCallback(() => (depth > 1 ? setPages((now) => now.slice(0, -1)) : onClose()), [depth, onClose])
  const goBack = useRef(back)
  useEffect(() => {
    goBack.current = back
  }, [back])
  useEffect(() => {
    // Listens once: listening again on every change would take over from a sheet that opened later.
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack.current()
      return true
    })
    return () => button.remove()
  }, [])
  return { page: pages[depth - 1]!, open: useCallback((page: Route) => setPages((now) => [...now, page]), []), back }
}
