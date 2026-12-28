import { TurboModuleRegistry } from 'react-native'
import type { TurboModule } from 'react-native'

export interface Spec extends TurboModule {
  /** The Firebase address of this phone, or '' in a build without google-services.json. */
  token(): Promise<string>
}

/** Android only so far (NoticesPackage.kt). Null on iPhones. */
export default TurboModuleRegistry.get<Spec>('Notices')
