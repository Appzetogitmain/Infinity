import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Modal, Pressable, View } from 'react-native'
import { t } from './language'
import { Label, color, themed, tone } from './ui'

/** Popup in the middle of the screen. Stays above the keyboard. */
export function Popup({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string
  subtitle: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
    >
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <Pressable accessibilityLabel={t('Close')} onPress={onClose} style={styles.backdrop} />
        <View style={styles.box}>
          <Label accessibilityRole="header" style={styles.title}>
            {title}
          </Label>
          <Label numberOfLines={2} style={styles.subtitle}>
            {subtitle}
          </Label>
          {children}
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
          >
            <Label style={styles.cancelText}>Cancel</Label>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = themed(() => ({
  screen: { flex: 1, justifyContent: 'center', padding: 24 },
  backdrop: { backgroundColor: tone('#04201D99'), inset: 0, position: 'absolute' },
  pressed: { opacity: 0.7 },
  box: {
    backgroundColor: color.white,
    borderRadius: 24,
    boxShadow: `0px 12px 32px ${tone('#04403A40')}`,
    paddingBottom: 8,
    paddingHorizontal: 20,
    paddingTop: 22,
  },
  title: { color: '#00002B', fontSize: 20, fontWeight: '800' },
  subtitle: { color: color.textMuted, fontSize: 13.5, marginTop: 2 },
  cancel: { alignItems: 'center', height: 48, justifyContent: 'center' },
  cancelText: { color: color.textMuted, fontSize: 14.5, fontWeight: '700' },
}))
