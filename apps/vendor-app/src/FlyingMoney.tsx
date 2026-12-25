import { useEffect, useState } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'

// Everything here is measured on the splash animation, which is 640 by 400 (design/vendor/splash.mjs).
const WIDTH = 640
const SIZE = 62 // of the emoji
/** The animation lights the road from its frame 3 for 36 frames of 33 ms. The money flies at its head. */
const LIGHT_AFTER_MS = 99
const LIGHT_MS = 1188
const CLOSE_MS = 900 // glides back to where it began, which ends the round
const HOVER_MS = 250
const AWAY_MS = 650 // up into the wallet
const FLAP_MS = 320
const STEPS = 80 // of the round

/** The middle of the infinity road, as the splash script draws it, here closed to a loop. */
const road = [[541,470],[470,425],[385,402],[300,425],[248,480],[233,550],[255,615],[305,663],[365,679],[430,662],[490,612],[560,540],
  [640,455],[715,385],[790,345],[870,333],[950,358],[1003,415],[1018,485],[1000,560],[940,630],[840,672],[740,650],[626,571]]
  .map(([x, y]) => ({ x: 50 + ((x! - 170) / 915) * 540, y: 63.15 + ((y! - 267) / 471) * 273.7 }))

/** Points at equal distances along the loop, and how much of the loop the lit road is. */
const { loop, lit } = (() => {
  const fine = road.flatMap((b, i) => {
    const [a, c, d] = [-1, 1, 2].map((n) => road[(i + n + road.length) % road.length]!)
    return Array.from({ length: 16 }, (_, s) => {
      const t = s / 16
      const at = (key: 'x' | 'y') =>
        0.5 * (2 * b[key] + (c![key] - a![key]) * t + (2 * a![key] - 5 * b[key] + 4 * c![key] - d![key]) * t * t + (3 * b[key] - a![key] - 3 * c![key] + d![key]) * t * t * t)
      return { x: at('x'), y: at('y') }
    })
  })
  const along = [0]
  for (let i = 1; i <= fine.length; i++) {
    const [from, to] = [fine[i - 1]!, fine[i % fine.length]!]
    along.push(along[i - 1]! + Math.hypot(to.x - from.x, to.y - from.y))
  }
  const whole = along[fine.length]!
  let i = 0
  const points = Array.from({ length: STEPS }, (_, step) => {
    while (along[i + 1]! < (step / STEPS) * whole) i++
    return fine[i]!
  })
  // The road ends at its last point; the rest of the loop only joins it to the start.
  return { loop: points, lit: along[(road.length - 1) * 16]! / whole }
})()

const start = loop[0]!
const low = Math.min(...loop.map(({ y }) => y))
const high = Math.max(...loop.map(({ y }) => y))
/** Lower on the screen is nearer, so bigger: it looks like going round. */
const nearness = (y: number) => 0.86 + 0.28 * ((y - low) / (high - low))

/** One round: where the money is, how it leans and how near it is. */
const way = Array.from({ length: STEPS + 1 }, (_, i) => {
  const n = i % STEPS
  const [before, here, after] = [loop[(n + STEPS - 1) % STEPS]!, loop[n]!, loop[(n + 1) % STEPS]!]
  // Nose up when it climbs, whichever way it flies; level when it flies flat or straight up.
  const lean = 16 * Math.sin(2 * Math.atan2(after.y - before.y, after.x - before.x))
  return { ...here, at: i / STEPS, lean, size: nearness(here.y) }
})

/** As the animation moves the light: a little steady, mostly easing in and out. */
const likeTheLight = (t: number) => 0.3 * t + 0.7 * t * t * (3 - 2 * t)

/** 💸 draws the infinity road, goes once round it and flies up into the wallet of the top bar. */
export function FlyingMoney({
  width,
  to,
  isRunning,
  isStill,
}: {
  /** How wide the splash animation under it is drawn. */
  width: number
  /** The wallet in the top bar, measured from the top left of the animation. */
  to: { x: number; y: number }
  /** True once the animation has started. */
  isRunning: boolean
  /** For someone who asked the phone for less movement. */
  isStill: boolean
}) {
  const [round] = useState(() => new Animated.Value(0))
  const [away] = useState(() => new Animated.Value(0))
  const [shown] = useState(() => new Animated.Value(0))
  const [flap] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (!isRunning) return
    if (isStill) return shown.setValue(1)
    const move = (value: Animated.Value, toValue: number, duration: number, easing: (t: number) => number, delay = 0) =>
      Animated.timing(value, { delay, duration, easing, toValue, useNativeDriver: true })
    const flight = Animated.parallel([
      move(shown, 1, 200, Easing.linear),
      Animated.sequence([
        move(round, lit, LIGHT_MS, likeTheLight, LIGHT_AFTER_MS),
        move(round, 1, CLOSE_MS, Easing.out(Easing.quad)),
        move(away, 1, AWAY_MS, Easing.inOut(Easing.cubic), HOVER_MS),
      ]),
      Animated.loop(move(flap, 1, FLAP_MS, Easing.linear)),
    ])
    flight.start()
    return () => flight.stop()
  }, [away, flap, isRunning, isStill, round, shown])

  const scale = width / WIDTH
  const size = SIZE * scale
  const box = size * 1.5 // the emoji is wider than its letter size on some phones
  const inputRange = way.map((step) => step.at)
  const along = (values: number[]) => round.interpolate({ inputRange, outputRange: values })
  const fromStart = (values: number[]) => away.interpolate({ inputRange: [0, 0.5, 1], outputRange: values })
  const [dx, dy] = [to.x - start.x * scale, to.y - start.y * scale]

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* The flight away, on a curve: it rises first and then turns to the side. */}
      <Animated.View
        style={[
          styles.corner,
          {
            opacity: shown,
            transform: [{ translateX: fromStart([0, dx * 0.3, dx]) }, { translateY: fromStart([0, dy * 0.72, dy]) }],
          },
        ]}
      >
        {/* The round on the road. */}
        <Animated.View
          style={[
            styles.money,
            {
              height: box,
              transform: [
                { translateX: along(way.map((s) => s.x * scale - box / 2)) },
                { translateY: along(way.map((s) => s.y * scale - box / 2)) },
                { rotate: round.interpolate({ inputRange, outputRange: way.map((s) => `${s.lean}deg`) }) },
                { scale: along(way.map((s) => s.size)) },
                { scale: fromStart([1, 0.85, 0.45 / nearness(start.y)]) }, // small enough to go in
              ],
              width: box,
            },
          ]}
        >
          <Animated.Text
            allowFontScaling={false}
            style={{
              fontSize: size,
              lineHeight: size * 1.25,
              transform: [
                { rotate: flap.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-9deg', '9deg', '-9deg'] }) },
                { scale: flap.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.12, 1] }) },
              ],
            }}
          >
            💸
          </Animated.Text>
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  corner: { left: 0, position: 'absolute', top: 0 },
  money: { alignItems: 'center', justifyContent: 'center', left: 0, position: 'absolute', top: 0 },
})
