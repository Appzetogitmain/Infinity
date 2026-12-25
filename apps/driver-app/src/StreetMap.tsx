/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, Easing, Image, Linking, Platform, Pressable, StyleSheet, Text, View as Box, useAnimatedValue } from 'react-native'
import type { GestureResponderEvent, ViewStyle } from 'react-native'
import { boundsOf, clampZoom, fitTo, moved, onScreen, piecesOf, tilesOf } from './map'
import type { Point, View } from './map'
import { icons } from './modules/mobility/icons'
import { tileUrl } from './tiles'
import { Icon, color } from './ui'
import { tileFailed, tileLoaded, useGoogleMap, useMapData } from './useTiles'

const locate = require('./images/locate.png') as number
const rider = require('./images/rider.webp') as number

// The pictures are Google's when our server hands out a key (src/useTiles.ts), and otherwise the free
// ones of OpenStreetMap, so the map is never blank. The Customer app has its own copy of this map.
// The map service asks every app to say its name. A browser does that by itself.
const headers = Platform.OS === 'web' ? undefined : { 'User-Agent': 'InfinityDriverApp/0.1' }

export type Marker = Point & {
  id: string
  kind: 'pickup' | 'stop' | 'drop' | 'me'
  photo?: number
  isActive?: boolean
  /** The driver drawn as the delivery rider, instead of the photo in a disc. */
  isRider?: boolean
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

/** A street map without a native package. It shows all of `fit` until someone moves it. */
export function StreetMap({
  fit,
  markers = [],
  road = [],
  isFixed = false,
  covered = 0,
  centreAt,
  style,
  children,
}: {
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
}) {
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
      style={[styles.map, style]}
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
      {(own || centreAt !== undefined) && (
        <Pressable
          accessibilityLabel="Centre the map"
          accessibilityRole="button"
          onPress={() => setOwn(undefined)}
          style={centreAt === undefined ? styles.centre : [styles.locate, { top: centreAt }]}
        >
          <Icon size={centreAt === undefined ? 21 : 25} source={centreAt === undefined ? icons.navigate : locate} tint={color.text} />
        </Pressable>
      )}
      {google ? (
        <Text style={styles.credit}>Google Maps · {mapData}</Text>
      ) : (
        <Text onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')} style={styles.credit}>
          © OpenStreetMap
        </Text>
      )}
      {children}
    </Box>
  )
}

function Pin({ marker, left, top }: { marker: Marker; left: number; top: number }) {
  if (marker.kind !== 'me') {
    return <Box style={[styles.pin, styles[marker.kind], { left: left - 11, top: top - 11 }]} />
  }
  if (marker.isRider) {
    return (
      <Box style={[styles.rider, { left: left - HALO / 2, top: top - HALO / 2 }]}>
        {marker.isActive && <Radar reach={1.7} style={styles.riderWave} />}
        <Box style={styles.halo} />
        <Image resizeMode="contain" source={rider} style={styles.riderArt} />
        <Box style={styles.here} />
      </Box>
    )
  }
  return (
    <Box style={[styles.me, { left: left - ME / 2, top: top - ME / 2 }]}>
      {marker.isActive && <Radar reach={4.2} style={styles.wave} />}
      <Box style={styles.meDisc}>
        {marker.photo !== undefined && <Image resizeMode="contain" source={marker.photo} style={styles.mePhoto} />}
      </Box>
    </Box>
  )
}

/** Waves around the driver while the app looks for rides. */
function Radar({ reach, style }: { reach: number; style: ViewStyle }) {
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
          style,
          {
            opacity: wave.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.45, 0] }),
            transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.9, reach] }) }],
          },
        ]}
      />
    )
  })
}

const ME = 58
/** The blue circle around the delivery rider, and the blue of "you are here" on maps. */
const HALO = 92
const BLUE = '#1A73E8'
const ROAD = 5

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
    position: 'absolute',
    width: 22,
  },
  pickup: { backgroundColor: color.success },
  stop: { backgroundColor: color.amber },
  drop: { backgroundColor: color.error, borderRadius: 5 },
  me: { alignItems: 'center', height: ME, justifyContent: 'center', position: 'absolute', width: ME },
  wave: { backgroundColor: color.yellow, borderRadius: ME / 2, height: ME, position: 'absolute', width: ME },
  meDisc: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.yellow,
    borderRadius: ME / 2,
    borderWidth: 3,
    boxShadow: '0px 4px 12px #14130F66',
    height: ME,
    justifyContent: 'center',
    width: ME,
  },
  mePhoto: { height: 40, width: 44 },
  rider: { alignItems: 'center', height: HALO, justifyContent: 'center', position: 'absolute', width: HALO },
  halo: { backgroundColor: `${BLUE}26`, borderRadius: HALO / 2, inset: 0, position: 'absolute' },
  riderWave: { backgroundColor: BLUE, borderRadius: HALO / 2, height: HALO, position: 'absolute', width: HALO },
  riderArt: { height: 60, marginTop: 8, width: 42 },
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
