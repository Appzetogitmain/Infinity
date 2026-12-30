/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { serviceCategories } from '@shared/contracts/beauty'
import type { ServiceCategory } from '@shared/contracts/beauty'
import { makeLook } from '../../kit/look'
import { Press, icons as kitIcons } from '../../kit/parts'
import { Icon, Label } from '../../ui'

export { BillCard, Chips, Page, Press, SkeletonList } from '../../kit/parts'
export { Icon, Label, themed } from '../../ui'

/** Most are from Lucide, see images/LICENSE-lucide. */
export const icons = {
  ...kitIcons,
  bell: require('../../images/bell.png'),
  calendar: require('./images/calendar.png'),
  filter: require('./images/filter.png'),
  grid: require('./images/grid.png'),
  home: require('./images/home.png'),
  info: require('../../images/info.png'),
  offer: require('./images/offer.png'),
} as const satisfies Record<string, number>

export const categoryIcons: Record<ServiceCategory, number> = {
  bridal: require('./images/bridal.png'),
  grooming: require('./images/grooming.png'),
  hair: require('./images/hair.png'),
  hair_treatment: require('./images/treatment.png'),
  laser: require('./images/laser.png'),
  makeup: require('./images/makeup.png'),
  nails: require('./images/nails.png'),
  skin: require('./images/skin.png'),
  spa: require('./images/spa.png'),
}
export const isCategory = (value: string): value is ServiceCategory => (serviceCategories as readonly string[]).includes(value)

/** The green of Beauty and the greys that go with it. Only this module uses them. */
export const color = {
  brand: '#055B29',
  deep: '#0B3B25',
  tint: '#DEF4E3',
  mint: '#ECF8F4',
  lime: '#A3E65C',
  page: '#F4F5F9',
  white: '#FFFFFF',
  navy: '#12152B',
  text: '#12152B',
  sub: '#5B6072',
  tab: '#5B6072',
  field: '#EEF1F4',
  line: '#E3E6EC',
  error: '#DC2626',
  red: '#E11D48',
  success: '#0B7A3B',
  star: '#FFC83D',
  /** The page of a salon: warm paper, gold lines and icons, gold words, and gold on the dark green. */
  cream: '#FBFAF6',
  edge: '#E6DDC8',
  gold: '#B48A3C',
  goldInk: '#80601F',
  goldOn: '#E3C27A',
  sand: '#F7EEDC',
  /** Behind the round picture of a salon for women, and what stands on it. */
  pink: '#FFD9EA',
  pinkInk: '#D6317F',
} as const

/** The serif letters of the phone itself, for every title in Beauty. */
export const serif = { fontFamily: Platform.select({ android: 'serif', default: 'Georgia, serif', ios: 'Georgia' }), fontWeight: '700' } as const

const look = makeLook({
  headerTop: 18,
  accent: color.brand,
  chip: color.field,
  danger: color.error,
  dangerTint: '#FEF2F2',
  dark: color.brand,
  done: [color.success, color.tint],
  emptyIcon: icons.store,
  heading: serif,
  line: color.line,
  lineLight: color.field,
  muted: '#9AA0AE',
  page: color.page,
  ring: '#B5E3C3',
  sub: color.sub,
  success: color.success,
  text: color.text,
  tint: color.tint,
  white: color.white,
})
export const { CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Option, Photo, Sheet, Stepper, TextLink, Words, box } = look
export const Button = look.Btn
export const text = { ...look.text, ...StyleSheet.create({ title: { ...serif, color: color.text, fontSize: 18, lineHeight: 25 } }) }

/** A gradient behind a view. Browsers and phones have another name for it. */
export const shade = (css: string): ViewStyle => (Platform.OS === 'web' ? { backgroundImage: css } : { experimental_backgroundImage: css })

const Wide = createContext(0)
/** How wide the pages are. In a browser that is less than the window. */
export const useWide = () => useContext(Wide)
export function Sized({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions()
  const [measured, setMeasured] = useState(0)
  return (
    <View onLayout={(event) => setMeasured(event.nativeEvent.layout.width)} style={box.fill}>
      <Wide value={measured || width}>{children}</Wide>
    </View>
  )
}

/** The visit that comes next, over the bottom of the page. */
export function NextVisit({ title, body, onPress }: { title: string; body: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={styles.next}>
      <Icon size={22} source={icons.calendar} tint={color.brand} />
      <View style={box.fill}>
        <Words style={text.strong}>{title}</Words>
        <Words style={text.small}>{body}</Words>
      </View>
      <Label style={styles.view}>View</Label>
    </Press>
  )
}

/** The name of a part of the page, with a green mark in front. */
export function PartHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={box.row}>
      <View style={styles.mark} />
      <Label accessibilityRole="header" style={styles.partTitle}>{title}</Label>
      {right}
    </View>
  )
}

/** The room of the phone's own bar at the top. */
export const useTop = () => useSafeAreaInsets().top

const styles = StyleSheet.create({
  next: { alignItems: 'center', backgroundColor: color.white, borderRadius: 18, bottom: 10, boxShadow: '0px 6px 18px #0B3B2533', flexDirection: 'row', gap: 12, left: 16, padding: 12, position: 'absolute', right: 16 },
  view: { color: color.brand, fontSize: 13, fontWeight: '700' },
  mark: { backgroundColor: color.brand, borderRadius: 2, height: 18, width: 4 },
  partTitle: { ...serif, color: color.text, flex: 1, fontSize: 19 },
})
