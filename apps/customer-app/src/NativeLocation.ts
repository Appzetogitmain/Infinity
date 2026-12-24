import { TurboModuleRegistry } from 'react-native'
import type { TurboModule } from 'react-native'

type Point = { latitude: number; longitude: number }
type Found = { line: string; latitude: number; longitude: number }

/** Everything here fails without internet. `city` and `here` also need the permission. */
export interface Spec extends TurboModule {
  /** Name of the city the phone is in. */
  city(): Promise<string>
  /** Where the phone is now, as exact as the permission allows. */
  here(): Promise<Point>
  /** Full address of a point in one line, such as "RNT Marg, Indore, Madhya Pradesh 452001, India". */
  address(latitude: number, longitude: number): Promise<string>
  /** Places that fit a typed text, first those around the point. */
  search(text: string, latitude: number, longitude: number): Promise<Found[]>
}

/** Android only so far (LocationModule.kt). Null on iPhones. */
export default TurboModuleRegistry.get<Spec>('Location')
