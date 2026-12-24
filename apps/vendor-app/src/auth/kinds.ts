/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ImageSourcePropType } from 'react-native'
import { ShoppingBasket, UtensilsCrossed, Wrench } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import type { PartnerType } from '../partners'

type Kind = {
  name: string
  /** What this partner does, on the card of the first screen. */
  points: readonly string[]
  Icon: LucideIcon
  /** The small picture on the card. */
  art: ImageSourcePropType
  /** The picture behind the number screen. */
  photo: ImageSourcePropType
  /** The line under the name on the number screen. */
  pitch: string
  /** Tells a new partner what comes after the code. */
  newHere: string
  /** The link back to the first screen. */
  change: string
}

/** The words and pictures of each kind of partner. A new kind in `partners.tsx` must be added here too. */
export const kinds = {
  restaurant: {
    name: 'Restaurant Partner',
    points: ['Sell delicious food', 'Manage orders'],
    Icon: UtensilsCrossed,
    art: require('../assets/restaurant.webp'),
    photo: require('../assets/login_restaurant.webp'),
    pitch: 'Manage orders, menu and payouts, all in one place.',
    newHere: 'New restaurant? You will be guided through registration after verifying.',
    change: 'Not a restaurant? Change partner type',
  },
  seller: {
    name: 'Grocery Partner',
    points: ['Sell daily needs', 'Fresh vegetables'],
    Icon: ShoppingBasket,
    art: require('../assets/grocery.webp'),
    photo: require('../assets/grocery.webp'),
    pitch: 'Reach nearby customers and grow your store.',
    newHere: 'New seller? You will be guided through registration after verifying.',
    change: 'Not a grocery store? Change partner type',
  },
  service: {
    name: 'Service Partner',
    points: ['Give home services like AC repair, plumbing, cleaning'],
    Icon: Wrench,
    art: require('../assets/service.webp'),
    photo: require('../assets/service.webp'),
    pitch: 'Get jobs near you and earn on your own time.',
    newHere: 'New here? You will be guided through sign-up after verifying.',
    change: 'Not a service partner? Change partner type',
  },
} satisfies Record<PartnerType, Kind>

/** The picture behind the first screen and the code screen: the same for every kind. */
export const commonPhoto: ImageSourcePropType = require('../assets/hero.webp')
