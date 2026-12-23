import type { ReactNode } from 'react'
import {
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native'
import { colors, fontSize, radius, spacing } from '../tokens'

const tones = {
  body: colors.text,
  muted: colors.textMuted,
  danger: colors.danger,
  success: colors.success,
}

export function Text({
  tone = 'body',
  size = 'body',
  children,
}: {
  tone?: keyof typeof tones
  size?: keyof typeof fontSize
  children: ReactNode
}) {
  return (
    <NativeText
      accessibilityRole={size === 'title' ? 'header' : undefined}
      style={[{ color: tones[tone], fontSize: fontSize[size] }, size === 'title' && styles.title]}
    >
      {children}
    </NativeText>
  )
}

export function Button({
  label,
  onPress,
  disabled = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed && styles.buttonPressed,
        disabled && styles.disabled,
      ]}
    >
      <NativeText style={styles.buttonLabel}>{label}</NativeText>
    </Pressable>
  )
}

export function Input({
  label,
  error,
  ...props
}: Omit<TextInputProps, 'style'> & { label: string; error?: string }) {
  return (
    <View style={styles.field}>
      <Text size="caption">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error !== undefined && styles.inputError]}
        {...props}
      />
      {error !== undefined && (
        <Text size="caption" tone="danger">
          {error}
        </Text>
      )}
    </View>
  )
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text size="title">{title}</Text>
      {children}
    </View>
  )
}

export function Screen({ children }: { children: ReactNode }) {
  return <View style={styles.screen}>{children}</View>
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: spacing.md },
  title: { fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.md,
  },
  button: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  buttonPressed: { backgroundColor: colors.primaryPressed },
  disabled: { opacity: 0.5 },
  buttonLabel: { color: colors.onPrimary, fontSize: fontSize.body, fontWeight: '600' },
  field: { gap: spacing.xs },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.text,
    fontSize: fontSize.body,
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  inputError: { borderColor: colors.danger },
})
