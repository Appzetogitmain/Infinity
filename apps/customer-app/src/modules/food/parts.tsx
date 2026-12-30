import { createContext, useContext, useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Animated, Platform, Pressable, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native'
import type { ViewStyle } from 'react-native'
import { makeLook } from '../../kit/look'
import { Press, icons } from '../../kit/parts'
import { Icon, Label, color, theme } from '../../ui'
import type { ThemeName } from '../../theme'
import { countOf, rupees, totalOf } from './model'
import { useFood } from './store'

export { Press, icons } from '../../kit/parts'

/** The red of Food and the greys that go with it. Only this module uses them. */
export const f = {
  red: '#E11D48',
  dark: '#BE123C',
  tint: '#FFF1F2',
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
  gold: '#FFE08A',
  /** A star of a rating that is switched on. */
  star: '#F59E0B',
  /** A see-through dark button that floats over the page. */
  floating: '#111827B8',
  /** The green of a rating on the first page. */
  rate: '#00A754',
}

export type Shades = typeof f
const lookIn = (shades: Shades, ring: string) => ({
  ...makeLook({
    ...shades,
    accent: shades.red,
    done: [shades.successText, shades.successTint],
    emptyIcon: icons.utensils,
    // Grey, so "Cancelled" does not look like the red of an order on its way.
    off: [shades.sub, shades.chip],
    ring,
  }),
  f: shades,
})
const look = lookIn(f, '#FECDD3')

let painted: { look: typeof look; name: ThemeName } | undefined
/** The same pieces in the theme the user picked, for a page of Food that opens outside Food. */
export function appLook() {
  if (painted?.name !== theme) {
    const { brand, field, line, page, text: ink, textMuted } = color
    painted = { look: lookIn({ ...f, chip: field, dark: brand, line, lineLight: line, page, red: brand, sub: textMuted, text: ink, tint: field }, line), name: theme }
  }
  return painted.look
}
/** The look of the lists of orders and tables: that of Food, unless a page around them gives another. */
export const Look = createContext(look)
/** The look around this component, with the styles that `make` draws in its colours. */
export function useLook<S>(make: (shades: Shades) => S) {
  const around = useContext(Look)
  return { ...around, styles: useMemo(() => make(around.f), [around, make]) }
}

export const {
  Arrow,
  Banners,
  Btn,
  CancelSheet,
  Chip,
  Failed,
  Field,
  Footer,
  Header,
  IconButton,
  LiveBar,
  Loading,
  Notice,
  Option,
  Photo,
  SearchBox,
  Sheet,
  StatusPill,
  Stepper,
  TabBar,
  TextLink,
  Tile,
  Timeline,
  Words,
  box,
  text,
} = look
export const Skeleton = look.Bone
/** The name of a part of a page, with its icon and an optional link at the end. */
export const SectionTitle = look.SectionHead

const foodColor: Record<string, [string, string]> = {
  veg: [f.success, 'Vegetarian'],
  egg: ['#D08700', 'Contains egg'],
  non_veg: [f.danger, 'Non-vegetarian'],
}
/** The square mark on Indian food packs. The small one has no ground of its own, so it can stand on a dark label too. */
export function FoodMark({ type, isSmall = false }: { type: string; isSmall?: boolean }) {
  const [shade, name] = foodColor[type] ?? [f.danger, 'Non-vegetarian']
  return (
    <View accessibilityLabel={name} accessible style={[styles.mark, { borderColor: shade }, isSmall && styles.markSmall]}>
      <View style={[styles.markDot, { backgroundColor: shade }, isSmall && styles.markDotSmall]} />
    </View>
  )
}

/** Five stars. With `onPick` each one is a button, without it they only show a rating. */
export function Stars({ value, size = 14, onPick }: { value: number; size?: number; onPick?: (rating: number) => void }) {
  const star = (n: number) => <Icon size={size} source={icons.star} tint={n <= value ? f.star : f.line} />
  const gap = Math.round(size / 4)
  if (!onPick) {
    return (
      <View accessibilityLabel={`${value} out of 5 stars`} accessible style={[styles.stars, { gap }]}>
        {[1, 2, 3, 4, 5].map((n) => (
          <View key={n}>{star(n)}</View>
        ))}
      </View>
    )
  }
  return (
    <View accessibilityRole="radiogroup" style={[styles.stars, { gap }]}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Press
          accessibilityLabel={n === 1 ? '1 star' : `${n} stars`}
          accessibilityRole="radio"
          accessibilityState={{ checked: n === value }}
          bounce
          hitSlop={4}
          key={n}
          onPress={() => onPick(n)}
        >
          {star(n)}
        </Press>
      ))}
    </View>
  )
}

/** Blocks shown while a page of cards loads. */
export function SkeletonList({ heights }: { heights: number[] }) {
  const { Bone } = useContext(Look)
  return (
    <View accessibilityLabel="Loading" accessible style={styles.skeletons}>
      {heights.map((height, i) => (
        <Bone height={height} key={i} radius={22} />
      ))}
    </View>
  )
}

/** A ground that goes from one colour to another. The browser preview has another name for it. */
export const shade = (css: string): ViewStyle => (Platform.OS === 'web' ? ({ backgroundImage: css } as ViewStyle) : { experimental_backgroundImage: css })

/** A row of chips that scrolls sideways to the edges of the screen. */
export const Chips = ({ children }: { children: ReactNode }) => (
  <ScrollView contentContainerStyle={styles.chips} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={box.bleed}>
    {children}
  </ScrollView>
)

/** The round cart bar, always in reach at the bottom while there is something in the cart. */
export function CartBar() {
  const { cart, open, tabSpace } = useFood()
  const lines = cart?.lines ?? []
  const count = countOf(lines)
  return (
    <look.CartBarView
      lift={tabSpace}
      about={`${count} ${count === 1 ? 'item' : 'items'} • ${rupees(totalOf(lines))}`}
      count={count}
      names={lines.map((line) => (line.quantity > 1 ? `${line.name} ×${line.quantity}` : line.name)).join(', ') || (cart?.restaurantName ?? '')}
      onPress={() => open({ name: 'cart' })}
    />
  )
}

/** A small switch with its name before it. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const at = useAnimatedValue(on ? 1 : 0)
  useEffect(() => {
    Animated.timing(at, { duration: 160, toValue: on ? 1 : 0, useNativeDriver: true }).start()
  }, [at, on])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      hitSlop={8}
      onPress={() => onChange(!on)}
      style={styles.switchRow}
    >
      <Label style={[styles.switchText, on && styles.switchTextOn]}>{label}</Label>
      <View style={[styles.switch, on && styles.switchOn]}>
        <Animated.View
          style={[styles.knob, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 14] }) }] }]}
        />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', backgroundColor: f.white, borderRadius: 3, borderWidth: 1.5, height: 15, justifyContent: 'center', width: 15 },
  markDot: { borderRadius: 4, height: 7, width: 7 },
  markSmall: { backgroundColor: 'transparent', borderRadius: 2, height: 11, width: 11 },
  markDotSmall: { height: 5, width: 5 },
  stars: { alignItems: 'center', flexDirection: 'row' },
  skeletons: { gap: 12, padding: 16 },
  chips: { gap: 8, paddingHorizontal: 16 },

  switchRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 46 },
  switchText: { color: f.sub, fontSize: 12, fontWeight: '600' },
  switchTextOn: { color: f.successText },
  switch: { backgroundColor: f.line, borderRadius: 11, height: 22, padding: 2, width: 36 },
  switchOn: { backgroundColor: f.success },
  knob: { backgroundColor: f.white, borderRadius: 9, height: 18, width: 18 },
})
