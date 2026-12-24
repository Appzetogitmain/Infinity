import Geolocation from '@react-native-community/geolocation'
import { PermissionsAndroid, Platform } from 'react-native'

/** Where the phone is now. Asks for permission first. Throws with a message for the driver. */
export async function locate() {
  if (Platform.OS === 'android') {
    const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS
    const answers = await PermissionsAndroid.requestMultiple([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION])
    if (!Object.values(answers).includes('granted')) {
      throw new Error('Allow location for Infinity Driver in your phone settings, then try again.')
    }
  }
  return new Promise<{ latitude: number; longitude: number }>((resolve, reject) =>
    Geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => resolve({ latitude, longitude }),
      () => reject(new Error('Could not find your location. Turn on location and try again.')),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 }
    )
  )
}
