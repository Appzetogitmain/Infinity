/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Children, createContext, useContext, useEffect } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text as NativeText,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { GestureResponderEvent, TextProps, TextStyle } from 'react-native'
import { language, t } from './language'
import { pictures } from './pictures'
import { recolor, themes } from './theme'
import type { ThemeName } from './theme'

/** The current theme. Change it with applyTheme. */
export let theme: ThemeName = 'Infinity'

/** A teal shade of the mockup, in the hue of the theme. */
export const tone = (shade: string) => (theme === 'Infinity' ? shade : recolor(shade, themes[theme]))

const palette = () => ({
  page: tone('#F3FCF9'),
  white: '#FFFFFF',
  brand: themes[theme],
  purple: themes[theme], // the name the modules use for the main colour
  navy: '#00004A',
  text: '#00001A',
  textMuted: '#4A6070',
  tab: '#4C6169',
  field: tone('#EFFAF6'),
  line: tone('#CDEBE1'),
  yellow: '#FFDD1A',
  error: '#E0244F',
  red: '#D81E2C',
  success: '#12A567',
})

/** The colour of the theme with light neutrals of the same hue. At first the brand teal with mint. */
export const color = palette()

/** Pictures in the colour of the theme. */
export const art = { ...pictures[theme] }

type Sheet = Parameters<typeof StyleSheet.create>[0]
const sheets: (() => void)[] = []

/** StyleSheet.create for styles that follow the theme. Without it they stay teal. */
export function themed<S extends Sheet>(make: () => S & Sheet) {
  const styles = StyleSheet.create<S>(make())
  sheets.push(() => Object.assign(styles, StyleSheet.create<S>(make())))
  return styles
}

/** Paints the app in a theme. Shows with the next render of App, so call it before setting state. */
export function applyTheme(name?: ThemeName) {
  const next = name && name in themes ? name : 'Infinity' // an update can drop a saved theme
  if (next === theme) return
  theme = next
  Object.assign(color, palette())
  Object.assign(art, pictures[next])
  for (const paint of sheets) paint()
}

/** The letters of a module that has its own, such as Grocery. All other screens use those of the phone. */
export const Letters = createContext<TextStyle | undefined>(undefined)

/** Text in the language of the user. */
export function Text({ children, style, ...props }: TextProps) {
  const letters = useContext(Letters)
  // Android measures scripts such as Hindi a little too narrow and then drops the last word. The
  // space makes room for it.
  const room = language === 'en' ? '' : ' '
  return (
    <NativeText {...props} style={letters ? [letters, style] : style}>
      {typeof children === 'string'
        ? `${t(children)}${room}`
        : Children.map(children, (part) => (typeof part === 'string' ? t(part) : part))}
    </NativeText>
  )
}

/** One line that shrinks to fit, so small phones and large system fonts keep the layout. */
export function Label(props: TextProps) {
  return <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.2} numberOfLines={1} {...props} />
}

export function Icon({ source, size, tint }: { source: number; size: number; tint: string }) {
  return <Image source={source} style={{ height: size, width: size }} tintColor={tint} />
}

/** Fills a page that has nothing to list yet. */
export function Empty({ icon, title, text }: { icon: number; title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon source={icon} size={30} tint={color.brand} />
      </View>
      <Label style={styles.emptyTitle}>{title}</Label>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  )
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

/** Circle that grows out of a point until it covers the screen. `at` goes from 0 to 1. */
export function Reveal({
  at,
  x,
  y,
  tint = color.brand,
}: {
  at: Animated.Value | Animated.AnimatedInterpolation<number>
  x: number
  y: number
  tint?: string
}) {
  const { width, height } = useWindowDimensions()
  const scale = Animated.multiply(at, (2.2 * Math.hypot(width, height)) / CIRCLE)
  return (
    <Animated.View
      style={[
        styles.circle,
        { backgroundColor: tint, left: x - CIRCLE / 2, top: y - CIRCLE / 2, transform: [{ scale }] },
      ]}
    />
  )
}

/** The main button. Light sweeps over it when it becomes active. */
export function Button({
  label,
  onPress,
  icon = require('./images/arrow.png'),
  disabled = false,
  busy = false,
  tint = color.brand,
}: {
  label: string
  onPress: (event: GestureResponderEvent) => void
  icon?: number
  disabled?: boolean
  busy?: boolean
  tint?: string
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
        <Animated.View
          style={[styles.glow, { boxShadow: `0px 10px 22px -4px ${tint}73`, opacity: active }]}
        />
        <View style={styles.button}>
          <Animated.View style={[styles.active, { backgroundColor: tint, opacity: active }]} />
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

const styles = themed(() => ({
  empty: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 96 },
  emptyIcon: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 38,
    borderWidth: 1,
    height: 76,
    justifyContent: 'center',
    marginBottom: 16,
    width: 76,
  },
  emptyTitle: { color: '#00002B', fontSize: 16, fontWeight: '700' },
  emptyText: {
    color: color.textMuted,
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
    textAlign: 'center',
  },
  circle: {
    borderRadius: CIRCLE / 2,
    height: CIRCLE,
    position: 'absolute',
    width: CIRCLE,
  },
  button: {
    alignItems: 'center',
    backgroundColor: tone('#A9D3CA'),
    borderRadius: 18,
    height: 56,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  active: { inset: 0, position: 'absolute' },
  glow: {
    borderRadius: 18,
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
}))
