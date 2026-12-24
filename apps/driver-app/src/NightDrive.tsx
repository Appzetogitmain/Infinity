/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { memo, useEffect, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { VehicleType } from './modules/mobility/vehicles'

export const vehicleArt = {
  cab: require('./images/cab.png') as number,
  bike: require('./images/bike.png') as number,
  auto: require('./images/auto.png') as number,
}

/** Size on the road, and where the headlight sits, measured from the top. */
const shapes = {
  cab: { height: 98, lamp: 60, width: 128 },
  bike: { height: 78, lamp: 28, width: 116 },
  auto: { height: 108, lamp: 68, width: 122 },
}
const order: VehicleType[] = ['cab', 'bike', 'auto']

const CITY = 400 // width of one city picture
const DASH = 64 // one lane mark with its gap
const SPEED = 190 // points per second
const STRETCH = 60 // seconds driven per animation

/** Position of something that repeats every `size` points and moves at a share of the car's speed. */
const repeat = (road: Animated.Value, share: number, size: number) =>
  Animated.multiply(Animated.modulo(Animated.multiply(road, share), size), -1)

/**
 * A night city that passes by while `moving`. It speeds up and brakes smoothly.
 * With no `vehicle`, the cab, bike and auto take turns. Everything moves in the native driver.
 */
export const NightDrive = memo(function NightDrive({
  vehicle,
  moving,
}: {
  vehicle?: VehicleType
  moving: boolean
}) {
  const { width } = useWindowDimensions()
  const [turn, setTurn] = useState(0)
  const [still, setStill] = useState(false) // the phone asks for less motion
  const road = useAnimatedValue(0) // distance driven
  const place = useAnimatedValue(-width) // of the vehicle on the screen
  const lamp = useAnimatedValue(moving ? 1 : 0)

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => undefined)
  }, [])

  useEffect(() => {
    Animated.timing(lamp, { duration: 420, toValue: moving ? 1 : 0, useNativeDriver: true }).start()
    if (!moving || still) return
    let driving = true
    const drive = (seconds: number, easing: (value: number) => number, distance: number) =>
      road.stopAnimation((from) => {
        if (!driving) return
        Animated.timing(road, {
          duration: seconds * 1000,
          easing,
          toValue: from + distance,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) drive(STRETCH, Easing.linear, STRETCH * SPEED)
        })
      })
    drive(1.2, Easing.in(Easing.quad), 0.6 * SPEED)
    return () => {
      driving = false
      road.stopAnimation((from) =>
        Animated.timing(road, {
          duration: 1000,
          easing: Easing.out(Easing.quad),
          toValue: from + SPEED / 2,
          useNativeDriver: true,
        }).start()
      )
    }
  }, [lamp, moving, road, still])

  // Each vehicle drives in from the left. When they take turns, it later leaves to the right.
  useEffect(() => {
    place.setValue(-width)
    const enter = Animated.timing(place, {
      duration: still ? 0 : 1100,
      easing: Easing.out(Easing.cubic),
      toValue: 0,
      useNativeDriver: true,
    })
    if (vehicle || still) {
      enter.start()
      return () => enter.stop()
    }
    const pass = Animated.sequence([
      enter,
      Animated.delay(2300),
      Animated.timing(place, {
        duration: 800,
        easing: Easing.in(Easing.cubic),
        toValue: width,
        useNativeDriver: true,
      }),
    ])
    pass.start(({ finished }) => finished && setTurn((now) => now + 1))
    return () => pass.stop()
  }, [place, still, turn, vehicle, width])

  const type = vehicle ?? order[turn % order.length] ?? 'cab'
  const shape = shapes[type]
  const bounce = Animated.modulo(road, 80).interpolate({
    inputRange: [0, 20, 40, 60, 80],
    outputRange: [0, -1.6, 0, -0.9, 0],
  })
  const copies = Array.from({ length: Math.ceil(width / CITY) + 1 }, (_, i) => i)

  return (
    <View aria-hidden pointerEvents="none" style={styles.scene}>
      <Animated.View style={[styles.city, { transform: [{ translateX: repeat(road, 0.09, CITY) }] }]}>
        {copies.map((i) => (
          <Animated.Image key={i} source={require('./images/city-back.png')} style={styles.block} />
        ))}
      </Animated.View>
      <Animated.View style={[styles.city, { transform: [{ translateX: repeat(road, 0.26, CITY) }] }]}>
        {copies.map((i) => (
          <Animated.Image key={i} source={require('./images/city-front.png')} style={styles.block} />
        ))}
      </Animated.View>
      <View style={styles.road}>
        <Animated.View style={[styles.lane, { transform: [{ translateX: repeat(road, 1, DASH) }] }]}>
          {Array.from({ length: Math.ceil(width / DASH) + 1 }, (_, i) => (
            <View key={i} style={styles.dash} />
          ))}
        </Animated.View>
      </View>
      <Animated.View
        style={[styles.vehicle, shape, { transform: [{ translateX: place }, { translateY: bounce }] }]}
      >
        <Animated.Image
          source={require('./images/beam.png')}
          style={[styles.beam, { left: shape.width - 10, opacity: lamp, top: shape.lamp - 22 }]}
        />
        <Animated.Image resizeMode="contain" source={vehicleArt[type]} style={styles.art} />
      </Animated.View>
    </View>
  )
})

const ROAD = 66

const styles = StyleSheet.create({
  scene: { alignItems: 'center', bottom: 0, height: 230, left: 0, position: 'absolute', right: 0 },
  city: { bottom: ROAD, flexDirection: 'row', left: 0, position: 'absolute' },
  block: { height: 130, width: CITY },
  road: {
    backgroundColor: '#211F19',
    borderColor: '#6E5A24',
    borderTopWidth: 1.5,
    bottom: 0,
    height: ROAD,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
  },
  lane: { flexDirection: 'row', marginTop: 24 },
  dash: {
    backgroundColor: '#FFFFFFB3',
    borderRadius: 2,
    height: 3.5,
    marginRight: 30,
    width: DASH - 30,
  },
  vehicle: { bottom: ROAD - 17, position: 'absolute' },
  art: { height: '100%', width: '100%' },
  beam: { height: 82, position: 'absolute', width: 190 },
})
