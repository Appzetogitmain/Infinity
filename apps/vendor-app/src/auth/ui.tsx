import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, Image, Pressable, StyleSheet, Text, TextInput, View, useAnimatedValue } from 'react-native'
import type { ImageSourcePropType, LayoutChangeEvent, TextInputInstance } from 'react-native'
import { ArrowLeft, Check, Phone, ShieldCheck } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { BrandLogo } from '../BrandLogo'
import { colors, fs, headerColors } from '../theme'

/** The look of the signed-out screens: a picture banner, a white sheet over its bottom edge, and the form on the sheet. */

/** How far the sheet covers the bottom of the banner. */
export const SHEET_OVERLAP = 28

const LEAF = 'M0 0 C-26 -18 -30 -58 0 -92 C30 -58 26 -18 0 0 Z'

/** A small bunch of leaves for a bottom corner of the banner. Decoration only. */
function Leaves({ right = false, bottom }: { right?: boolean; bottom: number }) {
  return (
    <View style={[styles.leaves, { bottom }, right ? styles.leavesRight : styles.leavesLeft]}>
      <Svg height={132} viewBox="0 0 96 132" width={96}>
        <G transform="translate(6 130) rotate(8)"><Path d={LEAF} fill={colors.accent} fillOpacity={0.75} /></G>
        <G transform="translate(8 132) rotate(48) scale(0.9)"><Path d={LEAF} fill={colors.accent} fillOpacity={0.5} /></G>
        <G transform="translate(4 128) rotate(-18) scale(0.7)"><Path d={LEAF} fill={colors.accent} /></G>
      </Svg>
    </View>
  )
}

/**
 * The banner at the top: a picture that fades into the midnight of the app, with the title over it.
 * `height` is the least height of the whole banner. `left` is the first screen's form: a large title on the left.
 */
export function Hero({ image, title, subtitle, height, overlap = SHEET_OVERLAP, icon: Icon, left = false, rounded = false, leaves = false, onBack }: {
  image: ImageSourcePropType
  title: string
  subtitle: string
  height: number
  overlap?: number
  icon?: LucideIcon | undefined
  left?: boolean
  rounded?: boolean
  leaves?: boolean
  /** Shows the round back arrow. */
  onBack?: (() => void) | undefined
}) {
  const { top } = useSafeAreaInsets()
  const id = `h${useId().replace(/\W/g, '')}`
  return (
    <View style={[styles.hero, { minHeight: height, paddingBottom: overlap + 18, paddingTop: top + 14 }, rounded && styles.heroRounded, left && styles.heroLeft]}>
      {/* Its own layer: a size of 100% straight inside the banner leaves out the padding of the banner on a phone. */}
      <View style={StyleSheet.absoluteFill}>
        <Image accessibilityIgnoresInvertColors source={image} style={styles.heroImage} />
        {/* Dark at the top for the status bar, midnight at the bottom so the title can be read over any picture. */}
        <Svg height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 10 10" width="100%">
          <Defs>
            <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={colors.deep} stopOpacity={0.6} />
              <Stop offset="0.26" stopColor={colors.deep} stopOpacity={0.1} />
              <Stop offset="0.64" stopColor={headerColors[0]} stopOpacity={0.74} />
              <Stop offset="1" stopColor={headerColors[0]} stopOpacity={0.97} />
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${id})`} height="10" width="10" />
        </Svg>
      </View>
      {leaves && <Leaves bottom={overlap - 22} />}
      {leaves && <Leaves bottom={overlap - 22} right />}
      <View style={styles.heroSpace} />
      <BrandLogo />
      {Icon && <Icon color={colors.white} size={44} strokeWidth={1.8} />}
      <Text accessibilityRole="header" style={[styles.heroTitle, left && styles.heroTitleLeft]}>{title}</Text>
      <Text style={[styles.heroSubtitle, left && styles.heroSubtitleLeft]}>{subtitle}</Text>
      <View style={styles.heroBar} />
      {onBack && (
        <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={onBack} style={({ pressed }) => [styles.back, { top: top + 10 }, pressed && styles.pressed]}>
          <ArrowLeft color={colors.white} size={22} />
        </Pressable>
      )}
    </View>
  )
}

/** The soft waves along the bottom of a screen or sheet. Decoration only: it never takes a touch. */
export function Waves({ height = 64 }: { height?: number }) {
  return (
    <View style={[styles.waves, { height }]}>
      <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 360 64" width="100%">
        <Path d="M0 18 C44 8 68 46 124 50 C158 53 180 60 190 64 L0 64 Z" fill={colors.accent} opacity={0.16} />
        <Path d="M0 40 C40 30 70 56 118 64 L0 64 Z" fill={colors.accent} opacity={0.16} />
        <Path d="M360 14 C312 6 292 44 238 48 C202 51 178 60 164 64 L360 64 Z" fill={colors.accent} opacity={0.16} />
        <Path d="M360 38 C322 30 290 58 244 64 L360 64 Z" fill={colors.accent} opacity={0.14} />
      </Svg>
    </View>
  )
}

/** The white sheet with round top corners that covers the bottom of the banner. `bottom` is the phone's bottom edge. */
export function Sheet({ bottom, onLayout, children }: { bottom: number; onLayout?: ((event: LayoutChangeEvent) => void) | undefined; children: ReactNode }) {
  return (
    <View onLayout={onLayout} style={[styles.sheet, { paddingBottom: bottom + 24 }]}>
      <Waves />
      {children}
    </View>
  )
}

const stepNames = ['Mobile number', 'Code'] as const

/** Short bars at the top of a screen: one for each step of the flow, the step in view is the long one. */
export function Steps({ at }: { at: 0 | 1 }) {
  return (
    <View accessibilityLabel={`Step ${at + 1} of ${stepNames.length}: ${stepNames[at]}`} accessibilityRole="progressbar" accessible style={styles.steps}>
      {stepNames.map((name, i) => (
        <View key={name} style={[styles.stepBar, i <= at && styles.stepBarDone, i === at && styles.stepBarNow]} />
      ))}
    </View>
  )
}

/** An icon on a round background. */
export function IconCircle({ size, solid = false, children }: { size: number; solid?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.circle, { backgroundColor: solid ? colors.primary : colors.soft, borderRadius: size / 2, height: size, width: size }]}>
      {children}
    </View>
  )
}

/** The heading of a step. With an icon the two lines stand beside it. */
export function StepTitle({ icon: Icon, title, children }: { icon?: LucideIcon | undefined; title: string; children: ReactNode }) {
  if (!Icon) {
    return (
      <View>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{children}</Text>
      </View>
    )
  }
  return (
    <View style={styles.titleRow}>
      <IconCircle size={52}>
        <Icon color={colors.accent} size={26} />
      </IconCircle>
      <View style={styles.fill}>
        <Text accessibilityRole="header" style={[styles.title, styles.titleStrong]}>{title}</Text>
        <Text style={[styles.sub, styles.subTight]}>{children}</Text>
      </View>
    </View>
  )
}

/** Keeps the 10 digits of what was typed or pasted: "+91 98765 43210" and "098765 43210" both give 9876543210. */
export const phoneDigits = (text: string) => text.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '').slice(0, 10)

/** "98765 43210", as it is read aloud. */
export const prettyPhone = (phone: string) => `${phone.slice(0, 5)} ${phone.slice(5)}`.trim()

/** The mobile number box: a phone icon, the fixed +91, then the 10 digits. `error` is shown under it. */
export function PhoneField({ value, onChange, error, onSubmit }: {
  value: string
  onChange: (phone: string) => void
  error: string
  onSubmit: () => void
}) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={styles.phoneWrap}>
      <View style={[styles.phoneBox, focused && styles.boxFocused, error !== '' && styles.boxError]}>
        <Phone color={focused ? colors.accent : colors.textSecondary} size={20} strokeWidth={2.2} />
        <Text style={styles.phoneCode}>+91</Text>
        <View style={styles.phoneLine} />
        <TextInput
          accessibilityLabel="Mobile number"
          autoComplete="tel-national"
          keyboardType="number-pad"
          onBlur={() => setFocused(false)}
          onChangeText={(text) => onChange(phoneDigits(text))}
          onFocus={() => setFocused(true)}
          onSubmitEditing={onSubmit}
          placeholder="10-digit mobile number"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          selectionColor={colors.accent}
          style={styles.phoneInput}
          textContentType="telephoneNumber"
          value={value}
        />
      </View>
      {error !== '' && <ErrorText>{error}</ErrorText>}
    </View>
  )
}

/**
 * The code in separate boxes. One hidden field lies over all of them, so typing moves from box to box by itself,
 * a pasted code fills every box, and the phone can offer the code from the SMS.
 * `shake` is a number that grows with every refused code: the boxes shake each time it changes.
 */
export function CodeBoxes({ value, onChange, length, error, shake, onSubmit }: {
  value: string
  onChange: (code: string) => void
  length: number
  error: boolean
  shake: number
  onSubmit: () => void
}) {
  const input = useRef<TextInputInstance>(null)
  const move = useAnimatedValue(0)

  useEffect(() => {
    if (!shake) return
    const moves = Animated.sequence(
      [-8, 8, -6, 6, -3, 0].map((toValue) => Animated.timing(move, { duration: 50, toValue, useNativeDriver: true }))
    )
    moves.start()
    return () => moves.stop()
  }, [shake, move])

  // After the screen has changed, so the keyboard opens over the finished screen.
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 250)
    return () => clearTimeout(timer)
  }, [])

  const take = (text: string) => {
    const digits = text.replace(/\D/g, '')
    // A whole code pasted after the digits already typed replaces them.
    const added = digits.startsWith(value) ? digits.slice(value.length) : ''
    onChange((added.length >= length ? added : digits).slice(0, length))
  }
  const now = Math.min(value.length, length - 1)

  return (
    <Animated.View style={{ transform: [{ translateX: move }] }}>
      <View aria-hidden style={styles.boxes}>
        {Array.from({ length }, (_, i) => (
          <View key={i} style={[styles.codeBox, i < value.length && styles.codeBoxFilled, i === now && styles.codeBoxNow, error && styles.codeBoxError]}>
            <Text maxFontSizeMultiplier={1.2} style={styles.digit}>{value[i] ?? ''}</Text>
          </View>
        ))}
      </View>
      {/* Over the boxes, so a tap on any box opens the keyboard. It has no length limit: a pasted "123 456" must arrive whole. */}
      <TextInput
        accessibilityLabel={`${length}-digit code`}
        autoComplete="sms-otp"
        caretHidden
        keyboardType="number-pad"
        onChangeText={take}
        onSubmitEditing={onSubmit}
        ref={input}
        returnKeyType="done"
        selectionColor="transparent"
        style={styles.codeInput}
        textContentType="oneTimeCode"
        value={value}
      />
    </Animated.View>
  )
}

/** A message in red. It is read aloud when it appears. */
export const ErrorText = ({ center = false, children }: { center?: boolean; children: string }) => (
  <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[styles.error, center && styles.centerText]}>{children}</Text>
)

/** The box that must be ticked before a code is sent. */
export function TermsCheck({ checked, onChange, disabled = false }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => onChange(!checked)}
      style={styles.terms}
    >
      <View style={[styles.check, checked && styles.checkOn]}>
        {checked && <Check color={colors.white} size={14} strokeWidth={3} />}
      </View>
      <Text style={styles.termsText}>
        I agree to the <Text style={styles.termsName}>Terms & Conditions</Text> and <Text style={styles.termsName}>Privacy Policy</Text>
      </Text>
    </Pressable>
  )
}

/** A grey note with a shield, such as what happens after the code. */
export const TrustNote = ({ children }: { children: string }) => (
  <View style={styles.trust}>
    <ShieldCheck color={colors.textSecondary} size={24} />
    <Text style={styles.trustText}>{children}</Text>
  </View>
)

/** The time left before another code can be asked for. */
export const TimerPill = ({ seconds }: { seconds: number }) => (
  <View style={styles.timer}>
    <Text style={styles.timerText}>
      Resend code in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </Text>
  </View>
)

/** Puts a link or a pill in the middle of the sheet. */
export const Centered = ({ children }: { children: ReactNode }) => <View style={styles.centered}>{children}</View>

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  centerText: { textAlign: 'center' },
  centered: { flexDirection: 'row', justifyContent: 'center', marginTop: 8 },

  hero: { alignItems: 'center', backgroundColor: headerColors[0], overflow: 'hidden', paddingHorizontal: 24 },
  heroRounded: { borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  heroLeft: { alignItems: 'stretch' },
  heroImage: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  heroSpace: { flexGrow: 1 },
  heroTitle: {
    color: colors.white,
    fontSize: fs.amount,
    fontWeight: '700',
    marginTop: 10,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 6,
  },
  heroTitleLeft: { fontSize: 28, lineHeight: 34, textAlign: 'left' },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: fs.body,
    lineHeight: 19,
    marginTop: 6,
    maxWidth: 290,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 5,
  },
  heroSubtitleLeft: { fontSize: fs.card, lineHeight: 20, maxWidth: '100%', textAlign: 'left' },
  heroBar: { alignSelf: 'center', backgroundColor: colors.accent, borderRadius: 2, height: 4, marginTop: 12, width: 46 },
  back: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    left: 16,
    position: 'absolute',
    width: 38,
  },
  leaves: { pointerEvents: 'none', position: 'absolute' },
  leavesLeft: { left: 0 },
  leavesRight: { right: 0, transform: [{ scaleX: -1 }] },
  waves: { bottom: 0, left: 0, pointerEvents: 'none', position: 'absolute', right: 0 },

  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    flexGrow: 1,
    marginTop: -SHEET_OVERLAP,
    overflow: 'hidden',
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  steps: { alignSelf: 'center', flexDirection: 'row', gap: 5 },
  stepBar: { backgroundColor: colors.border, borderRadius: 3, height: 5, width: 14 },
  stepBarDone: { backgroundColor: colors.accent },
  stepBarNow: { width: 28 },
  circle: { alignItems: 'center', justifyContent: 'center' },

  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  title: { color: colors.text, fontSize: fs.section, fontWeight: '600' },
  titleStrong: { fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: fs.body, lineHeight: 19, marginTop: 6 },
  subTight: { fontSize: fs.secondary, lineHeight: 17, marginTop: 3 },

  phoneWrap: { marginTop: 18 },
  phoneBox: {
    alignItems: 'center',
    backgroundColor: colors.surfaceLight,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 18,
  },
  boxFocused: { borderColor: colors.accent },
  boxError: { borderColor: colors.danger },
  phoneCode: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  phoneLine: { backgroundColor: colors.border, height: 22, width: 1 },
  phoneInput: { color: colors.text, flex: 1, fontSize: fs.card, fontWeight: '600', letterSpacing: 0.5, minHeight: 48, outlineWidth: 0, padding: 0 },
  error: { color: colors.danger, fontSize: fs.secondary, lineHeight: 17, marginTop: 6 },

  boxes: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  codeBox: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1.5,
    flex: 1,
    height: 54,
    justifyContent: 'center',
    maxWidth: 52,
  },
  codeBoxFilled: { borderColor: colors.accent },
  codeBoxNow: { backgroundColor: colors.soft, borderColor: colors.accent },
  codeBoxError: { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
  digit: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
  // Some Android keyboards draw the typed text in spite of the clear colour: at this size it cannot be seen behind the boxes.
  codeInput: { color: 'transparent', fontSize: 1, inset: 0, opacity: 0.02, outlineWidth: 0, position: 'absolute' },

  terms: { alignItems: 'flex-start', flexDirection: 'row', gap: 14, marginTop: 18, paddingHorizontal: 8 },
  check: {
    alignItems: 'center',
    borderColor: colors.textMuted,
    borderRadius: 7,
    borderWidth: 2,
    height: 24,
    justifyContent: 'center',
    marginTop: 2,
    width: 24,
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  termsText: { color: colors.textSecondary, flex: 1, fontSize: fs.secondary, lineHeight: 18 },
  termsName: { color: colors.text, fontWeight: '700' },

  trust: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 16, flexDirection: 'row', gap: 14, marginTop: 18, paddingHorizontal: 18, paddingVertical: 14 },
  trustText: { color: colors.textSecondary, flex: 1, fontSize: fs.secondary, lineHeight: 17 },
  timer: { backgroundColor: colors.soft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  timerText: { color: colors.accent, fontSize: fs.secondary, fontWeight: '600' },
})
