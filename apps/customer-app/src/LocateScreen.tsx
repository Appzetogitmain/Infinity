/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { RefObject } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PermissionsAndroid,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { ViewInstance } from 'react-native'
import { flight } from './flight'
import { t } from './language'
import { follow } from './LoginHero'
import location from './NativeLocation'
import { lineAt, phonePoint } from './PlaceSearch'
import { lineOf, toFields, toPlace } from './places'
import type { Place } from './places'
import { Appear, Icon, Label, Text, color, themed, tone } from './ui'

const PIN = 54 // size of the pin before it flies
const MAX_WAIT_MS = 8000 // never keep the user from the home page for longer

const wait = (ms: number) => new Promise<undefined>((done) => setTimeout(() => done(undefined), ms))

const play = (value: Animated.Value, duration: number, easing = Easing.inOut(Easing.quad)) =>
  Animated.timing(value, { duration, easing, toValue: 1, useNativeDriver: true })

const COARSE = 'android.permission.ACCESS_COARSE_LOCATION'
const FINE = 'android.permission.ACCESS_FINE_LOCATION'

type Found = { city: string; place: Place }

/** The street the phone is in. Nothing when the user says no or location is off. */
async function findPlace(): Promise<Found | undefined> {
  try {
    // Android asks for the exact place only together with the rough one.
    const answers = location && (await PermissionsAndroid.requestMultiple([FINE, COARSE]))
    if (answers && answers[COARSE] !== 'granted') return
    const point = await phonePoint()
    const line = await lineAt(point)
    const { city } = toFields(line)
    const place = toPlace(line, point)
    if (!place.name) return
    // The rough place can be 2 km off: good for the city, wrong for a street or a delivery.
    if (answers && answers[FINE] !== 'granted') return city ? { city, place: { ...point, name: city, address: '' } } : undefined
    return { city: city || place.name, place }
  } catch {
    // The home page stays usable without a place.
  }
}

/**
 * Covers the home page while the phone finds its place. The infinity symbol draws itself, bends into
 * a pin and flies to `pin`, the place of the location icon on the home page.
 */
export function LocateScreen({
  start,
  pin,
  onPlace,
  onDone,
}: {
  start: boolean
  pin: RefObject<ViewInstance | null>
  /** May come after `onDone`, when the phone needed long. */
  onPlace: (found: Found) => void
  onDone: () => void
}) {
  const { width } = useWindowDimensions()
  const middle = useRef<ViewInstance>(null)
  const early = useRef<ReturnType<typeof findPlace>>(undefined)
  const form = useAnimatedValue(0) // the symbol draws itself
  const clock = useAnimatedValue(0) // waves while it searches
  const turn = useAnimatedValue(0) // the symbol turns into the pin
  const fly = useAnimatedValue(0)
  const land = useAnimatedValue(0)
  const [result, setResult] = useState<{ found?: Found }>()
  const [way, setWay] = useState<{ x: number; y: number; scale: number }>()
  const tellPlace = useEffectEvent(onPlace)
  const tellDone = useEffectEvent(onDone)

  // The search already runs behind the splash, so the place is there within a second of this page.
  // The first time it waits, because the question for the permission must not cover the splash.
  useEffect(() => {
    if (!location) return
    void PermissionsAndroid.check(FINE).then((allowed) => {
      if (allowed) early.current ??= findPlace()
    })
  }, [])

  useEffect(() => {
    if (!start) return
    let gone = false
    const waves = Animated.loop(play(clock, 2400, Easing.linear))
    waves.start()
    play(form, 850).start()
    const looking = (early.current ??= findPlace())
    void looking.then((found) => found && tellPlace(found))
    const search = async () => {
      const [found, reduceMotion] = await Promise.all([
        Promise.race([looking, wait(MAX_WAIT_MS)]),
        AccessibilityInfo.isReduceMotionEnabled(),
        wait(1000), // time to see the symbol
      ])
      if (gone) return
      setResult({ found })
      play(turn, 600).start()
      await wait(found ? 1300 : 2200) // time to read the text
      const from = middle.current?.getBoundingClientRect()
      const to = pin.current?.getBoundingClientRect()
      if (gone) return
      if (reduceMotion || !from || !to) return tellDone()
      setWay({
        x: to.x + to.width / 2 - from.x,
        y: to.y + to.height / 2 - from.y,
        scale: to.width / PIN,
      })
    }
    void search()
    return () => {
      gone = true
      waves.stop()
    }
  }, [clock, form, pin, start, turn])

  useEffect(() => {
    if (!way) return
    const trip = Animated.sequence([play(fly, 1900), play(land, 1100, Easing.linear)])
    trip.start(({ finished }) => finished && tellDone())
    return () => trip.stop()
  }, [fly, land, way])

  const to = way ?? { x: 0, y: 0, scale: 1 }
  /** Something that happens while the symbol draws itself. */
  const during = (from: number, until: number, outputRange: number[]) =>
    form.interpolate({ extrapolate: 'clamp', inputRange: [from, until], outputRange })
  /** Place on the path, `late` behind the pin. */
  const place = (late = 0) => [
    { translateX: follow(fly, (t) => flight(Math.max(0, t - late), to, width).x) },
    { translateY: follow(fly, (t) => flight(Math.max(0, t - late), to, width).y) },
  ]

  return (
    <View accessibilityViewIsModal style={[styles.screen, way && styles.passing]}>
      <Animated.View
        style={[
          styles.page,
          {
            opacity: fly.interpolate({
              extrapolate: 'clamp',
              inputRange: [0, 0.2],
              outputRange: [1, 0],
            }),
          },
        ]}
      >
        <View style={styles.middle}>
          {[0, 0.5].map((phase) => (
            <Animated.View
              key={phase}
              style={[
                styles.wave,
                {
                  opacity: Animated.multiply(
                    during(0.6, 1, [0, 1]),
                    follow(clock, (t) => 0.5 * (1 - ((t + phase) % 1)))
                  ),
                  transform: [{ scale: follow(clock, (t) => 0.7 + 1.5 * ((t + phase) % 1)) }],
                },
              ]}
            />
          ))}
        </View>
        <Animated.View style={[styles.words, { opacity: during(0.3, 0.8, [0, 1]) }]}>
          <Appear key={String(result === undefined)}>
            <Label accessibilityLiveRegion="polite" style={styles.title}>
              {!result && 'Finding your location...'}
              {result && (result.found ? t('You are in {city}', { city: result.found.city }) : 'Could not find your location')}
            </Label>
            {result?.found?.place.address ? (
              <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.text}>
                {lineOf(result.found.place)}
              </Text>
            ) : null}
            {result && !result.found && (
              <Text maxFontSizeMultiplier={1.3} style={styles.text}>
                Check that location is on, then tap it at the top of the home page.
              </Text>
            )}
          </Appear>
        </Animated.View>
      </Animated.View>

      <View ref={middle} style={styles.middle}>
        {way &&
          [1, 2, 3, 4, 5].map((i) => (
            <Animated.View
              key={i}
              style={[
                styles.trail,
                {
                  opacity: follow(fly, (t) => (0.6 - i / 11) * Math.min(1, 8 * t, 8 * (1 - t))),
                  transform: [...place(i * 0.035), { scale: 1.1 - i * 0.14 }],
                },
              ]}
            />
          ))}
        {/* Two soft waves spread from the place where the pin lands. */}
        {[0, 0.3].map((begin) => {
          const spread = (outputRange: number[]) =>
            land.interpolate({
              extrapolate: 'clamp',
              inputRange: outputRange.map((_, i) => begin + (0.7 * i) / (outputRange.length - 1)),
              outputRange,
            })
          return (
            <Animated.View
              key={begin}
              style={[
                styles.ripple,
                {
                  opacity: spread([0, 0.5, 0.32, 0.16, 0.06, 0]),
                  transform: [
                    { translateX: to.x },
                    { translateY: to.y },
                    { scale: spread([0.2, 0.52, 0.72, 0.86, 0.95, 1]) },
                  ],
                },
              ]}
            />
          )
        })}

        {/* The line is made of dots, so that it can draw itself and bend into the pin. */}
        <Animated.View
          style={[
            styles.middlePoint,
            { opacity: turn.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }) },
          ]}
        >
          {LINE.map(({ at, symbol: a, outline: b }) => (
            <Animated.View
              key={at}
              style={[
                styles.dot,
                {
                  opacity: during(at * 0.94, at * 0.94 + 0.05, [0, 1]),
                  transform: [
                    { translateX: turn.interpolate({ inputRange: [0, 1], outputRange: [a.x, b.x] }) },
                    { translateY: turn.interpolate({ inputRange: [0, 1], outputRange: [a.y, b.y] }) },
                  ],
                },
              ]}
            />
          ))}
          <Animated.View
            style={[
              styles.light,
              {
                opacity: Animated.multiply(
                  during(0.95, 1, [0, 1]),
                  turn.interpolate({
                    extrapolate: 'clamp',
                    inputRange: [0, 0.2],
                    outputRange: [1, 0],
                  })
                ),
                transform: [
                  { translateX: follow(clock, (t) => symbol((2 * t) % 1).x) },
                  { translateY: follow(clock, (t) => symbol((2 * t) % 1).y) },
                ],
              },
            ]}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.pin,
            {
              opacity: turn.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, 0, 1] }),
              transform: [
                ...place(),
                { scale: follow(fly, (t) => 1 + (to.scale - 1) * t) },
                {
                  scale: land.interpolate({
                    inputRange: [0, 0.14, 0.28, 0.4, 1],
                    outputRange: [1, 1.45, 0.88, 1, 1],
                  }),
                },
                {
                  rotate: fly.interpolate({
                    inputRange: LEAN.map((_, i) => i / (LEAN.length - 1)),
                    outputRange: LEAN,
                  }),
                },
              ],
            },
          ]}
        >
          {/* Keeps the pin visible above the green banner and the pictures. */}
          <Animated.View
            style={[
              styles.disc,
              {
                opacity: fly.interpolate({
                  inputRange: [0, 0.12, 0.86, 1],
                  outputRange: [0, 1, 1, 0],
                }),
              },
            ]}
          />
          <Icon source={require('./images/pin.png')} size={PIN} tint={color.brand} />
        </Animated.View>
      </View>
    </View>
  )
}

/** Point `at` (0 to 1) of the infinity symbol. It starts and ends where the line crosses. */
function symbol(at: number) {
  const angle = 2 * Math.PI * (at + 0.25)
  const size = 38 / (1 + Math.sin(angle) ** 2)
  return { x: size * Math.cos(angle), y: size * Math.sin(angle) * Math.cos(angle) }
}

/** Point `at` (0 to 1) of a line inside the edge of pin.png. It starts and ends at the tip. */
function outline(at: number) {
  const side = at < 0.5 ? -1 : 1
  const fromTip = Math.min(at, 1 - at)
  const corner = 0.7 // angle, from straight down, where the round part begins
  const tip = 18.2
  const round = 13.9
  const straight = Math.min(1, fromTip / 0.13)
  const angle = corner + Math.max(0, (fromTip - 0.13) / 0.37) * (Math.PI - corner)
  return {
    x: -2.3 + side * straight * round * Math.sin(angle),
    y: -2.4 + (1 - straight) * tip + straight * round * Math.cos(angle),
  }
}

const LINE = Array.from({ length: 73 }, (_, i) => ({
  at: i / 72,
  symbol: symbol(i / 72),
  outline: outline(i / 72),
}))

const LEAN = Array.from({ length: 41 }, (_, i) => `${flight(i / 40, { x: 0, y: 0 }, 0).lean}deg`)

const styles = themed(() => ({
  screen: { inset: 0, position: 'absolute' },
  passing: { pointerEvents: 'none' }, // the home page works while the pin is on its way
  page: { backgroundColor: color.white, inset: 0, position: 'absolute' }, // as the splash before it
  // A point. Everything is placed from here.
  middle: {
    alignItems: 'center',
    height: 0,
    justifyContent: 'center',
    left: '50%',
    position: 'absolute',
    top: '47%',
    width: 0,
  },
  wave: {
    backgroundColor: tone('#C9F0E4'),
    borderRadius: 60,
    height: 120,
    position: 'absolute',
    width: 120,
  },
  middlePoint: { alignItems: 'center', height: 0, justifyContent: 'center', width: 0 },
  dot: {
    backgroundColor: color.brand,
    borderRadius: 4.5,
    height: 9,
    position: 'absolute',
    width: 9,
  },
  light: {
    backgroundColor: tone('#D9F5EC'),
    borderRadius: 2.5,
    height: 5,
    position: 'absolute',
    width: 5,
  },
  pin: { height: PIN, position: 'absolute', width: PIN },
  disc: {
    backgroundColor: color.white,
    borderRadius: 41,
    boxShadow: `0px 6px 16px ${tone('#04403A40')}`,
    height: 82,
    left: -16.3,
    position: 'absolute',
    top: -13,
    width: 82,
  },
  trail: {
    backgroundColor: tone('#5CC9B2'),
    borderRadius: 6,
    height: 12,
    position: 'absolute',
    width: 12,
  },
  ripple: {
    backgroundColor: tone('#5CC9B266'),
    borderColor: tone('#5CC9B2'),
    borderRadius: 65,
    borderWidth: 1.5,
    height: 130,
    position: 'absolute',
    width: 130,
  },
  words: { left: 32, marginTop: 118, position: 'absolute', right: 32, top: '47%' },
  title: { color: '#00002B', fontSize: 19, fontWeight: '700', textAlign: 'center' },
  text: {
    color: color.textMuted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    textAlign: 'center',
  },
}))
