/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { LayoutChangeEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { makeLook } from '../../kit/look'
import { icons as common, Press } from '../../kit/parts'
import { Icon } from '../../ui'

export { Press } from '../../kit/parts'

export const icons = {
  ...common,
  back: require('./images/arrow-left.png'),
  bell: require('../../images/bell.png'),
  calendar: require('./images/calendar.png'),
  card: require('../../images/card.png'),
  dumbbell: require('./images/dumbbell.png'),
  filter: require('./images/sliders.png'),
  open: require('./images/arrow-up-right.png'),
  scan: require('./images/scan.png'),
  sort: require('./images/sort.png'),
} as const satisfies Record<string, number>

/** The teal and lime of Fitness, and the greys all modules share. */
export const v = {
  teal: '#0B6B5E',
  dark: '#07564C',
  tint: '#E6F4EF',
  /** Behind the next booking and the member card. */
  deep: '#03272B',
  lime: '#BEFF19',
  /** The search box. */
  field: '#F0F1F3',
  page: '#FFFFFF',
  white: '#FFFFFF',
  text: '#111827',
  sub: '#4B5563',
  muted: '#9CA3AF',
  line: '#E5E7EB',
  lineLight: '#F3F4F6',
  chip: '#F3F4F6',
  danger: '#EF4444',
  dangerTint: '#FEF2F2',
  success: '#059669',
  successText: '#047857',
  successTint: '#ECFDF5',
  star: '#F59E0B',
}

const look = makeLook({ ...v, accent: v.teal, done: [v.successText, v.successTint], emptyIcon: icons.dumbbell, off: [v.sub, v.chip], ring: '#BFE3D8' })

export const {
  Btn, CancelSheet, Chip, Failed, Field, Footer, Header, Loading, Notice, Option, Photo, SearchBox, SectionHead, Sheet, StatusPill, Stepper, TabBar,
  TextLink, Tile, Words, box, text,
} = look
const { Bone } = look

/**
 * The letters of Fitness: the same sizes, weights and line heights as those of Food in the same place. Change both
 * together. Everything that comes from the look above already has the letters of Food.
 */
export const letters = {
  /** The name of a main page. */
  page: { fontSize: 20, fontWeight: '700' },
  /** The name of a part of a page. */
  heading: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3, lineHeight: 24 },
  link: { fontSize: 13, fontWeight: '700' },
  /** The line under a name at the top, such as the address. */
  line: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  search: { fontSize: 16 },
  /** The words on a coloured card. */
  heroLabel: { fontSize: 12, fontWeight: '600' },
  heroTitle: { fontSize: 21, fontWeight: '700', lineHeight: 27 },
  heroText: { fontSize: 13 },
  button: { fontSize: 14, fontWeight: '700' },
  smallButton: { fontSize: 13, fontWeight: '700' },
  /** Under a round or square picture. */
  tile: { fontSize: 12, fontWeight: '500', lineHeight: 15 },
  /** A small card, as that of a restaurant. */
  cardName: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  /** A wide row with a photo, a price and a button, as that of a dish. */
  rowTag: { fontSize: 11.5, fontWeight: '700' },
  rowName: { fontSize: 17, fontWeight: '700', lineHeight: 22 },
  rowText: { fontSize: 13, lineHeight: 18 },
  price: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  oldPrice: { fontSize: 11, fontWeight: '500' },
  badge: { fontSize: 11, fontWeight: '700' },
  /** An hour or a day to choose. */
  time: { fontSize: 14, fontWeight: '600' },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 8 },
} as const

/** The width a part of the page really has, whatever the phone. 0 until it is known. Give `onLayout` to that part. */
export function useWidth() {
  const [width, setWidth] = useState(0)
  const onLayout = useCallback((event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width)), [])
  return { onLayout, width }
}

/** Blocks shown while a page of cards loads. */
export const Skeletons = ({ count = 3, height = 132 }: { count?: number; height?: number }) => (
  <View accessibilityLabel="Loading" accessible style={styles.skeletons}>
    {Array.from({ length: count }, (_, i) => (
      <Bone height={height} key={i} radius={22} />
    ))}
  </View>
)

/** A row of chips that scrolls sideways to the edges of the screen. */
export const Chips = ({ children }: { children: ReactNode }) => (
  <ScrollView contentContainerStyle={box.chips} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={box.bleed}>
    {children}
  </ScrollView>
)

/** The scrolling middle of a page. */
export function Body({ children, space = 0 }: { children: ReactNode; space?: number }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + space + 24 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  )
}

/** Five stars. With `onPick` each one is a button. */
export const Stars = ({ value, size = 14, onPick }: { value: number; size?: number; onPick?: (rating: number) => void }) => (
  <View accessibilityLabel={onPick ? undefined : `${value} out of 5 stars`} accessible={!onPick} style={styles.stars}>
    {[1, 2, 3, 4, 5].map((n) => {
      const star = <Icon size={size} source={icons.star} tint={n <= Math.round(value) ? v.star : v.line} />
      return onPick ? (
        <Press accessibilityLabel={n === 1 ? '1 star' : `${n} stars`} accessibilityState={{ selected: n === value }} hitSlop={4} key={n} onPress={() => onPick(n)}>
          {star}
        </Press>
      ) : (
        <View key={n}>{star}</View>
      )
    })}
  </View>
)

const styles = StyleSheet.create({ skeletons: { gap: 12 }, stars: { flexDirection: 'row', gap: 4 } })
