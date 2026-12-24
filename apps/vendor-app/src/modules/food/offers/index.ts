import type { FunctionComponent } from 'react'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { Eye, ScrollText, Store, TicketPercent } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { Coupons } from './Coupons'
import { Outlets } from './Outlets'
import { Policies } from './Policies'
import { Storefront } from './Storefront'

/**
 * Four more pages of a restaurant, for the app's "More" list, in the same shape as `moreScreens`.
 * Each is a whole page with its own title and back button: show `Component` in place of the list
 * and give it the restaurant that is open, a way back and, for Outlets, a way to switch.
 */
export const offerScreens: {
  key: string
  title: string
  subtitle: string
  icon: LucideIcon
  Component: FunctionComponent<{
    shop: OwnedRestaurantDto
    onBack: () => void
    /** Opens another restaurant of the owner on this phone. */
    onChoose: (id: string) => void
    /** Reads the module's own list of restaurants again. */
    onShopsChanged: () => Promise<void>
  }>
}[] = [
  { Component: Coupons, icon: TicketPercent, key: 'coupons', subtitle: 'Your own promo codes, and how often they were used', title: 'Offers & coupons' },
  { Component: Outlets, icon: Store, key: 'outlets', subtitle: 'All your restaurants, and adding one more', title: 'Outlets' },
  { Component: Storefront, icon: Eye, key: 'storefront', subtitle: 'Your restaurant and menu as customers see them', title: 'Storefront' },
  { Component: Policies, icon: ScrollText, key: 'policies', subtitle: 'Your commission and the platform’s policies', title: 'Rules & policies' },
]
