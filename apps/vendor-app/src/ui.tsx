import { useId } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text as NativeText, TextInput, View,
} from 'react-native'
import type { TextInputProps } from 'react-native'
import { ArrowLeft } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { colors, fs, headerColors, shadow } from './theme'

/** Fills its parent with the header's gradient. */
export function Gradient() {
  const id = `g${useId().replace(/\W/g, '')}`
  return (
    <Svg height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 40" width="100%">
      <Defs>
        <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1">
          <Stop offset="0" stopColor={headerColors[0]} />
          <Stop offset="1" stopColor={headerColors[1]} />
        </LinearGradient>
      </Defs>
      <Rect fill={`url(#${id})`} height="40" width="100" />
      <Path d="M0,34 C28,6 58,40 100,2 L100,0 L52,0 C40,18 18,24 0,20 Z" fill="rgba(255,255,255,0.045)" />
      <Path d="M0,38 C30,20 62,42 100,14" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="0.6" />
    </Svg>
  )
}

/** A page under the teal bar. The content scrolls, and moves up for the keyboard. */
export function Page({
  title,
  onBack,
  header,
  tail,
  bar,
  float,
  children,
}: {
  title: string
  onBack?: () => void
  /** Replaces the title, for the home page. */
  header?: ReactNode
  /** Extra content inside the bar, such as filter chips. */
  tail?: ReactNode
  /** Stays at the bottom of the screen. */
  bar?: ReactNode
  /** Stays above the content, such as an add button. */
  float?: ReactNode
  children: ReactNode
}) {
  const { top, bottom } = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.page}>
      <View style={[styles.header, { paddingTop: top + 8 }]}>
        <Gradient />
        {header ?? (
          <View style={styles.titleRow}>
            {onBack && (
              <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={onBack} style={styles.round}>
                <ArrowLeft color={colors.white} size={20} />
              </Pressable>
            )}
            <NativeText accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</NativeText>
          </View>
        )}
        {tail}
      </View>
      <View style={styles.fill}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: (bar ? 0 : bottom) + (float ? 88 : 24) }]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {float}
      </View>
      {bar && <View style={[styles.barWrap, { paddingBottom: Math.max(bottom, 10) }]}>{bar}</View>}
    </KeyboardAvoidingView>
  )
}

/** The floating bar with the main pages. */
export function Tabs<T extends string>({ tabs, value, onChange, badges }: { tabs: readonly (readonly [T, string, LucideIcon])[]; value: T; onChange: (tab: T) => void; badges?: Partial<Record<T, number>> }) {
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(([id, label, Icon]) => {
        const on = id === value
        const tint = on ? colors.white : 'rgba(255,255,255,0.65)'
        const badge = badges?.[id] ?? 0
        return (
          <Pressable accessibilityLabel={label} accessibilityRole="tab" accessibilityState={{ selected: on }} key={id} onPress={() => onChange(id)} style={[styles.tab, on && styles.tabOn]}>
            <View>
              <Icon color={tint} size={22} strokeWidth={on ? 2.5 : 2} />
              {badge > 0 && (
                <View style={styles.badge}>
                  <NativeText style={styles.badgeText}>{badge > 9 ? '9+' : badge}</NativeText>
                </View>
              )}
            </View>
            <NativeText maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.tabText, { color: tint }]}>{label}</NativeText>
          </Pressable>
        )
      })}
    </View>
  )
}

const tones = { body: colors.text, muted: colors.textSecondary, danger: colors.danger, success: colors.success }
const sizes = { caption: fs.secondary, body: fs.card, title: fs.title }

export const Text = ({ tone = 'body', size = 'body', children }: { tone?: keyof typeof tones; size?: keyof typeof sizes; children: ReactNode }) => (
  <NativeText style={[{ color: tones[tone], fontSize: sizes[size] }, size === 'title' && styles.bold]}>{children}</NativeText>
)

export function Button({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.pressed]}
    >
      <NativeText style={styles.buttonText}>{label}</NativeText>
    </Pressable>
  )
}

export function Input({ label, error, ...props }: Omit<TextInputProps, 'style'> & { label: string; error?: string }) {
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.textMuted} style={[styles.input, error ? styles.inputError : null]} {...props} />
      {error ? <Text size="caption" tone="danger">{error}</Text> : null}
    </View>
  )
}

/** A white card. With `onPress` the whole card is a button. */
export function Box({ children, onPress, alert }: { children: ReactNode; onPress?: () => void; alert?: boolean }) {
  const style = [styles.box, alert && styles.boxAlert]
  if (!onPress) return <View style={style}>{children}</View>
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...style, pressed && styles.pressed]}>
      {children}
    </Pressable>
  )
}

export const Row = ({ children }: { children: ReactNode }) => <View style={styles.row}>{children}</View>
export const Fill = ({ children }: { children: ReactNode }) => <View style={styles.fill}>{children}</View>
export const Strong = ({ children }: { children: ReactNode }) => <NativeText style={styles.strong}>{children}</NativeText>

export function Link({ label, onPress, danger = false, disabled = false }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [styles.link, (pressed || disabled) && styles.pressed]}
    >
      <NativeText style={[styles.linkText, danger && styles.dangerText]}>{label}</NativeText>
    </Pressable>
  )
}

/** Chips next to each other. More than one can be on when `value` is a list. `dark` is for the teal bar. */
export function Choices<T extends string>({ label, options, value, onPress, dark }: { label: string; options: readonly (readonly [T, string])[]; value: T | readonly T[] | undefined; onPress: (id: T) => void; dark?: boolean }) {
  const isOn = (id: T) => (Array.isArray(value) ? value.includes(id) : id === value)
  const chips = options.map(([id, name]) => (
      <Pressable
        accessibilityLabel={`${label}: ${name}`}
        accessibilityRole="button"
        accessibilityState={{ selected: isOn(id) }}
        key={id}
        onPress={() => onPress(id)}
        style={[styles.chip, dark && styles.chipDark, isOn(id) && (dark ? styles.chipDarkOn : styles.chipOn)]}
      >
        <NativeText style={[styles.chipText, dark && styles.chipTextDark, isOn(id) && (dark ? styles.chipTextDarkOn : styles.chipTextOn)]}>{name}</NativeText>
      </Pressable>
    ))
  return (
    <View style={styles.field}>
      {!dark && <NativeText style={styles.label}>{label}</NativeText>}
      {dark ? (
        // In the teal bar the chips stay on one line and scroll sideways.
        <ScrollView contentContainerStyle={styles.chipLine} horizontal showsHorizontalScrollIndicator={false}>
          {chips}
        </ScrollView>
      ) : (
        <View style={styles.choices}>{chips}</View>
      )}
    </View>
  )
}

export const Toggle = ({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) => (
  <Switch
    accessibilityLabel={label}
    disabled={disabled}
    onValueChange={onChange}
    thumbColor={colors.white}
    trackColor={{ false: '#CBD5E1', true: colors.primary }}
    value={value}
  />
)

export const Loading = () => (
  <View accessibilityLabel="Loading" accessible style={styles.notice}>
    <ActivityIndicator color={colors.primary} size="large" />
  </View>
)

export const Failed = ({ error, onRetry }: { error: string; onRetry: () => void }) => (
  <View style={styles.notice}>
    <Text tone="danger">{error}</Text>
    <Button label="Try again" onPress={onRetry} />
  </View>
)

export function Empty({ children, icon: Icon }: { children: string; icon?: LucideIcon }) {
  return (
    <View style={styles.notice}>
      {Icon && (
        <View style={styles.emptyArt}>
          <Icon color={colors.primary} size={34} />
        </View>
      )}
      <NativeText style={styles.emptyText}>{children}</NativeText>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontWeight: '700' },
  page: { backgroundColor: colors.bg, flex: 1 },
  header: {
    backgroundColor: headerColors[0],
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    gap: 10,
    overflow: 'hidden',
    paddingBottom: 14,
    paddingHorizontal: 16,
  },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  title: { color: colors.white, flex: 1, fontSize: fs.title, fontWeight: '700' },
  round: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 21,
    borderWidth: 1,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  content: { gap: 12, padding: 16 },
  barWrap: { paddingHorizontal: 16, paddingTop: 8 },
  tabs: { backgroundColor: headerColors[0], borderRadius: 26, flexDirection: 'row', height: 68, paddingHorizontal: 6, paddingVertical: 7 },
  tab: { alignItems: 'center', borderRadius: 20, flex: 1, gap: 3, justifyContent: 'center' },
  tabOn: { backgroundColor: 'rgba(255,255,255,0.1)' },
  tabText: { fontSize: fs.meta, fontWeight: '600' },
  badge: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 9,
    height: 17,
    justifyContent: 'center',
    minWidth: 17,
    position: 'absolute',
    right: -10,
    top: -6,
  },
  badgeText: { color: colors.white, fontSize: fs.meta, fontWeight: '700' },
  button: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 22, justifyContent: 'center', minHeight: 44, paddingHorizontal: 24 },
  buttonText: { color: colors.white, fontSize: fs.body, fontWeight: '600' },
  field: { gap: 4 },
  label: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: fs.card,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  inputError: { borderColor: colors.danger },
  box: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, gap: 8, padding: 14, ...shadow },
  boxAlert: { borderColor: '#F3B1B1' },
  pressed: { opacity: 0.55 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  strong: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  link: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 32 },
  linkText: { color: colors.primary, fontSize: fs.body, fontWeight: '600' },
  dangerText: { color: colors.danger },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipLine: { gap: 8 },
  chip: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 18, borderWidth: 1, height: 36, justifyContent: 'center', paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.deep, borderColor: colors.deep },
  chipDark: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.2)' },
  chipDarkOn: { backgroundColor: colors.white, borderColor: colors.white },
  chipText: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  chipTextOn: { color: colors.white },
  chipTextDark: { color: 'rgba(255,255,255,0.92)' },
  chipTextDarkOn: { color: colors.deep },
  notice: { alignItems: 'stretch', gap: 12, paddingHorizontal: 24, paddingVertical: 36 },
  emptyArt: { alignItems: 'center', alignSelf: 'center', backgroundColor: colors.soft, borderRadius: 42, height: 84, justifyContent: 'center', width: 84 },
  emptyText: { color: colors.textSecondary, fontSize: fs.body, textAlign: 'center' },
})
