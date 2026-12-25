import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { StyleSheet } from 'react-native'
import MapView, { Circle, Marker, PROVIDER_GOOGLE, Polyline } from 'react-native-maps'
import { color } from '../../ui'
import { Picture } from './Vehicles'
import { boundsOf } from './map'
import type { Point } from './map'
import { AROUND, LINE, PinLabel, STREET, useGlide } from './mapParts'
import type { MapVehicle, Pin, RideMapProps } from './mapParts'

/** Google counts its zoom for smaller tiles than the free map. */
const DEEPER = 1

/** Google's own map. FreeRideMap does the same without a key. */
export function GoogleRideMap({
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
  onStarted,
}: RideMapProps & { onStarted: () => void }) {
  const map = useRef<MapView>(null)
  const [isReady, setIsReady] = useState(false)
  const isMoved = useRef(false)
  const [start] = useState(fit)
  const spot = fit.map(({ latitude, longitude }) => `${latitude.toFixed(5)},${longitude.toFixed(5)}`).join('|')

  const showAll = useEffectEvent(() => {
    const [first, ...rest] = fit
    if (!first || isMoved.current) return
    if (rest.length === 0) return map.current?.animateCamera({ center: first, zoom: STREET + DEEPER }, { duration: 500 })
    const [west, south, east, north] = boundsOf(fit)
    const corners = [
      { latitude: south, longitude: west },
      { latitude: north, longitude: east },
    ]
    // A pin stands above its place and its label is wide. The bars and the sheet are in `mapPadding`.
    map.current?.fitToCoordinates(corners, { animated: true, edgePadding: { bottom: 28, left: 72, right: 72, top: 92 } })
  })
  useEffect(() => {
    isMoved.current = false
  }, [view])
  useEffect(() => {
    if (!isReady) return
    const timer = setTimeout(showAll, 60) // the map first has to know its new padding
    return () => clearTimeout(timer)
  }, [isReady, view, spot, top, bottom])

  return (
    <MapView
      initialCamera={{ altitude: 0, center: start[0]!, heading: 0, pitch: 0, zoom: STREET + DEEPER - 1.5 }}
      mapPadding={{ bottom, left: 0, right: 0, top }}
      moveOnMarkerPress={false}
      onMapReady={() => {
        onStarted()
        setIsReady(true)
      }}
      onRegionChangeComplete={({ latitude, longitude }, { isGesture }) => {
        if (isGesture) onCenter?.({ latitude, longitude })
      }}
      onRegionChangeStart={(_, { isGesture }) => {
        if (!isGesture) return
        isMoved.current = true
        onMove?.()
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
    >
      {searchAround && <Circle center={searchAround} fillColor={`${color.brand}24`} radius={AROUND} strokeColor={`${color.brand}66`} strokeWidth={1.5} />}
      {road.length > 1 && <Road isGuess={isGuess} points={road} />}
      {vehicles.map(({ id, ...vehicle }) => (
        <Vehicle key={id} {...vehicle} />
      ))}
      {pins.map((pin) => (
        <PinMarker key={pin.id} pin={pin} />
      ))}
    </MapView>
  )
}

/** Dark with a light edge, so it can be read on every colour of the map. */
function Road({ points, isGuess }: { points: Point[]; isGuess: boolean }) {
  // Its own names for the dashes: a line that is used again keeps its old pattern.
  const name = isGuess ? 'guess' : 'road'
  const line = { coordinates: points, lineCap: 'round', lineJoin: 'round', ...(isGuess ? { lineDashPattern: [10, 10] } : {}) } as const
  return (
    <>
      <Polyline key={`${name}-edge`} {...line} strokeColor="#FFFFFF" strokeWidth={isGuess ? 7 : 9} zIndex={1} />
      <Polyline key={`${name}-line`} {...line} strokeColor={LINE} strokeWidth={isGuess ? 3.5 : 5} zIndex={2} />
    </>
  )
}

/** Google draws a picture of a marker. It is taken again for a while after `what` changes. */
function useNewPicture(what: string, during = 1_000) {
  const [drawn, setDrawn] = useState<string>()
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(what), during)
    return () => clearTimeout(timer)
  }, [what, during])
  return drawn !== what
}

function PinMarker({ pin }: { pin: Pin }) {
  const { latitude, longitude, kind, label, onPress } = pin
  const isNew = useNewPicture(`${kind} ${label} ${pin.isPoint} ${!!onPress}`)
  return (
    <Marker anchor={{ x: 0.5, y: 1 }} coordinate={{ latitude, longitude }} tracksViewChanges={isNew} zIndex={3} {...(onPress ? { onPress } : {})}>
      <PinLabel pin={pin} />
    </Marker>
  )
}

function Vehicle({ kind, imageUrl = '', ...place }: Omit<MapVehicle, 'id'>) {
  const at = useGlide(place)
  const isNew = useNewPicture(`${kind} ${imageUrl}`, imageUrl ? 5_000 : 1_000) // its photo may still load
  return (
    <Marker anchor={{ x: 0.5, y: 0.5 }} coordinate={at} tappable={false} tracksViewChanges={isNew} zIndex={2}>
      <Picture height={34} imageUrl={imageUrl} kind={kind} width={52} />
    </Marker>
  )
}
