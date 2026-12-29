import type { ReactNode } from 'react'
import { useId } from 'react'
import { Pressable, StyleSheet, Text as NativeText, TextInput, View } from 'react-native'
import { Check, ChevronRight, Minus, Plus } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { colors, fs, headerColors, shadow } from '../../theme'

/** The pieces that give Warehousing its look. All colours are those of the app. */

/** Colours that say what something is: the same on its tile, its icon and its bar. */
const inks = {
  accent: { ink: colors.accent, shade: colors.soft },
  amber: { ink: colors.warning, shade: colors.warningSoft },
  blue: { ink: colors.info, shade: colors.infoSoft },
  green: { ink: colors.success, shade: '#E7F8F0' },
  grey: { ink: colors.textSecondary, shade: colors.surfaceLight },
  red: { ink: colors.danger, shade: colors.dangerSoft },
} as const
export type Ink = keyof typeof inks

/** Racks with boxes, a forklift and the evening light of the hall. Drawn here, so it is sharp on every phone and weighs nothing. */
function Hall() {
  const id = `h${useId().replace(/\W/g, '')}`
  const boxes = [
    [204, 34, 20, 18, '#EA8A4B'], [227, 40, 16, 12, '#C2410C'], [246, 32, 22, 20, '#F3B07C'], [272, 38, 18, 14, '#EA8A4B'], [294, 34, 20, 18, '#C2410C'],
    [204, 72, 24, 18, '#F3B07C'], [232, 76, 16, 14, '#EA8A4B'], [252, 70, 20, 20, '#C2410C'], [276, 74, 22, 16, '#F3B07C'],
    [262, 112, 22, 18, '#EA8A4B'], [288, 108, 24, 22, '#F3B07C'],
  ] as const
  return (
    <Svg height="100%" preserveAspectRatio="xMaxYMid slice" style={StyleSheet.absoluteFill} viewBox="0 0 330 160" width="100%">
      <Defs>
        <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1"><Stop offset="0" stopColor={headerColors[0]} /><Stop offset="1" stopColor="#334155" /></LinearGradient>
        <LinearGradient id={`${id}l`} x1="0" x2="0" y1="0" y2="1"><Stop offset="0" stopColor="#FDBA74" stopOpacity="0.32" /><Stop offset="1" stopColor="#FDBA74" stopOpacity="0" /></LinearGradient>
      </Defs>
      <Rect fill={`url(#${id})`} height="160" width="330" />
      <Path d="M232 0 L282 0 L330 134 L176 134 Z" fill={`url(#${id}l)`} />
      <Rect fill="#0F172A" fillOpacity="0.45" height="26" width="330" y="134" />
      <G fill="#64748B">
        <Rect height="118" width="4" x="198" y="18" /><Rect height="118" width="4" x="316" y="18" />
        <Rect height="4" width="122" x="198" y="52" /><Rect height="4" width="122" x="198" y="90" /><Rect height="4" width="122" x="198" y="130" />
      </G>
      {boxes.map(([x, y, w, h, fill]) => (
        <G key={`${x}${y}`}><Rect fill={fill} height={h} rx="1.5" width={w} x={x} y={y} /><Rect fill="#FFFFFF" fillOpacity="0.35" height={h} width="3" x={x + w / 2 - 1.5} y={y} /></G>
      ))}
      {/* The forklift. */}
      <Rect fill="#CBD5E1" height="60" rx="1" width="3" x="236" y="84" /><Rect fill="#CBD5E1" height="3" width="24" x="238" y="128" />
      <Path d="M196 118 h34 v20 h-44 v-12 z" fill="#F59E0B" /><Path d="M200 118 v-26 h22 l6 26" fill="none" stroke="#FDE68A" strokeWidth="3" />
      <Circle cx="196" cy="140" fill="#0F172A" r="8" stroke="#94A3B8" strokeWidth="3" /><Circle cx="224" cy="140" fill="#0F172A" r="8" stroke="#94A3B8" strokeWidth="3" />
    </Svg>
  )
}

/** The picture at the top of the first page, with one figure and what it means. */
export function Hero({ hello, title, sub, children }: { hello: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <View style={styles.hero}>
      <Hall />
      <View style={styles.heroWords}>
        <NativeText numberOfLines={1} style={styles.heroHello}>{hello}</NativeText>
        <NativeText accessibilityRole="header" numberOfLines={2} style={styles.heroTitle}>{title}</NativeText>
        <NativeText numberOfLines={2} style={styles.heroSub}>{sub}</NativeText>
        {children}
      </View>
    </View>
  )
}
/** A small light button on the picture. */
export const HeroButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.heroButton, pressed && styles.pressed]}>
    <NativeText style={styles.heroButtonText}>{label}</NativeText><ChevronRight color={colors.text} size={14} strokeWidth={2.6} />
  </Pressable>
)

/** A round-cornered square with an icon, in the colour of its meaning. */
export function Badge({ icon: Icon, ink = 'accent', size = 44 }: { icon: LucideIcon; ink?: Ink; size?: number }) {
  return <View style={[styles.badge, { backgroundColor: inks[ink].shade, borderRadius: size * 0.32, height: size, width: size }]}><Icon color={inks[ink].ink} size={size * 0.48} strokeWidth={2.2} /></View>
}

export type Job = { key: string; icon: LucideIcon; label: string; count: number; ink: Ink; onPress: () => void }
/** Two in a row: a job, and how many wait. What waits is in colour, what is done is quiet. */
export function Jobs({ jobs }: { jobs: readonly Job[] }) {
  return (
    <View style={styles.jobs}>
      {jobs.map(({ key, icon, label, count, ink, onPress }) => (
        <Pressable accessibilityLabel={`${label}: ${count}`} accessibilityRole="button" key={key} onPress={onPress} style={({ pressed }) => [styles.job, pressed && styles.pressed]}>
          <View style={styles.between}>
            <Badge icon={icon} ink={count ? ink : 'grey'} size={40} />
            <NativeText style={[styles.jobCount, { color: count ? inks[ink].ink : colors.textMuted }]}>{count}</NativeText>
          </View>
          <NativeText numberOfLines={2} style={styles.jobLabel}>{label}</NativeText>
        </Pressable>
      ))}
    </View>
  )
}

/** A heading with a line under it, and a link at the end. */
export const Section = ({ title, note, action, onAction }: { title: string; note?: string; action?: string; onAction?: () => void }) => (
  <View style={styles.section}>
    <View style={styles.fill}><NativeText accessibilityRole="header" style={styles.sectionTitle}>{title}</NativeText>{note ? <NativeText style={styles.note}>{note}</NativeText> : null}</View>
    {action && onAction ? <Pressable accessibilityLabel={`${title}: ${action}`} accessibilityRole="button" hitSlop={10} onPress={onAction} style={styles.sectionLink}><NativeText style={styles.linkText}>{action}</NativeText><ChevronRight color={colors.accent} size={14} strokeWidth={2.6} /></Pressable> : null}
  </View>
)

/** A card in a list: an icon, two lines, and something at the end. `children` stands below. */
export function RowCard({ icon, ink = 'accent', title, sub, right, onPress, children }: { icon: LucideIcon; ink?: Ink; title: string; sub?: string; right?: ReactNode; onPress?: (() => void) | undefined; children?: ReactNode }) {
  const inside = (
    <>
      <View style={styles.row}>
        <Badge icon={icon} ink={ink} />
        <View style={styles.fill}><NativeText numberOfLines={1} style={styles.title}>{title}</NativeText>{sub ? <NativeText numberOfLines={2} style={styles.note}>{sub}</NativeText> : null}</View>
        {right ?? (onPress ? <ChevronRight color={colors.textMuted} size={18} /> : null)}
      </View>
      {children}
    </>
  )
  return onPress ? <Pressable accessibilityLabel={`${title}${sub ? `, ${sub}` : ''}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>{inside}</Pressable> : <View style={styles.card}>{inside}</View>
}

/** How far something is. Green when it is full. */
export function Bar({ value, of, label }: { value: number; of: number; label?: string }) {
  const share = of > 0 ? Math.min(1, value / of) : 0
  return (
    <View accessibilityLabel={label ?? `${value} of ${of}`} accessibilityRole="progressbar" accessibilityValue={{ max: of, min: 0, now: Math.min(value, of) }} style={styles.bar}>
      <View style={[styles.barFill, { backgroundColor: share === 1 ? colors.success : colors.accent, width: `${share * 100}%` }]} />
    </View>
  )
}

/** One product: its name, how many are done, and a bar. */
export function ItemLine({ sku, name, done, total, note }: { sku: string; name: string; done: number; total: number; note?: string }) {
  const isDone = done === total
  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <View style={styles.fill}><NativeText numberOfLines={1} style={styles.title}>{name}</NativeText><NativeText numberOfLines={1} style={styles.note}>{note ? `${sku} · ${note}` : sku}</NativeText></View>
        {isDone ? <View style={styles.tick}><Check color={colors.white} size={13} strokeWidth={3} /></View> : null}
        <NativeText style={[styles.amount, isDone && styles.amountDone]}>{done}<NativeText style={styles.amountOf}>{` / ${total}`}</NativeText></NativeText>
      </View>
      <Bar of={total} value={done} />
    </View>
  )
}

/** The way something goes, with the step it is at. */
export function Steps({ steps, at }: { steps: readonly string[]; at: number }) {
  return (
    <View accessibilityLabel={`Step ${Math.min(at + 1, steps.length)} of ${steps.length}: ${steps[Math.min(at, steps.length - 1)]}`} accessible style={styles.steps}>
      {steps.map((name, i) => (
        <View key={name} style={styles.step}>
          <View style={styles.stepRail}>
            <View style={[styles.stepLine, i === 0 && styles.hidden, i <= at && styles.stepLineDone]} />
            <View style={[styles.stepDot, i < at && styles.stepDone, i === at && styles.stepNow]}>{i < at ? <Check color={colors.white} size={11} strokeWidth={3.5} /> : <NativeText style={[styles.stepNumber, i === at && styles.white]}>{i + 1}</NativeText>}</View>
            <View style={[styles.stepLine, i === steps.length - 1 && styles.hidden, i < at && styles.stepLineDone]} />
          </View>
          <NativeText numberOfLines={1} style={[styles.stepName, i === at && styles.stepNameNow]}>{name}</NativeText>
        </View>
      ))}
    </View>
  )
}

/** Where to go and what to take, to be read while walking. */
export function BinSign({ bin, about, amount, unit }: { bin: string; about: string; amount: number; unit: string }) {
  return (
    <View accessibilityLabel={`${about} ${bin}. ${amount} ${unit}`} accessible style={styles.sign}>
      <View style={styles.fill}><NativeText style={styles.signAbout}>{about}</NativeText><NativeText adjustsFontSizeToFit numberOfLines={1} style={styles.signBin}>{bin}</NativeText></View>
      <View style={styles.signAmount}><NativeText adjustsFontSizeToFit numberOfLines={1} style={styles.signNumber}>{amount}</NativeText><NativeText style={styles.signUnit}>{unit}</NativeText></View>
    </View>
  )
}

/** A few figures next to each other. */
export const Figures = ({ figures }: { figures: readonly (readonly [label: string, value: string])[] }) => (
  <View style={styles.figures}>
    {figures.map(([label, value], i) => <View key={label} style={[styles.figure, i > 0 && styles.figureNext]}><NativeText adjustsFontSizeToFit numberOfLines={1} style={styles.figureValue}>{value}</NativeText><NativeText numberOfLines={1} style={styles.note}>{label}</NativeText></View>)}
  </View>
)

/** What happened, the newest first. */
export const Timeline = ({ events }: { events: readonly { title: string; at: string; note: string }[] }) => (
  <View style={styles.card}>
    {events.map(({ title, at, note }, i) => (
      <View key={`${at}${title}`} style={styles.event}>
        <View style={styles.eventRail}><View style={[styles.eventDot, i === 0 && styles.eventDotNow]} />{i < events.length - 1 && <View style={styles.eventLine} />}</View>
        <View style={styles.eventWords}><NativeText style={styles.title}>{title}</NativeText><NativeText style={styles.note}>{at}</NativeText>{note ? <NativeText style={styles.note}>{note}</NativeText> : null}</View>
      </View>
    ))}
  </View>
)

/** What a new user does first. A step that is done is ticked, the next one opens on a tap. */
export function Checklist({ steps }: { steps: readonly { title: string; sub: string; isDone: boolean; onPress: () => void }[] }) {
  const next = steps.findIndex(({ isDone }) => !isDone)
  return (
    <View style={styles.card}>
      {steps.map(({ title, sub, isDone, onPress }, i) => (
        <Pressable accessibilityLabel={`${title}, ${isDone ? 'done' : 'open'}`} accessibilityRole="button" key={title} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View style={[styles.stepDot, styles.checkDot, isDone ? styles.stepDone : i === next && styles.stepNow]}>{isDone ? <Check color={colors.white} size={15} strokeWidth={3} /> : <NativeText style={[styles.stepNumber, i === next && styles.white]}>{i + 1}</NativeText>}</View>
          <View style={styles.fill}><NativeText style={styles.title}>{title}</NativeText><NativeText style={styles.note}>{sub}</NativeText></View>
          {!isDone && <ChevronRight color={i === next ? colors.accent : colors.textMuted} size={18} />}
        </Pressable>
      ))}
    </View>
  )
}

/** One less, one more. */
export function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const button = (name: string, Icon: LucideIcon, next: number) => <Pressable accessibilityLabel={`${label}: ${name}`} accessibilityRole="button" disabled={next < 1} hitSlop={6} onPress={() => onChange(next)} style={({ pressed }) => [styles.stepperButton, (pressed || next < 1) && styles.pressed]}><Icon color={colors.accent} size={16} strokeWidth={2.6} /></Pressable>
  return (
    <View style={styles.stepper}>
      {button('less', Minus, value - 1)}
      <TextInput accessibilityLabel={label} keyboardType="number-pad" onChangeText={(text) => onChange(Number(text.replace(/\D/g, '').slice(0, 6)))} style={styles.stepperValue} value={value ? String(value) : ''} />
      {button('more', Plus, value + 1)}
    </View>
  )
}

/** A line with a name on the left and its value on the right. */
export const Fact = ({ label, value, isBig = false }: { label: string; value: string; isBig?: boolean }) => <View style={styles.fact}><NativeText style={[styles.factLabel, isBig && styles.factBig]}>{label}</NativeText><NativeText style={[styles.factValue, isBig && styles.factBig]}>{value}</NativeText></View>

/** An answer in one glance: a big icon, a title, and what comes next. */
export function Result({ icon, ink = 'green', title, sub, children }: { icon: LucideIcon; ink?: Ink; title: string; sub: string; children?: ReactNode }) {
  return <View style={[styles.card, styles.result]}><Badge icon={icon} ink={ink} size={72} /><NativeText accessibilityRole="header" style={styles.resultTitle}>{title}</NativeText><NativeText style={styles.resultSub}>{sub}</NativeText>{children ? <View style={styles.resultMore}>{children}</View> : null}</View>
}

const styles = StyleSheet.create({
  amount: { color: colors.text, fontSize: 17, fontWeight: '800' },
  amountDone: { color: colors.success },
  amountOf: { color: colors.textMuted, fontSize: fs.body, fontWeight: '600' },
  badge: { alignItems: 'center', justifyContent: 'center' },
  bar: { backgroundColor: colors.surfaceLight, borderRadius: 3, height: 6, overflow: 'hidden' },
  barFill: { borderRadius: 3, height: 6 },
  between: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  card: { ...shadow, backgroundColor: colors.surface, borderRadius: 20, gap: 12, padding: 14 },
  checkDot: { borderRadius: 16, height: 32, width: 32 },
  event: { flexDirection: 'row', gap: 12 },
  eventDot: { backgroundColor: colors.border, borderRadius: 6, height: 12, marginTop: 4, width: 12 },
  eventDotNow: { backgroundColor: colors.accent, boxShadow: '0px 0px 0px 4px rgba(194, 65, 12, 0.16)' },
  eventLine: { backgroundColor: colors.border, flex: 1, marginVertical: 4, width: 2 },
  eventRail: { alignItems: 'center', width: 20 },
  eventWords: { flex: 1, paddingBottom: 6 },
  fact: { flexDirection: 'row', gap: 16, justifyContent: 'space-between' },
  factBig: { color: colors.text, fontSize: fs.amount, fontWeight: '800' },
  factLabel: { color: colors.textSecondary, flexShrink: 1, fontSize: fs.card },
  factValue: { color: colors.text, flexShrink: 1, fontSize: fs.card, fontWeight: '700', textAlign: 'right' },
  figure: { alignItems: 'center', flex: 1, gap: 2, paddingHorizontal: 6 },
  figureNext: { borderLeftColor: colors.border, borderLeftWidth: 1 },
  figures: { ...shadow, backgroundColor: colors.surface, borderRadius: 20, flexDirection: 'row', paddingVertical: 14 },
  figureValue: { color: colors.text, fontSize: fs.amount, fontWeight: '800' },
  fill: { flex: 1, minWidth: 0 },
  hero: { borderRadius: 24, minHeight: 176, overflow: 'hidden' },
  heroButton: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.white, borderRadius: 17, flexDirection: 'row', gap: 4, height: 34, marginTop: 10, paddingLeft: 14, paddingRight: 10 },
  heroButtonText: { color: colors.text, fontSize: fs.body, fontWeight: '700' },
  heroHello: { color: '#FDBA74', fontSize: fs.secondary, fontWeight: '700' },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: fs.body, lineHeight: 18, marginTop: 4 },
  heroTitle: { color: colors.white, fontSize: 21, fontWeight: '800', lineHeight: 26, marginTop: 4 },
  heroWords: { flex: 1, justifyContent: 'center', padding: 18, width: '57%' },
  hidden: { opacity: 0 },
  item: { gap: 8, paddingVertical: 4 },
  job: { ...shadow, backgroundColor: colors.surface, borderRadius: 20, flexBasis: '47%', flexGrow: 1, gap: 10, minHeight: 104, padding: 14 },
  jobCount: { fontSize: 28, fontWeight: '800' },
  jobLabel: { color: colors.text, fontSize: fs.body, fontWeight: '700', lineHeight: 17 },
  jobs: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  linkText: { color: colors.accent, fontSize: fs.body, fontWeight: '700' },
  note: { color: colors.textSecondary, fontSize: fs.secondary, lineHeight: 17 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.985 }] },
  result: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  resultMore: { alignSelf: 'stretch', gap: 10, marginTop: 10 },
  resultSub: { color: colors.textSecondary, fontSize: fs.card, lineHeight: 20, maxWidth: 300, textAlign: 'center' },
  resultTitle: { color: colors.text, fontSize: fs.title, fontWeight: '800', marginTop: 8, textAlign: 'center' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  section: { alignItems: 'flex-end', flexDirection: 'row', gap: 12, marginTop: 8 },
  sectionLink: { alignItems: 'center', flexDirection: 'row', gap: 2 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800', lineHeight: 24 },
  sign: { alignItems: 'center', backgroundColor: colors.deep, borderRadius: 24, flexDirection: 'row', gap: 14, padding: 18 },
  signAbout: { color: '#FDBA74', fontSize: fs.secondary, fontWeight: '700' },
  signAmount: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 18, minWidth: 84, paddingHorizontal: 12, paddingVertical: 10 },
  signBin: { color: colors.white, fontSize: 38, fontWeight: '800', lineHeight: 46 },
  signNumber: { color: colors.white, fontSize: 30, fontWeight: '800', lineHeight: 36 },
  signUnit: { color: 'rgba(255,255,255,0.88)', fontSize: fs.label, fontWeight: '700' },
  step: { alignItems: 'center', flex: 1, gap: 5 },
  stepDone: { backgroundColor: colors.success },
  stepDot: { alignItems: 'center', backgroundColor: colors.border, borderRadius: 12, height: 24, justifyContent: 'center', width: 24 },
  stepLine: { backgroundColor: colors.border, flex: 1, height: 3 },
  stepLineDone: { backgroundColor: colors.success },
  stepName: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '600' },
  stepNameNow: { color: colors.accent, fontWeight: '800' },
  stepNow: { backgroundColor: colors.accent, boxShadow: '0px 0px 0px 4px rgba(194, 65, 12, 0.16)' },
  stepNumber: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '800' },
  stepRail: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row' },
  stepper: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 20, flexDirection: 'row', height: 40 },
  stepperButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 38 },
  stepperValue: { color: colors.text, fontSize: 15, fontWeight: '800', minWidth: 34, padding: 0, textAlign: 'center', width: 44 },
  steps: { ...shadow, backgroundColor: colors.surface, borderRadius: 20, flexDirection: 'row', paddingHorizontal: 6, paddingVertical: 14 },
  tick: { alignItems: 'center', backgroundColor: colors.success, borderRadius: 10, height: 20, justifyContent: 'center', width: 20 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  white: { color: colors.white },
})
