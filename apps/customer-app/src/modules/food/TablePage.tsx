/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useRef, useState } from 'react'
import type { ComponentRef, ReactNode } from 'react'
import { Alert, ScrollView, Share, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { menuSchema } from '@shared/contracts/food'
import type { MenuDto } from '@shared/contracts/food'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'
import { useAdminChanges } from './changes'
import { mapLink, showWay } from './Dining'
import { lowestPrice, meals, photosOf, ratingOf, rupees, shortCount, tableDays, tableTimes } from './model'
import type { Meal, Shop } from './model'
import { Arrow, box, Btn, Chip, Failed, Footer, Header, icons, Notice, Photo, Press, Sheet, SkeletonList, Words, f } from './parts'
import { useFood } from './store'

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
const guestsOf = (count: number) => `${count} ${count === 1 ? 'guest' : 'guests'}`
const whereOf = (shop: Shop) => [shop.addressLine, shop.area, shop.city].filter(Boolean).join(', ')

/** A restaurant for eating out: its photo, its menu, photos and details, and a table to book. */
export function TablePage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back } = useFood()
  const load = useCallback(() => api(`/food/restaurants/${id}`, menuSchema), [id])
  const { data, error, reload } = useLoad(load, 0, `food:table:${id}`)
  useAdminChanges(isInFront, reload)
  if (data) return <Place isInFront={isInFront} menu={data} />
  return (
    <>
      <Header onBack={back} title="Restaurant" />
      {error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[250, 52, 52, 180]} />}
    </>
  )
}

function Place({ menu, isInFront }: { menu: MenuDto; isInFront: boolean }) {
  const { restaurant: shop, categories } = menu
  const { back, open, isSaved, toggleSaved } = useFood()
  const { top } = useSafeAreaInsets()
  const list = useRef<ComponentRef<typeof ScrollView>>(null)
  const places = useRef<Partial<Record<Tab | 'tabs', number>>>({})
  // The tab that was tapped. It stays on until a finger scrolls, also when its part is too short to reach the top.
  const tapped = useRef(false)
  const [active, setActive] = useState<Tab>('Menu')
  const [isPast, setIsPast] = useState(false)
  const [sheet, setSheet] = useState<'book' | 'bills'>()

  const saved = isSaved('restaurant', shop.id)
  const where = whereOf(shop)
  const dishes = categories.flatMap(({ items }) => items)
  const photos = photosOf(menu)
  const barHeight = top + BAR
  const openMenu = () => open({ name: 'restaurant', id: shop.id })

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
          <Photo icon={icons.store} style={styles.cover} uri={shop.coverImage} />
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
                <View style={[styles.dot, !shop.isOpen && styles.dotClosed]} />
                <Label style={styles.stateText}>{shop.isOpen ? 'Open now' : 'Closed now'}</Label>
              </View>
            </View>
            <View accessibilityLabel={shop.rating ? `Rated ${ratingOf(shop)} by ${shop.ratingCount} customers` : 'Not rated yet'} accessible style={styles.rating}>
              <View style={styles.rate}>
                <Label style={styles.rateText}>{ratingOf(shop)}</Label>
                <Icon size={13} source={icons.star} tint={f.white} />
              </View>
              <View style={styles.rateCount}>
                <Label style={styles.rateNumber}>{shortCount(shop.ratingCount)}</Label>
                <Label style={styles.rateWord}>{shop.ratingCount === 1 ? 'Rating' : 'Ratings'}</Label>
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
          {dishes.length === 0 ? (
            <Words style={styles.quiet}>This restaurant has not added any dishes yet.</Words>
          ) : (
            <>
              <View style={styles.grid}>
                {dishes.slice(0, 4).map((dish) => (
                  <Press accessibilityLabel={`${dish.name}, ${rupees(lowestPrice(dish))}. Open the menu`} key={dish.id} onPress={openMenu} style={styles.dish}>
                    <Photo style={styles.dishPhoto} uri={dish.image} />
                    <Label adjustsFontSizeToFit={false} style={styles.dishName}>
                      {dish.name}
                    </Label>
                    <Label style={styles.quiet}>{rupees(lowestPrice(dish))}</Label>
                  </Press>
                ))}
              </View>
              <Press onPress={openMenu} style={styles.more}>
                <Label style={styles.moreText}>See full menu</Label>
                <Arrow size={13} tint={f.dark} to="right" />
              </Press>
            </>
          )}
        </Part>

        <Part onPlace={(y) => (places.current.Photos = y)} title="Photos">
          {photos.length === 0 ? <Words style={styles.quiet}>No photos yet.</Words> : <Mosaic photos={photos.map(({ uri }) => uri)} />}
        </Part>

        <Part onPlace={(y) => (places.current.About = y)} title="About the restaurant">
          <View style={styles.about}>
            <Fact icon={icons.clock} words={shop.isOpen ? 'Open now' : shop.closedReason || 'Closed now'} />
            {shop.description !== '' && <Fact icon={icons.utensils} words={shop.description} />}
            <Fact icon={icons.pin} words={where} />
            {(shop.isPureVeg || shop.cuisines.length > 0) && (
              <View style={styles.serves}>
                <Label style={styles.servesTitle}>Food served here</Label>
                <View style={styles.ticks}>
                  {[...(shop.isPureVeg ? ['Pure veg'] : []), ...shop.cuisines].map((name) => (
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
            )}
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
            <Label style={styles.footText}>Pay bill</Label>
          </Press>
        </View>
      </Footer>

      {sheet === 'book' && <BookSheet onClose={() => setSheet(undefined)} shop={shop} />}
      {/* ponytail: always empty, because the server has no dining bills yet. */}
      {sheet === 'bills' && (
        <Sheet onClose={() => setSheet(undefined)} title="Your Dining Bills (0)">
          <Words style={styles.quiet}>Bills sent by the restaurant show up here</Words>
          <Words style={styles.empty}>No bookings here yet. Book a table to get started.</Words>
        </Sheet>
      )}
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

/** Photos in blocks of three: a large one and two small ones beside it. */
function Mosaic({ photos }: { photos: string[] }) {
  const blocks = Array.from({ length: Math.ceil(photos.length / 3) }, (_, i) => photos.slice(i * 3, i * 3 + 3))
  return blocks.map(([large, ...small]) => (
    <View key={large} style={styles.block}>
      <Photo style={styles.large} uri={large} />
      {small.length > 0 && (
        <View style={styles.pair}>
          {small.map((uri) => (
            <Photo key={uri} style={styles.small} uri={uri} />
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

/**
 * Guests, day, meal and time for a table.
 * ponytail: the server has no tables yet, so the times are the same for every restaurant and nothing is sent.
 * When it can book, take the free times from it and send the choice in place of the "opens soon" words.
 */
function BookSheet({ shop, onClose }: { shop: Shop; onClose: () => void }) {
  const [now] = useState(() => new Date())
  const days = tableDays(now)
  const [guests, setGuests] = useState(2)
  const [day, setDay] = useState(days[0])
  const [meal, setMeal] = useState<Meal>(() => (tableTimes('Lunch', days[0], now).length ? 'Lunch' : 'Dinner'))
  const [time, setTime] = useState<Date>()
  const [picking, setPicking] = useState<'guests' | 'day' | 'meal'>()
  const [isAsked, setIsAsked] = useState(false)

  const dayName = (date: Date) => {
    const away = Math.round((date.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000)
    return ['Today', 'Tomorrow'][away] ?? longDay(date)
  }
  const mealsOn = (date: Date) => (Object.keys(meals) as Meal[]).filter((name) => tableTimes(name, date, now).length > 0)
  const pick = (change: () => void) => () => {
    change()
    setPicking(undefined)
  }

  if (isAsked && time) {
    return (
      <Sheet footer={<Btn label="Get directions" onPress={() => showWay(shop)} />} onClose={onClose} title="Table booking opens soon">
        <Notice
          body={`No table is booked yet. You can still go to ${shop.name} and ask for a table there.`}
          icon={icons.clock}
          title={`${guestsOf(guests)} • ${longDay(time)} • ${clock(time)}`}
        />
      </Sheet>
    )
  }

  const choices = {
    guests: Array.from({ length: 10 }, (_, i) => ({ label: guestsOf(i + 1), on: i + 1 === guests, onPick: () => setGuests(i + 1) })),
    day: days.map((date) => ({
      label: dayName(date),
      on: date.getTime() === day.getTime(),
      onPick: () => {
        setDay(date)
        setTime(undefined)
        if (!mealsOn(date).includes(meal)) setMeal(mealsOn(date)[0])
      },
    })),
    meal: mealsOn(day).map((name) => ({
      label: name as string,
      on: name === meal,
      onPick: () => {
        setMeal(name)
        setTime(undefined)
      },
    })),
  }
  const shown = { guests: guestsOf(guests), day: dayName(day), meal }

  return (
    <Sheet
      footer={
        <Press accessibilityState={{ disabled: !time }} disabled={!time} onPress={() => setIsAsked(true)} style={[styles.proceed, !time && styles.off]}>
          <Label style={styles.proceedText}>{time ? 'Proceed to book' : 'Pick a time'}</Label>
        </Press>
      }
      onClose={onClose}
      title={`Booking at ${shop.name}`}
    >
      <View style={styles.pickers}>
        {(['guests', 'day', 'meal'] as const).map((name) => (
          <Press
            accessibilityState={{ expanded: picking === name }}
            key={name}
            onPress={() => setPicking(picking === name ? undefined : name)}
            style={[styles.picker, picking === name && styles.pickerOn]}
          >
            <Label style={styles.pickerText}>{shown[name]}</Label>
            <Arrow size={13} tint={f.text} to={picking === name ? 'up' : 'down'} />
          </Press>
        ))}
      </View>
      {picking && (
        <Row>
          {choices[picking].map(({ label, on, onPick }) => (
            <Chip key={label} label={label} on={on} onPress={pick(onPick)} />
          ))}
        </Row>
      )}
      <Row key={`${day.getTime()}-${meal}`}>
        {tableTimes(meal, day, now).map((at) => {
          const isOn = at.getTime() === time?.getTime()
          return (
            <Press accessibilityState={{ selected: isOn }} key={at.getTime()} onPress={() => setTime(at)} style={[styles.time, isOn && styles.timeOn]}>
              <Label style={[styles.timeText, isOn && styles.timeTextOn]}>{clock(at)}</Label>
            </Press>
          )
        })}
      </Row>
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
  dot: { backgroundColor: f.success, borderRadius: 4, height: 8, width: 8 },
  dotClosed: { backgroundColor: f.danger },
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  dish: { width: '48.5%' },
  dishPhoto: { borderRadius: 16, height: 120, width: '100%' },
  dishName: { color: f.text, fontSize: 13.5, fontWeight: '700', marginTop: 7 },
  more: { alignItems: 'center', alignSelf: 'center', flexDirection: 'row', gap: 5, minHeight: 40, paddingHorizontal: 12 },
  moreText: { color: f.dark, fontSize: 13.5, fontWeight: '700' },
  block: { flexDirection: 'row', gap: 8, height: 188 },
  large: { borderRadius: 16, flex: 1.12, height: '100%' },
  pair: { flex: 1, gap: 8 },
  small: { borderRadius: 16, flex: 1, width: '100%' },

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
  time: { alignItems: 'center', borderColor: f.line, borderRadius: 14, borderWidth: 1, height: 50, justifyContent: 'center', paddingHorizontal: 18 },
  timeOn: { backgroundColor: f.tint, borderColor: f.red },
  timeText: { color: f.text, fontSize: 14, fontWeight: '600' },
  timeTextOn: { color: f.dark, fontWeight: '700' },
  proceed: { alignItems: 'center', backgroundColor: f.text, borderRadius: 26, height: 52, justifyContent: 'center', marginTop: 12 },
  off: { opacity: 0.4 },
  proceedText: { color: f.white, fontSize: 15.5, fontWeight: '700' },
  empty: { color: f.sub, fontSize: 13.5, fontWeight: '600', paddingVertical: 24, textAlign: 'center' },
})
