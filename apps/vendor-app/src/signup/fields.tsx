import { useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import type { TextInputInstance, TextInputProps } from 'react-native'
import { Check } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { colors, fs } from '../theme'

/** The parts of the login and sign-up forms. They are larger than those of the business pages, which are used every day. */

/** The question a step asks, with a line about it. */
export const Question = ({ children, about }: { children: string; about: string }) => (
  <View style={styles.intro}>
    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={styles.question}>{children}</Text>
    <Text style={styles.about}>{about}</Text>
  </View>
)

/** Fields that belong together, under their name. */
export const Group = ({ title, about, children }: { title: string; about?: string; children: ReactNode }) => (
  <View style={styles.group}>
    <View style={styles.groupTop}>
      <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>
      {about ? <Text style={styles.about}>{about}</Text> : null}
    </View>
    {children}
  </View>
)

/** One field: its name above, an icon inside, and what is wrong with it below. */
export function Field({ label, optional = false, error, icon: Icon, ref, ...props }: Omit<TextInputProps, 'style'> & {
  label: string
  optional?: boolean
  error?: string | undefined
  icon?: LucideIcon
  ref?: Ref<TextInputInstance>
}) {
  const [isFocused, setFocused] = useState(false)
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {optional && <Text style={styles.optional}>  Optional</Text>}
      </Text>
      <View style={[styles.box, props.multiline && styles.boxTall, isFocused && styles.boxFocused, error ? styles.boxError : null]}>
        {Icon && <Icon color={error ? colors.danger : isFocused ? colors.accent : colors.textSecondary} size={20} />}
        <TextInput
          accessibilityLabel={optional ? `${label}, optional` : label}
          onBlur={() => setFocused(false)}
          onFocus={() => setFocused(true)}
          placeholderTextColor={PLACEHOLDER}
          ref={ref}
          selectionColor={colors.accent}
          style={[styles.input, props.multiline && styles.inputTall]}
          {...props}
        />
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  )
}

/** Several answers to one question. The chosen ones have a tick. */
export function Ticks({ label, options, value, onPress, error }: {
  label: string
  options: readonly string[]
  value: readonly string[]
  onPress: (option: string) => void
  error?: string | undefined
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.ticks}>
        {options.map((option) => {
          const isOn = value.includes(option)
          return (
            <Pressable
              accessibilityLabel={option}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isOn }}
              key={option}
              onPress={() => onPress(option)}
              style={({ pressed }) => [styles.tick, isOn && styles.tickOn, pressed && styles.pressed]}
            >
              {isOn && <Check color={colors.white} size={15} strokeWidth={3} />}
              <Text style={[styles.tickText, isOn && styles.tickTextOn]}>{option}</Text>
            </Pressable>
          )
        })}
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  )
}

/** The one main button of a step. `problem` stands above it, so it is seen wherever the page is scrolled to. */
export function Action({ label, onPress, disabled = false, busy = false, problem = '' }: {
  label: string
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  problem?: string
}) {
  return (
    <View style={styles.actionWrap}>
      {problem !== '' && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.error}>{problem}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy, disabled: disabled || busy }}
        disabled={disabled || busy}
        onPress={onPress}
        style={({ pressed }) => [styles.action, disabled && !busy && styles.actionOff, pressed && styles.pressed]}
      >
        {busy && <ActivityIndicator color={colors.white} size="small" />}
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.actionText, disabled && !busy && styles.actionTextOff]}>{label}</Text>
      </Pressable>
    </View>
  )
}

/** Who is logged in, with the way out. */
export const SignedIn = ({ phone, onLogout }: { phone: string; onLogout: () => void }) => (
  <View style={styles.signedIn}>
    <Text style={[styles.about, styles.fill]}>Logged in as +91 {phone}</Text>
    <Pressable accessibilityRole="button" hitSlop={12} onPress={onLogout}>
      <Text style={styles.logout}>Log out</Text>
    </Pressable>
  </View>
)

const PLACEHOLDER = '#7C8798'
const EDGE = '#D5DAE1'

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.75 },
  intro: { gap: 4, paddingBottom: 4, paddingTop: 8 },
  question: { color: colors.text, fontSize: 24, fontWeight: '800', lineHeight: 30 },
  about: { color: colors.textSecondary, fontSize: fs.card, lineHeight: 20 },
  group: { gap: 16, paddingTop: 12 },
  groupTop: { gap: 2 },
  groupTitle: { color: colors.text, fontSize: 17, fontWeight: '800', lineHeight: 23 },

  field: { gap: 7 },
  label: { color: colors.text, fontSize: fs.card, fontWeight: '600', lineHeight: 19 },
  optional: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '400' },
  box: { alignItems: 'center', backgroundColor: colors.surface, borderColor: EDGE, borderRadius: 14, borderWidth: 1.5, flexDirection: 'row', gap: 11, minHeight: 54, paddingHorizontal: 15 },
  boxTall: { alignItems: 'flex-start' },
  boxFocused: { borderColor: colors.accent },
  boxError: { backgroundColor: '#FFF7F7', borderColor: colors.danger },
  input: { color: colors.text, flex: 1, fontSize: 16, minHeight: 50, minWidth: 0, outlineWidth: 0, padding: 0 },
  inputTall: { minHeight: 96, paddingVertical: 14, textAlignVertical: 'top' },
  error: { color: colors.danger, fontSize: fs.body, lineHeight: 18 },

  ticks: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  tick: { alignItems: 'center', backgroundColor: colors.surface, borderColor: EDGE, borderRadius: 13, borderWidth: 1.5, flexDirection: 'row', gap: 6, minHeight: 42, paddingHorizontal: 14 },
  tickOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tickText: { color: colors.text, fontSize: fs.card, fontWeight: '500' },
  tickTextOn: { color: colors.white, fontWeight: '600' },

  actionWrap: { gap: 8 },
  action: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 16, flexDirection: 'row', gap: 10, justifyContent: 'center', minHeight: 54, paddingHorizontal: 20 },
  actionOff: { backgroundColor: '#E8EAEE' },
  actionText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  actionTextOff: { color: '#667085' },
  signedIn: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 12, marginTop: 12, paddingTop: 16 },
  logout: { color: colors.danger, fontSize: fs.card, fontWeight: '600' },
})
