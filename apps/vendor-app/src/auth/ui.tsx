import { useEffect, useRef, useState } from 'react'
import { Animated, Pressable, StyleSheet, Text, TextInput, View, useAnimatedValue } from 'react-native'
import type { TextInputInstance } from 'react-native'
import { Check } from 'lucide-react-native'
import { colors, fs } from '../theme'

/** The parts of the login that no other page needs. */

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
      <Text style={styles.label}>Mobile number</Text>
      <View style={[styles.phoneBox, focused && styles.boxFocused, error !== '' && styles.boxError]}>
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
          placeholder="98765 43210"
          placeholderTextColor="#7C8798"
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

/** The time left before another code can be asked for. */
export const Countdown = ({ seconds }: { seconds: number }) => (
  <Text style={styles.countdown}>
    Resend code in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
  </Text>
)

const styles = StyleSheet.create({
  centerText: { textAlign: 'center' },
  phoneWrap: { gap: 7 },
  label: { color: colors.text, fontSize: fs.card, fontWeight: '600', lineHeight: 19 },
  phoneBox: { alignItems: 'center', backgroundColor: colors.surface, borderColor: '#D5DAE1', borderRadius: 16, borderWidth: 1.5, flexDirection: 'row', gap: 12, minHeight: 58, paddingHorizontal: 16 },
  boxFocused: { borderColor: colors.accent },
  boxError: { borderColor: colors.danger },
  phoneCode: { color: colors.text, fontSize: 18, fontWeight: '700' },
  phoneLine: { backgroundColor: '#D5DAE1', height: 24, width: 1 },
  phoneInput: { color: colors.text, flex: 1, fontSize: 18, fontWeight: '600', letterSpacing: 0.6, minHeight: 54, minWidth: 0, outlineWidth: 0, padding: 0 },
  error: { color: colors.danger, fontSize: fs.body, lineHeight: 18 },

  boxes: { flexDirection: 'row', gap: 9 },
  codeBox: { alignItems: 'center', backgroundColor: colors.surface, borderColor: '#D5DAE1', borderRadius: 14, borderWidth: 1.5, flex: 1, height: 60, justifyContent: 'center' },
  codeBoxFilled: { borderColor: colors.textSecondary },
  codeBoxNow: { borderColor: colors.accent, borderWidth: 2 },
  codeBoxError: { backgroundColor: '#FFF7F7', borderColor: colors.danger },
  digit: { color: colors.text, fontSize: 23, fontWeight: '700' },
  // Some Android keyboards draw the typed text in spite of the clear colour: at this size it cannot be seen behind the boxes.
  codeInput: { color: 'transparent', fontSize: 1, inset: 0, opacity: 0.02, outlineWidth: 0, position: 'absolute' },

  terms: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  check: { alignItems: 'center', borderColor: colors.textMuted, borderRadius: 7, borderWidth: 2, height: 24, justifyContent: 'center', width: 24 },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  termsText: { color: colors.textSecondary, flex: 1, fontSize: fs.body, lineHeight: 19 },
  termsName: { color: colors.text, fontWeight: '600' },
  countdown: { color: colors.textSecondary, fontSize: fs.card, lineHeight: 20 },
})
