import { TurboModuleRegistry } from 'react-native'
import type { TurboModule } from 'react-native'

export interface Spec extends TurboModule {
  /** Opens the camera or the gallery. Gives the address of a small copy of the photo, or ''. */
  photo(camera: boolean): Promise<string>
  /** Deletes every copy but this one. */
  keep(photo: string): Promise<void>
  /** Opens the calendar on a day such as 2000-12-31, up to today. Gives the picked day, or ''. */
  date(day: string): Promise<string>
}

/** Android only so far (PickerModule.kt). Null on iPhones. */
export default TurboModuleRegistry.get<Spec>('Picker')
