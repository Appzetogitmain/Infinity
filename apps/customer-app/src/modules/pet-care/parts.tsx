/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ComponentProps, ReactNode } from 'react'
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import type { ViewStyle } from 'react-native'
import { speciesNames } from '@shared/contracts/pet-care'
import type { Species } from '@shared/contracts/pet-care'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { makeLook } from '../../kit/look'
import { Stack as Pages } from '../../kit/pages'
import { icons as kitIcons } from '../../kit/parts'
import { Icon, Label } from '../../ui'

export { Press } from '../../kit/parts'

export const icons = {
  ...kitIcons,
  camera: require('../../images/camera.png'),
  edit: require('../../images/edit.png'),
  gallery: require('../../images/gallery.png'),
  shield: require('../../images/shield.png'),
  sparkle: require('../../images/sparkle.png'),
  arrow: require('../../images/arrow.png'),
  bell: require('../../images/bell.png'),
  calendar: require('./images/design/calendar.png'),
  grid: require('../../images/services.png'),
  home: require('../../images/home.png'),
  paw: require('./images/paw.png'),
  sliders: require('./images/design/sliders.png'),
} as const satisfies Record<string, number>

/** The teal and the soft greys of the Pet Care design. */
export const k = {
  accent: '#037575',
  dark: '#065C5F',
  tint: '#E6F5F3',
  ring: '#B4E0DB',
  page: '#FFFFFF',
  white: '#FFFFFF',
  text: '#0B1F33',
  sub: '#4B5563',
  muted: '#9CA3AF',
  line: '#E5E7EB',
  lineLight: '#EEF1F5',
  chip: '#EBEDF2',
  danger: '#DC2626',
  dangerTint: '#FEF2F2',
  success: '#059669',
  amber: '#B45309',
  star: '#F59E0B',
}

export const {
  Arrow, Banners, Btn, CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Option, Photo, SearchBox, SectionHead, Sheet, StatusPill, TabBar, TextLink, Tile, Timeline, Words,
  box, text,
} = makeLook({ ...k, done: ['#047857', '#ECFDF5'], emptyIcon: icons.paw })

/** "dog", inside a sentence. Nobody works with "a other". */
export const kindOf = (species: Species) => (species === 'other' ? 'pet of this kind' : speciesNames[species].toLowerCase())

/** A colour that changes from one side to the other. */
export const shade = (css: string): ViewStyle => (Platform.OS === 'web' ? { backgroundImage: css } : { experimental_backgroundImage: css })

/** The pages of a feature, on the white of this module instead of the green of the app. */
export const Stack = <Route extends { name: string; id?: string }>(props: ComponentProps<typeof Pages<Route>>) => (
  <Pages {...props} show={(page, isInFront) => <View style={box.page}>{props.show(page, isInFront)}</View>} />
)

/** The scrolling middle of a page. */
export function Body({ children, hasFooter = false }: { children: ReactNode; hasFooter?: boolean }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <ScrollView
      contentContainerStyle={[box.content, { paddingBottom: hasFooter ? 24 : bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={box.fill}
    >
      {children}
    </ScrollView>
  )
}

/** A question with its answers as chips. One of them is on. */
export function Pick<T extends string>({ label, options, value, onPick, error }: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T | undefined
  onPick: (value: T) => void
  error?: string | undefined
}) {
  return (
    <View>
      <Label style={styles.label}>{label}</Label>
      <View accessibilityLabel={label} style={styles.chips}>
        {options.map(([id, name]) => (
          <Chip key={id} label={name} on={id === value} onPress={() => onPick(id)} />
        ))}
      </View>
      {error ? <Words style={text.error}>{error}</Words> : null}
    </View>
  )
}

/** Two words on one line: a name, and its price or value. */
export const Line = ({ name, value, strong = false }: { name: string; value: string; strong?: boolean }) => (
  <View style={styles.line}>
    <Words style={strong ? styles.lineStrong : styles.lineName}>{name}</Words>
    <Words style={strong ? styles.lineStrong : styles.lineValue}>{value}</Words>
  </View>
)

/** A choice that is on or off, with a sentence under it. */
export const Check = ({ label, about, on, onChange }: { label: string; about?: string; on: boolean; onChange: (on: boolean) => void }) => (
  <View>
    <Option label={label} on={on} onPress={() => onChange(!on)} role="checkbox" />
    {about ? <Words style={text.small}>{about}</Words> : null}
  </View>
)

/** Five stars. With `onPick` they can be tapped. */
export const Stars = ({ value, size = 14, onPick }: { value: number; size?: number; onPick?: (rating: number) => void }) => (
  <View style={styles.stars}>
    {[1, 2, 3, 4, 5].map((star) => {
      const picture = <Icon size={size} source={icons.star} tint={star <= Math.round(value) ? k.star : k.line} />
      return onPick ? (
        <Pressable accessibilityLabel={`${star} of 5 stars`} accessibilityRole="radio" accessibilityState={{ checked: star === value }} hitSlop={6} key={star} onPress={() => onPick(star)}>
          {picture}
        </Pressable>
      ) : (
        <View key={star}>{picture}</View>
      )
    })}
  </View>
)

export const Photos = ({ photos }: { photos: readonly string[] }) =>
  photos.length === 0 ? null : (
    <ScrollView contentContainerStyle={styles.photos} horizontal showsHorizontalScrollIndicator={false}>
      {photos.map((photo) => <Photo icon={icons.paw} key={photo} style={styles.photo} uri={photo} />)}
    </ScrollView>
  )

const styles = StyleSheet.create({
  line: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  lineName: { flex: 1 },
  lineValue: { color: k.text, fontWeight: '600' },
  lineStrong: { color: k.text, fontSize: 15, fontWeight: '700' },
  stars: { flexDirection: 'row', gap: 4 },
  photos: { gap: 10 },
  photo: { borderRadius: 14, height: 96, width: 96 },
  label: { color: k.sub, fontSize: 12.5, fontWeight: '600', marginBottom: 7 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
