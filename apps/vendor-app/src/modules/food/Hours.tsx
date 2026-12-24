import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { Weekday } from '@shared/contracts/food'
import { X } from 'lucide-react-native'
import { colors, fs } from '../../theme'
import { Choices, Input, Link, Text, Toggle } from '../../ui'
import { clock12, copyDay, firstSlots, isOvernight, maskTime, weekdays } from './model'
import type { HoursForm, Slot } from './model'

const modes = [['always', 'Always open'], ['hours', 'Set hours']] as const
export type HoursMode = (typeof modes)[number][0]
const MAX_SLOTS = 5

/**
 * The opening hours, day by day. A day is open or closed, and an open day has up to five times, such as lunch and dinner.
 * Times are typed as 24-hour digits, and the colon is put in. A time that ends before it starts runs past midnight.
 */
export function HoursEditor({ mode, form, wrong, onMode, onChange }: {
  mode: HoursMode
  form: HoursForm
  /** The day whose times could not be saved. */
  wrong: Weekday | undefined
  onMode: (mode: HoursMode) => void
  onChange: (form: HoursForm) => void
}) {
  const setDay = (day: Weekday, slots: Slot[]) => onChange({ ...form, [day]: slots })
  const setSlot = (day: Weekday, at: number, change: Partial<Slot>) => setDay(day, form[day].map((slot, i) => (i === at ? { ...slot, ...change } : slot)))
  const firstOpen = weekdays.find((day) => form[day].length)

  return (
    <>
      <Choices label="When do you take orders?" onPress={onMode} options={modes} value={mode} />
      {mode === 'always' ? (
        <Text size="caption" tone="muted">Customers can order at any time while you accept orders.</Text>
      ) : (
        <>
          <Text size="caption" tone="muted">Type times as 24-hour digits: 0930 becomes 09:30, and 2230 is 10:30 pm.</Text>
          {weekdays.map((day) => {
            const slots = form[day]
            const isOpen = slots.length > 0
            return (
              <View key={day} style={[styles.day, day === wrong && styles.dayWrong]}>
                <View style={styles.head}>
                  <View style={styles.fill}>
                    <NativeText style={styles.name}>{day}</NativeText>
                    <NativeText style={[styles.sub, !isOpen && styles.closed]}>
                      {isOpen ? slots.map((slot) => (slot.open.length === 5 && slot.close.length === 5 ? `${clock12(slot.open)} – ${clock12(slot.close)}` : '…')).join(', ') : 'Closed'}
                    </NativeText>
                  </View>
                  <Toggle label={`Open on ${day}`} onChange={(on) => setDay(day, on ? firstSlots(form, day) : [])} value={isOpen} />
                </View>
                {slots.map((slot, i) => (
                  <View key={i}>
                    <View style={styles.slot}>
                      <View style={styles.fill}>
                        <Input accessibilityLabel={`${day}, opens at`} keyboardType="number-pad" label="Opens" maxLength={5} onChangeText={(text) => setSlot(day, i, { open: maskTime(text) })} placeholder="09:00" value={slot.open} />
                      </View>
                      <View style={styles.fill}>
                        <Input accessibilityLabel={`${day}, closes at`} keyboardType="number-pad" label="Closes" maxLength={5} onChangeText={(text) => setSlot(day, i, { close: maskTime(text) })} placeholder="22:00" value={slot.close} />
                      </View>
                      {slots.length > 1 && (
                        <Pressable accessibilityLabel={`Remove this time of ${day}`} accessibilityRole="button" hitSlop={8} onPress={() => setDay(day, slots.filter((_, at) => at !== i))} style={styles.remove}>
                          <X color={colors.danger} size={16} />
                        </Pressable>
                      )}
                    </View>
                    {isOvernight(slot) && <NativeText style={styles.sub}>Closes after midnight</NativeText>}
                  </View>
                ))}
                {isOpen && slots.length < MAX_SLOTS && <Link label="+ Add another time, such as dinner" onPress={() => setDay(day, [...slots, { close: '', open: '' }])} />}
                {day === wrong && <Text size="caption" tone="danger">Check these times. Use 24-hour times such as 09:00 and 22:30, and a different time to open and to close.</Text>}
              </View>
            )
          })}
          {firstOpen && <Link label={`Use the times of ${firstOpen} on every day`} onPress={() => onChange(copyDay(form, firstOpen))} />}
        </>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  day: { borderColor: colors.border, borderRadius: 16, borderWidth: 1, gap: 8, padding: 12 },
  dayWrong: { borderColor: colors.danger },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  name: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label, marginTop: 2 },
  closed: { color: colors.textMuted },
  slot: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
  remove: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: 16, height: 32, justifyContent: 'center', marginBottom: 8, width: 32 },
})
