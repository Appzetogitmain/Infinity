/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AccessibilityInfo, Animated, Image, Platform, StyleSheet, TextInput, View, useAnimatedValue } from 'react-native'
import type { ImageStyle, StyleProp, ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { photoUrl } from '../../api'
import { rupees } from '../../kit/format'
import { makeLook } from '../../kit/look'
import { Press, icons as kitIcons } from '../../kit/parts'
import { Icon, Label } from '../../ui'
import { countOf, totalOf } from './model'
import type { Aisle } from './model'
import { useGrocery } from './store'

export { Press } from '../../kit/parts'

/** The colours of Grocery. Only this module uses them. */
export const g = {
  green: '#318616',
  dark: '#2A7312',
  hero: '#318616',
  bright: '#4CAF2B',
  tint: '#EBFFEF',
  tintLine: '#B3EEC0',
  page: '#F4F6FB',
  white: '#FFFFFF',
  text: '#363636',
  sub: '#596378',
  muted: '#8E96A8',
  line: '#E4E7EE',
  lineLight: '#F8F9FC',
  chip: '#F1F3F8',
  danger: '#D92D3F',
  dangerTint: '#FDEEF0',
  gold: '#F8CA46',
  /** A star of a rating that is switched on. */
  star: '#F5B927',
  /** A see-through dark button that floats over a photo. */
  floating: '#2F2F37C7',
  blue: '#2563EB',
  navy: '#3C4886',
  red: '#E03546',
  /** Behind the picture of a category. */
  tile: '#E5F3F3',
  beige: '#FBF6E5',
  beigeLine: '#ECE5D0',
  beigeInk: '#5F4D11',
}

/** The letters of Grocery. The files are in android/app/src/main/res/font; without them it shows those of the phone. */
export const letters = { fontFamily: 'Figtree', letterSpacing: 0.2 }
export const icons = {
  ...kitIcons,
  basket: require('./images/basket.png'),
  caret: require('./images/caret.png'),
  eye: require('./images/eye.png'),
  find: require('./images/find.png'),
  grid: require('./images/grid.png'),
  mic: require('./images/mic-full.png'),
  package: require('./images/package.png'),
  percent: require('./images/percent.png'),
  pie: require('./images/pie.png'),
  priceDown: require('./images/price-down.png'),
  priceUp: require('./images/price-up.png'),
  share: require('./images/share.png'),
  tag: require('./images/tag.png'),
} as const satisfies Record<string, number>

const look = makeLook({
  ...g,
  accent: g.green,
  // Grey, so "Delivered" does not look like the green of an order on its way.
  done: [g.sub, g.chip],
  emptyIcon: icons.basket,
  ring: g.tintLine,
  success: g.green,
})

export const {
  Arrow,
  Banners,
  Bone,
  Btn,
  Failed,
  Field,
  LiveBar,
  Notice,
  Photo,
  SectionHead,
  Sheet,
  StatusPill,
  Stepper,
  Tile,
  Timeline,
  Words,
  text,
} = look

/** The cards of the inner pages are flatter and less round than those of Food. */
export const box = { ...look.box, card: { ...look.box.card, borderColor: g.white, borderRadius: 14, boxShadow: '0px 1px 3px #0000000D' } } as const

/** A gradient behind a view. Browsers and phones have another name for it. */
export const wash = (css: string): ViewStyle => (Platform.OS === 'web' ? { backgroundImage: css } : { experimental_backgroundImage: css })

/** Whether the phone asks for less motion. */
export function useStill() {
  const [still, setStill] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {})
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill)
    return () => change.remove()
  }, [])
  return still
}

/** The top of a page that is not one of the bar: back, its name and something at the end. */
export function Header({ title, about, onBack, right }: { title: string; about?: string; onBack: () => void; right?: ReactNode }) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.header, { paddingTop: top }]}>
      <Press accessibilityLabel="Back" hitSlop={8} onPress={onBack} style={styles.back}>
        <Arrow size={22} tint={g.text} to="left" />
      </Press>
      <View style={box.fill}>
        <Label accessibilityRole="header" adjustsFontSizeToFit={false} style={styles.headerTitle}>
          {title}
        </Label>
        {about ? (
          <Label adjustsFontSizeToFit={false} style={styles.headerAbout}>
            {about}
          </Label>
        ) : null}
      </View>
      {right}
    </View>
  )
}

/** The box to type a search in. With `onBack` it starts with the arrow of a page of its own, with `onVoice` it ends with a microphone. */
export function SearchField({
  label,
  value,
  onChange,
  onBack,
  onSubmit,
  onVoice,
  isNew = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onBack?: () => void
  onSubmit?: () => void
  onVoice?: () => void
  /** Opens the keyboard at once. */
  isNew?: boolean
}) {
  return (
    <View style={styles.search}>
      {onBack ? (
        <Press accessibilityLabel="Back" hitSlop={6} onPress={onBack} style={styles.searchEnd}>
          <Arrow size={21} tint={g.text} to="left" />
        </Press>
      ) : (
        <View style={styles.searchEnd}>
          <Icon size={19} source={icons.find} tint={g.text} />
        </View>
      )}
      <TextInput
        accessibilityLabel={label}
        autoCorrect={false}
        autoFocus={isNew}
        cursorColor={g.green}
        maxFontSizeMultiplier={1.2}
        maxLength={60}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={label}
        placeholderTextColor={g.muted}
        returnKeyType="search"
        style={[letters, styles.searchInput]}
        value={value}
      />
      {value !== '' && (
        <Press accessibilityLabel="Clear search" hitSlop={6} onPress={() => onChange('')} style={styles.searchEnd}>
          <Icon size={17} source={icons.close} tint={g.sub} />
        </Press>
      )}
      {onVoice && value === '' && (
        <>
          <View style={styles.searchLine} />
          <Press accessibilityLabel="Search by voice" hitSlop={6} onPress={onVoice} style={styles.searchEnd}>
            <Icon size={18} source={icons.mic} tint={g.text} />
          </Press>
        </>
      )}
    </View>
  )
}

/** Something to choose in a row: a filter, a category or a word to search for. */
export const Choice = ({ label, icon, on = false, onPress }: { label: string; icon?: number; on?: boolean; onPress: () => void }) => (
  <Press accessibilityState={{ selected: on }} hitSlop={4} onPress={onPress} style={[styles.choice, on && styles.choiceOn]}>
    {icon !== undefined && <Icon size={13} source={icon} tint={on ? g.green : g.sub} />}
    <Label style={[styles.choiceText, on && styles.choiceTextOn]}>{label}</Label>
  </Press>
)

/**
 * The picture of a tile: always the one the admin uploaded. The built-in drawing is only for a tile that has none.
 * `fit` is for the drawings: they stand free, a photo fills its place.
 */
export function AislePicture({ aisle: { image, art }, style, fit }: { aisle: Pick<Aisle, 'image' | 'art'>; style: StyleProp<ImageStyle>; fit?: StyleProp<ImageStyle> }) {
  const [failed, setFailed] = useState('')
  if (image && failed !== image) return <Image onError={() => setFailed(image)} source={{ uri: photoUrl(image) }} style={style} />
  if (art !== undefined) return <Image resizeMode="contain" source={art} style={[style, fit]} />
  return (
    <View style={[style as StyleProp<ViewStyle>, styles.noPicture]}>
      <Icon size={26} source={icons.basket} tint={g.muted} />
    </View>
  )
}

/** A tag that hangs from the top of a card: grey words, then green ones. */
export function HangingTag({ lead, deal }: { lead: string; deal: string }) {
  return (
    <View pointerEvents="none" style={styles.hang}>
      <Image source={require('./images/ear.png')} style={styles.ear} tintColor={g.text} />
      <Label style={[styles.hangText, styles.hangLead]}>{lead}</Label>
      <Label style={[styles.hangText, styles.hangDeal]}>{deal}</Label>
      <Image source={require('./images/ear.png')} style={[styles.ear, styles.earRight]} tintColor="#1D661C" />
    </View>
  )
}

/** The lower parts of a page come a moment after the first ones, so the page itself opens at once. */
export function Later({ children }: { children: ReactNode }) {
  const [isTime, setIsTime] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsTime(true), 80)
    return () => clearTimeout(timer)
  }, [])
  return isTime ? children : null
}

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

/** The room a page keeps free at its end, so its last line is not under the bar or the cart. */
export function useEndSpace() {
  const { cart, tabSpace } = useGrocery()
  return useSafeAreaInsets().bottom + tabSpace + (cart ? 84 : 24)
}

/** How long the photo of a product flies into the cart. The cart jumps when it lands. */
export const FLIGHT = 620

/** The green cart, always in reach at the bottom while there is something in it. It comes up from below and jumps when the count changes. */
export function CartBar() {
  const { cart, open, tabSpace } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const lines = cart?.lines ?? []
  const count = countOf(lines)
  const shown = useAnimatedValue(0)
  const jump = useAnimatedValue(1)
  const isEmpty = count === 0
  const before = useRef(count)
  useEffect(() => {
    Animated.spring(shown, { friction: 8, tension: 70, toValue: isEmpty ? 0 : 1, useNativeDriver: true }).start()
  }, [isEmpty, shown])
  useEffect(() => {
    const delay = count > before.current ? FLIGHT - 60 : 0
    before.current = count
    if (!count) return
    Animated.sequence([
      Animated.timing(jump, { delay, duration: 90, toValue: 1.05, useNativeDriver: true }),
      Animated.spring(jump, { friction: 4, tension: 200, toValue: 1, useNativeDriver: true }),
    ]).start()
  }, [count, jump])

  if (isEmpty) return null
  const photos = [...new Set(lines.map((line) => line.image).filter(Boolean))].slice(-3).reverse()
  const items = `${count} ${count === 1 ? 'item' : 'items'}`
  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [90, 0] })
  return (
    <View pointerEvents="box-none" style={[styles.cartHost, { bottom: bottom + tabSpace + 8 }]}>
      <Animated.View style={{ transform: [{ translateY }, { scale: jump }] }}>
        <Press accessibilityLabel={`View cart, ${items}, ${rupees(totalOf(lines))}`} onPress={() => open({ name: 'cart' })} style={styles.cart}>
          <View style={styles.cartPhotos}>
            {(photos.length ? photos : ['']).map((uri, i) => (
              <Photo key={uri} style={[styles.cartPhoto, i > 0 && styles.cartBehind, { zIndex: 3 - i }]} uri={uri} />
            ))}
          </View>
          <View>
            <Label style={styles.cartTitle}>View cart</Label>
            <Label style={styles.cartItems}>
              {items} · {rupees(totalOf(lines))}
            </Label>
          </View>
          <View style={styles.cartGo}>
            <Arrow size={18} tint={g.white} to="right" />
          </View>
        </Press>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  stars: { alignItems: 'center', flexDirection: 'row' },

  header: { alignItems: 'center', backgroundColor: g.white, borderBottomColor: g.line, borderBottomWidth: 1, flexDirection: 'row', gap: 2, paddingRight: 12 },
  back: { alignItems: 'center', height: 52, justifyContent: 'center', width: 48 },
  headerTitle: { color: g.text, fontSize: 17, fontWeight: '700', lineHeight: 22 },
  headerAbout: { color: g.sub, fontSize: 12, fontWeight: '500', lineHeight: 15 },

  search: { alignItems: 'center', backgroundColor: g.white, borderColor: '#E3E6ED', borderRadius: 12, borderWidth: 1, flexDirection: 'row', height: 48 },
  searchEnd: { alignItems: 'center', height: 46, justifyContent: 'center', width: 42 },
  searchInput: { color: g.text, flex: 1, fontSize: 15, height: 46, letterSpacing: 0.3, paddingHorizontal: 0, paddingVertical: 0 },
  searchLine: { backgroundColor: '#E3E3E8', height: 18, width: 1 },
  choice: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.line,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    height: 33,
    paddingHorizontal: 11,
  },
  choiceOn: { backgroundColor: g.tint, borderColor: g.green },
  choiceText: { color: g.text, fontSize: 12.5, fontWeight: '500', letterSpacing: 0.1 },
  choiceTextOn: { color: g.dark, fontWeight: '700' },

  noPicture: { alignItems: 'center', justifyContent: 'center' },

  hang: { alignSelf: 'center', flexDirection: 'row' },
  ear: { height: 6, width: 6 },
  earRight: { transform: [{ scaleX: -1 }] },
  hangText: { color: g.white, fontSize: 9.5, fontWeight: '700', height: 20, letterSpacing: 0.1, lineHeight: 20, paddingHorizontal: 4 },
  hangLead: { backgroundColor: g.text, borderBottomLeftRadius: 7, paddingLeft: 7 },
  hangDeal: { backgroundColor: '#1D661C', borderBottomRightRadius: 7, fontWeight: '800', paddingRight: 7 },

  cartHost: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  cart: {
    alignItems: 'center',
    backgroundColor: g.green,
    borderRadius: 28,
    boxShadow: '0px 6px 16px #1B4D0A66',
    flexDirection: 'row',
    gap: 10,
    height: 54,
    minWidth: 190,
    paddingHorizontal: 8,
  },
  cartPhotos: { flexDirection: 'row' },
  cartPhoto: { backgroundColor: g.white, borderColor: g.white, borderRadius: 19, borderWidth: 2, height: 38, width: 38 },
  cartBehind: { marginLeft: -24 },
  cartTitle: { color: g.white, fontSize: 14.5, fontWeight: '700', lineHeight: 18 },
  cartItems: { color: g.white, fontSize: 11.5, fontWeight: '500', lineHeight: 15 },
  cartGo: { alignItems: 'center', backgroundColor: '#24640F', borderRadius: 18, height: 36, justifyContent: 'center', marginLeft: 'auto', width: 36 },
})
