/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useAnimatedValue,
} from 'react-native'
import type { TextInputProps, TextProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** Colours of the Driver app: a taxi at night. They differ from shared/tokens on purpose. */
export const color = {
  page: '#F7F5EF',
  white: '#FFFFFF',
  night: '#14130F',
  yellow: '#FFC21A', // fills. Text on it is dark.
  amber: '#8A5A00', // links and icons on a light background, where yellow is too pale to read
  text: '#1B1A15',
  textMuted: '#66614F',
  tint: '#FFF0C4',
  field: '#FAF8F2',
  line: '#E8E2D1',
  error: '#D42447',
  success: '#0B8A54',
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
    Animated.spring(shown, { delay, friction: 8, toValue: 1, useNativeDriver: true }).start()
  }, [delay, shown])
  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [22, 0] })
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY }] }}>{children}</Animated.View>
  )
}

/** Runs `onBack` instead of closing the app when the phone's back button is pressed. */
export function useBack(onBack?: () => void) {
  useEffect(() => {
    if (!onBack) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => back.remove()
  }, [onBack])
}

/** The main button. Headlights sweep over it when it becomes active. A null `icon` leaves the words alone. */
export function Button({
  label,
  onPress,
  icon = require('./images/arrow.png'),
  disabled = false,
  busy = false,
}: {
  label: string
  onPress: () => void
  icon?: number | null
  disabled?: boolean
  busy?: boolean
}) {
  const active = useAnimatedValue(disabled ? 0 : 1)
  const sweep = useAnimatedValue(0)
  const scale = useAnimatedValue(1)

  useEffect(() => {
    Animated.timing(active, { duration: 240, toValue: disabled ? 0 : 1, useNativeDriver: true }).start()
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
    Animated.spring(scale, { friction: 6, tension: 160, toValue, useNativeDriver: true }).start()

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      disabled={disabled || busy}
      onPress={onPress}
      onPressIn={() => press(0.97)}
      onPressOut={() => press(1)}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Animated.View style={[styles.buttonGlow, { opacity: active }]} />
        <View style={styles.button}>
          <Animated.View style={[styles.buttonActive, { opacity: active }]} />
          <Animated.View
            style={[
              styles.sweep,
              {
                transform: [
                  { translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-160, 480] }) },
                  { rotate: '20deg' },
                ],
              },
            ]}
          />
          {busy ? (
            <ActivityIndicator color={color.text} />
          ) : (
            <View style={styles.buttonContent}>
              <Label style={styles.buttonLabel}>{label}</Label>
              {icon !== null && <Icon size={19} source={icon} tint={color.text} />}
            </View>
          )}
        </View>
      </Animated.View>
    </Pressable>
  )
}

/** Text field that lights up on focus. A tick pops in when `valid`. */
export function Field({
  label,
  icon,
  prefix,
  error,
  valid,
  ...props
}: Omit<TextInputProps, 'style'> & {
  label: string
  icon?: number
  prefix?: string
  error?: string
  valid: boolean
}) {
  const focused = useAnimatedValue(0)
  const tick = useAnimatedValue(0)
  useEffect(() => {
    Animated.spring(tick, {
      friction: 5,
      tension: 120,
      toValue: valid ? 1 : 0,
      useNativeDriver: true,
    }).start()
  }, [tick, valid])
  const light = (toValue: number) =>
    Animated.timing(focused, { duration: 180, toValue, useNativeDriver: true }).start()

  return (
    <View style={styles.fieldGroup}>
      <Label style={styles.fieldLabel}>{label}</Label>
      <View style={styles.field}>
        <Animated.View style={[styles.fieldLight, { opacity: focused }]} />
        {error !== undefined && <View style={styles.fieldError} />}
        {icon !== undefined && <Icon size={21} source={icon} tint={color.amber} />}
        {prefix !== undefined && <Label style={styles.prefix}>{prefix}</Label>}
        <TextInput
          accessibilityLabel={label}
          cursorColor={color.amber}
          maxFontSizeMultiplier={1.2}
          onBlur={() => light(0)}
          onFocus={() => light(1)}
          placeholderTextColor="#8F8974"
          style={styles.input}
          {...props}
        />
        <Animated.View style={[styles.tick, { opacity: tick, transform: [{ scale: tick }] }]}>
          <Icon size={13} source={require('./images/check.png')} tint={color.white} />
        </Animated.View>
      </View>
      {error !== undefined && (
        <Appear key={error}>
          <Text accessibilityLiveRegion="polite" style={styles.errorText}>
            {error}
          </Text>
        </Appear>
      )}
    </View>
  )
}

/** Title of a page, with road marks below it. */
export function Header({
  title,
  subtitle,
  onBack,
  right,
  children,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  right?: ReactNode
  children?: ReactNode
}) {
  const insets = useSafeAreaInsets()
  useBack(onBack)
  return (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.headerRow}>
        {onBack && (
          <Pressable
            accessibilityLabel="Back"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Icon size={24} source={require('./images/chevron.png')} tint={color.text} />
          </Pressable>
        )}
        <View style={styles.fill}>
          <Label accessibilityRole="header" style={styles.title}>
            {title}
          </Label>
          {subtitle !== undefined && <Label style={styles.subtitle}>{subtitle}</Label>}
        </View>
        {right}
      </View>
      {!children && (
        <View style={styles.marks}>
          <View style={[styles.mark, styles.markLong]} />
          <View style={[styles.mark, styles.markMiddle]} />
          <View style={styles.mark} />
        </View>
      )}
      {children}
    </View>
  )
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {title !== undefined && <Label style={styles.cardTitle}>{title}</Label>}
      {children}
    </View>
  )
}

/** A label with its value next to an icon. */
export function Row({ icon, label, value }: { icon: number; label: string; value: string }) {
  return (
    <View accessible style={styles.row}>
      <View style={styles.rowIcon}>
        <Icon size={21} source={icon} tint={color.amber} />
      </View>
      <View style={styles.fill}>
        <Label style={styles.rowLabel}>{label}</Label>
        <Label style={styles.rowValue}>{value}</Label>
      </View>
    </View>
  )
}

/** The yellow number plate of a commercial vehicle: MP 09 CZ 4412. */
export function Plate({ number }: { number: string }) {
  return (
    <View accessibilityLabel={`Vehicle number ${number}`} accessible style={styles.plate}>
      <View style={styles.plateBand}>
        <Text allowFontScaling={false} style={styles.plateCountry}>
          IND
        </Text>
      </View>
      <Label style={styles.plateNumber}>{number.match(/[A-Z]+|\d{1,2}(?=[A-Z])|\d+/g)?.join(' ')}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.65 },

  button: {
    alignItems: 'center',
    backgroundColor: '#ECE5D2',
    borderRadius: 18,
    height: 56,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  buttonActive: {
    backgroundColor: color.yellow, // where the gradient is not drawn, as in the browser preview
    experimental_backgroundImage: 'linear-gradient(100deg, #FFB300 0%, #FFC21A 50%, #FFD23F 100%)',
    inset: 0,
    position: 'absolute',
  },
  buttonGlow: {
    borderRadius: 18,
    boxShadow: `0px 10px 22px -4px ${color.yellow}8C`,
    inset: 0,
    position: 'absolute',
  },
  sweep: {
    backgroundColor: '#FFFFFF80',
    height: 160,
    left: 0,
    position: 'absolute',
    top: -50,
    width: 46,
  },
  buttonContent: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  buttonLabel: { color: color.text, fontSize: 16.5, fontWeight: '600' },

  fieldGroup: { gap: 7 },
  fieldLabel: { color: color.textMuted, fontSize: 13, fontWeight: '600' },
  field: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 11,
    height: 56,
    paddingHorizontal: 15,
  },
  fieldLight: {
    backgroundColor: color.white,
    borderColor: color.yellow,
    borderRadius: 17,
    borderWidth: 1.6,
    boxShadow: `0px 4px 16px ${color.yellow}40`,
    inset: -1,
    position: 'absolute',
  },
  fieldError: {
    borderColor: color.error,
    borderRadius: 17,
    borderWidth: 1.6,
    inset: -1,
    position: 'absolute',
  },
  prefix: { color: color.text, fontSize: 17, fontWeight: '600' },
  input: { color: color.text, flex: 1, fontSize: 16.5, fontWeight: '500', height: 54, padding: 0 },
  tick: {
    alignItems: 'center',
    backgroundColor: color.success,
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  errorText: { color: color.error, fontSize: 13, fontWeight: '600' },

  header: { backgroundColor: color.page, gap: 12, paddingBottom: 14, paddingHorizontal: 20 },
  headerRow: { alignItems: 'center', flexDirection: 'row', gap: 13, minHeight: 46 },
  back: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 23,
    boxShadow: '3px 0px 12px #3D30001F',
    height: 46,
    justifyContent: 'center',
    transform: [{ rotate: '90deg' }],
    width: 46,
  },
  marks: { flexDirection: 'row', gap: 6 },
  mark: { backgroundColor: color.yellow, borderRadius: 2.5, height: 5, width: 7 },
  markLong: { width: 36 },
  markMiddle: { width: 16 },
  title: { color: color.text, fontSize: 23, fontWeight: '700' },
  subtitle: { color: color.textMuted, fontSize: 14.5, marginTop: 1 },

  card: {
    backgroundColor: color.white,
    borderRadius: 22,
    boxShadow: '0px 6px 20px #3D300014',
    gap: 14,
    padding: 16,
  },
  cardTitle: { color: color.text, fontSize: 16, fontWeight: '700' },

  row: { alignItems: 'center', flexDirection: 'row', gap: 13 },
  rowIcon: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderRadius: 14,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  rowLabel: { color: color.textMuted, fontSize: 12.5 },
  rowValue: { color: color.text, fontSize: 16, fontWeight: '600' },

  plate: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: color.yellow,
    borderColor: color.text,
    borderRadius: 7,
    borderWidth: 1.5,
    flexDirection: 'row',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  plateBand: { backgroundColor: '#1746A2', height: 32, justifyContent: 'flex-end', padding: 3 },
  plateCountry: { color: color.white, fontSize: 7.5, fontWeight: '700' },
  plateNumber: {
    color: color.text,
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 1,
    paddingHorizontal: 9,
  },
})
