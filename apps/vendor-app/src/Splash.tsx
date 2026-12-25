/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { BellRing, IndianRupee, Store } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { AccessibilityInfo, Animated, Image, NativeModules, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import animation from './assets/splash.webp'
import { FlyingMoney } from './FlyingMoney'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from './theme'
import { landMoney, useWalletSpot } from './walletSpot'

const still = require('./assets/splash-still.png') as number
const wordmark = require('./assets/splash-name.png') as number

const PLAY_MS = 2950 // the money draws the road, goes round once and flies up; the splash fades as it arrives
const STILL_MS = 1200
const FADE_MS = 300
const MAX_WAIT_MS = 6000 // never block the app if the image cannot load
/** When each part starts to come in: the name, "VENDOR" and the three lines. In step with the sound. */
const AT = [1000, 1250, 1600, 1820, 2040]

const lines = [
  { icon: Store, words: 'Run your\nbusiness' },
  { icon: BellRing, words: 'Get new\norders' },
  { icon: IndianRupee, words: 'Earn\nmore' },
]

// Android only for now (SplashSoundPackage.kt); elsewhere the splash is silent.
const sound = NativeModules.SplashSound as { play: () => void } | undefined

/** Animated logo and what the app is for, shown over the app at start. Source files: design/vendor. */
export function Splash({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions()
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null)
  const [visibleFor, setVisibleFor] = useState(MAX_WAIT_MS)
  const [opacity] = useState(() => new Animated.Value(1))
  const [parts] = useState(() => AT.map(() => new Animated.Value(0)))
  const [isRunning, setIsRunning] = useState(false) // the animation has started
  // Where the animation is, inside the splash and on the screen.
  const [drawing, setDrawing] = useState({ x: 0, y: 0, screenX: 0, screenY: 0 })
  const logo = useRef<ComponentRef<typeof View>>(null)
  const wallet = useWalletSpot() // of the page behind, once it is there
  const insets = useSafeAreaInsets()

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion, () => setReduceMotion(false))
  }, [])

  useEffect(() => {
    const fade = Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true })
    const close = () => {
      landMoney()
      onDone()
    }
    const timer = setTimeout(() => fade.start(({ finished }) => finished && close()), visibleFor)
    return () => {
      clearTimeout(timer)
      fade.stop()
    }
  }, [visibleFor, opacity, onDone])

  const start = () => {
    setVisibleFor(reduceMotion ? STILL_MS : PLAY_MS)
    setIsRunning(true)
    if (reduceMotion) return parts.forEach((part) => part.setValue(1))
    sound?.play()
    Animated.parallel(
      parts.map((part, i) => Animated.spring(part, { delay: AT[i], friction: 8, tension: 60, toValue: 1, useNativeDriver: true }))
    ).start()
  }

  const rise = (i: number) => ({
    opacity: parts[i],
    transform: [{ translateY: parts[i]!.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
  })
  // Into the wallet, or where one would be in the top bar.
  const goal = wallet
    ? { x: wallet.x - drawing.screenX, y: wallet.y - drawing.screenY }
    : { x: width - 36 - drawing.x, y: insets.top + 30 - drawing.y }
  // As wide as the screen, unless the screen is low.
  const stage = Math.min(width, height * 0.62, 460)

  return (
    <Animated.View
      accessibilityLabel="Infinity Vendor. Run your business, get new orders, earn more."
      accessible
      style={[StyleSheet.absoluteFill, styles.root, { opacity }]}
    >
      <StatusBar barStyle="light-content" />
      {reduceMotion !== null && (
        <View
          collapsable={false}
          onLayout={({ nativeEvent: { layout } }) =>
            logo.current?.measureInWindow((screenX, screenY) => setDrawing({ screenX, screenY, x: layout.x, y: layout.y }))
          }
          ref={logo}
          style={{ height: stage * 0.625, width: stage }}
        >
          <Image
            fadeDuration={0}
            onError={() => setVisibleFor(0)}
            onLoad={start}
            source={reduceMotion ? still : animation}
            style={{ height: stage * 0.625, width: stage }}
          />
          <FlyingMoney isRunning={isRunning} isStill={reduceMotion} to={goal} width={stage} />
        </View>
      )}
      <Animated.View style={[styles.name, rise(0)]}>
        <Image resizeMode="contain" source={wordmark} style={{ height: stage * 0.17, width: stage * 0.57 }} />
      </Animated.View>
      <Animated.Text allowFontScaling={false} style={[styles.role, rise(1)]}>
        VENDOR
      </Animated.Text>
      <View style={[styles.lines, { width: Math.min(width - 32, 380) }]}>
        {lines.map(({ icon: Icon, words }, i) => (
          <Animated.View key={words} style={[styles.line, rise(i + 2)]}>
            <View style={styles.badge}>
              <Icon color={colors.white} size={24} strokeWidth={2} />
            </View>
            <Text maxFontSizeMultiplier={1.2} style={styles.words}>
              {words}
            </Text>
          </Animated.View>
        ))}
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // The colour of the animation and of the native launch screen.
  root: { alignItems: 'center', backgroundColor: '#000000', justifyContent: 'center' },
  name: { marginTop: -14 },
  // Letter spacing also follows the last letter, so the same room goes before the first one.
  role: { color: colors.amber, fontSize: 17, fontWeight: '700', letterSpacing: 9, marginTop: 6, paddingLeft: 9 },
  lines: { flexDirection: 'row', marginTop: 44 },
  line: { alignItems: 'center', flex: 1, gap: 10 },
  badge: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 27,
    borderWidth: 1,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  words: { color: colors.white, fontSize: 13.5, fontWeight: '600', lineHeight: 18, textAlign: 'center' },
})
