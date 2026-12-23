/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { GestureResponderEvent, TextProps } from 'react-native'

/** Colours of the approved home page mockup. The brand colour in shared/tokens is teal. */
export const color = {
  page: '#F6F5FE',
  white: '#FFFFFF',
  purple: '#4D14C8',
  navy: '#00004A',
  text: '#00001A',
  textMuted: '#535084',
  tab: '#514E6D',
  tabActive: '#5204DC',
  field: '#F5F3FE',
  line: '#E1DBFA',
  yellow: '#FFDD1A',
  error: '#E0244F',
  success: '#12A567',
}

/** One line that shrinks to fit, so small phones and large system fonts keep the layout. */
export function Label(props: TextProps) {
  return <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.2} numberOfLines={1} {...props} />
}

export function Icon({ source, size, tint }: { source: number; size: number; tint: string }) {
  return <Image source={source} style={{ height: size, width: size }} tintColor={tint} />
}

/** Lifts its content into place when it first shows. Give it a new `key` to play it again. */
export function Appear({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const shown = useAnimatedValue(0)
  useEffect(() => {
    Animated.spring(shown, { delay, friction: 7, toValue: 1, useNativeDriver: true }).start()
  }, [delay, shown])
  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [14, 0] })
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY }] }}>{children}</Animated.View>
  )
}

/** Purple circle that grows out of a point until it covers the screen. `at` goes from 0 to 1. */
export function Reveal({
  at,
  x,
  y,
}: {
  at: Animated.Value | Animated.AnimatedInterpolation<number>
  x: number
  y: number
}) {
  const { width, height } = useWindowDimensions()
  const scale = Animated.multiply(at, (2.2 * Math.hypot(width, height)) / CIRCLE)
  return (
    <Animated.View
      style={[styles.circle, { left: x - CIRCLE / 2, top: y - CIRCLE / 2, transform: [{ scale }] }]}
    />
  )
}

/** The main purple button. Light sweeps over it when it becomes active. */
export function Button({
  label,
  onPress,
  icon = require('./images/arrow.png'),
  disabled = false,
  busy = false,
}: {
  label: string
  onPress: (event: GestureResponderEvent) => void
  icon?: number
  disabled?: boolean
  busy?: boolean
}) {
  const active = useAnimatedValue(disabled ? 0 : 1)
  const sweep = useAnimatedValue(0)
  const scale = useAnimatedValue(1)

  useEffect(() => {
    Animated.timing(active, {
      duration: 240,
      toValue: disabled ? 0 : 1,
      useNativeDriver: true,
    }).start()
    if (disabled) return
    sweep.setValue(0)
    Animated.timing(sweep, {
      delay: 120,
      duration: 850,
      easing: Easing.inOut(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }, [active, disabled, sweep])

  const press = (toValue: number) =>
    Animated.spring(scale, { bounciness: 10, speed: 40, toValue, useNativeDriver: true }).start()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      disabled={disabled || busy}
      onPress={onPress}
      onPressIn={() => press(0.95)}
      onPressOut={() => press(1)}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Animated.View style={[styles.glow, { opacity: active }]} />
        <View style={styles.button}>
          <Animated.View style={[styles.active, { opacity: active }]} />
          <Animated.View
            style={[
              styles.sweep,
              {
                transform: [
                  { translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-160, 460] }) },
                  { rotate: '20deg' },
                ],
              },
            ]}
          />
          {busy ? (
            <ActivityIndicator color={color.white} />
          ) : (
            <Appear key={label}>
              <View style={styles.content}>
                <Label style={styles.label}>{label}</Label>
                <Icon source={icon} size={19} tint={color.white} />
              </View>
            </Appear>
          )}
        </View>
      </Animated.View>
    </Pressable>
  )
}

const CIRCLE = 80

const styles = StyleSheet.create({
  circle: {
    backgroundColor: color.purple,
    borderRadius: CIRCLE / 2,
    height: CIRCLE,
    position: 'absolute',
    width: CIRCLE,
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#C9BFEF',
    borderRadius: 18,
    height: 56,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  active: { backgroundColor: color.purple, inset: 0, position: 'absolute' },
  glow: {
    borderRadius: 18,
    boxShadow: `0px 10px 22px -4px ${color.purple}73`,
    inset: 0,
    position: 'absolute',
  },
  sweep: {
    backgroundColor: '#FFFFFF40',
    height: 160,
    left: 0,
    position: 'absolute',
    top: -50,
    width: 46,
  },
  content: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  label: { color: color.white, fontSize: 16.5, fontWeight: '700' },
})
