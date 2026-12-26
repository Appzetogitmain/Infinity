import Geolocation from '@react-native-community/geolocation'
import { Linking, PermissionsAndroid, Platform } from 'react-native'
import { findPosition } from './position'

/** The phone does not tell where it is. `openSettings` opens the page of the phone that helps. */
export class LocationError extends Error {
  openSettings: () => void

  constructor(message: string, openSettings: () => void) {
    super(message)
    this.openSettings = openSettings
  }
}

const openAppSettings = () => void Linking.openSettings()

/** The page with the location switch. Only Android lets an app open it. */
const openLocationSettings = () => {
  if (Platform.OS !== 'android') return openAppSettings()
  Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(openAppSettings)
}

/** Where the phone is now. Asks for permission first. Throws with a message for the driver. */
export async function locate() {
  if (Platform.OS === 'android') {
    const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS
    const answers = await PermissionsAndroid.requestMultiple([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION])
    if (answers[ACCESS_FINE_LOCATION] !== 'granted') {
      throw new LocationError(
        answers[ACCESS_COARSE_LOCATION] === 'granted' // up to 2 km off: useless for a pickup
          ? 'Turn on "Use precise location" for Infinity Captain in your phone settings, then try again.'
          : 'Allow location for Infinity Captain in your phone settings, then try again.',
        openAppSettings
      )
    }
  }
  const answer = await findPosition((...call) => Geolocation.getCurrentPosition(...call))
  if ('point' in answer) return answer.point
  throw new LocationError(
    answer.problem === 'off'
      ? 'Location is off on your phone. Turn it on and try again.'
      : 'Your phone could not find where it is. Go near a window or outside, then try again.',
    openLocationSettings
  )
}
