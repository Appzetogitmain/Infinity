/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useDeferredValue, useEffect, useEffectEvent } from 'react'
import type { ReactNode } from 'react'
import {
  Animated,
  BackHandler,
  Easing,
  Pressable,
  View,
  useAnimatedValue,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from './language'
import { Icon, Label, Reveal, art, color, themed, tone } from './ui'

/** Value of one part while the page opens from `start` to `end`. */
type During = (
  start: number,
  end: number,
  outputRange: number[]
) => Animated.AnimatedInterpolation<number>

/** Page that grows out of the point that was tapped (`from`) and closes back into it. */
export function RevealScreen({
  title,
  from,
  modal = true,
  white = false,
  bare = false,
  onBack,
  onClose,
  children,
}: {
  title?: string
  from: { x: number; y: number }
  modal?: boolean // false when something beside the page, like the tab bar, stays in use
  white?: boolean // a plain white page, for long texts
  bare?: boolean // only the page, which brings its own top
  onBack?: () => boolean // true when the back button did something else than closing the page
  onClose: () => void
  children: (during: During, close: () => void) => ReactNode
}) {
  const insets = useSafeAreaInsets()
  const open = useAnimatedValue(0)

  useEffect(() => {
    Animated.timing(open, {
      duration: 760,
      easing: Easing.out(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }, [open])

  // A second tap while the page closes starts this again. Only the one that finishes counts, or the
  // page would close twice and take the page under it along.
  const close = () =>
    Animated.timing(open, { duration: 420, toValue: 0, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished) onClose()
      }
    )

  // Added once, when the page opens: the last one added gets the back button, so it must be that of
  // the page on top.
  const goBack = useEffectEvent(() => {
    if (!onBack?.()) close()
  })
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack()
      return true
    })
    return () => back.remove()
  }, [])

  const during: During = (start, end, outputRange) =>
    open.interpolate({
      extrapolate: 'clamp',
      inputRange: outputRange.map((_, i) => start + ((end - start) * i) / (outputRange.length - 1)),
      outputRange,
    })

  return (
    <View accessibilityViewIsModal={modal} style={styles.screen}>
      <Reveal
        at={during(0, 0.55, [0, 1])}
        tint={white ? color.white : color.page}
        x={from.x}
        y={from.y}
      />
      {!white && !bare && (
        <Animated.Image
          source={art.header}
          style={[styles.headerArt, { opacity: during(0.4, 0.6, [0, 1]) }]}
        />
      )}
      {!bare && (
        <Animated.View style={[styles.bar, { marginTop: insets.top }, rise(during, 0.4)]}>
          <Pressable
            accessibilityLabel={t('Back')}
            accessibilityRole="button"
            hitSlop={8}
            onPress={close}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Icon source={require('./images/chevron.png')} size={27} tint={color.navy} />
          </Pressable>
          <Label accessibilityRole="header" style={styles.heading}>
            {title}
          </Label>
          <View style={styles.balance} />
        </Animated.View>
      )}
      {children(during, close)}
    </View>
  )
}

/**
 * Pages that another page can cover. While covered they change just after it, so a new language or
 * theme shows at once on the page in use.
 */
export function Under({ covered, children }: { covered: boolean; children: ReactNode }) {
  const later = useDeferredValue(children)
  return covered ? later : children
}

/** Fades and lifts one part into place while the page opens. */
export const rise = (during: During, start: number) => ({
  opacity: during(start, start + 0.3, [0, 1]),
  transform: [{ translateY: during(start, start + 0.3, [22, 0]) }],
})

const styles = themed(() => ({
  screen: { inset: 0, overflow: 'hidden', position: 'absolute' },
  headerArt: {
    aspectRatio: 841 / 380,
    height: 'auto',
    position: 'absolute',
    top: 0,
    width: '100%',
  },
  pressed: { opacity: 0.7 },
  bar: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 56,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  back: {
    alignItems: 'center',
    backgroundColor: tone('#D9F5EC'), // as the round buttons on the home page
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    transform: [{ rotate: '90deg' }],
    width: 40,
  },
  balance: { width: 40 }, // keeps the title in the middle
  heading: { color: color.navy, fontSize: 18, fontWeight: '700' },
}))
