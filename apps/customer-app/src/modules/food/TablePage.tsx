/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useRef, useState } from 'react'
import type { ComponentRef, ReactNode } from 'react'
import { Alert, FlatList, Image, Modal, ScrollView, Share, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { diningPlaceSchema, tableBookingSchema, tableTimeSchema } from '@shared/contracts/food/dining'
import type { DiningPlaceDto } from '@shared/contracts/food/dining'
import { api, photoUrl } from '../../api'
import { newId } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'
import { BookingCard, useTables } from './Booking'
import { useAdminChanges } from './changes'
import { openClock } from './clock'
import { mapLink, showWay } from './Dining'
import { ratingOf, shortCount } from './model'
import type { Shop } from './model'
import { Arrow, box, Chip, Failed, Footer, Header, icons, Photo, Press, Sheet, SkeletonList, text, Words, f } from './parts'
import { useFood } from './store'
import { clock12, dateOf, guestsOf, halfHours, isDue, nextDays, soon } from './tables'

const art = {
  save: require('./images/bookmark.png'),
  saved: require('./images/bookmark-full.png'),
  share: require('./images/share.png'),
  tables: require('./images/tables.png'),
  way: require('./images/way.png'),
}
const BAR = 52
const TABS = 64
const tabs = ['Menu', 'Photos', 'About'] as const
type Tab = (typeof tabs)[number]

const clock = (time: Date) => time.toLocaleTimeString('en-IN', { hour: 'numeric', hour12: true, minute: '2-digit' }).toUpperCase()
const longDay = (day: Date) => day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', weekday: 'short' })
const hoursOf = ({ openTime, closeTime }: DiningPlaceDto['dining']) => `${clock12(openTime)} – ${clock12(closeTime)}`
const whereOf = (shop: Shop) => [shop.addressLine, shop.area, shop.city].filter(Boolean).join(', ')

/** A restaurant for eating out: its photo, its menu card, photos and details, and a table to book. Nothing here comes from the menu for delivery. */
export function TablePage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back } = useFood()
  const load = useCallback(() => api(`/food/dining/${id}`, diningPlaceSchema), [id])
  const { data, error, reload } = useLoad(load, 0, `food:dining:${id}`)
  useAdminChanges(isInFront, reload)
  if (data) return <Place isInFront={isInFront} place={data} />
  return (
    <>
      <Header onBack={back} title="Restaurant" />
      {error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[250, 52, 52, 180]} />}
    </>
  )
}

function Place({ place: { restaurant: shop, dining }, isInFront }: { place: DiningPlaceDto; isInFront: boolean }) {
  const { back, open, isSaved, toggleSaved } = useFood()
  const { top } = useSafeAreaInsets()
  const list = useRef<ComponentRef<typeof ScrollView>>(null)
  const places = useRef<Partial<Record<Tab | 'tabs', number>>>({})
  // The tab that was tapped. It stays on until a finger scrolls, also when its part is too short to reach the top.
  const tapped = useRef(false)
  const [active, setActive] = useState<Tab>('Menu')
  const [isPast, setIsPast] = useState(false)
  const [sheet, setSheet] = useState<'book' | 'bills'>()
  /** Photos shown over the whole screen, starting with one of them. */
  const [viewer, setViewer] = useState<{ photos: string[]; at: number }>()
  const bills = useTables(isInFront).data?.filter((booking) => isDue(booking) && booking.restaurant.id === shop.id) ?? []

  const saved = isSaved('restaurant', shop.id)
  const where = whereOf(shop)
  const photos = dining.placePhotos
  const hours = hoursOf(dining)
  const barHeight = top + BAR

  const onScroll = (y: number) => {
    const at = places.current
    setIsPast(y > (at.tabs ?? Infinity) - barHeight)
    if (!tapped.current) setActive([...tabs].reverse().find((tab) => y + barHeight + TABS + 24 >= (at[tab] ?? Infinity)) ?? 'Menu')
  }
  const jump = (tab: Tab) => {
    tapped.current = true
    setActive(tab)
    list.current?.scrollTo({ animated: true, y: Math.max(0, (places.current[tab] ?? 0) - barHeight - TABS) })
  }
  const share = () =>
    void Share.share({ message: `${shop.name}\n${where}\n${mapLink(shop)}` }).catch(() => Alert.alert('Could not share this', 'Please try again.'))

  const tabRow = (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map((tab) => (
        <Press
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === active }}
          key={tab}
          onPress={() => jump(tab)}
          style={[styles.tab, tab === active && styles.tabOn]}
        >
          <Label style={[styles.tabText, tab === active && styles.tabTextOn]}>{tab}</Label>
        </Press>
      ))}
    </View>
  )
  const ink = isPast ? f.text : f.white
  const round = [styles.round, !isPast && styles.roundDark]

  return (
    <>
      {isInFront && <StatusBar barStyle={isPast ? 'dark-content' : 'light-content'} />}
      <ScrollView
        contentContainerStyle={styles.content}
        onScroll={({ nativeEvent }) => onScroll(nativeEvent.contentOffset.y)}
        onScrollBeginDrag={() => {
          tapped.current = false
        }}
        ref={list}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        style={box.fill}
      >
        <View style={{ height: top + 220 }}>
          <Photo icon={icons.store} style={styles.cover} uri={dining.coverImage || shop.coverImage} />
          <View style={styles.shade} />
          <View style={styles.over}>
            <View style={styles.overWords}>
              <Label accessibilityRole="header" adjustsFontSizeToFit={false} numberOfLines={2} style={styles.name}>
                {shop.name}
              </Label>
              <Label adjustsFontSizeToFit={false} style={styles.where}>
                {where}
              </Label>
              <View style={styles.state}>
                <Icon size={13} source={icons.clock} tint={f.white} />
                <Label style={styles.stateText}>{hours}</Label>
              </View>
            </View>
            <View accessibilityLabel={dining.rating ? `Rated ${ratingOf(dining)} by ${dining.ratingCount} guests` : 'Not rated yet'} accessible style={styles.rating}>
              <View style={styles.rate}>
                <Label style={styles.rateText}>{ratingOf(dining)}</Label>
                <Icon size={13} source={icons.star} tint={f.white} />
              </View>
              <View style={styles.rateCount}>
                <Label style={styles.rateNumber}>{shortCount(dining.ratingCount)}</Label>
                <Label style={styles.rateWord}>{dining.ratingCount === 1 ? 'Rating' : 'Ratings'}</Label>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          <Press onPress={() => setSheet('book')} style={[styles.action, box.fill]}>
            <Icon size={18} source={art.tables} tint={f.red} />
            <Label style={styles.actionText}>Book a table</Label>
          </Press>
          <Press accessibilityLabel={`Directions to ${shop.name}`} onPress={() => showWay(shop)} style={[styles.action, styles.way]}>
            <Icon size={20} source={art.way} tint={f.red} />
          </Press>
        </View>

        <View
          onLayout={({ nativeEvent }) => {
            places.current.tabs = nativeEvent.layout.y
          }}
          style={styles.tabsPlace}
        >
          {tabRow}
        </View>

        <Part onPlace={(y) => (places.current.Menu = y)} title="Menu">
          {dining.menuPhotos.length === 0 ? (
            <Words style={styles.quiet}>This restaurant has not added its menu yet.</Words>
          ) : (
            <Row>
              {dining.menuPhotos.map((uri, i) => (
                <Press accessibilityLabel={`Menu, page ${i + 1}`} key={uri} onPress={() => setViewer({ at: i, photos: dining.menuPhotos })}>
                  <Photo style={styles.menuPage} uri={uri} />
                </Press>
              ))}
            </Row>
          )}
        </Part>

        <Part onPlace={(y) => (places.current.Photos = y)} title="Photos">
          {photos.length === 0 ? <Words style={styles.quiet}>No photos yet.</Words> : <Mosaic onOpen={(at) => setViewer({ at, photos })} photos={photos} />}
        </Part>

        <Part onPlace={(y) => (places.current.About = y)} title="About the restaurant">
          <View style={styles.about}>
            {(dining.about || shop.description) !== '' && <Words style={styles.factText}>{dining.about || shop.description}</Words>}
            <Fact icon={icons.clock} words={hours} />
            <Fact icon={icons.pin} words={where} />
            <Ticks names={dining.amenities} title="Facilities" />
            <Ticks names={[...(shop.isPureVeg ? ['Pure veg'] : []), ...shop.cuisines]} title="Food served here" />
          </View>
        </Part>
      </ScrollView>

      <View pointerEvents="box-none" style={[styles.bar, { paddingTop: top }, isPast && styles.barOn]}>
        <View pointerEvents="box-none" style={styles.barRow}>
          <Press accessibilityLabel="Back" hitSlop={6} onPress={back} style={round}>
            <Arrow size={20} tint={ink} to="left" />
          </Press>
          <View pointerEvents="none" style={box.fill}>
            {isPast && (
              <Label adjustsFontSizeToFit={false} style={styles.barTitle}>
                {shop.name}
              </Label>
            )}
          </View>
          <Press
            accessibilityLabel={saved ? `Remove ${shop.name} from saved` : `Save ${shop.name}`}
            accessibilityState={{ selected: saved }}
            bounce
            hitSlop={4}
            onPress={() => toggleSaved('restaurant', shop.id)}
            style={round}
          >
            <Icon size={20} source={saved ? art.saved : art.save} tint={ink} />
          </Press>
          <Press accessibilityLabel={`Share ${shop.name}`} hitSlop={4} onPress={share} style={round}>
            <Icon size={20} source={art.share} tint={ink} />
          </Press>
        </View>
        {isPast && <View style={styles.barTabs}>{tabRow}</View>}
      </View>

      <Footer problem="">
        <View style={styles.footer}>
          <Press onPress={() => setSheet('book')} style={[styles.footButton, styles.footPlain]}>
            <Label style={[styles.footText, styles.footPlainText]}>Book a table</Label>
          </Press>
          <Press onPress={() => setSheet('bills')} style={styles.footButton}>
            <Label style={styles.footText}>{bills.length ? `Pay bill (${bills.length})` : 'Pay bill'}</Label>
          </Press>
        </View>
      </Footer>

      {sheet === 'book' && <BookSheet dining={dining} onClose={() => setSheet(undefined)} shop={shop} />}
      {sheet === 'bills' && (
        <Sheet onClose={() => setSheet(undefined)} title={`Your bills here (${bills.length})`}>
          {bills.length === 0 && <Words style={styles.empty}>No bill is waiting. After your meal the restaurant sends it here.</Words>}
          {bills.map((booking) => (
            <BookingCard
              booking={booking}
              key={booking.id}
              onOpen={() => {
                setSheet(undefined)
                open({ name: 'booking', id: booking.id })
              }}
            />
          ))}
        </Sheet>
      )}
      {viewer && <Viewer {...viewer} onClose={() => setViewer(undefined)} />}
    </>
  )
}

/** A part of the page with its name and a thin line beside it. */
function Part({ title, onPlace, children }: { title: string; onPlace: (y: number) => void; children: ReactNode }) {
  return (
    <View onLayout={({ nativeEvent }) => onPlace(nativeEvent.layout.y)} style={styles.part}>
      <View style={styles.partHead}>
        <Label accessibilityRole="header" style={styles.partTitle}>
          {title}
        </Label>
        <View style={styles.partLine} />
      </View>
      {children}
    </View>
  )
}

const Fact = ({ icon, words }: { icon: number; words: string }) => (
  <View style={styles.fact}>
    <Icon size={17} source={icon} tint={f.red} />
    <Words style={styles.factText}>{words}</Words>
  </View>
)

/** What a place has, with a tick before each. Nothing when the list is empty. */
const Ticks = ({ title, names }: { title: string; names: string[] }) =>
  names.length > 0 && (
    <View style={styles.serves}>
      <Label style={styles.servesTitle}>{title}</Label>
      <View style={styles.ticks}>
        {names.map((name) => (
          <View key={name} style={styles.tick}>
            <View style={styles.tickRing}>
              <Icon size={10} source={icons.check} tint={f.sub} />
            </View>
            <Label adjustsFontSizeToFit={false} style={[styles.quiet, box.fill]}>
              {name}
            </Label>
          </View>
        ))}
      </View>
    </View>
  )

/** Photos over the whole screen, to read a menu. A swipe shows the next one. */
function Viewer({ photos, at, onClose }: { photos: string[]; at: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  return (
    <Modal navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent visible>
      <View style={styles.viewer}>
        <ScrollView contentOffset={{ x: at * width, y: 0 }} horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {photos.map((uri, i) => (
            <Image accessibilityLabel={`Photo ${i + 1} of ${photos.length}`} key={uri} resizeMode="contain" source={{ uri: photoUrl(uri) }} style={{ height, width }} />
          ))}
        </ScrollView>
        <Press accessibilityLabel="Close" hitSlop={8} onPress={onClose} style={[styles.round, styles.roundDark, styles.viewerClose, { top: top + 10 }]}>
          <Icon size={18} source={icons.close} tint={f.white} />
        </Press>
      </View>
    </Modal>
  )
}

/** Photos in blocks of three: a large one and two small ones beside it. */
function Mosaic({ photos, onOpen }: { photos: string[]; onOpen: (at: number) => void }) {
  const blocks = Array.from({ length: Math.ceil(photos.length / 3) }, (_, i) => photos.slice(i * 3, i * 3 + 3))
  return blocks.map(([large, ...small], block) => (
    <View key={large} style={styles.block}>
      <Press accessibilityLabel="Open the photo" onPress={() => onOpen(block * 3)} style={styles.large}>
        <Photo style={styles.fullPhoto} uri={large} />
      </Press>
      {small.length > 0 && (
        <View style={styles.pair}>
          {small.map((uri, i) => (
            <Press accessibilityLabel="Open the photo" key={uri} onPress={() => onOpen(block * 3 + i + 1)} style={styles.small}>
              <Photo style={styles.fullPhoto} uri={uri} />
            </Press>
          ))}
        </View>
      )}
    </View>
  ))
}

/** A row in a sheet that scrolls sideways. */
const Row = ({ children }: { children: ReactNode }) => (
  <ScrollView contentContainerStyle={styles.sideways} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
    {children}
  </ScrollView>
)

/** Guests, day and time for a table. The server says whether one is free then. */
function BookSheet({ shop, dining, onClose }: { shop: Shop; dining: DiningPlaceDto['dining']; onClose: () => void }) {
  const { open } = useFood()
  const [days] = useState(() => nextDays(new Date()))
  const [guests, setGuests] = useState(Math.min(2, dining.seats))
  const [day, setDay] = useState(days[0])
  /** "19:30" */
  const [time, setTime] = useState('')
  const [picking, setPicking] = useState<'guests' | 'day' | 'time'>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  /** The same booking keeps its key, so trying again after a bad connection never books twice. */
  const sent = useRef({ choice: '', key: '' })

  const date = dateOf(day)
  const hours = hoursOf(dining)
  const load = useCallback(
    () => (time ? api(`/food/dining/${shop.id}/time?date=${date}&time=${time}&guests=${guests}`, tableTimeSchema) : Promise.resolve(undefined)),
    [date, guests, shop.id, time],
  )
  const { data, error, isLoading, reload } = useLoad(load)
  // The restaurant can change its hours while this sheet is open.
  useAdminChanges(true, reload)
  // The answer to an earlier choice is never booked.
  const answer = isLoading || error ? undefined : data
  const startsAt = answer?.startsAt

  const pick = (change: () => void) => () => {
    change()
    setProblem('')
    setPicking(undefined)
  }
  const book = async () => {
    if (!startsAt) return
    const body = { guests, restaurantId: shop.id, startsAt }
    const choice = JSON.stringify(body)
    if (sent.current.choice !== choice) sent.current = { choice, key: newId() }
    setBusy(true)
    setProblem('')
    try {
      const booking = await api('/food/dining/bookings', tableBookingSchema, { body, headers: { 'Idempotency-Key': sent.current.key }, method: 'POST' })
      onClose()
      open({ name: 'booking', id: booking.id })
    } catch (e) {
      setProblem(messageOf(e))
      setBusy(false)
      void reload()
    }
  }

  const dayName = (at: Date) => ['Today', 'Tomorrow'][days.indexOf(at)] ?? longDay(at)
  const choices = {
    day: days.map((at) => ({ label: dayName(at), on: at === day, onPick: () => setDay(at) })),
    time: halfHours(dining).map((at) => ({ label: clock12(at), on: at === time, onPick: () => setTime(at) })),
  }
  const shown = { guests: guestsOf(guests), day: dayName(day), time: time ? clock12(time) : 'Time' }
  const press = (name: keyof typeof shown) => {
    if (name === 'time' && openClock(time || soon(new Date()), 'Time of your table', (at) => pick(() => setTime(at))())) setPicking(undefined)
    else setPicking(picking === name ? undefined : name)
  }
  const isOff = !startsAt || busy
  /** A time after midnight is on the next day, so the date is always shown with it. */
  const start = startsAt ? new Date(startsAt) : undefined

  return (
    <Sheet
      footer={
        <Press accessibilityState={{ busy, disabled: isOff }} disabled={isOff} onPress={() => void book()} style={[styles.proceed, isOff && styles.off]}>
          <Label style={styles.proceedText}>{busy ? 'Booking...' : time ? 'Book this table' : 'Pick a time'}</Label>
        </Press>
      }
      onClose={onClose}
      title={`Booking at ${shop.name}`}
    >
      <View style={styles.pickers}>
        {(['guests', 'day', 'time'] as const).map((name) => (
          <Press
            accessibilityState={{ expanded: picking === name }}
            key={name}
            onPress={() => press(name)}
            style={[styles.picker, picking === name && styles.pickerOn]}
          >
            <Label style={styles.pickerText}>{shown[name]}</Label>
            {name === 'time' ? <Icon size={14} source={icons.clock} tint={f.red} /> : <Arrow size={13} tint={f.text} to={picking === name ? 'up' : 'down'} />}
          </Press>
        ))}
      </View>
      {picking === 'guests' && (
        <FlatList
          contentContainerStyle={styles.sideways}
          data={Array.from({ length: dining.seats }, (_, i) => i + 1)}
          extraData={guests}
          horizontal
          keyExtractor={String}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <Chip label={guestsOf(item)} on={item === guests} onPress={pick(() => setGuests(item))} />}
          showsHorizontalScrollIndicator={false}
        />
      )}
      {(picking === 'day' || picking === 'time') && (
        <Row>
          {choices[picking].map(({ label, on, onPick }) => (
            <Chip key={label} label={label} on={on} onPress={pick(onPick)} />
          ))}
        </Row>
      )}
      {!time ? (
        <Words style={styles.quiet}>Open {hours}. Tap the clock to choose your time.</Words>
      ) : isLoading ? (
        <Words style={styles.quiet}>Looking for a free table...</Words>
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : start ? (
        <Words style={styles.free}>{`A table for ${guestsOf(guests)} is free: ${longDay(start)}, ${clock(start)}`}</Words>
      ) : (
        problem === '' && <Words style={text.error}>{answer?.problem}</Words>
      )}
      {problem !== '' && (
        <View accessibilityLiveRegion="polite">
          <Words style={text.error}>{problem}</Words>
        </View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  content: { paddingBottom: 24 },
  cover: { height: '100%', width: '100%' },
  shade: { backgroundColor: '#00000066', inset: 0, position: 'absolute' },
  over: { alignItems: 'flex-end', bottom: 38, flexDirection: 'row', gap: 12, left: 16, position: 'absolute', right: 16 },
  overWords: { flex: 1, gap: 4 },
  name: { color: f.white, fontSize: 23, fontWeight: '800', lineHeight: 30 },
  where: { color: f.white, fontSize: 13, lineHeight: 18 },
  state: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: f.floating,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 7,
    height: 28,
    marginTop: 4,
    paddingHorizontal: 12,
  },
  stateText: { color: f.white, fontSize: 12.5, fontWeight: '600' },
  rating: { borderRadius: 12, overflow: 'hidden', width: 72 },
  rate: { alignItems: 'center', backgroundColor: f.rate, flexDirection: 'row', gap: 4, height: 32, justifyContent: 'center' },
  rateText: { color: f.white, fontSize: 15, fontWeight: '700' },
  rateCount: { alignItems: 'center', backgroundColor: f.white, paddingVertical: 5 },
  rateNumber: { color: f.text, fontSize: 13, fontWeight: '700' },
  rateWord: { color: f.sub, fontSize: 11 },

  actions: { flexDirection: 'row', gap: 14, marginTop: -24, paddingHorizontal: 16 },
  action: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    height: 48,
    justifyContent: 'center',
  },
  actionText: { color: f.text, fontSize: 15, fontWeight: '700' },
  way: { width: 48 },

  tabsPlace: { height: TABS, justifyContent: 'center', marginTop: 4, paddingHorizontal: 16 },
  tabs: { backgroundColor: f.chip, borderColor: f.line, borderRadius: 24, borderWidth: 1, flexDirection: 'row', height: 46, padding: 4 },
  tab: { alignItems: 'center', borderColor: 'transparent', borderRadius: 20, borderWidth: 1.5, flex: 1, justifyContent: 'center' },
  tabOn: { backgroundColor: f.white, borderColor: f.red },
  tabText: { color: f.sub, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: f.text, fontWeight: '700' },

  part: { gap: 14, paddingHorizontal: 16, paddingTop: 18 },
  partHead: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  partTitle: { color: f.text, flexShrink: 1, fontSize: 18, fontWeight: '800', lineHeight: 24 },
  partLine: { backgroundColor: f.line, flex: 1, height: 1 },
  quiet: { color: f.sub, fontSize: 13, lineHeight: 19 },
  block: { flexDirection: 'row', gap: 8, height: 188 },
  large: { flex: 1.12, height: '100%' },
  fullPhoto: { borderRadius: 16, height: '100%', width: '100%' },
  pair: { flex: 1, gap: 8 },
  small: { flex: 1, width: '100%' },
  menuPage: { borderRadius: 14, height: 168, width: 120 },
  viewer: { backgroundColor: '#000000', flex: 1 },
  viewerClose: { position: 'absolute', right: 14 },

  about: { backgroundColor: '#F9FAFB', borderColor: f.line, borderRadius: 18, borderWidth: 1, gap: 14, padding: 16 },
  fact: { flexDirection: 'row', gap: 11 },
  factText: { color: f.text, flex: 1, fontSize: 14, lineHeight: 20 },
  serves: { borderTopColor: f.line, borderTopWidth: 1, gap: 12, paddingTop: 14 },
  servesTitle: { color: f.text, fontSize: 14, fontWeight: '600' },
  ticks: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  tick: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingRight: 8, width: '50%' },
  tickRing: { alignItems: 'center', borderColor: f.muted, borderRadius: 9, borderWidth: 1.2, height: 18, justifyContent: 'center', width: 18 },

  bar: { left: 0, position: 'absolute', right: 0, top: 0 },
  barOn: { backgroundColor: f.white, borderBottomColor: f.line, borderBottomWidth: 1 },
  barRow: { alignItems: 'center', flexDirection: 'row', gap: 10, height: BAR, paddingHorizontal: 12 },
  barTitle: { color: f.text, fontSize: 17, fontWeight: '700' },
  barTabs: { height: TABS, justifyContent: 'center', paddingHorizontal: 16 },
  round: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  roundDark: { backgroundColor: f.floating },

  footer: { flexDirection: 'row', gap: 10 },
  footButton: { alignItems: 'center', backgroundColor: f.red, borderColor: f.red, borderRadius: 14, borderWidth: 1.5, flex: 1, height: 48, justifyContent: 'center' },
  footPlain: { backgroundColor: f.white },
  footText: { color: f.white, fontSize: 15, fontWeight: '700' },
  footPlainText: { color: f.red },

  sideways: { gap: 8 },
  pickers: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  picker: { alignItems: 'center', borderColor: f.line, borderRadius: 18, borderWidth: 1, flexDirection: 'row', flexShrink: 1, gap: 6, height: 38, paddingHorizontal: 14 },
  pickerOn: { borderColor: f.red },
  pickerText: { color: f.text, flexShrink: 1, fontSize: 13.5, fontWeight: '600' },
  free: { color: f.successText, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  proceed: { alignItems: 'center', backgroundColor: f.text, borderRadius: 26, height: 52, justifyContent: 'center', marginTop: 12 },
  off: { opacity: 0.4 },
  proceedText: { color: f.white, fontSize: 15.5, fontWeight: '700' },
  empty: { color: f.sub, fontSize: 13.5, fontWeight: '600', paddingVertical: 24, textAlign: 'center' },
})
