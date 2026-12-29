/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { memo, useEffect, useRef, useState } from 'react'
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
import type { ViewInstance } from 'react-native'
import { useBrandLogo } from './brand'
import type { LogoPlace } from './Splash'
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

/** The services around the logo: the same pictures, without the light edge. */
const circle = [
  require('./images/login-mobility.webp'),
  require('./images/login-food.webp'),
  require('./images/login-grocery.webp'),
  require('./images/login-home-services.webp'),
  require('./images/login-repairs.webp'),
  require('./images/login-healthcare.webp'),
  require('./images/login-fitness.webp'),
  require('./images/login-pet-care.webp'),
  require('./images/login-beauty.webp'),
  require('./images/login-laundry.webp'),
]

/** Position from the logo, size and twinkles per turn. */
const sparkles = [
  { left: -170, top: -128, size: 15, twinkles: 13 },
  { left: 160, top: -142, size: 18, twinkles: 11 },
  { left: -88, top: -72, size: 11, twinkles: 17 },
  { left: 92, top: 62, size: 12, twinkles: 12 },
  { left: -172, top: 118, size: 12, twinkles: 15 },
  { left: 170, top: 122, size: 14, twinkles: 9 },
]

/** The inner ring, on which two lights run, as a part of the outer one. */
const INNER = 0.69
const RADIUS_X = 150
const RADIUS_Y = 132
const STEPS = Array.from({ length: 121 }, (_, i) => i / 120)

export const sin = (turns: number) => Math.sin(2 * Math.PI * turns)
const cos = (turns: number) => Math.cos(2 * Math.PI * turns)

/** Point on the orbit after some turns. */
const orbit = (turns: number, radius = 1) => ({
  x: RADIUS_X * radius * cos(turns),
  y: RADIUS_Y * radius * sin(turns),
})

/** Turns a clock (0 to 1) into a smooth movement. On an endless clock, whole turns end where they
 * started. */
export function follow(clock: Animated.Value, path: (time: number) => number) {
  return clock.interpolate({ inputRange: STEPS, outputRange: STEPS.map(path) })
}

const FLOW_MS = 2500 // length of infinity-flow.webp

/** The page is there first. Then a ribbon flows around the infinity path until it is the whole
 * sign, and the name follows. After that a soft light keeps flowing through the sign.
 * The pictures come from design/login. */
function FlowingLogo({
  arriving,
  onPlace,
}: {
  arriving: boolean
  onPlace: (place: LogoPlace) => void
}) {
  const [brought] = useState(arriving) // the splash brings the logo, so it does not form again
  const uploaded = useBrandLogo()
  const [state, setState] = useState<'waiting' | 'flowing' | 'whole' | 'still'>(
    brought ? 'whole' : 'waiting'
  )
  const box = useRef<ViewInstance>(null)
  const [loaded, setLoaded] = useState(false)
  const name = useAnimatedValue(brought ? 1 : 0)

  useEffect(() => {
    const show = (reduce: boolean) => {
      if (reduce) name.setValue(1)
      if (reduce || !brought) setState(reduce ? 'still' : 'flowing')
    }
    AccessibilityInfo.isReduceMotionEnabled().then(show, () => show(false))
  }, [brought, name])

  useEffect(() => {
    if (!loaded) return
    const rise = Animated.timing(name, {
      delay: FLOW_MS * 0.62,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    })
    rise.start()
    const timer = setTimeout(() => setState('whole'), FLOW_MS + 100)
    return () => {
      rise.stop()
      clearTimeout(timer)
    }
  }, [loaded, name])

  return (
    <View
      accessibilityLabel="Infinity"
      accessible
      collapsable={false}
      onLayout={() =>
        box.current?.measureInWindow((x, y, width, height) => onPlace({ height, width, x, y }))
      }
      ref={box}
      style={styles.logoImage}
    >
      {/* The admin's logo takes the place of ours, once the splash has brought ours there. */}
      {uploaded && !arriving ? (
        <Image fadeDuration={0} resizeMode="contain" source={{ uri: uploaded }} style={StyleSheet.absoluteFill} />
      ) : (
        <>
          <Image
            fadeDuration={0}
            source={require('./images/infinity-sign.webp')}
            style={[
              styles.sign,
              (arriving || state === 'waiting' || state === 'flowing') && styles.hidden,
            ]}
          />
          {state === 'flowing' && (
            <Image
              fadeDuration={0}
              onError={() => {
                name.setValue(1)
                setState('still')
              }}
              onLoad={() => setLoaded(true)}
              source={require('./images/infinity-flow.webp')}
              style={styles.sign}
            />
          )}
          {state === 'whole' && !arriving && (
            <Image
              fadeDuration={0}
              source={require('./images/infinity-light.webp')}
              style={styles.sign}
            />
          )}
          <Animated.Image
            fadeDuration={0}
            source={require('./images/infinity-name.webp')}
            style={[
              styles.name,
              {
                opacity: arriving ? 0 : name,
                transform: [
                  { translateY: name.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
                ],
              },
            ]}
          />
        </>
      )}
    </View>
  )
}

/**
 * Our logo with the services circling it slowly, bigger when they are near. Everything moves on one clock in the native driver.
 * `handoff` opens the circle while the splash brings the logo, `leave` throws the services off the
 * screen. The headline makes room
 * when the keyboard opens (`lift`).
 * Memoised, so typing in the form does not rebuild the scene.
 */
export const LoginHero = memo(function LoginHero({
  arriving,
  handoff,
  leave,
  lift,
  onLogoPlace,
}: {
  arriving: boolean
  handoff: Animated.Value
  onLogoPlace: (place: LogoPlace) => void
  leave: Animated.Value
  lift: Animated.Value
}) {
  const clock = useAnimatedValue(0)

  useEffect(() => {
    const turn = Animated.loop(
      Animated.timing(clock, {
        duration: 48000,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      })
    )
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => !reduce && turn.start())
    return () => turn.stop()
  }, [clock])

  const spread = Animated.add(
    handoff.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }), // they make room for the logo
    Animated.multiply(leave, 2.4)
  )
  // They appear when the logo of the splash has passed.
  const after = handoff.interpolate({
    extrapolate: 'clamp',
    inputRange: [0.68, 0.96],
    outputRange: [0, 1],
  })
  const place = (path: (time: number) => { x: number; y: number }) => [
    {
      translateX: Animated.multiply(
        spread,
        follow(clock, (time) => path(time).x)
      ),
    },
    {
      translateY: Animated.multiply(
        spread,
        follow(clock, (time) => path(time).y)
      ),
    },
  ]
  return (
    <View style={styles.scene}>
      <View style={styles.space}>
        <View style={styles.center}>
          <Animated.Image
            source={require('./images/glow.png')}
            style={[
              styles.halo,
              {
                transform: [{ scale: follow(clock, (time) => 1.05 + 0.12 * sin(8 * time)) }],
              },
            ]}
            tintColor="#D9FFF5"
          />
          {[1, INNER].map((radius) => (
            <Animated.View
              key={radius}
              style={[
                styles.ring,
                { transform: [{ scale: radius }, { scaleY: RADIUS_Y / RADIUS_X }] },
              ]}
            />
          ))}
          {sparkles.map(({ left, top, size, twinkles }, i) => (
            <Animated.Image
              key={twinkles}
              source={require('./images/sparkle.png')}
              style={{
                height: size,
                left: left - size / 2,
                opacity: follow(clock, (time) => 0.6 + 0.4 * sin(twinkles * time + i / 6)),
                position: 'absolute',
                top: top - size / 2,
                transform: [
                  { scale: follow(clock, (time) => 1 + 0.35 * sin(twinkles * time + i / 6)) },
                ],
                width: size,
              }}
            />
          ))}
          {[0, 0.5].map((start) => (
            <Animated.View
              key={start}
              style={[styles.comet, { transform: place((time) => orbit(start - 4 * time, INNER)) }]}
            />
          ))}
          <Animated.View style={[styles.logo]}>
            <FlowingLogo arriving={arriving} onPlace={onLogoPlace} />
          </Animated.View>
          {circle.map((picture, i) => (
            <Animated.View
              key={picture}
              style={[
                styles.planet,
                {
                  opacity: after,
                  transform: [
                    ...place((time) => orbit(i / circle.length + time)),
                    // Nearer (lower) services look bigger than those at the back.
                    { scale: follow(clock, (time) => 1 + 0.15 * sin(i / circle.length + time)) },
                  ],
                },
              ]}
            >
              <Animated.Image
                source={picture}
                style={[
                  styles.picture,
                  {
                    transform: [
                      { translateY: follow(clock, (time) => 1.8 * sin(10 * time + i / 4)) },
                      {
                        rotate: follow(clock, (time) => 4 * sin(8 * time + i / 3)).interpolate({
                          inputRange: [-4, 4],
                          outputRange: ['-4deg', '4deg'],
                        }),
                      },
                    ],
                  },
                ]}
              />
            </Animated.View>
          ))}
        </View>
      </View>
      <Animated.View
        style={[
          styles.headline,
          {
            opacity: Animated.multiply(
              after,
              lift.interpolate({
                extrapolate: 'clamp',
                inputRange: [0, 120],
                outputRange: [1, 0],
              })
            ),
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

const LOGO = 132 // width; the sign is above the name

const styles = StyleSheet.create({
  scene: { alignItems: 'center' },
  space: { height: 336, justifyContent: 'center' },
  // A point in the middle of the scene. Everything is placed from here.
  center: { alignItems: 'center', height: 0, justifyContent: 'center', width: 0 },
  halo: { height: 340, position: 'absolute', width: 340 },
  ring: {
    borderColor: '#FFFFFF33',
    borderRadius: RADIUS_X,
    borderWidth: 1.5,
    height: 2 * RADIUS_X,
    position: 'absolute',
    width: 2 * RADIUS_X,
  },
  comet: {
    backgroundColor: color.white,
    borderRadius: 3.5,
    boxShadow: '0px 0px 11px 4px #FFFFFF99',
    height: 7,
    position: 'absolute',
    width: 7,
  },
  planet: { position: 'absolute' },
  picture: { height: 80, width: 80 },
  logo: { position: 'absolute' },
  logoImage: { height: LOGO * (323 / 384), width: LOGO },
  sign: { height: LOGO * (194 / 384), left: 0, position: 'absolute', top: 0, width: LOGO },
  name: { bottom: 0, height: LOGO * (129 / 384), left: 0, position: 'absolute', width: LOGO },
  hidden: { opacity: 0 },
  headline: { marginTop: 26 },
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
