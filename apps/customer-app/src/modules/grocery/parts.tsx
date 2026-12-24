/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { StyleSheet, View } from 'react-native'
import { rupees } from '../../kit/format'
import { makeLook } from '../../kit/look'
import { Press, icons as kitIcons } from '../../kit/parts'
import { Icon } from '../../ui'
import { countOf, totalOf } from './model'
import { useGrocery } from './store'

export { Press } from '../../kit/parts'

/** The green of Grocery and the greys that go with it. Only this module uses them. */
export const g = {
  green: '#15803D',
  dark: '#166534',
  hero: '#12803B',
  bright: '#16A34A',
  tint: '#F0FDF4',
  page: '#F8F9FA',
  white: '#FFFFFF',
  text: '#111827',
  sub: '#4B5563',
  muted: '#9CA3AF',
  line: '#E5E7EB',
  lineLight: '#F3F4F6',
  chip: '#F3F4F6',
  danger: '#EF4444',
  dangerTint: '#FEF2F2',
  gold: '#FFE08A',
  /** A star of a rating that is switched on. */
  star: '#F59E0B',
  /** A see-through dark button that floats over a photo. */
  floating: '#111827B8',
}

export const icons = {
  ...kitIcons,
  basket: require('./images/basket.png'),
  grid: require('./images/grid.png'),
  package: require('./images/package.png'),
  percent: require('./images/percent.png'),
  priceDown: require('./images/price-down.png'),
  priceUp: require('./images/price-up.png'),
  share: require('./images/share.png'),
  tag: require('./images/tag.png'),
  tags: require('./images/tags.png'),
  zap: require('./images/zap.png'),
} as const satisfies Record<string, number>

const look = makeLook({
  ...g,
  accent: g.green,
  // Grey, so "Delivered" does not look like the green of an order on its way.
  done: [g.sub, g.chip],
  emptyIcon: icons.basket,
  ring: '#BBF7D0',
  success: g.green,
})

export const {
  Arrow,
  Banners,
  Bone,
  Btn,
  Chip,
  Failed,
  Field,
  Header,
  LiveBar,
  Notice,
  Photo,
  SearchBox,
  SectionHead,
  Sheet,
  StatusPill,
  Stepper,
  TabBar,
  Tile,
  Timeline,
  Words,
  box,
  text,
} = look

/** Five stars. With `onPick` each one is a button, without it they only show a rating. */
export function Stars({ value, size = 14, onPick }: { value: number; size?: number; onPick?: (rating: number) => void }) {
  const star = (n: number) => <Icon size={size} source={icons.star} tint={n <= value ? g.star : g.line} />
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

/** The round cart bar, always in reach at the bottom while there is something in the cart. */
export function CartBar() {
  const { cart, open, tabSpace } = useGrocery()
  const lines = cart?.lines ?? []
  const count = countOf(lines)
  return (
    <look.CartBarView
      lift={tabSpace}
      about={`${count} ${count === 1 ? 'item' : 'items'} • ${rupees(totalOf(lines))}`}
      count={count}
      names={lines.map((line) => (line.quantity > 1 ? `${line.name} ×${line.quantity}` : line.name)).join(', ') || (cart?.storeName ?? '')}
      onPress={() => open({ name: 'cart' })}
      photos={[...new Set(lines.map((line) => line.image).filter(Boolean))].slice(-3).reverse()}
    />
  )
}

const styles = StyleSheet.create({
  stars: { alignItems: 'center', flexDirection: 'row' },
})
