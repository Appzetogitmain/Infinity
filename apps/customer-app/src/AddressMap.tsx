import { Camera, Map, UserLocation } from '@maplibre/maplibre-react-native'
import type { CameraRef } from '@maplibre/maplibre-react-native'
import { useImperativeHandle, useRef } from 'react'
import type { Ref } from 'react'
import { StyleSheet, useWindowDimensions } from 'react-native'
import MapView, { PROVIDER_GOOGLE } from 'react-native-maps'
import { useNativeMap } from './googleMap'
import type { Point } from './places'

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'
/** Google counts its zoom for smaller tiles than the free map. */
const DEEPER = 1
const FLIGHT_MS = 700

export type AddressMapRef = { fly: (to: Point, zoom: number) => void }
type Props = {
  ref: Ref<AddressMapRef>
  start: Point
  zoom: number
  /** Height at the bottom that the sheet covers. The middle of the map stays the middle of its view. */
  covered: number
  showsMe: boolean
  /** Someone begins to move the map by hand. */
  onMove: () => void
  onSettle: (center: Point, zoom: number) => void
}

/** The map under the pin of the address page: Google's, or the free one when Google's does not load. */
export function AddressMap(props: Props) {
  const { isGoogle, onStarted } = useNativeMap()
  return isGoogle ? <GoogleMap {...props} onStarted={onStarted} /> : <FreeMap {...props} />
}

function GoogleMap({ ref, start, zoom, covered, showsMe, onMove, onSettle, onStarted }: Props & { onStarted: () => void }) {
  const map = useRef<MapView>(null)
  const { width } = useWindowDimensions()
  useImperativeHandle(ref, () => ({
    fly: (center, to) => map.current?.animateCamera({ center, zoom: to + DEEPER }, { duration: FLIGHT_MS }),
  }))
  return (
    <MapView
      initialCamera={{ altitude: 0, center: start, heading: 0, pitch: 0, zoom: zoom + DEEPER }}
      mapPadding={{ bottom: covered, left: 0, right: 0, top: covered }}
      onMapReady={onStarted}
      onRegionChangeComplete={({ latitude, longitude, longitudeDelta }) =>
        onSettle({ latitude, longitude }, Math.log2((360 * width) / (256 * longitudeDelta)) - DEEPER)
      }
      onRegionChangeStart={(_, { isGesture }) => {
        if (isGesture) onMove()
      }}
      pitchEnabled={false}
      provider={PROVIDER_GOOGLE}
      ref={map}
      rotateEnabled={false}
      showsCompass={false}
      showsMyLocationButton={false}
      showsUserLocation={showsMe}
      style={StyleSheet.absoluteFill}
      toolbarEnabled={false}
    />
  )
}

function FreeMap({ ref, start, zoom, covered, showsMe, onMove, onSettle }: Props) {
  const camera = useRef<CameraRef>(null)
  useImperativeHandle(ref, () => ({
    fly: ({ latitude, longitude }, to) => camera.current?.flyTo({ center: [longitude, latitude], duration: FLIGHT_MS, zoom: to }),
  }))
  return (
    <Map
      androidView="texture"
      attributionPosition={{ bottom: covered + 8, left: 8 }}
      compass={false}
      logo={false}
      mapStyle={MAP_STYLE}
      onRegionDidChange={({ nativeEvent: { center, zoom: now } }) => onSettle({ longitude: center[0], latitude: center[1] }, now)}
      onRegionWillChange={({ nativeEvent }) => {
        if (nativeEvent.userInteraction) onMove()
      }}
      style={StyleSheet.absoluteFill}
      touchPitch={false}
      touchRotate={false}
    >
      <Camera initialViewState={{ center: [start.longitude, start.latitude], zoom }} ref={camera} />
      {showsMe && <UserLocation />}
    </Map>
  )
}
