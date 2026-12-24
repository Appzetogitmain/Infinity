/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import {
  BackHandler,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native'
import type {
  GestureResponderEvent,
  ScrollViewInstance,
  TextInputInstance,
  ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import voice from './NativeVoice'
import { search } from './search'
import { Appear, Icon, Label, color } from './ui'

/** Module id, title, subtitle, badge and badge colour, as in the mockup. */
const cards = [
  ['mobility', 'Mobility', 'Transport', 'Book Ride', '#5421E0'],
  ['food', 'Food', 'Dining', 'Order Food', '#E2336A'],
  ['grocery', 'Grocery', 'Daily Needs', 'Fresh', '#0FC316'],
  ['home-services', 'Home Service', 'Help at Home', 'At Home', '#9B26C6'],
  ['repairs', 'Repairs', 'Maintenance', 'Fix It', '#2D46EE'],
  ['healthcare', 'Healthcare', 'Medical', 'Care', '#029481'],
  ['fitness', 'Fitness', 'Sports', 'Stay Fit', '#8839EF'],
  ['pet-care', 'Pet Care', 'Animal Services', 'Pet Care', '#E8476E'],
  ['warehousing', 'Warehousing', 'Fulfillment', 'Wellness', '#464AF0'],
  ['b2b', 'B2B Procurement', 'Business', 'Shop', '#019D88'],
  ['beauty', 'Beauty', 'Salon & Spa', 'Beauty', '#E13386'],
  ['laundry', 'Laundry', 'Lifestyle', 'Clean', '#6422CE'],
] as const

const art = {
  mobility: require('./images/mobility.jpg'),
  food: require('./images/food.jpg'),
  grocery: require('./images/grocery.jpg'),
  'home-services': require('./images/home-services.jpg'),
  repairs: require('./images/repairs.jpg'),
  healthcare: require('./images/healthcare.jpg'),
  fitness: require('./images/fitness.jpg'),
  'pet-care': require('./images/pet-care.jpg'),
  warehousing: require('./images/warehousing.jpg'),
  b2b: require('./images/b2b.jpg'),
  beauty: require('./images/beauty.jpg'),
  laundry: require('./images/laundry.jpg'),
}

/** The second title line is lead + accent (yellow) + tail. */
const banners = [
  {
    art: require('./images/banner.jpg'),
    title: 'Your One App',
    lead: 'for ',
    accent: 'Every',
    tail: ' Need',
    text: 'Fast  •  Reliable  •  Convenient',
    button: 'Explore Now',
  },
  {
    art: require('./images/banner-food.jpg'),
    title: 'Food & Grocery',
    lead: 'at Your ',
    accent: 'Door',
    tail: '',
    text: 'Meals  •  Fruits  •  Daily Needs',
    button: 'Order Now',
  },
  {
    art: require('./images/banner-home.jpg'),
    title: 'Home Services',
    lead: 'Made ',
    accent: 'Easy',
    tail: '',
    text: 'Cleaning  •  Repairs  •  Laundry',
    button: 'Book Now',
  },
]

const tabs = [
  { name: 'Home', icon: require('./images/home.png') },
  { name: 'Services', icon: require('./images/services.png') },
  { name: 'Favorites', icon: require('./images/favorites.png') },
  { name: 'History', icon: require('./images/history.png') },
  { name: 'More', icon: require('./images/more.png') },
]

export type ModuleId = (typeof cards)[number][0]

/** Home page from the approved mockup. A card opens nothing until its module is in `built`. */
export function HomeScreen({
  name,
  built,
  isInFront,
  onOpen,
  onProfile,
}: {
  name: string
  built: readonly ModuleId[]
  /** False while a module covers this page, so its search box cannot take the keyboard. */
  isInFront: boolean
  onOpen: (module: ModuleId) => void
  onProfile: (event: GestureResponderEvent) => void
}) {
  const [query, setQuery] = useState('')
  const openerOf = (id: ModuleId) => (built.includes(id) ? () => onOpen(id) : undefined)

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
      <Image source={require('./images/header.jpg')} style={styles.headerArt} />
      <SafeAreaView edges={['top']} style={styles.fill}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Header name={name} onProfile={onProfile} />
          <Search editable={isInFront} onChange={setQuery} query={query} />
          {query.trim() === '' ? (
            <>
              <Banners />
              <View style={styles.grid}>
                {cards.map((card) => (
                  <Card card={card} key={card[0]} onPress={openerOf(card[0])} style={styles.gridCard} />
                ))}
              </View>
            </>
          ) : (
            <Results openerOf={openerOf} query={query.trim()} />
          )}
        </ScrollView>
      </SafeAreaView>
      <TabBar />
    </View>
  )
}

function Card({
  card: [id, title, subtitle, badge, tint],
  style,
  onPress,
}: {
  card: (typeof cards)[number]
  style: ViewStyle
  onPress: (() => void) | undefined
}) {
  return (
    <Pressable
      accessibilityLabel={`${title}, ${subtitle}`}
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        style,
        { boxShadow: `0px 4px 8px -2px ${tint}40` },
        pressed && styles.pressed,
      ]}
    >
      <Image source={art[id]} style={styles.cover} />
      <View style={styles.cardEdge} />
      <Label style={[styles.badge, { backgroundColor: tint }]}>{badge}</Label>
      <View style={styles.cardText}>
        <Label style={styles.cardTitle}>{title}</Label>
        <Label style={styles.cardSubtitle}>{subtitle}</Label>
      </View>
    </Pressable>
  )
}

// TODO: city and photo are the mockup's samples until location and photo upload exist.
function Header({
  name,
  onProfile,
}: {
  name: string
  onProfile: (event: GestureResponderEvent) => void
}) {
  return (
    <View style={styles.header}>
      <View style={styles.fill}>
        <View style={styles.location}>
          <Icon source={require('./images/pin.png')} size={20.5} tint="#5F20DC" />
          <Label style={styles.city}>Indore</Label>
          <Icon source={require('./images/chevron.png')} size={18.5} tint="#8078B9" />
        </View>
        <View style={styles.greeting}>
          <Label style={styles.hello}>
            Hello, <Text style={styles.name}>{name.split(/\s+/)[0]}</Text>
          </Label>
          <Image source={require('./images/wave.png')} style={styles.wave} />
        </View>
        <Label style={styles.tagline}>Find everything you need, all in one app</Label>
      </View>
      <View style={styles.bell}>
        <Icon source={require('./images/bell.png')} size={17} tint={color.navy} />
        <View style={styles.bellDot} />
      </View>
      <Pressable
        accessibilityLabel="My profile"
        accessibilityRole="button"
        hitSlop={10}
        onPress={onProfile}
        style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
      >
        <Image source={require('./images/avatar.jpg')} style={styles.avatarImage} />
      </Pressable>
    </View>
  )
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

  const speak = async () => {
    Keyboard.dismiss()
    const heard = await voice?.listen('Say a service, like food or doctor').catch(() => undefined)
    // Without voice input the keyboard opens, which often has a mic of its own.
    if (!heard) return input.current?.focus()
    // The best guess can be a wrong word ("Jim"), so take the first one that finds a service ("gym").
    const text = heard.find((guess) => search(guess).length > 0) ?? heard[0]
    if (text) onChange(text)
  }

  return (
    <View style={styles.search}>
      <Icon source={require('./images/search.png')} size={22.5} tint="#3B3768" />
      <TextInput
        accessibilityLabel="Search services"
        cursorColor={color.purple}
        editable={editable}
        maxFontSizeMultiplier={1.2}
        maxLength={60}
        onChangeText={onChange}
        placeholder="Search services..."
        placeholderTextColor={color.textMuted}
        ref={input}
        returnKeyType="search"
        style={styles.searchInput}
        value={query}
      />
      <Pressable
        accessibilityLabel="Search by voice"
        accessibilityRole="button"
        hitSlop={6}
        onPress={() => void speak()}
        style={({ pressed }) => [styles.mic, pressed && styles.pressed]}
      >
        <Icon source={require('./images/mic.png')} size={22} tint={color.purple} />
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
  const found = cards.filter(([id]) => ids.includes(id))
  return (
    <View style={styles.results}>
      <Label accessibilityLiveRegion="polite" style={styles.resultsTitle}>
        {found.length > 0 ? 'Services for' : 'No service found for'} “{query}”
      </Label>
      {found.length === 0 && (
        <Label style={styles.tagline}>Try another word, like food, doctor or cab</Label>
      )}
      <Appear key={ids.join()}>
        <View style={styles.found}>
          {found.map((card) => (
            <Card card={card} key={card[0]} onPress={openerOf(card[0])} style={styles.foundCard} />
          ))}
        </View>
      </Appear>
    </View>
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
              <Image source={banner.art} style={styles.cover} />
              <Label style={styles.bannerTitle}>{banner.title}</Label>
              <Label style={styles.bannerTitle}>
                {banner.lead}
                <Text style={styles.bannerAccent}>{banner.accent}</Text>
                {banner.tail}
              </Label>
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

function TabBar() {
  return (
    <SafeAreaView edges={['bottom']} style={styles.tabBar}>
      {tabs.map(({ name, icon }) => {
        const active = name === 'Home'
        return (
          <View key={name} style={styles.tab}>
            <Icon source={icon} size={22.5} tint={active ? color.tabActive : color.tab} />
            <Label style={[styles.tabLabel, active && styles.tabLabelActive]}>{name}</Label>
            {active && <View style={styles.tabLine} />}
          </View>
        )
      })}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: { height: 'auto', inset: 0, position: 'absolute', width: 'auto' },
  page: { backgroundColor: color.page, flex: 1 },
  headerArt: { aspectRatio: 841 / 380, height: 'auto', position: 'absolute', top: 0, width: '100%' },
  content: { flexGrow: 1, paddingBottom: 32, paddingHorizontal: spacing.md },

  header: { flexDirection: 'row', gap: 9, marginBottom: 7 },
  location: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs, marginLeft: 2.5 },
  city: { color: '#09005D', fontSize: 13, fontWeight: '700' },
  greeting: { alignItems: 'center', flexDirection: 'row', gap: 5.5, marginTop: 6.5 },
  hello: { color: '#00002B', flexShrink: 1, fontSize: 24, fontWeight: '800', lineHeight: 28 },
  name: { color: color.purple },
  wave: { height: 26, width: 26 },
  tagline: { color: '#444176', fontSize: 13.2, lineHeight: 16, marginTop: 2 },
  bell: {
    alignItems: 'center',
    backgroundColor: '#E9E1FD',
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    marginTop: 10,
    width: 34,
  },
  bellDot: {
    backgroundColor: '#FB204F',
    borderColor: '#EFE9FE',
    borderRadius: 6,
    borderWidth: 2,
    height: 11,
    position: 'absolute',
    right: 1,
    top: 1,
    width: 11,
  },
  avatar: { height: 37, marginTop: 8.5, width: 37 },
  avatarImage: { borderRadius: 18.5, height: 37, width: 37 },
  pressed: { opacity: 0.7 },

  search: {
    alignItems: 'center',
    backgroundColor: '#F8F7FE',
    borderColor: '#E1DBFA',
    borderRadius: 14,
    borderWidth: 1,
    boxShadow: '0px 3px 10px #6E46DC26',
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
    boxShadow: '0px 4px 10px #3D14AA33',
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
  },
  bannerAccent: { color: '#FFDD1A' },
  bannerText: {
    color: color.white,
    fontSize: 11,
    includeFontPadding: false,
    letterSpacing: 0.3,
    marginTop: 4.5,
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
  exploreText: { color: color.navy, fontSize: 9, fontWeight: '700' },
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
  pageDotActive: { backgroundColor: '#F5F3FA', width: 12 },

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
  card: {
    borderRadius: 15,
    justifyContent: 'space-between',
    minHeight: 104,
    overflow: 'hidden',
    padding: 7,
  },
  cardEdge: {
    borderColor: '#FFFFFF8C',
    borderRadius: 15,
    borderWidth: 1,
    inset: 0,
    position: 'absolute',
  },
  badge: {
    alignSelf: 'flex-start',
    borderColor: '#FFFFFFCC',
    borderRadius: 8,
    borderWidth: 0.5,
    color: color.white,
    fontSize: 7.2,
    fontWeight: '700',
    lineHeight: 13.5,
    overflow: 'hidden',
    paddingHorizontal: 5,
  },
  cardText: { marginBottom: 1.5, marginHorizontal: 3 },
  cardTitle: { color: color.text, fontSize: 10.5, fontWeight: '700', lineHeight: 14.5 },
  cardSubtitle: { color: '#0F1048', fontSize: 8.4, lineHeight: 12.5 },

  // Overlaps the page by its corner radius, so scrolled cards also show behind the corners.
  tabBar: {
    backgroundColor: '#FDFCFE',
    borderTopLeftRadius: 21,
    borderTopRightRadius: 21,
    boxShadow: '0px -4px 16px #503CB414',
    flexDirection: 'row',
    marginTop: -21,
    paddingHorizontal: spacing.xs,
  },
  tab: { alignItems: 'center', flex: 1, height: 56, paddingTop: spacing.sm },
  tabLabel: { color: '#585570', fontSize: 8.6, lineHeight: 12, marginTop: 1 },
  tabLabelActive: { color: color.tabActive, fontWeight: '700' },
  tabLine: {
    backgroundColor: '#6C1DEB',
    borderRadius: 2,
    height: 2.75,
    marginTop: 5,
    width: 43.5,
  },
})
