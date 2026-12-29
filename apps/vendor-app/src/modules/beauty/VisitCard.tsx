import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { AppointmentDto } from '@shared/contracts/beauty'
import { UserRound } from 'lucide-react-native'
import { Button, Tag } from '../../ui'
import { dateOf, isLive, isWaiting, rupees, showDay, showTime, statusNames, statusTone, stepOf } from './model'
import { useToday } from './parts'
import { colors, fs, serif, shadow } from './skin'

/** The time stands on a colour that says how the visit is going. */
export const tints = {
  danger: [colors.dangerSoft, colors.danger],
  info: [colors.infoSoft, colors.info],
  success: [colors.soft, colors.primary],
  warning: [colors.sand, colors.goldInk],
} as const

/** One visit as a line of the diary: the time on the left, then who comes and what for. A visit that waits for the salon can be accepted here. */
export function VisitCard({ visit, withDay = false, busy = false, onOpen, onAccept }: { visit: AppointmentDto; withDay?: boolean; busy?: boolean; onOpen: () => void; onAccept?: () => void }) {
  const today = useToday()
  const items = visit.items.filter(isLive)
  const people = [...new Set(items.map(({ staff }) => staff.name))].join(', ')
  const tone = statusTone(visit.status)
  const [back, ink] = tints[tone]
  const willHappen = stepOf(visit.status) !== undefined
  const extra = [visit.place === 'home' && 'at their home', visit.isWalkIn && 'walk-in', visit.isRepair && 'free repair'].filter(Boolean).join(', ')
  const [clock, half] = showTime(visit.startAt).split(' ')
  return (
    <View style={cardStyles.card}>
      <Pressable accessibilityHint="Opens the visit" accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [cardStyles.row, pressed && cardStyles.pressed]}>
        <View style={[cardStyles.when, { backgroundColor: back }]}>
          {withDay && <NativeText numberOfLines={2} style={[cardStyles.day, { color: ink }]}>{showDay(dateOf(visit.startAt), today)}</NativeText>}
          <NativeText numberOfLines={1} style={[cardStyles.start, { color: ink }]}>{clock}</NativeText>
          <NativeText style={[cardStyles.half, { color: ink }]}>{half}</NativeText>
        </View>
        <View style={cardStyles.fill}>
          <View style={cardStyles.top}>
            <NativeText numberOfLines={1} style={cardStyles.name}>{visit.customer.name || 'Customer'}</NativeText>
            <Tag label={statusNames[visit.status]} tone={tone} />
          </View>
          <NativeText numberOfLines={2} style={cardStyles.what}>{items.map(({ name }) => name).join(', ')}</NativeText>
          <View style={cardStyles.meta}>
            <UserRound color={colors.gold} size={13} />
            <NativeText numberOfLines={1} style={[cardStyles.small, cardStyles.fill]}>{people}{extra ? `, ${extra}` : ''}</NativeText>
            {willHappen && <NativeText style={visit.duePaise > 0 ? cardStyles.due : cardStyles.paid}>{visit.duePaise > 0 ? `${rupees(visit.duePaise)} due` : 'Paid'}</NativeText>}
          </View>
        </View>
      </Pressable>
      {onAccept && isWaiting(visit) && (
        <View style={cardStyles.answer}>
          <View style={cardStyles.fill}><Button disabled={busy} label="See details" onPress={onOpen} tone="soft" /></View>
          <View style={cardStyles.fill}><Button busy={busy} label={visit.status === 'requested' ? 'Accept' : 'Accept time'} onPress={onAccept} /></View>
        </View>
      )}
    </View>
  )
}

export const cardStyles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 22, borderWidth: 1, gap: 12, padding: 12, ...shadow },
  row: { flexDirection: 'row', gap: 13 },
  pressed: { opacity: 0.6 },
  when: { alignItems: 'center', borderRadius: 16, justifyContent: 'center', minHeight: 74, paddingHorizontal: 4, paddingVertical: 8, width: 68 },
  day: { fontSize: fs.label, fontWeight: '700', textAlign: 'center' },
  start: { fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '800' },
  half: { fontSize: fs.label, fontWeight: '700' },
  small: { color: colors.textSecondary, fontSize: fs.secondary },
  fill: { flex: 1, gap: 4 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 2 },
  name: { ...serif, color: colors.text, flex: 1, fontSize: fs.section },
  what: { color: colors.text, fontSize: fs.body, lineHeight: 18 },
  meta: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  due: { color: colors.goldInk, fontSize: fs.secondary, fontWeight: '800' },
  paid: { color: colors.success, fontSize: fs.secondary, fontWeight: '800' },
  answer: { flexDirection: 'row', gap: 10 },
})
