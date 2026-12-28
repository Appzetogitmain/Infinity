import { useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { Clock } from 'lucide-react-native'
import { colors, fs } from '../../../theme'
import { Button, Choices, Sheet, Text } from '../../../ui'
import { clock12 } from '../model'
import { hours12, minutesFor, timeOf, timeParts } from './model'

/** A time that is chosen, not typed. Tapping it opens the clock of the phone, or the `TimeSheet` where there is none. */
export const TimeField = ({ label, value, error, onPress }: { label: string; value: string; error: string | undefined; onPress: () => void }) => (
  <View style={styles.field}>
    <NativeText style={styles.label}>{label}</NativeText>
    <Pressable accessibilityLabel={`${label}, ${value ? clock12(value) : 'not chosen'}`} accessibilityRole="button" onPress={onPress} style={[styles.box, error ? styles.wrong : null]}>
      <NativeText style={[styles.value, !value && styles.empty]}>{value ? clock12(value) : 'Choose'}</NativeText>
      <Clock color={colors.accent} size={18} />
    </Pressable>
    {error ? <Text size="caption" tone="danger">{error}</Text> : null}
  </View>
)

const halves = [['am', 'AM'], ['pm', 'PM']] as const

/** For an iPhone and the browser. Times are "HH:MM" by the 24-hour clock, and shown by the 12-hour clock. */
export function TimeSheet({ title, value, onClose, onDone }: { title: string; value: string; onClose: () => void; onDone: (value: string) => void }) {
  const [parts, setParts] = useState(() => timeParts(value))
  const chosen = timeOf(parts)
  return (
    <Sheet onClose={onClose} title={title}>
      <NativeText style={styles.large}>{clock12(chosen)}</NativeText>
      <Choices label="Hour" onPress={(hour) => setParts({ ...parts, hour })} options={hours12} value={parts.hour} />
      <Choices label="Minute" onPress={(minute) => setParts({ ...parts, minute })} options={minutesFor(value)} value={parts.minute} />
      <Choices label="AM or PM" onPress={(half) => setParts({ ...parts, half })} options={halves} value={parts.half} />
      <Button label="Set time" onPress={() => onDone(chosen)} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  label: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  box: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 12, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 14 },
  wrong: { borderColor: colors.danger },
  value: { color: colors.text, fontSize: fs.card },
  empty: { color: colors.textMuted },
  large: { color: colors.accent, fontSize: 34, fontWeight: '700', textAlign: 'center' },
})
