import { Camera, GeoJSONSource, Layer, Map, Marker, UserLocation } from '@maplibre/maplibre-react-native'
import type { CameraRef } from '@maplibre/maplibre-react-native'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { color } from '../../ui'
import { Picture } from './Vehicles'
import { boundsOf, circleAround, lngLat } from './map'
import type { LngLat, Point } from './map'
import { AROUND, LINE, PinLabel, STREET, useGlide } from './mapParts'
import type { MapVehicle, RideMapProps } from './mapParts'

/** The free map, without a key. The address page has the same. */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'

/** Shown when Google's map is not there. It does the same as GoogleRideMap. */
export function FreeRideMap({
  fit,
  view,
  top,
  bottom,
  pins = [],
  vehicles = [],
  road = [],
  isGuess = false,
  searchAround,
  showsMe = false,
  onCenter,
  onMove,
}: RideMapProps) {
  const camera = useRef<CameraRef>(null)
  const [isReady, setIsReady] = useState(false)
  const isMoved = useRef(false)
  const [start] = useState(fit)
  const spot = fit.map(({ latitude, longitude }) => `${latitude.toFixed(5)},${longitude.toFixed(5)}`).join('|')

  const showAll = useEffectEvent((duration: number) => {
    const [first, ...rest] = fit
    if (!first || isMoved.current) return
    const padding = { bottom: bottom + 28, left: 72, right: 72, top: top + 28 }
    if (rest.length === 0) camera.current?.easeTo({ center: lngLat(first), duration, padding, zoom: STREET })
    // A pin stands above its place and its label is wide.
    else camera.current?.fitBounds(boundsOf(fit), { duration, padding: { ...padding, top: top + 64 } })
  })
  useEffect(() => {
    isMoved.current = false
  }, [view])
  useEffect(() => {
    if (isReady) showAll(500)
  }, [isReady, view, spot, top, bottom])

  return (
    <Map
      androidView="texture"
      attributionPosition={{ bottom: bottom + 6, left: 8 }}
      compass={false}
      logo={false}
      mapStyle={MAP_STYLE}
      // Not the end of loading the map: that waits for the last tile, which may never come.
      onDidFinishLoadingStyle={() => setIsReady(true)}
      onRegionDidChange={({ nativeEvent: { center, userInteraction } }) => {
        if (userInteraction) onCenter?.({ latitude: center[1], longitude: center[0] })
      }}
      onRegionWillChange={({ nativeEvent }) => {
        if (!nativeEvent.userInteraction) return
        isMoved.current = true
        onMove?.()
      }}
      style={StyleSheet.absoluteFill}
      touchPitch={false}
      touchRotate={false}
    >
      <Camera initialViewState={{ center: lngLat(start[0]!), zoom: STREET - 1.5 }} ref={camera} />
      {searchAround && <Around at={searchAround} />}
      {road.length > 1 && <Road isGuess={isGuess} points={road} />}
      {showsMe && <UserLocation />}
      {vehicles.map(({ id, ...vehicle }) => (
        <Vehicle id={id} key={id} {...vehicle} />
      ))}
      {pins.map((pin) => (
        <Marker anchor="bottom" id={pin.id} key={pin.id} lngLat={lngLat(pin)}>
          <PinLabel pin={pin} />
        </Marker>
      ))}
    </Map>
  )
}

const lineOf = (coordinates: LngLat[]): GeoJSON.Feature => ({ geometry: { coordinates, type: 'LineString' }, properties: {}, type: 'Feature' })

/** Dark with a light edge, so it can be read on every colour of the map. */
function Road({ points, isGuess }: { points: Point[]; isGuess: boolean }) {
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  // Its own names for the dashes: a line that is used again keeps its old pattern.
  const name = isGuess ? 'guess' : 'road'
  const dash = isGuess ? { 'line-dasharray': [2, 2] } : {}
  return (
    <GeoJSONSource data={lineOf(points.map(lngLat))} id={name} key={name}>
      <Layer id={`${name}-edge`} layout={layout} paint={{ 'line-color': '#FFFFFF', 'line-width': isGuess ? 7 : 9, ...dash }} type="line" />
      <Layer id={`${name}-line`} layout={layout} paint={{ 'line-color': LINE, 'line-width': isGuess ? 3.5 : 5, ...dash }} type="line" />
    </GeoJSONSource>
  )
}

/** Where drivers are looked for. */
function Around({ at }: { at: Point }) {
  const data: GeoJSON.Feature = {
    geometry: { coordinates: [circleAround(at, AROUND)], type: 'Polygon' },
    properties: {},
    type: 'Feature',
  }
  return (
    <GeoJSONSource data={data} id="around">
      <Layer id="around-fill" paint={{ 'fill-color': color.brand, 'fill-opacity': 0.14 }} type="fill" />
      <Layer id="around-edge" paint={{ 'line-color': color.brand, 'line-opacity': 0.4, 'line-width': 1.5 }} type="line" />
    </GeoJSONSource>
  )
}

function Vehicle({ id, kind, imageUrl = '', ...place }: Omit<MapVehicle, 'id'> & { id: string }) {
  const at = useGlide(place)
  return (
    <Marker id={id} lngLat={lngLat(at)}>
      <View pointerEvents="none">
        <Picture height={34} imageUrl={imageUrl} kind={kind} width={52} />
      </View>
    </Marker>
  )
}
