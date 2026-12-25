/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { memo, useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import type { VehicleType } from './modules/mobility/vehicles'

/** What can be drawn: the registered vehicles, and the delivery bike with its parcel box. */
type Drawn = VehicleType | 'parcel'

/** The complete pictures, from design/driver/vehicles.png. parcel.mjs there makes the delivery bike. */
export const vehiclePhoto = {
  cab: require('./images/cab.webp') as number,
  bike: require('./images/bike.webp') as number,
  auto: require('./images/auto.webp') as number,
  parcel: require('./images/parcel.webp') as number,
}

/** The same vehicles in parts. `wheels` is the middle and radius as printed by design/driver/vehicles.py,
 * `lamp` the headlight and `share` the width on the login page. */
const parts: Record<Drawn, { body: number; wheel: number; aspectRatio: number; lamp: [number, number]; share: number; wheels: [number, number, number][] }> = {
  cab: { aspectRatio: 960 / 405, body: require('./images/cab-body.webp') as number, lamp: [0.95, 0.5], share: 0.66, wheel: require('./images/cab-wheel.webp') as number, wheels: [[0.2098, 0.8035, 0.0572], [0.8244, 0.8043, 0.0572]] },
  bike: { aspectRatio: 840 / 573, body: require('./images/bike-body.webp') as number, lamp: [0.8, 0.28], share: 0.52, wheel: require('./images/bike-wheel.webp') as number, wheels: [[0.1968, 0.7704, 0.0999], [0.8477, 0.776, 0.0999]] },
  parcel: { aspectRatio: 840 / 573, body: require('./images/parcel-body.webp') as number, lamp: [0.8, 0.28], share: 0.52, wheel: require('./images/bike-wheel.webp') as number, wheels: [[0.1968, 0.7704, 0.0999], [0.8477, 0.776, 0.0999]] },
  auto: { aspectRatio: 840 / 560, body: require('./images/auto-body.webp') as number, lamp: [0.96, 0.62], share: 0.52, wheel: require('./images/auto-wheel.webp') as number, wheels: [[0.1663, 0.8598, 0.0539], [0.9045, 0.8543, 0.0539]] },
}
const order: VehicleType[] = ['cab', 'auto', 'bike']

/** Runs from 0 to 1 again and again. Stands still when the phone asks for less motion. */
function useLoop(duration: number) {
  const clock = useAnimatedValue(0)
  const still = useStill()
  useEffect(() => {
    if (still) return
    clock.setValue(0)
    const loop = Animated.loop(Animated.timing(clock, { duration, easing: Easing.linear, toValue: 1, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [clock, duration, still])
  return clock
}

function useStill() {
  const [still, setStill] = useState(false)
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => undefined)
  }, [])
  return still
}

/** A vehicle that drives: its wheels turn and its body moves a little on the springs. */
export const DrivingVehicle = memo(function DrivingVehicle({ type, width }: { type: Drawn; width: number }) {
  const { aspectRatio, body, wheel, wheels } = parts[type]
  const spin = useLoop(620)
  const spring = useLoop(900)
  const height = width / aspectRatio
  return (
    <View style={{ height, width }}>
      <View style={[styles.shadow, { height: width * 0.05, top: height - width * 0.03 }]} />
      {wheels.map(([x, y, radius]) => (
        <Animated.Image
          fadeDuration={0}
          key={x}
          source={wheel}
          style={{
            height: radius * width * 2,
            left: (x - radius) * width,
            position: 'absolute',
            top: y * height - radius * width,
            transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
            width: radius * width * 2,
          }}
        />
      ))}
      <Animated.Image
        fadeDuration={0}
        source={body}
        style={{
          height,
          transform: [
            { translateY: spring.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 1], outputRange: [0, -0.8, 0.2, -0.5, 0] }) },
          ],
          width,
        }}
      />
    </View>
  )
})

const DASH = 64
/** Road markings that rush by below a vehicle. */
export function Road({ tint }: { tint: string }) {
  const { width } = useWindowDimensions()
  const clock = useLoop(300)
  const count = Math.ceil(width / DASH) + 2
  return (
    <View style={styles.road}>
      <Animated.View
        style={[styles.dashes, { transform: [{ translateX: clock.interpolate({ inputRange: [0, 1], outputRange: [0, -DASH] }) }] }]}
      >
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={[styles.dash, { backgroundColor: tint }]} />
        ))}
      </Animated.View>
    </View>
  )
}

const CITY = 400 // width of one city picture
/** Houses that pass by. The ones far away move more slowly. */
function City({ source, duration }: { source: number; duration: number }) {
  const { width } = useWindowDimensions()
  const clock = useLoop(duration)
  return (
    <Animated.View
      style={[styles.city, { transform: [{ translateX: clock.interpolate({ inputRange: [0, 1], outputRange: [0, -CITY] }) }] }]}
    >
      {Array.from({ length: Math.ceil(width / CITY) + 1 }, (_, i) => (
        <Image fadeDuration={0} key={i} source={source} style={styles.block} />
      ))}
    </Animated.View>
  )
}

/** The login page: a night city passes by while the cab, auto and bike take turns on the road. */
export const VehicleShow = memo(function VehicleShow() {
  const { width } = useWindowDimensions()
  const still = useStill()
  const [turn, setTurn] = useState(0)
  const place = useAnimatedValue(-1) // -1 is left of the screen, 0 the middle, 1 right of it

  useEffect(() => {
    if (still) {
      place.setValue(0)
      return
    }
    place.setValue(-1)
    const pass = Animated.sequence([
      Animated.timing(place, { duration: 1300, easing: Easing.out(Easing.cubic), toValue: 0, useNativeDriver: true }),
      Animated.delay(3000),
      Animated.timing(place, { duration: 800, easing: Easing.in(Easing.cubic), toValue: 1, useNativeDriver: true }),
    ])
    pass.start(({ finished }) => finished && setTurn((now) => now + 1))
    return () => pass.stop()
  }, [place, still, turn])

  const type = order[turn % order.length] ?? 'cab'
  const { aspectRatio, lamp, share } = parts[type]
  const wide = Math.min(width * share, 320)
  return (
    <View aria-hidden pointerEvents="none" style={styles.show}>
      <City duration={23_000} source={require('./images/city-back.png') as number} />
      <City duration={8_000} source={require('./images/city-front.png') as number} />
      <View style={styles.street}>
        <Road tint="#FFFFFFB3" />
      </View>
      <Animated.View style={[styles.vehicle, { transform: [{ translateX: Animated.multiply(place, width) }] }]}>
        <View>
          <Image
            fadeDuration={0}
            source={require('./images/beam.png')}
            style={[styles.beam, { left: wide * lamp[0], top: (wide / aspectRatio) * lamp[1] - 22 }]}
          />
          <DrivingVehicle key={type} type={type} width={wide} />
        </View>
      </Animated.View>
    </View>
  )
})

const STREET = 66
const styles = StyleSheet.create({
  shadow: {
    backgroundColor: '#00000059',
    borderRadius: 40,
    filter: [{ blur: 5 }],
    left: '4%',
    position: 'absolute',
    right: '4%',
  },
  road: { height: 4, overflow: 'hidden', width: '100%' },
  dashes: { flexDirection: 'row' },
  dash: { borderRadius: 2, height: 4, marginRight: 30, width: DASH - 30 },
  show: { bottom: 0, height: 230, left: 0, overflow: 'hidden', position: 'absolute', right: 0 },
  city: { bottom: STREET, flexDirection: 'row', left: 0, position: 'absolute' },
  block: { height: 130, width: CITY },
  street: {
    backgroundColor: '#211F19',
    borderColor: '#6E5A24',
    borderTopWidth: 1.5,
    bottom: 0,
    height: STREET,
    left: 0,
    paddingTop: 24,
    position: 'absolute',
    right: 0,
  },
  vehicle: { alignItems: 'center', bottom: STREET - 17, left: 0, position: 'absolute', right: 0 },
  beam: { height: 82, position: 'absolute', width: 190 },
})
