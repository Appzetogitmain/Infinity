import { View } from 'react-native'
import { useNativeMap } from '../../googleMap'
import { themed } from '../../ui'
import { FreeRideMap } from './FreeRideMap'
import { GoogleRideMap } from './GoogleRideMap'
import type { RideMapProps } from './mapParts'

/**
 * The map behind the ride pages: Google's, or the free one when Google's does not load. It shows all of
 * `fit` in the part that the bars at the top and the sheet at the bottom leave free. After someone moved
 * it by hand it stays there until `view` changes.
 */
export function RideMap(props: RideMapProps) {
  const { isGoogle, onStarted } = useNativeMap()
  return (
    <View accessibilityLabel="Map" style={styles.fill}>
      {isGoogle ? <GoogleRideMap {...props} onStarted={onStarted} /> : <FreeRideMap {...props} />}
      {props.children}
    </View>
  )
}

// The colour of an empty Google map. Without it the top turns black when the free map takes over.
const styles = themed(() => ({ fill: { backgroundColor: '#ECE8E0', inset: 0, position: 'absolute' } }))
