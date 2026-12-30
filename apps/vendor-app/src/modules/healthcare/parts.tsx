import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Image, StyleSheet, Text as NativeText, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { ImagePlus } from 'lucide-react-native'
import type { z } from 'zod'
import { photoUrl } from '../../api'
import { choosePhoto, uploadPhoto } from '../../photo'
import { Box, Button, Fill, Input, Link, Row, Strong, Text, Toggle, makeSkin, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { maskTime, weekdays } from './model'
import type { HoursForm, Slot } from './model'

/** The blue of Healthcare in the Customer app. */
export const accent = '#1660E8'
const soft = '#E8F0FF'
export const skin = makeSkin({
  headerTop: 18,
  bar: { back: '#FFFFFF', off: '#4B5A73', on: accent, pill: soft, style: { borderTopLeftRadius: 24, borderTopRightRadius: 24, boxShadow: '0px -4px 14px rgba(13, 27, 54, 0.08)' } },
  colors: { accent, bg: '#F5F8FE', border: '#DCE6F7', deep: '#0B47B8', line: '#B5CFFF', primary: accent, soft, text: '#0D1B36' },
})

export const { colors } = skin

/** The first letters of a patient. */
export const Avatar = ({ name, size }: { name: string; size: number }) => (
  <View style={[styles.avatar, { borderRadius: size / 2, height: size, width: size }]}>
    <NativeText style={[styles.avatarText, { fontSize: size * 0.36 }]}>{name.trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('')}</NativeText>
  </View>
)

/** The back button of the phone. */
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

const reasonOf = (error: unknown) => (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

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

/** What the contract says is wrong, by field, such as "hours.Monday.0.close". */
export const problemsIn = (error: z.ZodError) => {
  const found: Record<string, string> = {}
  for (const { path, message } of error.issues) found[path.join('.')] ??= message
  return found
}

export const ToggleRow = ({ title, note, value, onChange, disabled = false }: { title: string; note?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) => (
  <Row>
    <Fill>
      <Strong>{title}</Strong>
      {note ? <Text size="caption" tone="muted">{note}</Text> : null}
    </Fill>
    <Toggle disabled={disabled} label={title} onChange={onChange} value={value} />
  </Row>
)

const MAX_SLOTS = 5
/** The working hours day by day. A day without times is closed. */
export function HoursEditor({ form, onChange, errors }: { form: HoursForm; onChange: (form: HoursForm) => void; errors: Record<string, string> }) {
  const first = weekdays.find((day) => form[day].length)
  return (
    <Box>
      <Text size="caption" tone="muted">Type 24-hour times: 0930 becomes 09:30, and 2000 is 8 pm.</Text>
      {weekdays.map((day) => {
        const slots = form[day]
        const setDay = (next: Slot[]) => onChange({ ...form, [day]: next })
        const wrong = Object.entries(errors).find(([path]) => path.split('.').includes(day))?.[1]
        return (
          <View key={day} style={styles.day}>
            <ToggleRow onChange={(on) => setDay(on ? (first ? form[first].map((slot) => ({ ...slot })) : [{ close: '18:00', open: '10:00' }]) : [])} title={day} value={slots.length > 0} />
            {slots.map((slot, i) => {
              const change = (part: Partial<Slot>) => setDay(slots.map((one, n) => (n === i ? { ...one, ...part } : one)))
              return (
                <Row key={i}>
                  <Fill><Input accessibilityLabel={`${day}, opens at`} keyboardType="number-pad" label="Opens" maxLength={5} onChangeText={(text) => change({ open: maskTime(text) })} value={slot.open} /></Fill>
                  <Fill><Input accessibilityLabel={`${day}, closes at`} keyboardType="number-pad" label="Closes" maxLength={5} onChangeText={(text) => change({ close: maskTime(text) })} value={slot.close} /></Fill>
                  {slots.length > 1 && <Link danger label="Remove" onPress={() => setDay(slots.filter((_, n) => n !== i))} />}
                </Row>
              )
            })}
            {slots.length > 0 && slots.length < MAX_SLOTS && <Link label="+ Add a time, for example after a break" onPress={() => setDay([...slots, { close: '', open: '' }])} />}
            {wrong ? <Text size="caption" tone="danger">{wrong}</Text> : null}
          </View>
        )
      })}
      {errors.hours ? <Text tone="danger">{errors.hours}</Text> : null}
    </Box>
  )
}

/** Photos that everyone can see. Never for a certificate. */
export function Photos({ label, list, max, onChange, isWide = false }: { isWide?: boolean; label: string; list: string[]; max: number; onChange: (list: string[]) => void }) {
  const { act, busy } = useAct()
  const [picked, setPicked] = useState(list)
  const change = (next: string[]) => {
    setPicked(next)
    onChange(next)
  }
  const add = () =>
    act(async () => {
      const photo = await choosePhoto()
      if (!photo) return
      const path = await uploadPhoto('/healthcare/partner/photos', photo)
      change(max === 1 ? [path] : [...new Set([...picked, path])].slice(0, max))
    })
  return (
    <View style={styles.day}>
      <Text>{label}</Text>
      <View style={styles.photos}>
        {picked.map((path, i) => (
          <View key={path} style={styles.photoBox}>
            <Image accessibilityLabel={`Photo ${i + 1}`} source={{ uri: photoUrl(path) }} style={isWide ? styles.wide : styles.photo} />
            <Link danger label="Remove" onPress={() => change(picked.filter((one) => one !== path))} />
          </View>
        ))}
      </View>
      {(max === 1 || picked.length < max) && <Button busy={busy} icon={ImagePlus} label={max === 1 && picked.length ? 'Change photo' : 'Add a photo'} onPress={() => void add()} tone="soft" />}
    </View>
  )
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', backgroundColor: colors.soft, justifyContent: 'center' },
  avatarText: { color: colors.primary, fontWeight: '800' },
  day: { gap: 8 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photoBox: { alignItems: 'center', gap: 6 },
  photo: { borderRadius: 14, height: 84, width: 84 },
  wide: { borderRadius: 14, height: 104, width: 208 },
})
