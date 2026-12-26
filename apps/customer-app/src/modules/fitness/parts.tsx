import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { makeLook } from '../../kit/look'
import { icons, Press } from '../../kit/parts'
import { Icon } from '../../ui'

export { Press, icons } from '../../kit/parts'

/** The violet of the Fitness card on the home page, and the greys all modules share. */
export const v = {
  violet: '#8839EF',
  dark: '#6D28D9',
  tint: '#F5F0FF',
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

const look = makeLook({ ...v, accent: v.violet, done: [v.successText, v.successTint], emptyIcon: icons.store, off: [v.sub, v.chip], ring: '#DDD0FB' })

export const {
  Btn, CancelSheet, Chip, Failed, Field, Footer, Header, Loading, Notice, Option, Photo, SearchBox, SectionHead, Sheet, StatusPill, Stepper, TabBar,
  TextLink, Tile, Words, box, text,
} = look
const { Bone } = look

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
