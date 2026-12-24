/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { memo, useEffect } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
  useAnimatedValue,
} from 'react-native'
import { Label, color } from './ui'

/** The icons of the home page cards, in the order of `services` in ServiceCard. */
export const planets = [
  require('./images/orbit-mobility.png'),
  require('./images/orbit-food.png'),
  require('./images/orbit-grocery.png'),
  require('./images/orbit-home-services.png'),
  require('./images/orbit-repairs.png'),
  require('./images/orbit-healthcare.png'),
  require('./images/orbit-fitness.png'),
  require('./images/orbit-pet-care.png'),
  require('./images/orbit-warehousing.png'),
  require('./images/orbit-b2b.png'),
  require('./images/orbit-beauty.png'),
  require('./images/orbit-laundry.png'),
]

/** Position from the logo, size and twinkles per turn. */
const sparkles = [
  { left: -158, top: -104, size: 13, twinkles: 9 },
  { left: 138, top: -118, size: 17, twinkles: 7 },
  { left: -96, top: -34, size: 9, twinkles: 11 },
  { left: 92, top: 26, size: 10, twinkles: 8 },
  { left: -150, top: 104, size: 11, twinkles: 10 },
  { left: 156, top: 82, size: 12, twinkles: 6 },
]

const RADIUS_X = 152
const RADIUS_Y = 102
const TILT = -14
const STEPS = Array.from({ length: 121 }, (_, i) => i / 120)

export const sin = (turns: number) => Math.sin(2 * Math.PI * turns)
const cos = (turns: number) => Math.cos(2 * Math.PI * turns)

/** Point on the tilted orbit after some turns. */
function orbit(turns: number, radius = 1) {
  const x = RADIUS_X * radius * cos(turns)
  const y = RADIUS_Y * radius * sin(turns)
  return {
    x: x * cos(TILT / 360) - y * sin(TILT / 360),
    y: x * sin(TILT / 360) + y * cos(TILT / 360),
  }
}

/** Turns a clock (0 to 1) into a smooth movement. On an endless clock, whole turns end where they
 * started. */
export function follow(clock: Animated.Value, path: (time: number) => number) {
  return clock.interpolate({ inputRange: STEPS, outputRange: STEPS.map(path) })
}

/**
 * The logo with the services circling it. Everything moves on one clock in the native driver.
 * `open` brings the scene in, `leave` throws the services off the screen. The headline makes room
 * when the keyboard opens (`lift`).
 * Memoised, so typing in the form does not rebuild the scene.
 */
export const LoginHero = memo(function LoginHero({
  open,
  leave,
  lift,
}: {
  open: Animated.Value
  leave: Animated.Value
  lift: Animated.Value
}) {
  const clock = useAnimatedValue(0)

  useEffect(() => {
    const turn = Animated.loop(
      Animated.timing(clock, {
        duration: 32000,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      })
    )
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => !reduce && turn.start())
    return () => turn.stop()
  }, [clock])

  const spread = Animated.add(open, Animated.multiply(leave, 2.4))
  const place = (path: (time: number) => { x: number; y: number }) => [
    { translateX: Animated.multiply(spread, follow(clock, (time) => path(time).x)) },
    { translateY: Animated.multiply(spread, follow(clock, (time) => path(time).y)) },
  ]
  const float = follow(clock, (time) => 5 * sin(8 * time))

  return (
    <View style={styles.scene}>
      <View style={styles.space}>
        <View style={styles.center}>
          <Animated.Image
            source={require('./images/glow.png')}
            style={[
              styles.halo,
              {
                opacity: open,
                transform: [{ scale: follow(clock, (time) => 1.05 + 0.12 * sin(8 * time)) }],
              },
            ]}
            tintColor="#8FF0DA"
          />
          {[1, 0.66].map((radius) => (
            <Animated.View
              key={radius}
              style={[styles.ring, { opacity: open, transform: [{ scale: radius }, ...ellipse] }]}
            />
          ))}
          {sparkles.map(({ left, top, size, twinkles }, i) => (
            <Animated.Image
              key={twinkles}
              source={require('./images/sparkle.png')}
              style={{
                height: size,
                left: left - size / 2,
                opacity: Animated.multiply(
                  open,
                  follow(clock, (time) => 0.55 + 0.45 * sin(twinkles * time + i / 6))
                ),
                position: 'absolute',
                top: top - size / 2,
                transform: [{ scale: follow(clock, (time) => 1 + 0.35 * sin(twinkles * time + i / 6)) }],
                width: size,
              }}
            />
          ))}
          {[0, 0.5].map((start) => (
            <Animated.View
              key={start}
              style={[
                styles.comet,
                { opacity: open, transform: place((time) => orbit(start - 3 * time, 0.66)) },
              ]}
            />
          ))}
          <Animated.View
            style={[
              styles.logo,
              {
                opacity: open,
                transform: [
                  { translateY: float },
                  { scale: open },
                  { rotate: open.interpolate({ inputRange: [0, 1], outputRange: ['-40deg', '0deg'] }) },
                ],
              },
            ]}
          >
            <Image source={require('./images/logo.png')} style={styles.logoImage} />
          </Animated.View>
          {planets.map((source, i) => {
            const start = i / planets.length
            return (
              <Animated.Image
                key={source}
                source={source}
                style={[
                  styles.planet,
                  {
                    opacity: open,
                    transform: [
                      ...place((time) => orbit(start + time)),
                      // Nearer (lower) services look bigger than those at the back.
                      { scale: follow(clock, (time) => 0.94 + 0.18 * sin(start + time)) },
                    ],
                  },
                ]}
              />
            )
          })}
        </View>
      </View>
      <Animated.View
        style={[
          styles.headline,
          {
            opacity: Animated.multiply(
              open,
              lift.interpolate({ extrapolate: 'clamp', inputRange: [0, 120], outputRange: [1, 0] })
            ),
            transform: [
              { translateY: open.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) },
            ],
          },
        ]}
      >
        <Label style={styles.title}>Your One App</Label>
        <Label style={styles.title}>
          for <Text style={styles.accent}>Every</Text> Need
        </Label>
      </Animated.View>
    </View>
  )
})

const ellipse = [{ rotate: `${TILT}deg` }, { scaleY: RADIUS_Y / RADIUS_X }]

const styles = StyleSheet.create({
  scene: { alignItems: 'center' },
  space: { height: 272, justifyContent: 'center' },
  // A point in the middle of the scene. Everything is placed from here.
  center: { alignItems: 'center', height: 0, justifyContent: 'center', width: 0 },
  halo: { height: 300, position: 'absolute', width: 300 },
  ring: {
    borderColor: '#FFFFFF3D',
    borderRadius: RADIUS_X,
    borderWidth: 1.2,
    height: 2 * RADIUS_X,
    position: 'absolute',
    width: 2 * RADIUS_X,
  },
  comet: {
    backgroundColor: color.white,
    borderRadius: 3,
    boxShadow: '0px 0px 10px 3px #FFFFFF8C',
    height: 6,
    position: 'absolute',
    width: 6,
  },
  planet: { height: 54, position: 'absolute', width: 54 },
  logo: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 27,
    boxShadow: '0px 14px 30px #04403A80',
    height: 88,
    justifyContent: 'center',
    position: 'absolute',
    width: 88,
  },
  logoImage: { height: 66, width: 66 },
  headline: { marginTop: 10 },
  title: {
    color: color.white,
    fontSize: 27,
    fontWeight: '800',
    includeFontPadding: false,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  accent: { color: color.yellow },
})
