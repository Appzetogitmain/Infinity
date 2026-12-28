import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import type { Weekday } from '@shared/contracts/booking'
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native'
import { z } from 'zod'
import { colors, fs } from '../../theme'
import { Button, Fill, Input, Link, Row, Sheet, Strong, Text, Toggle, useNow, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { addDays, dateOf, maskTime, showDay, weekdays } from './model'
import type { HoursForm, Slot } from './model'

/** The date now, also when the page stays open past midnight. */
export const useToday = () => dateOf(useNow(60_000))

/** The back button of the phone. The page that opened last gets it first. */
export function useBack(onBack: (() => void) | undefined) {
  useEffect(() => {
    if (!onBack) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
}

/** The reason of a wrong field says more than "correct the fields". */
export const reasonOf = (error: unknown) =>
  (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs one change at a time and shows why it failed. Answers whether it worked. */
export function useAct() {
  const say = useSay()
  const [busy, run] = useBusy()
  const act = useCallback(
    async (action: () => Promise<unknown>, done = '') => {
      let worked = false
      await run(async () => {
        try {
          await action()
          worked = true
          if (done) say(done, 'success')
        } catch (e) {
          say(reasonOf(e))
        }
      })
      return worked
    },
    [run, say]
  )
  return { act, busy }
}

/** What the contract says is wrong, by field, such as "options.0.pricePaise". */
export const problemsIn = (error: z.ZodError) => {
  const found: Record<string, string> = {}
  for (const { path, message } of error.issues) found[path.join('.')] ??= message
  return found
}

/** One day back and forward. */
export function DayStepper({ date, today, onChange, min, light = false }: { date: string; today: string; onChange: (date: string) => void; min?: string; light?: boolean }) {
  const tint = light ? colors.white : colors.text
  const atStart = min !== undefined && date <= min
  return (
    <View style={styles.stepper}>
      <Pressable accessibilityLabel="Day before" accessibilityRole="button" disabled={atStart} hitSlop={8} onPress={() => onChange(addDays(date, -1))} style={[styles.arrow, light && styles.arrowLight, atStart && styles.off]}>
        <ChevronLeft color={tint} size={20} />
      </Pressable>
      <Pressable accessibilityHint="Goes back to today" accessibilityRole="button" onPress={() => onChange(today)} style={styles.day}>
        <NativeText style={[styles.dayText, { color: tint }]}>{showDay(date, today)}</NativeText>
      </Pressable>
      <Pressable accessibilityLabel="Day after" accessibilityRole="button" hitSlop={8} onPress={() => onChange(addDays(date, 1))} style={[styles.arrow, light && styles.arrowLight]}>
        <ChevronRight color={tint} size={20} />
      </Pressable>
    </View>
  )
}

/** Asks why before something is refused, cancelled or taken off. */
export function ReasonSheet({ title, note, action, busy, onClose, onSend }: { title: string; note?: string; action: string; busy: boolean; onClose: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Sheet onClose={onClose} title={title}>
      {note ? <Text tone="muted">{note}</Text> : null}
      <Input label="Reason. The customer sees it." maxLength={300} multiline onChangeText={setReason} value={reason} />
      <Button busy={busy} disabled={reason.trim().length < 3} label={action} onPress={() => onSend(reason.trim())} tone="danger" />
    </Sheet>
  )
}

export function ToggleRow({ title, note, value, onChange, disabled = false }: { title: string; note?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <Row>
      <Fill>
        <Strong>{title}</Strong>
        {note ? <Text size="caption" tone="muted">{note}</Text> : null}
      </Fill>
      <Toggle disabled={disabled} label={title} onChange={onChange} value={value} />
    </Row>
  )
}

const usual: Slot = { close: '20:00', open: '10:00' }
const MAX_SLOTS = 5

/** The working hours day by day. A day without times is closed. */
export function HoursEditor({ form, onChange, errors }: { form: HoursForm; onChange: (form: HoursForm) => void; errors: Record<string, string> }) {
  const setDay = (day: Weekday, slots: Slot[]) => onChange({ ...form, [day]: slots })
  const first = weekdays.find((day) => form[day].length)
  return (
    <>
      <Text size="caption" tone="muted">Type 24-hour times: 0930 becomes 09:30, and 2000 is 8 pm.</Text>
      {weekdays.map((day) => {
        const slots = form[day]
        const wrong = Object.entries(errors).find(([path]) => path.split('.').includes(day))?.[1]
        return (
          <View key={day} style={[styles.hours, wrong ? styles.hoursWrong : null]}>
            <ToggleRow
              onChange={(on) => setDay(day, on ? (first ? form[first].map((slot) => ({ ...slot })) : [{ ...usual }]) : [])}
              title={day}
              value={slots.length > 0}
              {...(slots.length ? {} : { note: 'Closed' })}
            />
            {slots.map((slot, i) => {
              const change = (part: Partial<Slot>) => setDay(day, slots.map((one, at) => (at === i ? { ...one, ...part } : one)))
              return (
                <View key={i} style={styles.slot}>
                  <Fill>
                    <Input accessibilityLabel={`${day}, opens at`} keyboardType="number-pad" label="Opens" maxLength={5} onChangeText={(text) => change({ open: maskTime(text) })} value={slot.open} />
                  </Fill>
                  <Fill>
                    <Input accessibilityLabel={`${day}, closes at`} keyboardType="number-pad" label="Closes" maxLength={5} onChangeText={(text) => change({ close: maskTime(text) })} value={slot.close} />
                  </Fill>
                  {slots.length > 1 && (
                    <Pressable accessibilityLabel={`Remove this time of ${day}`} accessibilityRole="button" hitSlop={8} onPress={() => setDay(day, slots.filter((_, at) => at !== i))} style={styles.remove}>
                      <X color={colors.danger} size={16} />
                    </Pressable>
                  )}
                </View>
              )
            })}
            {slots.length > 0 && slots.length < MAX_SLOTS && <Link label="+ Add a time, for example after a lunch break" onPress={() => setDay(day, [...slots, { close: '', open: '' }])} />}
            {wrong ? <Text size="caption" tone="danger">{wrong}</Text> : null}
          </View>
        )
      })}
      {first && <Link label={`Use the times of ${first} on every open day`} onPress={() => onChange(Object.fromEntries(weekdays.map((day) => [day, form[day].length ? form[first].map((slot) => ({ ...slot })) : []])) as unknown as HoursForm)} />}
    </>
  )
}

const styles = StyleSheet.create({
  stepper: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  arrow: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  arrowLight: { backgroundColor: 'rgba(255,255,255,0.14)' },
  off: { opacity: 0.35 },
  day: { alignItems: 'center', flex: 1, justifyContent: 'center', minHeight: 40 },
  dayText: { fontSize: fs.card, fontWeight: '700' },
  hours: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 16, borderWidth: 1, gap: 8, padding: 12 },
  hoursWrong: { borderColor: colors.danger },
  slot: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
  remove: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: 16, height: 32, justifyContent: 'center', marginBottom: 8, width: 32 },
})
