import { StyleSheet, Text, View } from 'react-native'
import { colors, fs } from '../theme'

const names = ['Your details', 'Services', 'Business'] as const

/** Where the sign-up stands: three bars with their names. */
export function StepBar({ at }: { at: 1 | 2 | 3 }) {
  return (
    <View accessibilityLabel={`Step ${at} of 3: ${names[at - 1]}`} accessibilityRole="progressbar" accessible style={styles.row}>
      {names.map((name, i) => (
        <View key={name} style={styles.step}>
          <View style={[styles.bar, i < at && styles.barDone]} />
          <Text numberOfLines={1} style={[styles.name, i === at - 1 && styles.nameNow]}>{name}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, gap: 5 },
  bar: { backgroundColor: colors.border, borderRadius: 3, height: 5 },
  barDone: { backgroundColor: colors.accent },
  name: { color: colors.textSecondary, fontSize: fs.secondary, textAlign: 'center' },
  nameNow: { color: colors.accent, fontWeight: '700' },
})
