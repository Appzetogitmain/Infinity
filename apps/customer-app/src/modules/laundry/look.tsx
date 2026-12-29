/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ReactNode } from 'react'
import { Image, StyleSheet, TextInput, View } from 'react-native'
import type { ServiceId } from '@shared/contracts/laundry'
import { rupees } from '../../kit/format'
import { makeLook } from '../../kit/look'
import { icons as common, Press } from '../../kit/parts'
import { Icon, Label } from '../../ui'

/** How Laundry looks: its blue, its pictures and its letters. Every page takes its parts from here. */

export { Icon, Label } from '../../ui'
export { Loading, Page, Press } from '../../kit/parts'

export const icons = {
  ...common,
  arrow: require('../../images/arrow.png'),
  back: require('./images/arrow-left.png'),
  bell: require('../../images/bell.png'),
  calendar: require('./images/calendar.png'),
  filter: require('./images/sliders.png'),
} as const satisfies Record<string, number>

export const hero = require('./images/hero.jpg') as number
export const washer = require('./images/washer.png') as number
export const pictures: Record<ServiceId, number> = {
  alterations: require('./images/alterations.jpg'), bag_cleaning: require('./images/bag_cleaning.jpg'), carpet_cleaning: require('./images/carpet_cleaning.jpg'), concierge: require('./images/concierge.jpg'),
  curtain_cleaning: require('./images/curtain_cleaning.jpg'), dry_cleaning: require('./images/dry_cleaning.jpg'), home_organisation: require('./images/home_organisation.jpg'), pickup_delivery: require('./images/pickup_delivery.jpg'),
  premium_care: require('./images/premium_care.jpg'), shoe_cleaning: require('./images/shoe_cleaning.jpg'), sofa_cleaning: require('./images/sofa_cleaning.jpg'), steam_ironing: require('./images/steam_ironing.jpg'),
  subscription: require('./images/subscription.jpg'), tailoring: require('./images/tailoring.jpg'), wash_fold: require('./images/wash_fold.jpg'), wedding_dress: require('./images/wedding_dress.jpg'),
}

export const v = {
  blue: '#0B57E3',
  dark: '#0A4BC4',
  tint: '#EAF3FF',
  /** Around a card that stands on white. */
  edge: '#CFE1FB',
  field: '#E9EFF9',
  page: '#FFFFFF',
  white: '#FFFFFF',
  text: '#0B1533',
  sub: '#4B5563',
  muted: '#9CA3AF',
  line: '#DCE5F2',
  lineLight: '#E8EEF7',
  chip: '#F1F5FB',
  danger: '#DC2643',
  dangerTint: '#FEF2F2',
  success: '#12852F',
  successText: '#0B7A3B',
  successTint: '#E8F7ED',
  star: '#F59E0B',
}
/** The names the pages use for the same colours. */
export const color = { error: v.danger, line: v.line, purple: v.blue, red: v.danger, success: v.success, tab: v.sub, text: v.text, white: v.white }

const look = makeLook({ ...v, accent: v.blue, done: [v.successText, v.successTint], emptyIcon: icons.store, off: [v.sub, v.chip], ring: v.edge })
export const { Bone, Btn, CancelSheet, CartBarView, Chip, Failed, Field, Footer, Header, IconButton, Notice, Option, Photo, Sheet, TabBar, TextLink, Words } = look

/** The letters: the same sizes, weights and line heights as those of Fitness and Food in the same place. Change them together. */
export const letters = {
  page: { fontSize: 20, fontWeight: '700' },
  heading: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3, lineHeight: 24 },
  link: { fontSize: 13, fontWeight: '700' },
  line: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  search: { fontSize: 16 },
  heroTitle: { fontSize: 21, fontWeight: '700', lineHeight: 27 },
  heroText: { fontSize: 13, lineHeight: 18 },
  button: { fontSize: 14, fontWeight: '700' },
  tile: { fontSize: 12, fontWeight: '500', lineHeight: 15 },
  cardName: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  price: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  badge: { fontSize: 11, fontWeight: '700' },
  code: { fontSize: 27, fontWeight: '700', letterSpacing: 4 },
} as const

export const text = { ...look.text, ...StyleSheet.create({ title: { ...letters.heading, color: v.text } }) }
export const box = { ...look.box, ...StyleSheet.create({ card: { backgroundColor: v.white, borderColor: v.line, borderRadius: 18, borderWidth: 1, gap: 10, padding: 14 } }) }

type AllStyles = Parameters<typeof StyleSheet.create>[0]
export const themed = <S extends AllStyles>(make: () => S & AllStyles) => StyleSheet.create<S>(make())

export const Button = ({ tint, icon = icons.arrow, ...props }: { label: string; onPress: () => void; icon?: number; busy?: boolean; disabled?: boolean; tint?: string }) => <Btn icon={icon} tone={tint === v.danger ? 'danger' : 'accent'} {...props} />

/** Chips that scroll sideways inside their card or page. */
export { Chips } from '../../kit/parts'

export const SkeletonList = ({ heights }: { heights: number[] }) => <View accessibilityLabel="Loading" accessible style={styles.list}>{heights.map((height, i) => <Bone height={height} key={i} radius={18} />)}</View>

export function BillCard({ lines, totalPaise, isOld = false, total = 'To pay' }: { lines: [name: string, paise: number][]; totalPaise: number; isOld?: boolean; total?: string }) {
  return (
    <View style={[box.card, isOld && styles.old]}>
      <Label style={text.strong}>Bill</Label>
      {lines.filter(([, paise]) => paise !== 0).map(([name, paise]) => <View key={name} style={box.between}><Words>{name}</Words><Words style={paise < 0 ? styles.good : styles.amount}>{rupees(paise)}</Words></View>)}
      <View style={[box.between, styles.total]}><Label style={text.title}>{total}</Label><Label style={text.title}>{rupees(totalPaise)}</Label></View>
    </View>
  )
}

/** Bars that fill up. `step` below 0 shows nothing. */
export function Steps({ names, step }: { names: readonly string[]; step: number }) {
  if (step < 0) return null
  return (
    <View style={styles.steps}>
      {names.map((name, i) => <View key={name} style={styles.step}><View style={[styles.stepBar, i <= step && styles.stepDone]} /><Label style={[styles.stepName, i <= step && styles.stepNameDone]}>{name}</Label></View>)}
    </View>
  )
}

/** A code the customer says aloud. */
export function CodeCard({ title, body, code }: { title: string; body: string; code: string }) {
  return (
    <View style={[box.card, box.row, styles.code]}>
      <View style={box.fill}><Label style={styles.codeTitle}>{title}</Label><Words style={styles.codeText}>{body}</Words></View>
      <Label accessibilityLabel={code.split('').join(' ')} style={styles.codeNumber}>{code}</Label>
    </View>
  )
}

/** The same box as in Fitness, in the pale blue of Laundry. */
export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={styles.search}>
      <Icon size={20} source={icons.search} tint={v.sub} />
      <TextInput accessibilityLabel={label} autoCorrect={false} cursorColor={v.blue} maxFontSizeMultiplier={1.2} maxLength={60} onChangeText={onChange} placeholder={label} placeholderTextColor={v.sub} returnKeyType="search" style={styles.input} value={value} />
      {value !== '' && <Press accessibilityLabel="Clear search" hitSlop={8} onPress={() => onChange('')}><Icon size={18} source={icons.close} tint={v.sub} /></Press>}
    </View>
  )
}

/** What is in the cart, over the bottom of a page. `lift` keeps it above the bar with the tabs. */
export const CartBar = ({ count, name, paise, onPress, lift = 0 }: { count: number; name: string; paise: number; onPress: () => void; lift?: number }) => (
  <CartBarView about={`${count} ${count === 1 ? 'item' : 'items'} · ${rupees(paise)}`} count={count} lift={lift} names={name} onPress={onPress} />
)

/** A blue circle with a check: our team has looked at the papers of this shop. */
export const Verified = ({ size = 16 }: { size?: number }) => <View accessibilityLabel="Verified" style={[styles.verified, { borderRadius: size / 2, height: size, width: size }]}><Icon size={size * 0.62} source={common.check} tint={v.white} /></View>

/** A picture that fills its frame, with the words over it. */
export const Cover = ({ source, style, children }: { source: number; style?: object; children?: ReactNode }) => <View style={style}><Image accessible={false} resizeMode="cover" source={source} style={styles.cover} />{children}</View>

const styles = StyleSheet.create({
  list: { gap: 12 },
  search: { alignItems: 'center', backgroundColor: v.field, borderRadius: 16, flexDirection: 'row', gap: 10, height: 50, paddingHorizontal: 14 },
  input: { ...letters.search, color: v.text, flex: 1, height: 50, minWidth: 0, padding: 0 },
  old: { opacity: 0.6 },
  good: { color: v.successText, fontWeight: '700' },
  amount: { color: v.text, fontWeight: '600' },
  total: { borderTopColor: v.line, borderTopWidth: 1, paddingTop: 10 },
  steps: { flexDirection: 'row', gap: 5, marginTop: 4 },
  step: { flex: 1, gap: 6 },
  stepBar: { backgroundColor: v.line, borderRadius: 3, height: 5 },
  stepDone: { backgroundColor: v.blue },
  stepName: { color: v.sub, fontSize: 11, textAlign: 'center' },
  stepNameDone: { color: v.dark, fontWeight: '700' },
  code: { backgroundColor: v.blue, borderColor: v.blue },
  codeTitle: { ...letters.cardName, color: v.white },
  codeText: { color: '#DCE9FF' },
  codeNumber: { ...letters.code, color: v.white },
  verified: { alignItems: 'center', backgroundColor: v.blue, justifyContent: 'center' },
  cover: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
})
