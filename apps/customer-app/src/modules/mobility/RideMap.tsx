import { Camera, GeoJSONSource, Layer, Map, Marker, UserLocation } from '@maplibre/maplibre-react-native'
import type { CameraRef } from '@maplibre/maplibre-react-native'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import type { VehicleKind } from '@shared/contracts/mobility'
import { Icon, Text, color, themed } from '../../ui'
import { Picture } from './Vehicles'
import { between, boundsOf, circleAround, lngLat } from './map'
import type { LngLat, Point } from './map'
import { icons } from './parts'

/** The street map of the whole app, free and without a key. */
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'
const STREET = 15.5
/** Between two answers of the server a car glides this long, instead of jumping. */
const GLIDE_MS = 4_500
const STEP_MS = 90
const LINE = '#1B2438'

export type Pin = Point & { id: string; kind: 'pickup' | 'stop' | 'drop'; label: string; isPoint?: boolean; onPress?: () => void }
export type MapVehicle = Point & { id: string; kind: VehicleKind; imageUrl?: string }

/**
 * The map behind the ride pages. It shows all of `fit` in the part that the bars at the top and the sheet
 * at the bottom leave free. After someone moved it by hand it stays there until `view` changes.
 */
export function RideMap({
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
  children,
}: {
  fit: Point[]
  view: string
  top: number
  bottom: number
  pins?: Pin[]
  vehicles?: MapVehicle[]
  road?: Point[]
  /** The road is not known, so the line is a straight one. */
  isGuess?: boolean
  searchAround?: Point | undefined
  showsMe?: boolean
  /** For choosing a place: told where the middle is after each move by hand. */
  onCenter?: (center: Point) => void
  onMove?: () => void
  children?: ReactNode
}) {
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
    <View accessibilityLabel="Map" style={styles.fill}>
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
        style={styles.fill}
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
            <Label pin={pin} />
          </Marker>
        ))}
      </Map>
      {children}
    </View>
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
    geometry: { coordinates: [circleAround(at, 260)], type: 'Polygon' },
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

/** Moves to a new place over a few seconds. */
function useGlide({ latitude, longitude }: Point) {
  const [at, setAt] = useState<Point>({ latitude, longitude })
  const from = useRef(at)
  useEffect(() => {
    const [start, end, began] = [from.current, { latitude, longitude }, Date.now()]
    if (start.latitude === latitude && start.longitude === longitude) return
    const timer = setInterval(() => {
      const part = Math.min(1, (Date.now() - began) / GLIDE_MS)
      from.current = between(start, end, part)
      setAt(from.current)
      if (part === 1) clearInterval(timer)
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [latitude, longitude])
  return at
}

const pinColors = () => ({ drop: color.red, pickup: color.success, stop: color.text })

/** A label above a dot. The end of the dot is the place. Tapping it changes the place. */
function Label({ pin: { kind, label, isPoint = false, onPress } }: { pin: Pin }) {
  const tint = pinColors()[kind]
  return (
    <Pressable accessibilityLabel={`${kind}: ${label}`} accessibilityRole={onPress ? 'button' : 'text'} disabled={!onPress} onPress={onPress} style={styles.pin}>
      {isPoint ? (
        <>
          <View style={[styles.point, { backgroundColor: tint }]}>
            <Text maxFontSizeMultiplier={1.1} style={styles.pointText}>
              {label}
            </Text>
          </View>
          <View style={[styles.tail, { borderTopColor: tint }]} />
        </>
      ) : (
        <View style={styles.bubble}>
          <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={styles.bubbleText}>
            {label}
          </Text>
          {onPress && <Icon size={12} source={kind === 'stop' ? icons.close : icons.edit} tint={color.textMuted} />}
        </View>
      )}
      <View style={[styles.dot, { backgroundColor: tint }]} />
    </Pressable>
  )
}

const styles = themed(() => ({
  fill: { inset: 0, position: 'absolute' },
  pin: { alignItems: 'center' },
  point: { borderRadius: 20, boxShadow: '0px 2px 8px #00001A33', paddingHorizontal: 14, paddingVertical: 7 },
  pointText: { color: color.white, fontSize: 12, fontWeight: '600' },
  tail: { borderLeftColor: 'transparent', borderLeftWidth: 6, borderRightColor: 'transparent', borderRightWidth: 6, borderTopWidth: 7, height: 0, width: 0 },
  bubble: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 10,
    boxShadow: '0px 2px 8px #00001A33',
    flexDirection: 'row',
    gap: 6,
    maxWidth: 190,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bubbleText: { color: color.text, flexShrink: 1, fontSize: 11.5, fontWeight: '600' },
  dot: { borderColor: color.white, borderRadius: 7, borderWidth: 3, boxShadow: '0px 1px 4px #00001A55', height: 14, marginTop: 4, width: 14 },
}))
