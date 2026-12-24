import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Image, Linking, Platform, StyleSheet, Text, View as Box } from 'react-native'
import type { GestureResponderEvent, ViewStyle } from 'react-native'
import { Icon, color } from '../../ui'
import { clampZoom, fitTo, moved, onScreen, tilesOf } from './map'
import type { Point, View } from './map'
import { IconButton, icons } from './parts'

// Free pictures of the map for building and testing. A busy app needs a paid provider: change only this line.
const tileUrl = (key: string) => `https://tile.openstreetmap.org/${key}.png`
// The map service asks every app to say its name. A browser does that by itself.
const headers = Platform.OS === 'web' ? undefined : { 'User-Agent': 'InfinityCustomerApp/0.1' }

export type Marker = Point & { id: string; kind: 'pickup' | 'stop' | 'drop' | 'vehicle'; icon?: number }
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

/**
 * A street map without a native package. It shows all of `fit` until someone moves it.
 * With `onCenter` it is for choosing a place: the pin stays in the middle.
 */
export function StreetMap({
  fit,
  markers = [],
  onCenter,
  style,
  children,
}: {
  fit: Point[]
  markers?: Marker[]
  onCenter?: (center: Point) => void
  style?: ViewStyle
  children?: ReactNode
}) {
  const [size, setSize] = useState({ height: 0, width: 0 })
  const [own, setOwn] = useState<View>()
  const start = useRef<{ touch: Touch; view: View }>(undefined)
  const view = own ?? fitTo(fit, size)

  const show = (next: View, isDone = false) => {
    setOwn(next)
    if (isDone) onCenter?.(next.center)
  }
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
    const zoom = from.view.zoom + Math.log2(touch.spread / from.touch.spread)
    show(moved(from.view, touch.x - from.touch.x, touch.y - from.touch.y, zoom))
  }
  const zoomBy = (by: number) => show({ ...view, zoom: clampZoom(view.zoom + by) })

  return (
    <Box
      onLayout={({ nativeEvent: { layout } }) => setSize({ height: layout.height, width: layout.width })}
      style={[styles.map, style]}
    >
      <Box
        accessibilityLabel="Map"
        accessible
        onMoveShouldSetResponder={() => true}
        onResponderGrant={begin}
        onResponderMove={move}
        onResponderRelease={() => own && show(own, true)}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => true}
        style={styles.fill}
      >
        {size.width > 0 &&
          tilesOf(view, size).map((tile) => (
            <Image
              fadeDuration={0}
              key={tile.key}
              source={{ headers, uri: tileUrl(tile.key) }}
              // Half a pixel more, so no lines show between the pictures.
              style={[styles.tile, { height: tile.size + 0.5, left: tile.left, top: tile.top, width: tile.size + 0.5 }]}
            />
          ))}
        {size.width > 0 && markers.map((marker) => <Pin key={marker.id} marker={marker} {...onScreen(marker, view, size)} />)}
      </Box>
      {onCenter && (
        <Box pointerEvents="none" style={styles.middle}>
          <Box style={[styles.pin, styles.pickup]} />
          <Box style={styles.needle} />
        </Box>
      )}
      <Box pointerEvents="box-none" style={styles.tools}>
        <IconButton icon={icons.plus} label="Zoom in" onPress={() => zoomBy(1)} style={styles.tool} />
        <IconButton icon={icons.minus} label="Zoom out" onPress={() => zoomBy(-1)} style={styles.tool} />
        {own && !onCenter && (
          <IconButton icon={icons.locate} label="Show the whole trip" onPress={() => setOwn(undefined)} style={styles.tool} />
        )}
      </Box>
      <Text onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')} style={styles.credit}>
        © OpenStreetMap
      </Text>
      {children}
    </Box>
  )
}

function Pin({ marker, left, top }: { marker: Marker; left: number; top: number }) {
  if (marker.kind === 'vehicle') {
    return (
      <Box style={[styles.vehicle, { left: left - 17, top: top - 17 }]}>
        <Icon size={20} source={marker.icon ?? icons.car} tint={color.white} />
      </Box>
    )
  }
  return <Box style={[styles.pin, styles.placed, styles[marker.kind], { left: left - 10, top: top - 10 }]} />
}

const styles = StyleSheet.create({
  map: { backgroundColor: '#E8E6F1', overflow: 'hidden' },
  fill: { flex: 1, overflow: 'hidden' },
  tile: { position: 'absolute' },
  pin: { borderColor: color.white, borderRadius: 10, borderWidth: 5, boxShadow: '0px 2px 6px #00001A66', height: 20, width: 20 },
  placed: { position: 'absolute' },
  pickup: { backgroundColor: color.success },
  stop: { backgroundColor: '#D08700' },
  drop: { backgroundColor: color.error },
  vehicle: {
    alignItems: 'center',
    backgroundColor: color.navy,
    borderColor: color.white,
    borderRadius: 17,
    borderWidth: 2,
    height: 34,
    justifyContent: 'center',
    position: 'absolute',
    width: 34,
  },
  // The end of the needle is the chosen place.
  middle: { alignItems: 'center', bottom: '50%', left: 0, position: 'absolute', right: 0 },
  needle: { backgroundColor: color.navy, height: 14, width: 2.5 },
  tools: { gap: 8, position: 'absolute', right: 12, top: 12 },
  tool: { backgroundColor: color.white, boxShadow: '0px 2px 6px #00001A33' },
  credit: { backgroundColor: '#FFFFFFCC', bottom: 0, color: color.textMuted, fontSize: 10, left: 0, paddingHorizontal: 4, position: 'absolute' },
})
