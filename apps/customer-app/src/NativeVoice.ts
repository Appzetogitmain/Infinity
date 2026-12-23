import { TurboModuleRegistry } from 'react-native'
import type { TurboModule } from 'react-native'

export interface Spec extends TurboModule {
  /** Opens the phone's voice input. Gives what it may have heard, best guess first, or nothing. */
  listen(prompt: string): Promise<string[]>
}

/** Android only so far (VoiceModule.kt). Null on iPhones. */
export default TurboModuleRegistry.get<Spec>('Voice')
