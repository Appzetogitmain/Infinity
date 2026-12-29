import { Children, useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { photoUrl } from '../../api'
import { colors, fs, serif, shadow } from './skin'
import { Button, Text, Thumb } from '../../ui'
import { addDays, initialsOf, showDay, weekOf } from './model'

/** The parts that the pages of the salon share. The colours and buttons are those of the whole app. */

/** Lines of one list on one white card. */
export const List = ({ children }: { children: ReactNode }) => (
  <View style={styles.list}>{Children.toArray(children).map((child, i) => <View key={i} style={i > 0 && styles.line}>{child}</View>)}</View>
)

/** One line: a photo or icon, the name, what matters about it, and something at the end. */
export function ListRow({ icon, image = '', person, title, sub, note, end, tag, isOff = false, onPress }: {
  icon?: LucideIcon
  image?: string
  /** A round photo, or the first letters of the name. */
  person?: boolean
  title: string
  sub?: string
  /** What the salon wrote about it. Two lines at most. */
  note?: string
  end?: string
  tag?: ReactNode
  isOff?: boolean
  onPress?: () => void
}) {
  return (
    <Pressable accessibilityLabel={[title, sub, end].filter(Boolean).join(', ')} accessibilityRole="button" disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {person ? <Avatar name={title} photo={image} /> : icon && <Thumb icon={icon} image={photoUrl(image)} radius={16} size={62} />}
      <View style={styles.fill}>
        <NativeText numberOfLines={2} style={[styles.name, isOff && styles.muted]}>{title}</NativeText>
        {sub ? <NativeText style={styles.sub}>{sub}</NativeText> : null}
        {note ? <NativeText numberOfLines={2} style={styles.sub}>{note}</NativeText> : null}
      </View>
      {(end || tag) && (
        <View style={styles.end}>
          {end ? <NativeText style={styles.price}>{end}</NativeText> : null}
          {tag}
        </View>
      )}
      {onPress && <ChevronRight color={colors.textMuted} size={18} />}
    </Pressable>
  )
}

export function Avatar({ name, photo = '', size = 50 }: { name: string; photo?: string; size?: number }) {
  if (photo) return <Thumb icon={Plus} image={photoUrl(photo)} radius={size / 2} size={size} />
  return (
    <View style={[styles.avatar, { borderRadius: size / 2, height: size, width: size }]}>
      <NativeText style={[styles.initials, { fontSize: size * 0.36 }]}>{initialsOf(name) || '?'}</NativeText>
    </View>
  )
}

/** The seven days of a week. The arrows go one week back and forward. */
export function WeekStrip({ date, today, onChange }: { date: string; today: string; onChange: (date: string) => void }) {
  const move = (days: number) => () => onChange(addDays(date, days))
  return (
    <View style={styles.week}>
      <View style={styles.weekTop}>
        <NativeText accessibilityRole="header" style={styles.weekTitle}>{showDay(date, today)}</NativeText>
        {date !== today && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onChange(today)} style={styles.today}><NativeText style={styles.todayText}>Go to today</NativeText></Pressable>
        )}
        <Pressable accessibilityLabel="Week before" accessibilityRole="button" hitSlop={4} onPress={move(-7)} style={styles.arrow}><ChevronLeft color={colors.text} size={18} /></Pressable>
        <Pressable accessibilityLabel="Week after" accessibilityRole="button" hitSlop={4} onPress={move(7)} style={styles.arrow}><ChevronRight color={colors.text} size={18} /></Pressable>
      </View>
      <View style={styles.days}>
        {weekOf(date).map(({ date: one, name, number }) => {
          const on = one === date
          return (
            <Pressable accessibilityLabel={showDay(one, today)} accessibilityRole="button" accessibilityState={{ selected: on }} key={one} onPress={() => onChange(one)} style={[styles.day, on && styles.dayOn]}>
              <NativeText maxFontSizeMultiplier={1.2} style={[styles.dayName, on && styles.onDark]}>{name}</NativeText>
              <NativeText maxFontSizeMultiplier={1.2} style={[styles.dayNumber, one === today && styles.dayToday, on && styles.onDark]}>{number}</NativeText>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** How far a visit is. `at` is the number of steps that are done. */
export const Steps = ({ names, at }: { names: readonly string[]; at: number }) => (
  <View accessibilityLabel={at ? `Done: ${names.slice(0, at).join(', ')}` : 'Nothing done yet'} accessible style={styles.steps}>
    {names.map((name, i) => {
      const isDone = i < at
      return (
        <View key={name} style={styles.step}>
          <View style={styles.stepLine}>
            <View style={[styles.stepBar, i === 0 && styles.clear, i > 0 && isDone && styles.stepBarOn]} />
            <View style={[styles.dot, isDone && styles.dotOn]}>{isDone && <Check color={colors.white} size={12} strokeWidth={3.5} />}</View>
            <View style={[styles.stepBar, i === names.length - 1 && styles.clear, i < at - 1 && styles.stepBarOn]} />
          </View>
          <NativeText maxFontSizeMultiplier={1.2} style={[styles.stepName, isDone && styles.stepNameOn]}>{name}</NativeText>
        </View>
      )
    })}
  </View>
)

export const Tiles = ({ children }: { children: ReactNode }) => <View style={styles.tiles}>{children}</View>
/** A button with an icon over a word. Two to four stand next to each other. */
export const Tile = ({ icon: Icon, label, badge = 0, onPress }: { icon: LucideIcon; label: string; badge?: number; onPress: () => void }) => (
  <Pressable accessibilityLabel={badge ? `${label}, ${badge} waiting` : label} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
    <Icon color={colors.accent} size={20} />
    <NativeText maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.tileText}>{label}</NativeText>
    {badge > 0 && <View style={styles.badge}><NativeText style={styles.badgeText}>{badge > 9 ? '9+' : badge}</NativeText></View>}
  </Pressable>
)

/** Stays over the end of a list. Give it to the page as `float`. */
export const AddButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
    <Plus color={colors.white} size={18} strokeWidth={2.5} />
    <NativeText style={styles.addText}>{label}</NativeText>
  </Pressable>
)

/** The button of a form with what is wrong above it. Give it to the page as `bar`, so it is always in reach. */
export const SaveBar = ({ label = 'Save', error, busy, disabled = false, onPress }: { label?: string; error?: string | undefined; busy: boolean; disabled?: boolean; onPress: () => void }) => (
  <View style={styles.save}>
    {error ? <Text size="caption" tone="danger">{error}</Text> : null}
    <Button busy={busy} disabled={disabled} label={label} onPress={onPress} />
  </View>
)

/** Part of a form that most salons leave as it is. The line under the title says what is set. It opens by itself when something in it is wrong. */
export function Fold({ title, sub, isWrong = false, children }: { title: string; sub: string; isWrong?: boolean; children: ReactNode }) {
  const [wanted, setWanted] = useState(false)
  const isOpen = wanted || isWrong
  const Icon = isOpen ? ChevronUp : ChevronDown
  return (
    <View style={styles.fold}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setWanted(!isOpen)} style={styles.foldTop}>
        <View style={styles.fill}>
          <NativeText style={styles.title}>{title}</NativeText>
          {!isOpen && <NativeText style={styles.sub}>{sub}</NativeText>}
        </View>
        <Icon color={colors.textSecondary} size={20} />
      </Pressable>
      {isOpen && <View style={styles.foldBody}>{children}</View>}
    </View>
  )
}

const card = { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 22, borderWidth: 1 } as const
const styles = StyleSheet.create({
  fill: { flex: 1, gap: 2 },
  pressed: { opacity: 0.55 },
  list: { ...card, paddingHorizontal: 14, ...shadow },
  line: { borderTopColor: colors.border, borderTopWidth: 1 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 78, paddingVertical: 12 },
  title: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  name: { ...serif, color: colors.text, fontSize: fs.section },
  price: { color: colors.primary, fontSize: fs.card, fontWeight: '800' },
  muted: { color: colors.textSecondary },
  sub: { color: colors.textSecondary, fontSize: fs.secondary, lineHeight: 17 },
  end: { alignItems: 'flex-end', gap: 4 },
  avatar: { alignItems: 'center', backgroundColor: colors.sand, borderColor: colors.goldOn, borderWidth: 1, justifyContent: 'center' },
  initials: { ...serif, color: colors.goldInk },

  week: { gap: 10, paddingBottom: 4 },
  weekTop: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  weekTitle: { ...serif, color: colors.primary, flex: 1, fontSize: 18 },
  today: { justifyContent: 'center', minHeight: 34, paddingHorizontal: 4 },
  todayText: { color: colors.accent, fontSize: fs.secondary, fontWeight: '700' },
  arrow: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 17, borderWidth: 1, height: 34, justifyContent: 'center', width: 34 },
  days: { flexDirection: 'row', gap: 5 },
  day: { ...card, alignItems: 'center', borderRadius: 18, flex: 1, gap: 4, paddingVertical: 11 },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayName: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  dayNumber: { color: colors.text, fontSize: fs.section, fontWeight: '700' },
  dayToday: { color: colors.accent },
  onDark: { color: colors.white },

  steps: { flexDirection: 'row', marginHorizontal: -6 },
  step: { alignItems: 'center', flex: 1, gap: 5 },
  stepLine: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row' },
  stepBar: { backgroundColor: colors.border, flex: 1, height: 3 },
  stepBarOn: { backgroundColor: colors.success },
  clear: { backgroundColor: 'transparent' },
  dot: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 },
  dotOn: { backgroundColor: colors.success, borderColor: colors.success },
  stepName: { color: colors.textSecondary, fontSize: fs.label },
  stepNameOn: { color: colors.text, fontWeight: '700' },

  tiles: { flexDirection: 'row', gap: 8 },
  tile: { ...card, alignItems: 'center', borderRadius: 16, flex: 1, gap: 6, justifyContent: 'center', minHeight: 74, paddingHorizontal: 4 },
  tileText: { color: colors.text, fontSize: fs.secondary, fontWeight: '600' },
  badge: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 10, height: 20, justifyContent: 'center', minWidth: 20, paddingHorizontal: 5, position: 'absolute', right: 8, top: 7 },
  badgeText: { color: colors.white, fontSize: fs.label, fontWeight: '700' },

  add: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 26, bottom: 16, flexDirection: 'row', gap: 8, height: 52, paddingHorizontal: 20, position: 'absolute', right: 16, ...shadow },
  addText: { color: colors.white, fontSize: fs.card, fontWeight: '700' },
  save: { gap: 6 },
  fold: { ...card, paddingHorizontal: 14 },
  foldTop: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 62, paddingVertical: 10 },
  foldBody: { gap: 12, paddingBottom: 14 },
})
