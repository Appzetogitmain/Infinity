/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { PartnerService } from '@shared/contracts/partners'
import type { ImageSourcePropType } from 'react-native'

/**
 * The picture of each service, the same as on the home page of the Customer app. `tile` is for the sign-up,
 * `wide` has room for words on its left. Made by `design/vendor/service-pictures.py`.
 */
export const pictures: Record<PartnerService, { tile: ImageSourcePropType; wide: ImageSourcePropType }> = {
  restaurant: { tile: require('../assets/services/restaurant.webp'), wide: require('../assets/services/restaurant-wide.webp') },
  seller: { tile: require('../assets/services/seller.webp'), wide: require('../assets/services/seller-wide.webp') },
  'home-services': { tile: require('../assets/services/home-services.webp'), wide: require('../assets/services/home-services-wide.webp') },
  repairs: { tile: require('../assets/services/repairs.webp'), wide: require('../assets/services/repairs-wide.webp') },
  healthcare: { tile: require('../assets/services/healthcare.webp'), wide: require('../assets/services/healthcare-wide.webp') },
  fitness: { tile: require('../assets/services/fitness.webp'), wide: require('../assets/services/fitness-wide.webp') },
  'pet-care': { tile: require('../assets/services/pet-care.webp'), wide: require('../assets/services/pet-care-wide.webp') },
  warehousing: { tile: require('../assets/services/warehousing.webp'), wide: require('../assets/services/warehousing-wide.webp') },
  b2b: { tile: require('../assets/services/b2b.webp'), wide: require('../assets/services/b2b-wide.webp') },
  beauty: { tile: require('../assets/services/beauty.webp'), wide: require('../assets/services/beauty-wide.webp') },
  laundry: { tile: require('../assets/services/laundry.webp'), wide: require('../assets/services/laundry-wide.webp') },
}
