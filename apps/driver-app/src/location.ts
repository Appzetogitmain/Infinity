import Geolocation from '@react-native-community/geolocation'
import { PermissionsAndroid, Platform } from 'react-native'

/** The phone does not tell where it is: no permission, or location is off. */
export class LocationError extends Error {}

/** Where the phone is now. Asks for permission first. Throws with a message for the driver. */
export async function locate() {
  if (Platform.OS === 'android') {
    const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS
    const answers = await PermissionsAndroid.requestMultiple([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION])
    if (!Object.values(answers).includes('granted')) {
      throw new LocationError('Allow location for Infinity Captain in your phone settings, then try again.')
    }
  }
  return new Promise<{ latitude: number; longitude: number }>((resolve, reject) =>
    Geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => resolve({ latitude, longitude }),
      () => reject(new LocationError('Could not find your location. Turn on location and try again.')),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 }
    )
  )
}
