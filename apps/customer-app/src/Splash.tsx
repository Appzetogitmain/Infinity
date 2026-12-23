import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, Image, StyleSheet, useWindowDimensions } from 'react-native'
import animation from './assets/splash.webp'
import still from './assets/splash-still.png'

const PLAY_MS = 2500 // length of splash.webp
const HOLD_MS = 500
const STILL_MS = 900
const FADE_MS = 300
const MAX_WAIT_MS = 6000 // never block the app if the image cannot load

/** Animated logo shown over the app at start. Source files: design/splash. */
export function Splash({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions()
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null)
  const [visibleFor, setVisibleFor] = useState(MAX_WAIT_MS)
  const [opacity] = useState(() => new Animated.Value(1))

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion, () => setReduceMotion(false))
  }, [])

  useEffect(() => {
    const fade = Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true })
    const timer = setTimeout(() => fade.start(({ finished }) => finished && onDone()), visibleFor)
    return () => {
      clearTimeout(timer)
      fade.stop()
    }
  }, [visibleFor, opacity, onDone])

  const size = Math.min(width, height, 480)
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity }]}>
      {reduceMotion !== null && (
        <Image
          source={reduceMotion ? still : animation}
          style={{ width: size, height: size }}
          fadeDuration={0}
          accessibilityLabel="Infinity"
          onLoad={() => setVisibleFor(reduceMotion ? STILL_MS : PLAY_MS + HOLD_MS)}
          onError={() => setVisibleFor(0)}
        />
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Same white as the logo artwork and the native launch screen.
  root: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
})
