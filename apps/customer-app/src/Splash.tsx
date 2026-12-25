import { useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  NativeModules,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native'
import type { ViewInstance } from 'react-native'
import animation from './assets/splash.webp'
import still from './assets/splash-still.png'
import nameOnly from './images/infinity-name.webp'
import signOnly from './images/infinity-sign.webp'

const PLAY_MS = 2500 // length of splash.webp
const HOLD_MS = 700 // lets the sound ring out
const STILL_MS = 900
const FADE_MS = 300
const GLIDE_MS = 1250
const MAX_WAIT_MS = 6000 // never block the app if the image cannot load

/** Where a logo is in the window. */
export type LogoPlace = { height: number; width: number; x: number; y: number }

// Android only for now (SplashSoundPackage.kt); on iOS the splash is silent.
const sound = NativeModules.SplashSound as { play: () => void } | undefined

/**
 * Animated logo shown over the app at start. Source files: design/splash.
 * With a `target`, the logo glides to that place while the white melts away, so it becomes the logo
 * of the page below. `handoff` follows this from 0 to 1. Without it, the splash fades out.
 */
export function Splash({
  handoff,
  onDone,
  target,
}: {
  handoff: Animated.Value
  onDone: () => void
  target?: LogoPlace
}) {
  const { width, height } = useWindowDimensions()
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null)
  const [visibleFor, setVisibleFor] = useState(MAX_WAIT_MS)
  const [leaving, setLeaving] = useState(false)
  const [start, setStart] = useState<LogoPlace>()
  const [opacity] = useState(() => new Animated.Value(1))
  const logo = useRef<ViewInstance>(null)
  const glides = !reduceMotion && start !== undefined && target !== undefined

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion, () => setReduceMotion(false))
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setLeaving(true), visibleFor)
    return () => clearTimeout(timer)
  }, [visibleFor])

  useEffect(() => {
    if (!leaving) return
    if (!glides) handoff.setValue(1)
    const leave = glides
      ? Animated.timing(handoff, {
          duration: GLIDE_MS,
          easing: Easing.bezier(0.6, 0, 0.15, 1),
          toValue: 1,
          useNativeDriver: true,
        })
      : Animated.timing(opacity, { duration: FADE_MS, toValue: 0, useNativeDriver: true })
    leave.start(({ finished }) => finished && onDone())
    return () => leave.stop()
  }, [glides, handoff, leaving, onDone, opacity])

  const size = Math.min(width, height, 480)
  const gliding = leaving && glides
  const between = (from: number, to: number) =>
    handoff.interpolate({ inputRange: [0, 1], outputRange: [from, to] })
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity }]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.paper,
          gliding && {
            opacity: handoff.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 0, 0] }),
          },
        ]}
      />
      {reduceMotion !== null && (
        <Image
          source={reduceMotion ? still : animation}
          style={[{ width: size, height: size }, gliding && styles.hidden]}
          fadeDuration={0}
          accessibilityLabel="Infinity"
          onLoad={() => {
            setVisibleFor(reduceMotion ? STILL_MS : PLAY_MS + HOLD_MS)
            if (!reduceMotion) sound?.play()
          }}
          onError={() => setVisibleFor(0)}
        />
      )}
      {/* The same logo without the white, exactly over the last picture of the animation. */}
      <View pointerEvents="none" style={[styles.over, { height: size, width: size }]}>
        <Animated.View
          collapsable={false}
          onLayout={() =>
            logo.current?.measureInWindow((x, y, w, h) => setStart({ height: h, width: w, x, y }))
          }
          ref={logo}
          style={[
            styles.logo,
            !gliding && styles.hidden,
            gliding && {
              transform: [
                { translateX: between(0, target.x + target.width / 2 - start.x - start.width / 2) },
                {
                  translateY: between(0, target.y + target.height / 2 - start.y - start.height / 2),
                },
                { scale: between(1, target.width / start.width) },
              ],
            },
          ]}
        >
          <Image fadeDuration={0} source={signOnly} style={styles.sign} />
          <Image fadeDuration={0} source={nameOnly} style={styles.name} />
        </Animated.View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
  // Same white as the logo artwork and the native launch screen.
  paper: { backgroundColor: '#FFFFFF' },
  hidden: { opacity: 0 },
  over: { position: 'absolute' },
  logo: {
    aspectRatio: 384 / 323,
    left: '13.95%',
    position: 'absolute',
    top: '19.6%',
    width: '72.3%',
  },
  sign: { height: '60.06%', left: 0, position: 'absolute', top: 0, width: '100%' },
  name: { bottom: 0, height: '39.94%', left: 0, position: 'absolute', width: '100%' },
})
