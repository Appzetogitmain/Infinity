import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native'
import type { CameraRef } from '@maplibre/maplibre-react-native'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Icon } from '../../ui'
import type { Point } from '../../places'
import { icons, k } from './parts'

/** The free map, as on the address page. */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'
const at = ({ latitude, longitude }: Point): [number, number] => [longitude, latitude]

/** Where the pet is and the way it went, between the pickup and the drop. It follows the pet until someone moves the map. */
export function TransportMap({ pet, from, to, route }: { pet: Point | null; from: Point; to: Point; route: Point[] }) {
  const camera = useRef<CameraRef>(null)
  const [isReady, setIsReady] = useState(false)
  const [isMoved, setIsMoved] = useState(false)
  const [start] = useState(pet ?? from)
  const { latitude, longitude } = pet ?? from
  useEffect(() => {
    if (isReady && !isMoved) camera.current?.easeTo({ center: [longitude, latitude], duration: 600 })
  }, [isMoved, isReady, latitude, longitude])
  return (
    <View accessibilityLabel="Map of the trip" style={styles.map}>
      <Map
        androidView="texture"
        compass={false}
        logo={false}
        mapStyle={MAP_STYLE}
        onDidFinishLoadingStyle={() => setIsReady(true)}
        onRegionWillChange={({ nativeEvent }) => {
          if (nativeEvent.userInteraction) setIsMoved(true)
        }}
        style={StyleSheet.absoluteFill}
        touchPitch={false}
        touchRotate={false}
      >
        <Camera initialViewState={{ center: at(start), zoom: 13 }} ref={camera} />
        {route.length > 1 && (
          <GeoJSONSource data={{ geometry: { coordinates: route.map(at), type: 'LineString' }, properties: {}, type: 'Feature' }} id="trip">
            <Layer id="trip-line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': k.accent, 'line-width': 5 }} type="line" />
          </GeoJSONSource>
        )}
        <Marker id="from" lngLat={at(from)}>
          <View style={styles.pin}><Icon size={16} source={icons.house} tint={k.text} /></View>
        </Marker>
        <Marker id="to" lngLat={at(to)}>
          <View style={styles.pin}><Icon size={16} source={icons.pin} tint={k.accent} /></View>
        </Marker>
        {pet && (
          <Marker id="pet" lngLat={at(pet)}>
            <View style={[styles.pin, styles.pet]}><Icon size={20} source={icons.paw} tint={k.white} /></View>
          </Marker>
        )}
      </Map>
    </View>
  )
}

const styles = StyleSheet.create({
  map: { backgroundColor: '#ECE8E0', borderRadius: 22, height: 300, overflow: 'hidden' },
  pin: { alignItems: 'center', backgroundColor: k.white, borderRadius: 20, boxShadow: '0px 2px 6px #00000040', height: 32, justifyContent: 'center', width: 32 },
  pet: { backgroundColor: k.accent, borderColor: k.white, borderWidth: 2, height: 40, width: 40 },
})
