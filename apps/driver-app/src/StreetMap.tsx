/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, Easing, Image, Linking, Platform, Pressable, StyleSheet, Text, View as Box, useAnimatedValue } from 'react-native'
import type { GestureResponderEvent, ViewStyle } from 'react-native'
import MapView, { Circle, PROVIDER_GOOGLE, Polyline, Marker as Spot } from 'react-native-maps'
import { useNativeMap } from './googleMap'
import { boundsOf, clampZoom, fitTo, moved, onScreen, piecesOf, tilesOf } from './map'
import type { Point, View } from './map'
import { icons } from './modules/mobility/icons'
import { tileUrl } from './tiles'
import { Icon, color } from './ui'
import { tileFailed, tileLoaded, useGoogleMap, useMapData } from './useTiles'

const locate = require('./images/locate.png') as number
/** The driver on the map, seen from behind. Drawn by design/driver/home.mjs. */
const fromBehind = {
  auto: require('./images/auto-back.webp') as number,
  bike: require('./images/bike-back.webp') as number,
  cab: require('./images/cab-back.webp') as number,
  parcel: require('./images/rider.webp') as number,
}

// Google's own map comes first (src/googleMap.ts). When it does not work, the map is drawn from pictures:
// Google's when our server hands out a key (src/useTiles.ts), and otherwise the free ones of OpenStreetMap,
// so the map is never blank. See docs/decisions/0005.
// The map service asks every app to say its name. A browser does that by itself.
const headers = Platform.OS === 'web' ? undefined : { 'User-Agent': 'InfinityDriverApp/0.1' }

export type Marker = Point & {
  id: string
  kind: 'pickup' | 'stop' | 'drop' | 'me'
  /** What the driver drives. Only for "me". */
  vehicle?: keyof typeof fromBehind
  isActive?: boolean
}
type Touch = { x: number; y: number; spread: number; count: number }

/** The middle of the fingers, and how far they are apart. */
function touchOf({ nativeEvent: { touches } }: GestureResponderEvent): Touch | undefined {
  const [a, b] = touches
  if (!a) return undefined
  if (!b) return { count: 1, spread: 1, x: a.pageX, y: a.pageY }
  return {
    count: 2,
    spread: Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)),
    x: (a.pageX + b.pageX) / 2,
    y: (a.pageY + b.pageY) / 2,
  }
}

type Props = {
  fit: Point[]
  markers?: Marker[]
  /** Points of the way to drive. */
  road?: Point[]
  /** For a map inside a page that scrolls. */
  isFixed?: boolean
  /** Height at the top that other things cover. The map keeps `fit` below it. */
  covered?: number
  /** Keeps a "Centre the map" button this far below the top. Without it, one shows once the map was moved. */
  centreAt?: number
  style?: ViewStyle
  children?: ReactNode
}

/** Google's map, or the free one when Google's does not load. It shows all of `fit` until someone moves it. */
export function StreetMap(props: Props) {
  const { isGoogle, onStarted } = useNativeMap()
  return (
    <Box style={[styles.map, props.style]}>
      {isGoogle ? <GoogleStreetMap {...props} onStarted={onStarted} /> : <FreeStreetMap {...props} />}
      {props.children}
    </Box>
  )
}

function GoogleStreetMap({ fit, markers = [], road = [], isFixed = false, covered = 0, centreAt, onStarted }: Props & { onStarted: () => void }) {
  const map = useRef<MapView>(null)
  const [size, setSize] = useState({ height: 0, width: 0 })
  const [isReady, setIsReady] = useState(false)
  const [isMoved, setIsMoved] = useState(false)
  // Google keeps the middle of the camera between the parts that are covered.
  const { center, zoom } = fitTo(fit, { height: Math.max(80, size.height - covered - LOGO), width: size.width })
  const { latitude, longitude } = center
  const canFollow = isReady && size.width > 0 && !isMoved

  useEffect(() => {
    if (!canFollow) return
    // The map first has to know its new padding. Pitch 0 lays it flat again after someone tilted it.
    const camera = { center: { latitude, longitude }, pitch: 0, zoom }
    const timer = setTimeout(() => map.current?.animateCamera(camera, { duration: 500 }), 60)
    return () => clearTimeout(timer)
  }, [canFollow, latitude, longitude, zoom, covered])

  return (
    <Box
      accessibilityLabel="Map"
      onLayout={({ nativeEvent: { layout } }) => setSize({ height: layout.height, width: layout.width })}
      style={styles.fill}
    >
      <MapView
        initialCamera={{ altitude: 0, center, heading: 0, pitch: 0, zoom: 13 }}
        mapPadding={{ bottom: LOGO, left: 0, right: 0, top: covered }}
        moveOnMarkerPress={false}
        onMapReady={() => {
          onStarted()
          setIsReady(true)
        }}
        onRegionChangeStart={(_, { isGesture }) => {
          if (isGesture) setIsMoved(true)
        }}
        // Two fingers up tilt the map, to see it in 3D. Inside a page they scroll the page.
        pitchEnabled={!isFixed}
        provider={PROVIDER_GOOGLE}
        ref={map}
        rotateEnabled={false}
        scrollEnabled={!isFixed}
        showsCompass={false}
        showsMyLocationButton={false}
        style={StyleSheet.absoluteFill}
        toolbarEnabled={false}
        zoomEnabled={!isFixed}
      >
        {road.length > 1 && <Polyline coordinates={road} lineCap="round" lineJoin="round" strokeColor={color.night} strokeWidth={ROAD} zIndex={1} />}
        {markers.map((marker) => (
          <GooglePin key={marker.id} marker={marker} />
        ))}
      </MapView>
      {(isMoved || centreAt !== undefined) && <Centre at={centreAt} onPress={() => setIsMoved(false)} />}
    </Box>
  )
}

function GooglePin({ marker: { latitude, longitude, kind, vehicle = 'cab', isActive } }: { marker: Marker }) {
  // Google draws a picture of the pin. It needs a moment until the photo is there.
  const what = `${kind} ${vehicle}`
  const [drawn, setDrawn] = useState<string>()
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(what), 1_500)
    return () => clearTimeout(timer)
  }, [what])
  const at = { latitude, longitude }
  return (
    <>
      {isActive && <Waves at={at} />}
      <Spot anchor={{ x: 0.5, y: 0.5 }} coordinate={at} tappable={false} tracksViewChanges={drawn !== what} zIndex={kind === 'me' ? 3 : 2}>
        {kind === 'me' ? (
          <Box style={styles.me}>
            <Me vehicle={vehicle} />
          </Box>
        ) : (
          <Box style={[styles.pin, styles[kind]]} />
        )}
      </Spot>
    </>
  )
}

const WAVE_MS = 2_600
const WAVE_STEP_MS = 80

/** The same waves as Radar, on the ground: a picture of a pin cannot move. */
function Waves({ at }: { at: Point }) {
  const [clock, setClock] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setClock((now) => (now + WAVE_STEP_MS / WAVE_MS) % 1), WAVE_STEP_MS)
    return () => clearInterval(timer)
  }, [])
  return [0, 0.5].map((delay) => {
    const part = (clock + delay) % 1
    const strength = Math.round(0.45 * Math.min(1, part / 0.15) * (1 - part) * 255)
    return <Circle center={at} fillColor={`${BLUE}${strength.toString(16).padStart(2, '0')}`} key={delay} radius={50 + 210 * part} strokeWidth={0} />
  })
}

const Centre = ({ at, onPress }: { at: number | undefined; onPress: () => void }) => (
  <Pressable
    accessibilityLabel="Centre the map"
    accessibilityRole="button"
    onPress={onPress}
    style={at === undefined ? styles.centre : [styles.locate, { top: at }]}
  >
    <Icon size={at === undefined ? 21 : 25} source={at === undefined ? icons.navigate : locate} tint={color.text} />
  </Pressable>
)

/** Drawn from pictures, without a native package. */
function FreeStreetMap({ fit, markers = [], road = [], isFixed = false, covered = 0, centreAt }: Props) {
  const [size, setSize] = useState({ height: 0, width: 0 })
  const [own, setOwn] = useState<View>()
  const start = useRef<{ touch: Touch; view: View }>(undefined)
  const free = fitTo(fit, { height: Math.max(80, size.height - covered), width: size.width })
  const view = own ?? moved(free, 0, covered / 2, free.zoom)
  const google = useGoogleMap()
  const mapData = useMapData(google, size.width > 0 ? boundsOf(view, size) : undefined)

  const begin = (event: GestureResponderEvent) => {
    const touch = touchOf(event)
    start.current = touch && { touch, view }
  }
  const move = (event: GestureResponderEvent) => {
    const touch = touchOf(event)
    const from = start.current
    if (!touch) return
    // A second finger came or went, so measure from here.
    if (!from || from.touch.count !== touch.count) return begin(event)
    const zoom = clampZoom(from.view.zoom + Math.log2(touch.spread / from.touch.spread))
    setOwn(moved(from.view, touch.x - from.touch.x, touch.y - from.touch.y, zoom))
  }

  return (
    <Box
      onLayout={({ nativeEvent: { layout } }) => setSize({ height: layout.height, width: layout.width })}
      style={styles.fill}
    >
      <Box
        accessibilityLabel="Map"
        accessible
        onMoveShouldSetResponder={() => !isFixed}
        onResponderGrant={begin}
        onResponderMove={move}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => !isFixed}
        style={styles.fill}
      >
        {/* Google's pictures are shown as they are. */}
        <Box style={[styles.tiles, !google && styles.quiet]}>
          {size.width > 0 &&
            tilesOf(view, size).map((tile) => (
              <Image
                fadeDuration={0}
                key={google ? `g ${tile.key}` : tile.key}
                onError={google ? tileFailed : undefined}
                onLoad={google ? tileLoaded : undefined}
                source={{ headers: google ? undefined : headers, uri: tileUrl(google, tile.key) }}
                // Half a pixel more, so no lines show between the pictures.
                style={[styles.tile, { height: tile.size + 0.5, left: tile.left, top: tile.top, width: tile.size + 0.5 }]}
              />
            ))}
        </Box>
        {size.width > 0 &&
          piecesOf(road, view, size).map(({ angle, left, length, top }, i) => (
            <Box
              key={i}
              style={[
                styles.road,
                { left: left - (length + ROAD) / 2, top: top - ROAD / 2, transform: [{ rotate: `${angle}rad` }], width: length + ROAD },
              ]}
            />
          ))}
        {size.width > 0 && markers.map((marker) => <Pin key={marker.id} marker={marker} {...onScreen(marker, view, size)} />)}
      </Box>
      {(own || centreAt !== undefined) && <Centre at={centreAt} onPress={() => setOwn(undefined)} />}
      {google ? (
        <Text style={styles.credit}>Google Maps · {mapData}</Text>
      ) : (
        <Text onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')} style={styles.credit}>
          © OpenStreetMap
        </Text>
      )}
    </Box>
  )
}

function Pin({ marker, left, top }: { marker: Marker; left: number; top: number }) {
  if (marker.kind !== 'me') {
    return <Box style={[styles.pin, styles[marker.kind], styles.placed, { left: left - 11, top: top - 11 }]} />
  }
  return (
    <Box style={[styles.me, styles.placed, { left: left - HALO / 2, top: top - HALO / 2 }]}>
      {marker.isActive && <Radar />}
      <Me vehicle={marker.vehicle ?? 'cab'} />
    </Box>
  )
}

/** The driver's vehicle in a blue circle. */
const Me = ({ vehicle }: { vehicle: keyof typeof fromBehind }) => (
  <>
    <Box style={styles.halo} />
    <Image resizeMode="contain" source={fromBehind[vehicle]} style={styles.art} />
    <Box style={styles.here} />
  </>
)

/** Waves around the driver while the app looks for rides. */
function Radar() {
  const clock = useAnimatedValue(0)
  useEffect(() => {
    const waves = Animated.loop(
      Animated.timing(clock, { duration: 2600, easing: Easing.linear, toValue: 1, useNativeDriver: true })
    )
    waves.start()
    return () => waves.stop()
  }, [clock])
  return [0, 0.5].map((delay) => {
    const wave = Animated.modulo(Animated.add(clock, delay), 1)
    return (
      <Animated.View
        key={delay}
        style={[
          styles.wave,
          {
            opacity: wave.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.45, 0] }),
            transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.7] }) }],
          },
        ]}
      />
    )
  })
}

/** The blue circle around the driver, and the blue of "you are here" on maps. */
const HALO = 92
const BLUE = '#1A73E8'
const ROAD = 5
/** The panel covers this much at the bottom. Google's name has to stay visible above it. */
const LOGO = 26

const styles = StyleSheet.create({
  map: { backgroundColor: '#ECEAE4', overflow: 'hidden' },
  fill: { flex: 1, overflow: 'hidden' },
  tiles: { inset: 0, position: 'absolute' },
  // Quieter than the original colours, so the pins and the driver stand out.
  quiet: { filter: [{ saturate: 0.55 }, { brightness: 1.03 }] },
  tile: { position: 'absolute' },
  road: { backgroundColor: color.night, borderRadius: ROAD / 2, height: ROAD, position: 'absolute' },
  pin: {
    borderColor: color.white,
    borderRadius: 11,
    borderWidth: 5,
    boxShadow: '0px 2px 7px #14130F80',
    height: 22,
    width: 22,
  },
  placed: { position: 'absolute' },
  pickup: { backgroundColor: color.success },
  stop: { backgroundColor: color.amber },
  drop: { backgroundColor: color.error, borderRadius: 5 },
  me: { alignItems: 'center', height: HALO, justifyContent: 'center', width: HALO },
  halo: { backgroundColor: `${BLUE}26`, borderRadius: HALO / 2, inset: 0, position: 'absolute' },
  wave: { backgroundColor: BLUE, borderRadius: HALO / 2, height: HALO, position: 'absolute', width: HALO },
  art: { height: 60, marginTop: 8, width: 60 },
  here: { backgroundColor: BLUE, borderRadius: 5, height: 10, position: 'absolute', top: 8, width: 10 },
  locate: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 14,
    boxShadow: '0px 3px 10px #14130F30',
    height: 48,
    justifyContent: 'center',
    position: 'absolute',
    right: 12,
    width: 48,
  },
  centre: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 23,
    bottom: 44,
    boxShadow: '0px 3px 10px #14130F40',
    height: 46,
    justifyContent: 'center',
    position: 'absolute',
    right: 14,
    width: 46,
  },
  credit: { backgroundColor: '#FFFFFFCC', bottom: 26, color: color.textMuted, fontSize: 10, left: 0, paddingHorizontal: 5, position: 'absolute' },
})
