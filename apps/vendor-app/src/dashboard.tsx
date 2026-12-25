/** The parts of the dashboard on a vendor's home page: the online button, numbers that count up, the figures of today and the graph. */
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import type { StyleProp, TextStyle } from 'react-native'
import { ArrowRight, CirclePause, IndianRupee, Play, Power, TrendingUp, Wallet } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { linePath, niceScale, shortRupees } from './chartMath'
import { colors, fs, heroTone, shadow, statTones } from './theme'
import { Segment } from './ui'
import { useLandings } from './walletSpot'

/** A phone set to reduce motion shows the numbers and the graph at once. */
let isStill = false
AccessibilityInfo.isReduceMotionEnabled().then((value) => (isStill = value), () => {})

/** Calls `step` with 0 to 1, fast at first and slower at the end. Gives the way to stop it. */
function animate(ms: number, step: (done: number) => void) {
  const began = Date.now()
  let frame = 0
  const next = () => {
    const part = isStill ? 1 : Math.min(1, (Date.now() - began) / ms)
    step(1 - (1 - part) ** 3)
    if (part < 1) frame = requestAnimationFrame(next)
  }
  frame = requestAnimationFrame(next)
  return () => cancelAnimationFrame(frame)
}

/**
 * The splash covers the page while it loads, so nothing counts or rises until it has gone:
 * the vendor sees every number start from zero.
 */
const useCovered = () => useLandings() === 0

/** Runs from the number on screen to `target`: from 0 at first, and from the old one when it changes. */
function useTween(target: number) {
  const [value, setValue] = useState(0)
  const shown = useRef(0)
  const isCovered = useCovered()
  useEffect(() => {
    const from = shown.current
    if (isCovered || from === target) return
    return animate(1400, (done) => {
      shown.current = done === 1 ? target : from + (target - from) * done
      setValue(shown.current)
    })
  }, [target, isCovered])
  return value
}

/** 0 to 1, again each time `key` changes. */
function useGrow(key: string) {
  const [state, setState] = useState({ done: 0, key })
  const isCovered = useCovered()
  useEffect(() => (isCovered ? undefined : animate(1000, (done) => setState({ done, key }))), [key, isCovered])
  return state.key === key ? state.done : 0
}

/** A number that counts up. `money` is paise: whole rupees are passed on the way, so no paise flicker by. */
export function Count({ value, format = String, money = false, style }: { value: number; format?: (value: number) => string; money?: boolean; style?: StyleProp<TextStyle> }) {
  const now = useTween(value)
  const step = money && value % 100 === 0 ? 100 : 1
  return <NativeText numberOfLines={1} style={style}>{format(now === value ? value : Math.round(now / step) * step)}</NativeText>
}

const TRACK = 104
const KNOB = 30
const INSET = 3

export type ShopState = 'on' | 'off' | 'paused' | 'waiting'
const states = {
  on: { word: 'Online', fill: colors.success, card: '#F3FCF8', edge: '#C6EEDC' },
  off: { word: 'Offline', fill: colors.textMuted, card: colors.surface, edge: colors.border },
  paused: { word: 'Resume', fill: colors.amber, card: colors.warningSoft, edge: '#FCE0BF' },
  waiting: { word: 'Offline', fill: colors.textMuted, card: colors.warningSoft, edge: '#FCE0BF' },
} as const

/**
 * Whether the shop takes orders, with one big button to go online or offline. During a break the button ends it.
 * `onBreak` adds the small "Take a break" under the title.
 */
export function StatusCard({ state, title, sub, disabled, onPress, onBreak }: {
  state: ShopState
  title: string
  sub?: string | undefined
  disabled: boolean
  onPress: () => void
  onBreak?: (() => void) | undefined
}) {
  const { word, fill, card, edge } = states[state]
  const isOn = state === 'on'
  const [slide] = useState(() => new Animated.Value(isOn ? 1 : 0))
  useEffect(() => {
    Animated.spring(slide, { friction: 7, tension: 80, toValue: isOn ? 1 : 0, useNativeDriver: true }).start()
  }, [isOn, slide])
  const Icon = state === 'paused' ? Play : Power

  return (
    <View style={[styles.status, { backgroundColor: card, borderColor: edge }]}>
      <View style={styles.fill}>
        <NativeText numberOfLines={1} style={styles.statusTitle}>{title}</NativeText>
        {sub ? <NativeText numberOfLines={2} style={styles.note}>{sub}</NativeText> : null}
        {onBreak && (
          <Pressable accessibilityLabel="Take a break" accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} hitSlop={8} onPress={onBreak} style={styles.break}>
            <CirclePause color={colors.accent} size={13} />
            <NativeText style={styles.breakText}>Take a break</NativeText>
          </Pressable>
        )}
      </View>
      <Pressable
        accessibilityLabel={state === 'paused' ? 'Resume orders now' : 'Take orders'}
        accessibilityRole={state === 'paused' ? 'button' : 'switch'}
        accessibilityState={state === 'paused' ? { disabled } : { checked: isOn, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.track, { backgroundColor: fill, boxShadow: isOn ? `0px 4px 12px ${colors.success}55` : 'none' }, disabled && styles.dim]}
      >
        {/* The word stands on the side the knob has left. */}
        <NativeText style={[styles.trackText, isOn ? { left: INSET, right: KNOB + INSET } : { left: KNOB + INSET, right: INSET }]}>{word}</NativeText>
        <Animated.View style={[styles.knob, { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, TRACK - KNOB - INSET * 2] }) }] }]}>
          <Icon color={fill} size={15} strokeWidth={3} />
        </Animated.View>
      </Pressable>
    </View>
  )
}

const RING = 92
const STROKE = 9
const RADIUS = (RING - STROKE) / 2
const AROUND = 2 * Math.PI * RADIUS

/** A circle that fills up as today's sales come near those of yesterday, and turns green when they pass them. */
function Ring({ percent }: { percent: number }) {
  const now = useTween(percent)
  const id = `ring${useId().replace(/\W/g, '')}`
  const shades = percent >= 100 ? ['#34D399', colors.success] : heroTone.ring
  return (
    <View accessibilityLabel={`${percent}% of yesterday's sales`} accessible style={styles.ring}>
      <Svg height={RING} width={RING}>
        <Defs>
          <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1">
            {shades.map((shade, i) => <Stop key={shade} offset={i / (shades.length - 1)} stopColor={shade} />)}
          </LinearGradient>
        </Defs>
        <Circle cx={RING / 2} cy={RING / 2} fill={colors.surface} r={RADIUS} stroke="rgba(124,58,237,0.12)" strokeWidth={STROKE} />
        <Circle
          cx={RING / 2}
          cy={RING / 2}
          fill="none"
          r={RADIUS}
          stroke={`url(#${id})`}
          strokeDasharray={`${AROUND} ${AROUND}`}
          strokeDashoffset={AROUND * (1 - Math.min(100, now) / 100)}
          strokeLinecap="round"
          strokeWidth={STROKE}
          // It starts at the top.
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        />
      </Svg>
      <View style={styles.ringWords}>
        <NativeText style={styles.ringValue}>{Math.round(now)}%</NativeText>
        <NativeText style={styles.ringLabel}>of yesterday</NativeText>
      </View>
    </View>
  )
}

/** The card of the day: what was sold, how far that is from yesterday, and what the vendor keeps. */
export function SalesHero({ sales, yesterday, earned, money, note }: {
  /** In paise. Undefined until it is known. */
  sales: number | undefined
  yesterday: number | undefined
  earned: number | undefined
  money: (paise: number) => string
  note?: string | undefined
}) {
  const known = sales !== undefined && yesterday !== undefined
  const ahead = known && yesterday > 0 && sales >= yesterday
  const compared = !known
    ? ''
    : yesterday === 0
      ? 'Nothing was sold yesterday'
      : sales === yesterday
        ? 'The same as yesterday'
        : ahead
          ? `${money(sales - yesterday)} more than yesterday`
          : `${money(yesterday - sales)} to reach yesterday`
  const date = new Date().toDateString().split(' ')

  return (
    <View style={styles.hero}>
      <Shade shades={heroTone.wash} />
      <View style={styles.heroTop}>
        <View style={styles.heroIcon}>
          <Shade shades={heroTone.mark} />
          {/* In a view of its own, or the browser draws the fill over the icon. */}
          <View>
            <IndianRupee color={colors.white} size={16} strokeWidth={2.5} />
          </View>
        </View>
        <View style={styles.fill}>
          <NativeText accessibilityRole="header" style={styles.heroTitle}>Today&apos;s sales</NativeText>
          <NativeText style={styles.note}>{`${date[0]}, ${Number(date[2])} ${date[1]}`}</NativeText>
        </View>
        <View style={styles.live}>
          <View style={styles.liveDot} />
          <NativeText style={styles.liveText}>Live</NativeText>
        </View>
      </View>

      <View style={styles.heroMiddle}>
        <View accessibilityLabel={`Sales today: ${sales === undefined ? 'loading' : money(sales)}`} accessible style={styles.fill}>
          {sales === undefined ? <NativeText style={styles.heroValue}>–</NativeText> : <Count format={money} money style={styles.heroValue} value={sales} />}
          {compared !== '' && (
            <View style={[styles.compare, ahead && styles.compareAhead]}>
              {ahead && <TrendingUp color={colors.success} size={13} />}
              <NativeText style={[styles.compareText, ahead && styles.compareTextAhead]}>{compared}</NativeText>
            </View>
          )}
        </View>
        {known && yesterday > 0 && <Ring percent={Math.round((sales / yesterday) * 100)} />}
      </View>

      <View style={styles.heroRow}>
        <View style={styles.heroCell}>
          <View style={styles.cellTop}>
            <View style={[styles.cellIcon, { backgroundColor: statTones.green.to }]}>
              <Wallet color={statTones.green.ink} size={12} />
            </View>
            <NativeText style={styles.note}>You earned</NativeText>
          </View>
          {earned === undefined ? <NativeText style={styles.heroNumber}>–</NativeText> : <Count format={money} money style={styles.heroNumber} value={earned} />}
        </View>
        <View style={styles.heroCell}>
          <View style={styles.cellTop}>
            <View style={[styles.cellIcon, { backgroundColor: statTones.orange.to }]}>
              <TrendingUp color={statTones.orange.ink} size={12} />
            </View>
            <NativeText style={styles.note}>Sales yesterday</NativeText>
          </View>
          <NativeText numberOfLines={1} style={styles.heroNumber}>{yesterday === undefined ? '–' : money(yesterday)}</NativeText>
        </View>
      </View>
      {note ? <NativeText style={styles.note}>{note}</NativeText> : null}
    </View>
  )
}

/** A fill that runs through the shades, from the top left to the bottom right. */
function Shade({ shades }: { shades: readonly string[] }) {
  const id = `shade${useId().replace(/\W/g, '')}`
  return (
    <View style={StyleSheet.absoluteFill}>
      <Svg height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100" width="100%">
        <Defs>
          <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1">
            {shades.map((shade, i) => <Stop key={shade} offset={i / (shades.length - 1)} stopColor={shade} />)}
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#${id})`} height="100" width="100" />
      </Svg>
    </View>
  )
}

/** One figure of the day, on a light card of its own colour. Two stand next to each other. */
export function Kpi({ icon: Icon, label, value, format = String, money = false, note, tone }: {
  icon: LucideIcon
  label: string
  /** Undefined until it is known. */
  value: number | undefined
  format?: (value: number) => string
  money?: boolean
  note: string
  tone: keyof typeof statTones
}) {
  const { from, to, edge, ink } = statTones[tone]
  return (
    <View accessibilityLabel={`${label}: ${value === undefined ? 'loading' : format(value)}. ${note}`} accessible style={[styles.kpi, { backgroundColor: from, borderColor: edge }]}>
      <Shade shades={[from, to]} />
      <View style={styles.kpiIcon}>
        <Icon color={ink} size={16} strokeWidth={2.4} />
      </View>
      <View style={styles.fill}>
        {value === undefined ? <NativeText style={[styles.kpiValue, { color: ink }]}>–</NativeText> : <Count format={format} money={money} style={[styles.kpiValue, { color: ink }]} value={value} />}
        <NativeText numberOfLines={1} style={styles.kpiLabel}>{label}</NativeText>
        <NativeText numberOfLines={1} style={styles.kpiNote}>{note}</NativeText>
      </View>
    </View>
  )
}

export const Kpis = ({ children }: { children: ReactNode }) => <View style={styles.kpis}>{children}</View>

/* ---------- The graph ---------- */

/** One day. */
export type Point = { key: string; label: string; orders: number; salesPaise: number; earnedPaise: number }
export type Range = 'week' | 'month'

const ranges = [['week', '7 days'], ['month', '30 days']] as const
const metrics = [['salesPaise', 'Sales'], ['earnedPaise', 'Earnings'], ['orders', 'Orders']] as const
type Metric = (typeof metrics)[number][0]

/** The graph of the home page: sales, earnings or orders of each day, for 7 or 30 days. */
export function TrendCard({ points, range, onRange, money, onMore, note }: {
  /** The oldest day first and today last. Undefined while it loads. */
  points: readonly Point[] | undefined
  range: Range
  onRange: (range: Range) => void
  money: (paise: number) => string
  onMore: () => void
  note?: string | undefined
}) {
  const [metric, setMetric] = useState<Metric>('salesPaise')
  const isMoney = metric !== 'orders'
  const format = isMoney ? money : (value: number) => `${value} ${value === 1 ? 'order' : 'orders'}`
  const values = points?.map((point) => point[metric]) ?? []
  const total = values.reduce((sum, value) => sum + value, 0)
  const best = points?.find((point) => point[metric] === Math.max(...values))

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <NativeText accessibilityRole="header" style={styles.cardTitle}>Business overview</NativeText>
        <Pressable accessibilityLabel="Full report" accessibilityRole="button" hitSlop={10} onPress={onMore} style={styles.more}>
          <NativeText style={styles.moreText}>Full report</NativeText>
          <ArrowRight color={colors.accent} size={13} />
        </Pressable>
      </View>
      <Segment onChange={onRange} options={ranges} value={range} />
      <View style={styles.metrics}>
        {metrics.map(([id, label]) => (
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: id === metric }} key={id} onPress={() => setMetric(id)} style={[styles.metric, id === metric && styles.metricOn]}>
            <NativeText style={[styles.metricText, id === metric && styles.metricTextOn]}>{label}</NativeText>
          </Pressable>
        ))}
      </View>
      <View>
        {points === undefined ? <NativeText style={styles.total}>–</NativeText> : <Count format={isMoney ? money : String} money={isMoney} style={styles.total} value={total} />}
        <NativeText numberOfLines={1} style={styles.note}>
          {points === undefined
            ? 'Loading your orders…'
            : total === 0
              ? 'Nothing in these days yet'
              : `In ${points.length} days · best ${best!.label}: ${format(best![metric])}`}
        </NativeText>
      </View>
      <Trend format={format} isMoney={isMoney} key={metric + range} metric={metric} points={points ?? []} />
      {note ? <NativeText style={styles.note}>{note}</NativeText> : null}
    </View>
  )
}

const HEIGHT = 140
const TOP = 8
const AXIS = 38
const EDGE = 6
const STEPS = 4

/** A line over a soft fill, with a scale at the left. It rises from the bottom, and a tap picks a day. */
function Trend({ points, metric, isMoney, format }: { points: readonly Point[]; metric: Metric; isMoney: boolean; format: (value: number) => string }) {
  const fill = `trend${useId().replace(/\W/g, '')}`
  const [width, setWidth] = useState(0)
  const [pickedKey, setPicked] = useState<string>()
  const grown = useGrow(points.length ? 'ready' : 'empty')

  // With nothing sold, the scale still shows amounts a vendor knows: ₹100 to ₹400.
  const highest = Math.max(0, ...points.map((point) => point[metric]))
  const { top } = niceScale(highest || (isMoney ? 40_000 : STEPS), STEPS, isMoney ? 100 : 1)
  const plot = Math.max(0, width - AXIS)
  const slot = points.length > 1 ? (plot - EDGE * 2) / (points.length - 1) : 0
  const bottom = TOP + HEIGHT
  const dots = points.map((point, i) => ({ x: AXIS + EDGE + i * slot, y: bottom - (point[metric] / top) * HEIGHT * grown }))
  // Today is shown until another day is tapped.
  const found = points.findIndex((point) => point.key === pickedKey)
  const at = found < 0 ? points.length - 1 : found
  const picked = points[at]
  const dot = dots[at]
  // Every day of a week has its name. In a month, one day a week does.
  const every = points.length > 7 ? 7 : 1

  return (
    <View style={styles.trend}>
      <NativeText accessibilityLiveRegion="polite" style={styles.picked}>
        {picked ? `${at === points.length - 1 ? 'Today' : picked.label}: ${format(picked[metric])}` : ' '}
      </NativeText>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.plot}>
        {width > 0 && (
          <Svg height={bottom + 4} width={width}>
            <Defs>
              <LinearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={colors.accent} stopOpacity={0.28} />
                <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {Array.from({ length: STEPS + 1 }, (_, i) => (
              <Line key={i} stroke={colors.border} strokeDasharray={i ? '3 4' : undefined} strokeWidth={1} x1={AXIS} x2={width} y1={bottom - (i / STEPS) * HEIGHT} y2={bottom - (i / STEPS) * HEIGHT} />
            ))}
            {dots.length > 1 && (
              <>
                <Path d={`${linePath(dots)} L${dots.at(-1)!.x},${bottom} L${dots[0]!.x},${bottom} Z`} fill={`url(#${fill})`} />
                <Path d={linePath(dots)} fill="none" stroke={colors.accent} strokeLinecap="round" strokeWidth={2.5} />
              </>
            )}
            {dot && (
              <>
                <Line stroke={colors.accent} strokeDasharray="3 3" strokeWidth={1} x1={dot.x} x2={dot.x} y1={dot.y} y2={bottom} />
                <Circle cx={dot.x} cy={dot.y} fill={colors.surface} r={5} stroke={colors.accent} strokeWidth={2.5} />
              </>
            )}
          </Svg>
        )}
        {Array.from({ length: STEPS + 1 }, (_, i) => (
          <NativeText key={i} style={[styles.scale, { top: bottom - (i / STEPS) * HEIGHT - 7 }]}>
            {isMoney ? shortRupees((top / STEPS) * i) : (top / STEPS) * i}
          </NativeText>
        ))}
        {/* The whole column of a day is its tap target. */}
        <View style={[styles.targets, { left: AXIS + EDGE - slot / 2, right: EDGE - slot / 2 }]}>
          {points.map((point) => (
            <Pressable accessibilityLabel={`${point.label}: ${format(point[metric])}`} accessibilityRole="button" key={point.key} onPress={() => setPicked(point.key)} style={styles.target} />
          ))}
        </View>
      </View>
      <View style={styles.days}>
        {width > 0 &&
          points.map((point, i) =>
            // Counted back from today, so the last day always has its name.
            (points.length - 1 - i) % every === 0 ? (
              <NativeText key={point.key} numberOfLines={1} style={[styles.day, { left: Math.min(width - 44, Math.max(0, dots[i]!.x - 22)) }, i === at && styles.dayOn]}>
                {point.label}
              </NativeText>
            ) : null
          )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  status: { alignItems: 'center', borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  statusTitle: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  break: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 4, marginTop: 3 },
  breakText: { color: colors.accent, fontSize: fs.secondary, fontWeight: '600' },
  track: { borderRadius: 18, height: KNOB + INSET * 2, padding: INSET, width: TRACK },
  trackText: { color: colors.white, fontSize: fs.body, fontWeight: '800', lineHeight: KNOB + INSET * 2, position: 'absolute', textAlign: 'center', top: 0 },
  knob: { alignItems: 'center', backgroundColor: colors.white, borderRadius: KNOB / 2, height: KNOB, justifyContent: 'center', width: KNOB },
  dim: { opacity: 0.55 },
  hero: { backgroundColor: heroTone.wash[0], borderColor: heroTone.edge, borderRadius: 22, borderWidth: 1, gap: 14, overflow: 'hidden', padding: 16, ...shadow },
  heroTop: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  heroIcon: { alignItems: 'center', borderRadius: 12, height: 34, justifyContent: 'center', overflow: 'hidden', width: 34 },
  heroTitle: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  live: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: 12, flexDirection: 'row', gap: 5, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { backgroundColor: colors.success, borderRadius: 3, height: 6, width: 6 },
  liveText: { color: colors.success, fontSize: fs.label, fontWeight: '700' },
  heroMiddle: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: RING },
  heroValue: { color: heroTone.ink, fontSize: 36, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: -0.5 },
  compare: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 10, flexDirection: 'row', gap: 4, marginTop: 4, paddingHorizontal: 8, paddingVertical: 4 },
  compareAhead: { backgroundColor: '#E7F8F0' },
  compareText: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '700' },
  compareTextAhead: { color: colors.success },
  ring: { height: RING, width: RING },
  ringWords: { alignItems: 'center', inset: 0, justifyContent: 'center', position: 'absolute' },
  ringValue: { color: colors.text, fontSize: fs.amount, fontVariant: ['tabular-nums'], fontWeight: '800' },
  ringLabel: { color: colors.textSecondary, fontSize: 9 },
  heroRow: { flexDirection: 'row', gap: 10 },
  heroCell: { backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 14, flex: 1, gap: 4, padding: 12 },
  cellTop: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  cellIcon: { alignItems: 'center', borderRadius: 7, height: 20, justifyContent: 'center', width: 20 },
  heroNumber: { color: colors.text, fontSize: fs.section, fontVariant: ['tabular-nums'], fontWeight: '800' },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexBasis: '47%', flexDirection: 'row', flexGrow: 1, gap: 9, overflow: 'hidden', padding: 10 },
  kpiIcon: { alignItems: 'center', backgroundColor: colors.surface, borderRadius: 11, height: 32, justifyContent: 'center', width: 32 },
  kpiValue: { fontSize: fs.title, fontVariant: ['tabular-nums'], fontWeight: '800' },
  kpiLabel: { color: colors.text, fontSize: fs.secondary, fontWeight: '700' },
  kpiNote: { color: colors.textSecondary, fontSize: fs.meta },
  note: { color: colors.textSecondary, fontSize: fs.label },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, gap: 10, padding: 14, ...shadow },
  cardTop: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  cardTitle: { color: colors.text, flex: 1, fontSize: fs.card, fontWeight: '700' },
  more: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  moreText: { color: colors.accent, fontSize: fs.body, fontWeight: '600' },
  metrics: { borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 18 },
  metric: { borderBottomColor: 'transparent', borderBottomWidth: 2, paddingVertical: 6 },
  metricOn: { borderBottomColor: colors.accent },
  metricText: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  metricTextOn: { color: colors.accent },
  total: { color: colors.text, fontSize: 24, fontVariant: ['tabular-nums'], fontWeight: '800' },
  trend: { gap: 4 },
  picked: { alignSelf: 'flex-end', backgroundColor: colors.soft, borderRadius: 10, color: colors.deep, fontSize: fs.label, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3 },
  plot: { height: TOP + HEIGHT + 4 },
  scale: { color: colors.textMuted, fontSize: fs.meta, left: 0, position: 'absolute', width: AXIS - 6 },
  targets: { bottom: 0, flexDirection: 'row', position: 'absolute', top: 0 },
  target: { flex: 1 },
  days: { height: 14 },
  day: { color: colors.textMuted, fontSize: fs.meta, position: 'absolute', textAlign: 'center', width: 44 },
  dayOn: { color: colors.deep, fontWeight: '700' },
})
