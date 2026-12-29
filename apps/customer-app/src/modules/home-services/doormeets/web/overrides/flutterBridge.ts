import { Linking } from 'react-native'
import { placeOfPhone } from '../../bridge'

/** What the shell of the Doormeets app offered its pages. */
export const flutterBridge = {
  isFlutter: true,
  waitForFlutter: async () => true,
  callHandler: async () => null,
  openCamera: async () => null,
  getCurrentLocation: placeOfPhone,
  hapticFeedback: async () => {},
  openAppSettings: () => Linking.openSettings(),
}
export default flutterBridge
