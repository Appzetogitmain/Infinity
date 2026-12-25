/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ImageSourcePropType } from 'react-native'
import { Dumbbell, Factory, Hammer, House, PawPrint, Scissors, ShoppingBasket, Stethoscope, UtensilsCrossed, Warehouse, WashingMachine } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import type { PartnerType } from '../partners'

/** The picture behind the first screen and the code screen: the same for every kind. */
export const commonPhoto: ImageSourcePropType = require('../assets/hero.webp')
const servicePhoto: ImageSourcePropType = require('../assets/service.webp')

type Kind = {
  /** The business, on its button of the first screen. */
  business: string
  /** A few examples under it. */
  examples: string
  /** The partner, on the number screen. */
  name: string
  Icon: LucideIcon
  /** The picture behind the number screen. */
  photo: ImageSourcePropType
  /** The line under the name on the number screen. */
  pitch: string
}

/** The words and pictures of each kind of partner. A new kind in `partners.tsx` must be added here too. */
export const kinds: Record<PartnerType, Kind> = {
  restaurant: {
    business: 'Food & Dining',
    examples: 'Restaurant, café, bakery',
    name: 'Restaurant Partner',
    Icon: UtensilsCrossed,
    photo: require('../assets/login_restaurant.webp'),
    pitch: 'Manage orders, menu and payouts, all in one place.',
  },
  seller: {
    business: 'Grocery & Daily Needs',
    examples: 'Kirana, fruits, dairy',
    name: 'Grocery Partner',
    Icon: ShoppingBasket,
    photo: require('../assets/grocery.webp'),
    pitch: 'Reach nearby customers and grow your store.',
  },
  'home-services': {
    business: 'Home Service',
    examples: 'Cleaning, plumbing, AC',
    name: 'Home Service Partner',
    Icon: House,
    photo: servicePhoto,
    pitch: 'Get jobs near you and earn on your own time.',
  },
  repairs: {
    business: 'Repairs',
    examples: 'Mobile, laptop, vehicle',
    name: 'Repair Partner',
    Icon: Hammer,
    photo: servicePhoto,
    pitch: 'Bring your repair work to more customers.',
  },
  healthcare: {
    business: 'Healthcare',
    examples: 'Doctor, clinic, nurse',
    name: 'Healthcare Partner',
    Icon: Stethoscope,
    photo: commonPhoto,
    pitch: 'Help patients near you find your care.',
  },
  fitness: {
    business: 'Fitness & Sports',
    examples: 'Gym, yoga, coaching',
    name: 'Fitness Partner',
    Icon: Dumbbell,
    photo: commonPhoto,
    pitch: 'Bring new members to your gym or classes.',
  },
  'pet-care': {
    business: 'Pet Care',
    examples: 'Vet, grooming, boarding',
    name: 'Pet Care Partner',
    Icon: PawPrint,
    photo: commonPhoto,
    pitch: 'Reach pet owners in your city.',
  },
  warehousing: {
    business: 'Warehousing',
    examples: 'Storage, packing, dispatch',
    name: 'Warehouse Partner',
    Icon: Warehouse,
    photo: commonPhoto,
    pitch: 'Fill your space with businesses that need it.',
  },
  b2b: {
    business: 'B2B Supply',
    examples: 'Wholesale, bulk orders',
    name: 'B2B Supplier',
    Icon: Factory,
    photo: commonPhoto,
    pitch: 'Sell in bulk to restaurants, shops and offices.',
  },
  beauty: {
    business: 'Beauty, Salon & Spa',
    examples: 'Hair, makeup, massage',
    name: 'Beauty Partner',
    Icon: Scissors,
    photo: commonPhoto,
    pitch: 'Fill your salon and grow your bookings.',
  },
  laundry: {
    business: 'Laundry',
    examples: 'Washing, ironing, dry cleaning',
    name: 'Laundry Partner',
    Icon: WashingMachine,
    photo: commonPhoto,
    pitch: 'Get laundry orders from homes near you.',
  },
}
