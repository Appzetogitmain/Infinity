/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Camera as FreeCamera, GeoJSONSource, Layer, Map as FreeMap, Marker as FreeMarker } from '@maplibre/maplibre-react-native'
import type { CameraRef } from '@maplibre/maplibre-react-native'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import type { Animated } from 'react-native'
import MapView, { Marker, PROVIDER_GOOGLE, Polyline } from 'react-native-maps'
import { useNativeMap } from '../../googleMap'
import { Icon, Label } from '../../ui'
import { MapGround } from './mapGround'
import { f, icons } from './parts'
import { cameraFor, planMove, turn } from './tracking'
import type { Camera, Point, Ride, Way } from './tracking'

const riderFromAbove = require('./images/rider-top.png') as number

/** The quiet grey of the free map, and the same for Google's. */
const FREE_STYLE = 'https://tiles.openfreemap.org/styles/positron'
const GOOGLE_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#E9EBED' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7A828C' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F5F6F7' }] },
  { elementType: 'geometry', featureType: 'poi', stylers: [{ color: '#E2E6E8' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { elementType: 'geometry', featureType: 'road', stylers: [{ color: '#FFFFFF' }] },
  { elementType: 'geometry', featureType: 'transit', stylers: [{ color: '#DDE1E4' }] },
  { elementType: 'geometry', featureType: 'water', stylers: [{ color: '#C3CFDA' }] },
]
export const GROUND = '#E9EBED'
const LINE = '#1F2937'

export type Pin = Point & { id: 'restaurant' | 'home'; label: string }
type Props = {
  width: number
  height: number
  /** What the bar and the card cover while the map is stretched. */
  covered: { top: number; bottom: number }
  /** How far the page is scrolled when the map rests. The map then moves down by half of it, so its middle stays in the middle. */
  travel: number
  scrollY: Animated.Value
  isOpen: boolean
  pins: Pin[]
  way: Way | null
  /** The map keeps everything in view until someone moves it by hand. */
  isFollowing: boolean
  onTouched: () => void
}

/** Google's map, or the free one when Google's does not load, with the rider on the road. */
export function TrackMap(props: Props) {
  const { isGoogle, onStarted } = useNativeMap()
  return (
    <View accessibilityLabel="Map with your order" style={styles.fill}>
      {isGoogle ? <GoogleTrackMap {...props} onStarted={onStarted} /> : <FreeTrackMap {...props} />}
    </View>
  )
}

/* ---------- What both maps share ---------- */

/** Room for a pin above its place and for its name below it. */
const ABOVE = 62
const BELOW = 34
const SIDE = 72

/** Moves the camera when the places change, and along with the finger while the map is stretched. */
function useCamera({ width, height, covered, travel, scrollY, isOpen, pins, way, isFollowing }: Props, isReady: boolean, middle: number | undefined, move: (camera: Camera, ms: number) => void) {
  const scrolled = useRef(travel)
  const points: Point[] = [...pins, ...(way ? [way.rider, ...(way.goal ? way.road : [])] : [])]
  const cameraAt = (y: number) => {
    const half = Math.min(travel, Math.max(0, y)) / 2
    return cameraFor(points, { height, width }, { bottom: covered.bottom + half + BELOW, side: SIDE, top: covered.top + half + ABOVE }, middle)
  }
  const [start] = useState(() => cameraAt(travel))

  const show = useEffectEvent((ms: number) => {
    if (isReady && isFollowing) move(cameraAt(scrolled.current), ms)
  })
  const places = points.map(({ latitude, longitude }) => `${latitude.toFixed(5)},${longitude.toFixed(5)}`).join('|')
  useEffect(() => {
    const timer = setTimeout(() => show(600), 60) // Google first has to know its new padding
    return () => clearTimeout(timer)
  }, [covered.bottom, covered.top, height, isFollowing, isOpen, isReady, places, travel, width])
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => {
      const was = Math.min(scrolled.current, travel)
      scrolled.current = value
      if (Math.min(value, travel) !== was) show(0)
    })
    return () => scrollY.removeListener(id)
  }, [scrollY, travel])
  return start
}

/** Between two positions the bike rides this long. The page asks every 10 seconds. */
const RIDE_MS = 9_000
const STEP_MS = 80

/** The rider on their way to the newest position, along the road. */
function useRide(way: Way): Ride {
  const [ride, setRide] = useState(() => planMove(null, way)(1))
  const now = useRef(ride)
  const key = [way.rider.latitude, way.rider.longitude, way.goal?.latitude, way.road.length, way.road[0]?.latitude].join()
  const plan = useEffectEvent(() => planMove(now.current, way))
  useEffect(() => {
    const [move, began] = [plan(), Date.now()]
    const timer = setInterval(() => {
      const part = Math.min(1, (Date.now() - began) / RIDE_MS)
      const next = move(part)
      const heading = turn(now.current.heading, next.heading, 0.3)
      now.current = { ...next, heading }
      setRide(now.current)
      if (part === 1 && Math.abs(turn(heading, next.heading, 1) - heading) < 1) clearInterval(timer)
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [key])
  return ride
}

const looks = { home: { icon: icons.house, shade: LINE }, restaurant: { icon: icons.utensils, shade: f.red } }

/** A round pin with a name below. The place is in the middle of the box, so it is right on both maps. */
function PinLook({ pin: { id, label } }: { pin: Pin }) {
  const { icon, shade } = looks[id]
  return (
    <View accessibilityLabel={label} accessible style={styles.pin}>
      <View style={styles.pinTop}>
        <View style={[styles.pinHead, { backgroundColor: shade }]}>
          <Icon size={19} source={icon} tint={f.white} />
        </View>
        <View style={[styles.pinTail, { borderTopColor: shade }]} />
      </View>
      <View style={[styles.pinDot, { backgroundColor: shade }]} />
      <View style={styles.pinBottom}>
        <View style={styles.pinName}>
          <Label adjustsFontSizeToFit={false} style={styles.pinText}>
            {label}
          </Label>
        </View>
      </View>
    </View>
  )
}

const RiderLook = () => <Image source={riderFromAbove} style={styles.rider} />

/* ---------- Google ---------- */

function GoogleTrackMap(props: Props & { onStarted: () => void }) {
  const { covered, height, isOpen, onStarted, onTouched, pins, travel, way } = props
  const map = useRef<MapView>(null)
  const [isReady, setIsReady] = useState(false)
  const half = isOpen ? 0 : travel / 2
  const padding = { bottom: covered.bottom + half, left: 0, right: 0, top: covered.top + half }
  // Google counts from the middle of what the padding leaves free.
  const middle = (padding.top + height - padding.bottom) / 2
  const start = useCamera(props, isReady, middle, (camera, duration) => map.current?.animateCamera(camera, { duration }))
  return (
    <MapView
      customMapStyle={GOOGLE_STYLE}
      initialCamera={{ altitude: 0, heading: 0, pitch: 0, ...start }}
      mapPadding={padding}
      moveOnMarkerPress={false}
      onMapReady={() => {
        onStarted()
        setIsReady(true)
      }}
      onRegionChangeStart={(_, { isGesture }) => {
        if (isGesture) onTouched()
      }}
      pitchEnabled={false}
      provider={PROVIDER_GOOGLE}
      ref={map}
      rotateEnabled={false}
      showsCompass={false}
      showsMyLocationButton={false}
      style={StyleSheet.absoluteFill}
      toolbarEnabled={false}
    >
      {way && <GoogleRider way={way} />}
      {pins.map((pin) => (
        <GooglePin key={pin.id} pin={pin} />
      ))}
    </MapView>
  )
}

/** Google draws a picture of a marker. It is taken again for a moment, until its own pictures are there. */
function useNewPicture(what: string) {
  const [drawn, setDrawn] = useState<string>()
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(what), 1_500)
    return () => clearTimeout(timer)
  }, [what])
  return drawn !== what
}

function GooglePin({ pin }: { pin: Pin }) {
  const isNew = useNewPicture(pin.label)
  return (
    <Marker anchor={{ x: 0.5, y: 0.5 }} coordinate={{ latitude: pin.latitude, longitude: pin.longitude }} tappable={false} tracksViewChanges={isNew} zIndex={3}>
      <PinLook pin={pin} />
    </Marker>
  )
}

function GoogleRider({ way }: { way: Way }) {
  const { ahead, at, heading } = useRide(way)
  const isNew = useNewPicture('rider')
  const isGuess = way.road.length < 2
  // Its own names for the dashes: a line that is used again keeps its old pattern.
  const name = isGuess ? 'guess' : 'road'
  const line = { coordinates: ahead, lineCap: 'round', lineJoin: 'round', ...(isGuess ? { lineDashPattern: [10, 10] } : {}) } as const
  return (
    <>
      {ahead.length > 1 && (
        <>
          <Polyline key={`${name}-edge`} {...line} strokeColor={f.white} strokeWidth={isGuess ? 6 : 9} zIndex={1} />
          <Polyline key={`${name}-line`} {...line} strokeColor={LINE} strokeWidth={isGuess ? 3 : 5} zIndex={2} />
        </>
      )}
      <Marker anchor={{ x: 0.5, y: 0.5 }} coordinate={at} flat rotation={heading} tappable={false} tracksViewChanges={isNew} zIndex={4}>
        <RiderLook />
      </Marker>
    </>
  )
}

/* ---------- The free map ---------- */

/** The free map counts its zoom for tiles of twice the size. */
const DEEPER = 1
const lngLat = ({ latitude, longitude }: Point): [number, number] => [longitude, latitude]

function FreeTrackMap(props: Props) {
  const { covered, isOpen, onTouched, pins, travel, way } = props
  const camera = useRef<CameraRef>(null)
  const [isReady, setIsReady] = useState(false)
  const start = useCamera(props, isReady, undefined, ({ center, zoom }, duration) =>
    camera.current?.easeTo({ center: lngLat(center), duration, zoom: zoom - DEEPER })
  )
  return (
    <FreeMap
      androidView="texture"
      attributionPosition={{ bottom: covered.bottom + (isOpen ? 0 : travel / 2) + 6, left: 8 }}
      compass={false}
      logo={false}
      mapStyle={FREE_STYLE}
      onDidFinishLoadingStyle={() => setIsReady(true)}
      onRegionWillChange={({ nativeEvent }) => {
        if (nativeEvent.userInteraction) onTouched()
      }}
      style={StyleSheet.absoluteFill}
      touchPitch={false}
      touchRotate={false}
    >
      <FreeCamera initialViewState={{ center: lngLat(start.center), zoom: start.zoom - DEEPER }} ref={camera} />
      <MapGround />
      {pins.map((pin) => (
        <FreeMarker id={pin.id} key={pin.id} lngLat={lngLat(pin)}>
          <PinLook pin={pin} />
        </FreeMarker>
      ))}
      {way && <FreeRider way={way} />}
    </FreeMap>
  )
}

function FreeRider({ way }: { way: Way }) {
  const { ahead, at, heading } = useRide(way)
  const isGuess = way.road.length < 2
  const name = isGuess ? 'guess' : 'road'
  const data = useMemo<GeoJSON.Feature>(
    () => ({ geometry: { coordinates: ahead.map(lngLat), type: 'LineString' }, properties: {}, type: 'Feature' }),
    [ahead]
  )
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  const dash = isGuess ? { 'line-dasharray': [2, 2] } : {}
  return (
    <>
      {ahead.length > 1 && (
        <GeoJSONSource data={data} id={name} key={name}>
          <Layer id={`${name}-edge`} layout={layout} paint={{ 'line-color': f.white, 'line-width': isGuess ? 6 : 9, ...dash }} type="line" />
          <Layer id={`${name}-line`} layout={layout} paint={{ 'line-color': LINE, 'line-width': isGuess ? 3 : 5, ...dash }} type="line" />
        </GeoJSONSource>
      )}
      <FreeMarker id="rider" lngLat={lngLat(at)}>
        <View pointerEvents="none" style={{ transform: [{ rotate: `${heading}deg` }] }}>
          <RiderLook />
        </View>
      </FreeMarker>
    </>
  )
}

const styles = StyleSheet.create({
  fill: { backgroundColor: GROUND, inset: 0, position: 'absolute' },
  rider: { height: 60, width: 40 },
  // Both halves are as high, so the dot is in the middle.
  pin: { alignItems: 'center', height: 104, width: 132 },
  pinTop: { alignItems: 'center', height: 48, justifyContent: 'flex-end' },
  pinHead: { alignItems: 'center', borderRadius: 19, boxShadow: '0px 2px 6px #11182740', height: 38, justifyContent: 'center', width: 38 },
  pinTail: { borderLeftColor: 'transparent', borderLeftWidth: 5, borderRightColor: 'transparent', borderRightWidth: 5, borderTopWidth: 7, height: 0, marginTop: -1, width: 0 },
  pinDot: { borderRadius: 4, height: 8, width: 8 },
  pinBottom: { height: 48, paddingTop: 4 },
  pinName: { backgroundColor: f.white, borderRadius: 8, boxShadow: '0px 1px 4px #1118272E', maxWidth: 128, paddingHorizontal: 8, paddingVertical: 3 },
  pinText: { color: f.sub, fontSize: 12, fontWeight: '600' },
})
