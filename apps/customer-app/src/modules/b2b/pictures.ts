/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ImageSourcePropType } from 'react-native'

/** Pictures of the standard categories, by name in small letters. Made by `design/b2b`. A picture from the admin panel wins. */
export const categoryPictures: Partial<Record<string, ImageSourcePropType>> = {
  'raw materials': require('./images/raw-materials.webp'),
  wholesale: require('./images/wholesale.webp'),
  'bulk grocery': require('./images/bulk-grocery.webp'),
  'industrial supplies': require('./images/industrial-supplies.webp'),
  'office supplies': require('./images/office-supplies.webp'),
  'construction materials': require('./images/construction-materials.webp'),
  'packaging materials': require('./images/packaging-materials.webp'),
  'restaurant supplies': require('./images/restaurant-supplies.webp'),
  'hotel supplies': require('./images/hotel-supplies.webp'),
  'medical supplies': require('./images/medical-supplies.webp'),
  'electronic components': require('./images/electronic-components.webp'),
  'agricultural supplies': require('./images/agricultural-supplies.webp'),
}
