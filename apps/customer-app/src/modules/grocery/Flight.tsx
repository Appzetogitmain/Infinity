import { useCallback, useEffect, useState } from 'react'
import { Animated, Easing, Image, StyleSheet, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { photoUrl } from '../../api'
import { FLIGHT, Photo, g, icons, useStill } from './parts'
import { useGrocery } from './store'

type Start = { uri: string; x: number; y: number }
type Flying = Start & { id: number }

const SIZE = 64
/** The points of the curve, close enough together that no corner shows. */
const POINTS = Array.from({ length: 25 }, (_, i) => i / 24)
/** How far above the finger the curve bends. */
const BEND = 130

let launch: ((start: Start) => void) | undefined
/** Lets the photo of a product fly from the finger into the cart at the bottom. */
export const flyToCart = (start: Start) => launch?.(start)

/** The photos on their way, over all pages. */
export function Flights() {
  const { pages, tabSpace } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const still = useStill()
  const [size, setSize] = useState({ height: 0, width: 0 })
  const [flying, setFlying] = useState<Flying[]>([])
  // The page of the cart has no bar to fly to.
  const isOff = still || pages.at(-1)?.name === 'cart'
  useEffect(() => {
    if (isOff) return
    let id = 0
    launch = (start) => setFlying((now) => [...now, { ...start, id: ++id }])
    return () => {
      launch = undefined
    }
  }, [isOff])
  const land = useCallback((id: number) => setFlying((now) => now.filter((one) => one.id !== id)), [])
  // The photos in the green bar are left of its middle.
  const to = { x: size.width / 2 - 70, y: size.height - bottom - tabSpace - 35 }
  return (
    <View onLayout={({ nativeEvent: { layout } }) => setSize(layout)} pointerEvents="none" style={styles.sky}>
      {flying.map((one) => (
        <Flight key={one.id} onLand={land} start={one} to={to} />
      ))}
    </View>
  )
}

/** Thrown up a little and down into the cart in one curve. The phone draws it by itself, so it stays smooth while the app is busy. */
function Flight({ start, to, onLand }: { start: Flying; to: { x: number; y: number }; onLand: (id: number) => void }) {
  const at = useAnimatedValue(0)
  const { id, uri, x, y } = start
  useEffect(() => {
    Animated.timing(at, { duration: FLIGHT, easing: Easing.bezier(0.4, 0.1, 0.7, 0.9), toValue: 1, useNativeDriver: true }).start(() => onLand(id))
  }, [at, id, onLand])
  const between = (inputRange: number[], outputRange: number[]) => at.interpolate({ inputRange, outputRange })
  const down = (t: number) => 2 * (1 - t) * t * -BEND + t * t * (to.y - y)
  return (
    <Animated.View
      renderToHardwareTextureAndroid
      style={[
        styles.photo,
        {
          left: x - SIZE / 2,
          opacity: between([0, 0.08, 0.88, 1], [0, 1, 1, 0]),
          top: y - SIZE / 2,
          transform: [
            { translateX: between([0, 1], [0, to.x - x]) },
            { translateY: between(POINTS, POINTS.map(down)) },
            { scale: between([0, 0.25, 1], [0.6, 1, 0.45]) },
          ],
        },
      ]}
    >
      {uri ? <Image fadeDuration={0} source={{ uri: photoUrl(uri) }} style={styles.fill} /> : <Photo icon={icons.basket} style={styles.fill} uri="" />}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  sky: { inset: 0, position: 'absolute' },
  photo: { backgroundColor: g.white, borderColor: g.line, borderRadius: SIZE / 2, borderWidth: 1, height: SIZE, overflow: 'hidden', position: 'absolute', width: SIZE },
  fill: { height: '100%', width: '100%' },
})
