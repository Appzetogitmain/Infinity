import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { AppointmentDto } from '@shared/contracts/beauty'
import { colors, fs } from '../../theme'
import { Button, Tag } from '../../ui'
import { dateOf, isLive, isWaiting, rupees, showDay, showTime, statusNames, statusTone, stepOf } from './model'
import { useToday } from './parts'

const tints = { danger: colors.danger, info: colors.info, success: colors.success, warning: colors.amber } as const

/** One visit as a line of the diary: the time on the left, then who comes and what for. A visit that waits for the salon can be accepted here. */
export function VisitCard({ visit, withDay = false, busy = false, onOpen, onAccept }: { visit: AppointmentDto; withDay?: boolean; busy?: boolean; onOpen: () => void; onAccept?: () => void }) {
  const today = useToday()
  const items = visit.items.filter(isLive)
  const people = [...new Set(items.map(({ staff }) => staff.name))].join(', ')
  const tone = statusTone(visit.status)
  const willHappen = stepOf(visit.status) !== undefined
  const extra = [visit.place === 'home' && 'At their home', visit.isWalkIn && 'Walk-in', visit.isRepair && 'Free repair'].filter(Boolean).join(', ')
  return (
    <View style={styles.card}>
      <Pressable accessibilityHint="Opens the visit" accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.when}>
          {withDay && <NativeText style={styles.day}>{showDay(dateOf(visit.startAt), today)}</NativeText>}
          <NativeText style={styles.start}>{showTime(visit.startAt)}</NativeText>
          <NativeText style={styles.small}>to {showTime(visit.endAt)}</NativeText>
        </View>
        <View style={[styles.bar, { backgroundColor: tints[tone] }]} />
        <View style={styles.fill}>
          <View style={styles.top}>
            <NativeText numberOfLines={1} style={styles.name}>{visit.customer.name || 'Customer'}</NativeText>
            <Tag label={statusNames[visit.status]} tone={tone} />
          </View>
          <NativeText numberOfLines={2} style={styles.what}>{items.map(({ name }) => name).join(', ')}</NativeText>
          <NativeText style={styles.small}>With {people}{extra ? `. ${extra}` : ''}</NativeText>
          {visit.duePaise > 0 && willHappen && <NativeText style={styles.due}>{rupees(visit.duePaise)} to collect</NativeText>}
        </View>
      </Pressable>
      {onAccept && isWaiting(visit) && (
        <View style={styles.answer}>
          <View style={styles.fill}><Button disabled={busy} label="See details" onPress={onOpen} tone="soft" /></View>
          <View style={styles.fill}><Button busy={busy} label={visit.status === 'requested' ? 'Accept' : 'Accept time'} onPress={onAccept} /></View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, gap: 12, padding: 14 },
  row: { flexDirection: 'row', gap: 12 },
  pressed: { opacity: 0.55 },
  when: { gap: 2, width: 72 },
  day: { color: colors.accent, fontSize: fs.secondary, fontWeight: '700' },
  start: { color: colors.text, fontSize: fs.card, fontVariant: ['tabular-nums'], fontWeight: '700' },
  small: { color: colors.textSecondary, fontSize: fs.secondary },
  bar: { borderRadius: 2, width: 4 },
  fill: { flex: 1, gap: 3 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  name: { color: colors.text, flex: 1, fontSize: fs.card, fontWeight: '700' },
  what: { color: colors.text, fontSize: fs.body, lineHeight: 18 },
  due: { color: colors.warning, fontSize: fs.secondary, fontWeight: '700' },
  answer: { flexDirection: 'row', gap: 10 },
})
