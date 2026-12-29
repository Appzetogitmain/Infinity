/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import {
  AccessibilityInfo,
  BackHandler,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native'
import type {
  GestureResponderEvent,
  ScrollViewInstance,
  TextInputInstance,
  ViewInstance,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { t } from './language'
import voice from './NativeVoice'
import { search } from './search'
import { MoreCard, ServiceCard, services } from './ServiceCard'
import { useShownServices } from './shownModules'
import type { ModuleId } from './ServiceCard'
import { Appear, Icon, Label, Text, art, color, themed, tone } from './ui'

/** The accent in the second title line is yellow. In other languages, the whole line is. */
const banners = [
  {
    picture: 'banner',
    title: 'Your One App',
    line: 'for Every Need',
    accent: 'Every',
    text: 'Fast  •  Reliable  •  Convenient',
    button: 'Explore Now',
  },
  {
    picture: 'food',
    title: 'Food & Grocery',
    line: 'at Your Door',
    accent: 'Door',
    text: 'Meals  •  Fruits  •  Daily Needs',
    button: 'Order Now',
  },
  {
    picture: 'home',
    title: 'Home Services',
    line: 'Made Easy',
    accent: 'Easy',
    text: 'Cleaning  •  Repairs  •  Laundry',
    button: 'Book Now',
  },
] as const

type Open = (
  page: 'location' | 'notifications' | 'services' | 'wallet',
  event: GestureResponderEvent
) => void

type HeaderProps = {
  name: string
  place?: string // street, saved address or city
  unread: number // notifications
  pin: RefObject<ViewInstance | null>
  locating: boolean // the pin is still on its way to `pin`
  onOpen: Open
}

/** Larger touch area for the round buttons, which must not overlap. */
const roundSlop = { bottom: 10, left: 4, right: 4, top: 10 }

/** Home page from the approved mockup. More opens the page with all services. */
export function HomeScreen({
  isInFront,
  openerOf,
  ...props
}: HeaderProps & {
  /** False while another page covers this one, so its search box cannot take the keyboard. */
  isInFront: boolean
  /** What a card does. Undefined until its module is built. */
  openerOf: (id: ModuleId) => (() => void) | undefined
}) {
  const { onOpen } = props
  const [query, setQuery] = useState('')
  const shown = useShownServices()

  // The back button ends the search instead of closing the app.
  useEffect(() => {
    if (query === '') return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setQuery('')
      return true
    })
    return () => back.remove()
  }, [query])

  return (
    <View style={styles.page}>
      <Image source={art.header} style={styles.headerArt} />
      <SafeAreaView edges={['top']} style={styles.fill}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Header {...props} />
          <Search editable={isInFront} onChange={setQuery} query={query} />
          {query.trim() === '' ? (
            <>
              <Banners />
              <View style={styles.grid}>
                {shown
                  .filter(([id]) => id !== 'laundry') // More takes its place
                  .map((service) => (
                    <ServiceCard
                      key={service[0]}
                      onPress={openerOf(service[0])}
                      service={service}
                      style={styles.gridCard}
                    />
                  ))}
                <MoreCard onPress={(event) => onOpen('services', event)} style={styles.gridCard} />
              </View>
            </>
          ) : (
            <Results openerOf={openerOf} query={query.trim()} />
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  )
}

function Header({ name, place, unread, pin, locating, onOpen }: HeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.fill}>
        <Label style={styles.hello}>
          Hello, <Text style={styles.name}>{name.split(/\s+/)[0]}</Text>
        </Label>
        <Pressable
          accessibilityHint={t('Opens the page to choose another one')}
          accessibilityRole="button"
          hitSlop={10}
          onPress={(event) => onOpen('location', event)}
          style={({ pressed }) => [styles.location, pressed && styles.pressed]}
        >
          <View ref={pin} style={locating && styles.hidden}>
            <Icon source={require('./images/pin.png')} size={20.5} tint={color.brand} />
          </View>
          <Label adjustsFontSizeToFit={false} style={styles.city}>{place ?? 'Set location'}</Label>
          <Icon source={require('./images/chevron.png')} size={18.5} tint={tone('#6FA79C')} />
        </Pressable>
        <Label style={styles.tagline}>Find everything you need, all in one app</Label>
      </View>
      <Pressable
        accessibilityLabel={
          unread > 0 ? t('Notifications, {count} new', { count: unread }) : t('Notifications')
        }
        accessibilityRole="button"
        hitSlop={roundSlop}
        onPress={(event) => onOpen('notifications', event)}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      >
        <Icon source={require('./images/bell.png')} size={17} tint={color.navy} />
        {unread > 0 && <View style={styles.bellDot} />}
      </Pressable>
      <Pressable
        accessibilityLabel={t('My wallet')}
        accessibilityRole="button"
        hitSlop={roundSlop}
        onPress={(event) => onOpen('wallet', event)}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      >
        <Icon source={require('./images/wallet.png')} size={18.5} tint={color.navy} />
      </Pressable>
    </View>
  )
}

/** "Search" and one service after the other, typed letter by letter and erased again. */
function usePlaceholder(typed: boolean) {
  const [still, setStill] = useState(true) // for phones with animations turned off
  const [step, setStep] = useState({ service: 0, letters: 0, back: false })
  const { service, letters, back } = step
  const list = useShownServices()
  const count = list.length || 1
  const name = Array.from(t((list[service % count] ?? services[0])![1]))
  const full = letters >= name.length

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => setStill(false))
  }, [])

  useEffect(() => {
    if (still || typed) return
    const next =
      back && letters === 0
        ? { service: (service + 1) % count, letters: 1, back: false }
        : { service, letters: letters + (back || full ? -1 : 1), back: back || full }
    const wait = full ? 1400 : letters === 0 ? 300 : back ? 45 : 85
    const timer = setTimeout(() => setStep(next), wait)
    return () => clearTimeout(timer)
  }, [back, count, full, letters, service, still, typed])

  const typing = name.slice(0, letters).join('')
  return still ? t('Search services...') : t('Search {service}', { service: typing })
}

/** Search by typing or by voice. */
function Search({
  editable,
  query,
  onChange,
}: {
  editable: boolean
  query: string
  onChange: (query: string) => void
}) {
  const input = useRef<TextInputInstance>(null)
  const placeholder = usePlaceholder(query !== '')

  const speak = async () => {
    Keyboard.dismiss()
    const heard = await voice?.listen(t('Say a service, like food or doctor')).catch(() => undefined)
    // Without voice input the keyboard opens, which often has a mic of its own.
    if (!heard) return input.current?.focus()
    // The best guess can be a wrong word ("Jim"), so take the first one that finds a service ("gym").
    const text = heard.find((guess) => search(guess).length > 0) ?? heard[0]
    if (text) onChange(text)
  }

  return (
    <View style={styles.search}>
      <Icon source={require('./images/search.png')} size={22.5} tint={color.navy} />
      <TextInput
        accessibilityLabel={t('Search services')}
        cursorColor={color.brand}
        editable={editable}
        maxFontSizeMultiplier={1.2}
        maxLength={60}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.textMuted}
        ref={input}
        returnKeyType="search"
        style={styles.searchInput}
        value={query}
      />
      <Pressable
        accessibilityLabel={t('Search by voice')}
        accessibilityRole="button"
        hitSlop={6}
        onPress={() => void speak()}
        style={({ pressed }) => [styles.mic, pressed && styles.pressed]}
      >
        <Icon source={require('./images/mic.png')} size={22} tint={color.brand} />
      </Pressable>
    </View>
  )
}

function Results({
  query,
  openerOf,
}: {
  query: string
  openerOf: (id: ModuleId) => (() => void) | undefined
}) {
  const ids = search(query)
  const found = useShownServices().filter(([id]) => ids.includes(id))
  return (
    <View style={styles.results}>
      <Label accessibilityLiveRegion="polite" style={styles.resultsTitle}>
        {found.length > 0
          ? t('Services for “{query}”', { query })
          : t('No service found for “{query}”', { query })}
      </Label>
      {found.length === 0 && (
        <Label style={styles.tagline}>Try another word, like food, doctor or cab</Label>
      )}
      <Appear key={ids.join()}>
        <View style={styles.found}>
          {found.map((service) => (
            <ServiceCard
              key={service[0]}
              onPress={openerOf(service[0])}
              service={service}
              style={styles.foundCard}
            />
          ))}
        </View>
      </Appear>
    </View>
  )
}

function BannerLine({ line, accent }: { line: string; accent: string }) {
  const [lead, tail] = t(line).split(accent)
  if (tail === undefined) return <Label style={[styles.bannerTitle, styles.bannerAccent]}>{lead}</Label>
  return (
    <Label style={styles.bannerTitle}>
      {lead}
      <Text style={styles.bannerAccent}>{accent}</Text>
      {tail}
    </Label>
  )
}

/** Slides every 5 seconds and by finger. */
function Banners() {
  const { width } = useWindowDimensions()
  const scroll = useRef<ScrollViewInstance>(null)
  const [page, setPage] = useState(0)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (dragging) return
    const timer = setTimeout(() => scroll.current?.scrollTo({ x: (page + 1) * width }), 5000)
    return () => clearTimeout(timer)
  }, [page, dragging, width])

  // The first banner repeats at the end. Reaching that copy jumps back to the start unseen,
  // so the slides always move forward.
  return (
    <View style={styles.banners}>
      <ScrollView
        horizontal
        onScroll={({ nativeEvent }) => {
          const { x } = nativeEvent.contentOffset
          if (x >= banners.length * width - 1) scroll.current?.scrollTo({ x: 0, animated: false })
          setPage(Math.round(x / width) % banners.length)
        }}
        onScrollBeginDrag={() => setDragging(true)}
        onScrollEndDrag={() => setDragging(false)}
        overScrollMode="never"
        pagingEnabled
        ref={scroll}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
      >
        {[...banners, ...banners.slice(0, 1)].map((banner, i) => (
          <View aria-hidden={i === banners.length} key={i} style={[styles.bannerPage, { width }]}>
            <View style={styles.banner}>
              <Image source={art[banner.picture]} style={styles.cover} />
              <Label style={styles.bannerTitle}>{banner.title}</Label>
              <BannerLine {...banner} />
              <Label style={styles.bannerText}>{banner.text}</Label>
              <View style={styles.explore}>
                <Label style={styles.exploreText}>{banner.button}</Label>
                <Icon source={require('./images/arrow.png')} size={9.5} tint={color.navy} />
              </View>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.pages}>
        {banners.map(({ title }, i) => (
          <View key={title} style={[styles.pageDot, i === page && styles.pageDotActive]} />
        ))}
      </View>
    </View>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  cover: { height: 'auto', inset: 0, position: 'absolute', width: 'auto' },
  page: { backgroundColor: color.page, flex: 1 },
  headerArt: { aspectRatio: 841 / 380, height: 'auto', position: 'absolute', top: 0, width: '100%' },
  content: { flexGrow: 1, paddingBottom: 31, paddingHorizontal: spacing.md },

  header: { flexDirection: 'row', gap: 9, marginBottom: 7 },
  location: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: spacing.xs,
    marginLeft: 2.5,
    marginTop: 4,
  },
  hidden: { opacity: 0 },
  city: { color: color.navy, flexShrink: 1, fontSize: 13, fontWeight: '700' },
  hello: { color: '#00002B', fontSize: 24, fontWeight: '800', lineHeight: 28 },
  name: { color: color.brand },
  tagline: { color: color.textMuted, fontSize: 13.2, lineHeight: 16, marginTop: 4 },
  round: {
    alignItems: 'center',
    backgroundColor: tone('#D9F5EC'),
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    marginTop: 10,
    width: 34,
  },
  bellDot: {
    backgroundColor: '#FB204F',
    borderColor: tone('#E6FAF3'),
    borderRadius: 6,
    borderWidth: 2,
    height: 11,
    position: 'absolute',
    right: 1,
    top: 1,
    width: 11,
  },
  pressed: { opacity: 0.7 },

  search: {
    alignItems: 'center',
    backgroundColor: tone('#F8FEFC'),
    borderColor: color.line,
    borderRadius: 14,
    borderWidth: 1,
    boxShadow: `0px 3px 10px ${tone('#02948126')}`,
    flexDirection: 'row',
    gap: spacing.sm,
    height: 40.5,
    paddingLeft: 9,
    paddingRight: 2.5,
  },
  searchInput: { color: '#00002B', flex: 1, fontSize: 12.4, height: '100%', padding: 0 },
  mic: { alignItems: 'center', height: '100%', justifyContent: 'center', width: 40 },

  results: { paddingTop: spacing.md },
  resultsTitle: { color: '#00002B', fontSize: 15, fontWeight: '700' },
  found: { flexDirection: 'row', flexWrap: 'wrap', gap: 9.5, marginTop: 12 },
  foundCard: { aspectRatio: 1.08, width: '31.5%' },

  banners: { marginHorizontal: -spacing.md }, // full width, so banners slide in from the screen edge
  bannerPage: { paddingBottom: 14, paddingHorizontal: spacing.md, paddingTop: 11 },
  banner: {
    aspectRatio: 1235 / 446,
    borderRadius: 16,
    boxShadow: `0px 4px 10px ${tone('#04403A33')}`,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingLeft: '6%',
    paddingRight: '50%', // the artwork's half
    paddingTop: 7,
    width: '100%',
  },
  bannerTitle: {
    color: color.white,
    fontSize: 21,
    fontWeight: '700',
    includeFontPadding: false,
    letterSpacing: 0.25,
    lineHeight: 27, // the lines of some scripts are so tall that the button would not fit
  },
  bannerAccent: { color: '#FFDD1A' },
  bannerText: {
    color: color.white,
    fontSize: 11,
    includeFontPadding: false,
    letterSpacing: 0.3,
    lineHeight: 15,
    marginTop: 3,
  },
  explore: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: color.white,
    borderRadius: 12,
    flexDirection: 'row',
    gap: spacing.xs,
    height: 22.5,
    marginTop: 9,
    paddingHorizontal: 12,
  },
  exploreText: { color: color.navy, fontSize: 9, fontWeight: '700', lineHeight: 13 },
  pages: {
    bottom: 20,
    flexDirection: 'row',
    gap: 3.5,
    justifyContent: 'center',
    left: 0,
    pointerEvents: 'none',
    position: 'absolute',
    right: 0,
  },
  pageDot: { backgroundColor: '#FFFFFF4D', borderRadius: 2, height: 4, width: 8.5 },
  pageDotActive: { backgroundColor: tone('#F2FBF8'), width: 12 },

  // Rows share the free height, so all four fit on normal phones. Smaller phones scroll.
  grid: {
    alignContent: 'stretch',
    columnGap: 9.5,
    flexDirection: 'row',
    flexGrow: 1,
    flexWrap: 'wrap',
    rowGap: 10,
  },
  // Four plus gaps never fit, so there are always three in a row.
  gridCard: { flexBasis: '25%', flexGrow: 1 },
}))
