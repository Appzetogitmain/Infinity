/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Animated, Image, RefreshControl, ScrollView, StyleSheet, TextInput, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodCategorySchema, foodOrderSchema, menuSchema, restaurantSchema } from '@shared/contracts/food'
import type { MenuDto } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import voice from '../../NativeVoice'
import { Appear, Icon, Label, color } from '../../ui'
import { DishCard, DishCardSkeleton, DishRow, ShopRow, ShopRowSkeleton, budgets, feedNow } from './Cards'
import type { FeedDish } from './Cards'
import { Customize } from './Customize'
import { describeStatus, isLive, lowestPrice } from './model'
import { CartBar, Failed, LiveBar, Notice, Photo, Press, Skeleton, Words, icons, tint } from './parts'
import { useFood } from './store'
import { useLoad } from '../../kit/useLoad'

const shopsSchema = z.array(restaurantSchema)
const categoriesSchema = z.array(foodCategorySchema)
const ordersSchema = z.array(foodOrderSchema)
const fetchCategories = () => api('/food/categories', categoriesSchema)

const PAGE = 15
const MENUS = 6
const hints = ['Pizza', 'Burger', 'Biryani', 'Fries', 'Paneer tikka', 'Momos']
const filters = { fast: 'Fast delivery', veg: 'Pure veg', open: 'Open now', near: 'Nearest' }
type Filter = keyof typeof filters

const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

// Menus already read on this visit, so the dish rows do not ask again for them.
const menus = new Map<string, MenuDto>()
const fetchMenu = async (id: string) => {
  const known = menus.get(id)
  if (known) return known
  const menu = await api(`/food/restaurants/${id}`, menuSchema)
  menus.set(id, menu)
  return menu
}

/** The first page: address and greeting, search, cuisines, dishes to order at once and the restaurants. */
export function Browse({ isInFront }: { isInFront: boolean }) {
  const { top, bottom } = useSafeAreaInsets()
  const { address, cart, open, onClose, user } = useFood()
  const scrollY = useAnimatedValue(0)
  const [heroHeight, setHeroHeight] = useState(190)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [vegMode, setVegMode] = useState(false)
  const [on, setOn] = useState<Filter[]>([])
  const [budget, setBudget] = useState(149)
  const [limit, setLimit] = useState(PAGE)
  const [refreshing, setRefreshing] = useState(false)
  const [choosing, setChoosing] = useState<FeedDish>()
  const [showingTop, setShowingTop] = useState(false)
  const page = useRef<ComponentRef<typeof ScrollView>>(null)
  const scroll = useRef({ down: 0, up: 0, y: 0 })

  // "Back to top" shows far down the page once the finger moves up, and leaves when it moves down again.
  useEffect(() => {
    const id = scrollY.addListener(({ value: y }) => {
      const now = scroll.current
      const moved = y - now.y
      now.y = y
      if (y < 600) {
        now.up = now.down = 0
        setShowingTop(false)
      } else if (moved < 0) {
        now.up -= moved
        now.down = 0
        if (now.up > 120) setShowingTop(true)
      } else if (moved > 0) {
        now.down += moved
        now.up = 0
        if (now.down > 24) setShowingTop(false)
      }
    })
    return () => scrollY.removeListener(id)
  }, [scrollY])
  const listen = async () => {
    const heard = await voice?.listen('Say a dish or a restaurant').catch(() => undefined)
    if (heard?.[0]) setQuery(heard[0])
  }

  // Asks the server when the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])

  const { latitude, longitude } = address?.location ?? {}
  const fetchShops = useCallback(() => {
    const wanted = {
      ...(latitude === undefined ? {} : { latitude: String(latitude), longitude: String(longitude) }),
      ...(search && { search }),
      ...(categoryId && { categoryId }),
      ...(vegMode && { pureVeg: 'true' }),
    }
    const asked = Object.entries(wanted).map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    return api(`/food/restaurants?${asked.join('&')}`, shopsSchema)
  }, [latitude, longitude, search, categoryId, vegMode])

  const shops = useLoad(fetchShops)
  const categories = useLoad(fetchCategories)

  // The dish rows come from the menus of the first open restaurants in the list.
  const firstOpen = (shops.data ?? []).filter((shop) => shop.isOpen).slice(0, MENUS)
  const menuIds = firstOpen.map((shop) => shop.id).join(',')
  const fetchDishes = useCallback(async () => {
    const found = await Promise.all((menuIds ? menuIds.split(',') : []).map((id) => fetchMenu(id).catch(() => undefined)))
    return found.flatMap((menu) =>
      menu
        ? [menu.categories.flatMap(({ items }) => items.filter((item) => item.isAvailable).map((item) => ({ item, shop: menu.restaurant })))]
        : []
    )
  }, [menuIds])
  const feed = useLoad(fetchDishes)

  const { popular, cheap } = useMemo(() => {
    const perShop = (feed.data ?? []).map((dishes) => dishes.filter(({ item }) => !vegMode || item.foodType === 'veg'))
    // One dish from each restaurant in turn, so no restaurant fills the row alone.
    const popular: FeedDish[] = []
    for (let turn = 0; popular.length < 12 && perShop.some((dishes) => dishes.length > turn); turn++) {
      for (const dishes of perShop) if (dishes[turn] && popular.length < 12) popular.push(dishes[turn])
    }
    const cheap = perShop.flat().sort((a, b) => lowestPrice(b.item) - lowestPrice(a.item))
    return { cheap, popular }
  }, [feed.data, vegMode])
  const picks = cheap.filter(({ item }) => lowestPrice(item) <= budget * 100).slice(0, 10)
  const hasCheap = cheap.some(({ item }) => lowestPrice(item) <= budgets[budgets.length - 1] * 100)

  const shown = useMemo(() => {
    const list = (shops.data ?? []).filter(
      (shop) =>
        (!on.includes('fast') || shop.prepMinutes <= 20) &&
        (!on.includes('veg') || shop.isPureVeg) &&
        (!on.includes('open') || shop.isOpen)
    )
    return on.includes('near') ? [...list].sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)) : list
  }, [on, shops.data])

  const term = search.toLowerCase()
  const dishesFound = term ? cheap.filter(({ item }) => `${item.name} ${item.description}`.toLowerCase().includes(term)).slice(0, 12) : []
  const viewAll = (kind: 'popular' | 'budget') => () => {
    feedNow.dishes = kind === 'popular' ? [...popular, ...cheap.filter((dish) => !popular.includes(dish))] : cheap
    open({ name: 'dishes', id: kind })
  }
  const isSearching = search !== ''
  const isFiltered = Boolean(isSearching || categoryId || vegMode || on.length)
  const clear = () => {
    setQuery('')
    setSearch('')
    setCategoryId('')
    setVegMode(false)
    setOn([])
  }
  const refresh = async () => {
    setRefreshing(true)
    menus.clear()
    await Promise.all([shops.reload(), categories.reload()])
    setRefreshing(false)
  }
  const openShop = useCallback((id: string) => open({ name: 'restaurant', id }), [open])

  const loadingShops = shops.isLoading && !shops.data
  const loadingDishes = loadingShops || (feed.isLoading && !feed.data)
  // The page colour covers the status bar once the purple top has scrolled away.
  const covered = scrollY.interpolate({
    extrapolate: 'clamp',
    inputRange: [Math.max(heroHeight - top - 24, 0), Math.max(heroHeight - top, 1)],
    outputRange: [0, 1],
  })

  const heading = (title: string, icon: number, onAll?: () => void) => (
    <View style={styles.headingRow}>
      <View style={styles.headingIcon}>
        <Icon size={16} source={icon} tint={color.purple} />
      </View>
      <Label accessibilityRole="header" style={styles.heading}>
        {title}
      </Label>
      {onAll && (
        <Press accessibilityLabel={`View all ${title}`} hitSlop={10} onPress={onAll} style={styles.viewAll}>
          <Label style={styles.viewAllText}>View All</Label>
          <View style={styles.right}>
            <Icon size={13} source={icons.chevron} tint={color.purple} />
          </View>
        </Press>
      )}
    </View>
  )
  const rail = (dishes: FeedDish[]) => (
    <ScrollView
      contentContainerStyle={styles.rail}
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      style={styles.bleed}
    >
      {dishes.map((dish, i) => (
        <DishCard dish={dish} index={i} key={dish.item.id} onOpen={setChoosing} />
      ))}
    </ScrollView>
  )
  const shopList =
    shown.length === 0 ? (
      isFiltered ? (
        <Notice action={{ label: 'Clear filters', onPress: clear }} icon={icons.search} title="No restaurants match" />
      ) : (
        <Notice
          action={address && { label: 'Change address', onPress: () => open({ name: 'addresses' }) }}
          body={address ? 'No restaurant delivers to this address yet.' : 'Please check again soon.'}
          icon={icons.store}
          title="No restaurants yet"
        />
      )
    ) : (
      shown.slice(0, limit).map((shop, i) => <ShopRow index={i} key={shop.id} onOpen={openShop} shop={shop} />)
    )

  return (
    <View style={styles.page}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: bottom + (cart ? 110 : 32) }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onMomentumScrollEnd={() => setLimit((now) => (now < shown.length ? now + PAGE : now))}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        ref={page}
        onScrollEndDrag={() => setLimit((now) => (now < shown.length ? now + PAGE : now))}
        refreshControl={
          <RefreshControl colors={[color.purple]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={color.purple} />
        }
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
      >
        {/* The search row below has an empty top as high as the status bar. It lies under the end of this purple part. */}
        <View
          onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)}
          style={[styles.hero, { marginBottom: -top, paddingTop: top + 6 }]}
        >
          <View style={styles.glowA} />
          <View style={styles.glowB} />
          <View style={styles.topRow}>
            <Press accessibilityLabel="Back to home" onPress={onClose} style={styles.glass}>
              <View style={styles.left}>
                <Icon size={18} source={icons.chevron} tint={color.white} />
              </View>
            </Press>
            <Press
              accessibilityLabel={`Delivery location: ${address?.line ?? 'no address yet'}. Change`}
              onPress={() => open({ name: 'addresses' })}
              style={styles.place}
            >
              <View style={styles.placeIcon}>
                <Icon size={18} source={icons.pin} tint={color.white} />
              </View>
              <View style={styles.fill}>
                <View style={styles.placeTop}>
                  <Label adjustsFontSizeToFit={false} style={styles.placeName}>
                    {address ? address.label || 'Deliver to' : 'Add address'}
                  </Label>
                  <Icon size={15} source={icons.chevron} tint={color.white} />
                </View>
                <Label adjustsFontSizeToFit={false} style={styles.placeLine}>
                  {address ? `${address.line}, ${address.city}` : 'See who delivers to you'}
                </Label>
              </View>
            </Press>
            <Press accessibilityLabel="Your orders" onPress={() => open({ name: 'orders' })} style={styles.glass}>
              <Icon size={18} source={icons.receipt} tint={color.white} />
            </Press>
          </View>
          <View style={styles.greet}>
            <Label accessibilityRole="header" style={styles.greeting}>
              {user.name ? `${greeting()}, ${user.name.split(' ')[0]}` : greeting()}
            </Label>
            <Label style={styles.headline}>
              Cravings? <Label style={styles.headlineAccent}>Sorted in minutes.</Label>
            </Label>
          </View>
        </View>

        <View pointerEvents="box-none">
          <View pointerEvents="none" style={{ height: top }} />
          <View style={styles.sticky}>
            <View style={styles.searchRow}>
              <View style={styles.search}>
                <Icon size={20} source={icons.search} tint={color.purple} />
                <TextInput
                  accessibilityLabel="Search"
                  autoCorrect={false}
                  cursorColor={color.purple}
                  editable={isInFront}
                  maxFontSizeMultiplier={1.2}
                  maxLength={60}
                  onChangeText={setQuery}
                  returnKeyType="search"
                  style={styles.searchInput}
                  value={query}
                />
                {query === '' && <SearchHint />}
                {query !== '' && (
                  <Press accessibilityLabel="Clear search" hitSlop={10} onPress={() => setQuery('')}>
                    <Icon size={18} source={icons.close} tint={color.textMuted} />
                  </Press>
                )}
                {voice && (
                  <Press accessibilityLabel="Search by voice" hitSlop={10} onPress={() => void listen()}>
                    <Icon size={20} source={require('../../images/mic.png')} tint={color.purple} />
                  </Press>
                )}
              </View>
              <VegMode on={vegMode} onChange={setVegMode} />
            </View>

            <ScrollView
              contentContainerStyle={styles.circles}
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
            >
              {categories.isLoading && !categories.data
                ? [0, 1, 2, 3, 4].map((i) => (
                    <View key={i} style={styles.circle}>
                      <Skeleton height={62} radius={31} width={62} />
                      <Skeleton height={10} radius={5} style={styles.circleLine} width={40} />
                    </View>
                  ))
                : [{ id: '', image: '', name: 'All' }, ...(categories.data ?? [])].map((category) => {
                    const isOn = category.id === categoryId
                    return (
                      <Press
                        accessibilityLabel={category.name}
                        accessibilityState={{ selected: isOn }}
                        key={category.id}
                        onPress={() => setCategoryId(category.id)}
                        style={styles.circle}
                      >
                        <View style={[styles.circlePhotoBox, isOn && styles.circleOn]}>
                          {category.id === '' ? (
                            <View style={[styles.circleAll, isOn && styles.circleAllOn]}>
                              <Icon size={22} source={icons.utensils} tint={isOn ? color.white : color.textMuted} />
                            </View>
                          ) : (
                            <Photo style={styles.circlePhoto} uri={category.image} />
                          )}
                        </View>
                        <Words style={[styles.circleName, isOn && styles.circleNameOn]}>{category.name}</Words>
                      </Press>
                    )
                  })}
            </ScrollView>
          </View>
        </View>

        <View style={styles.body}>
          {shops.error && !shops.data ? (
            <Failed error={shops.error} onRetry={() => void shops.reload()} />
          ) : isSearching ? (
            <>
              {heading(loadingShops ? 'Searching...' : `Results (${shown.length})`, icons.search)}
              {!loadingShops && dishesFound.map((dish) => <DishRow dish={dish} key={dish.item.id} onOpen={setChoosing} />)}
              {loadingShops ? [0, 1, 2].map((i) => <ShopRowSkeleton key={i} />) : shown.length || !dishesFound.length ? shopList : null}
            </>
          ) : (
            <>
              {!isFiltered && (
                <View style={styles.banner}>
                  <Image source={require('../../images/banner-food.jpg')} style={styles.bannerArt} />
                  <Label style={styles.bannerTitle}>Hungry?</Label>
                  <Words style={styles.bannerText}>Fresh food from restaurants near you</Words>
                </View>
              )}

              {(loadingDishes || popular.length > 0) && (
                <>
                  {heading('Popular Dishes', icons.utensils, loadingDishes ? undefined : viewAll('popular'))}
                  {loadingDishes ? (
                    <View style={[styles.rail, styles.bleed]}>
                      {[0, 1, 2].map((i) => (
                        <DishCardSkeleton key={i} />
                      ))}
                    </View>
                  ) : (
                    rail(popular)
                  )}
                </>
              )}

              {!loadingDishes && hasCheap && (
                <View style={styles.block}>
                  {heading('Pocket Friendly', icons.wallet, viewAll('budget'))}
                  <ScrollView
                    contentContainerStyle={styles.chips}
                    horizontal
                    keyboardShouldPersistTaps="handled"
                    showsHorizontalScrollIndicator={false}
                    style={styles.bleed}
                  >
                    {budgets.map((amount) => (
                      <Press
                        accessibilityLabel={`Under ${amount} rupees`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: amount === budget }}
                        key={amount}
                        onPress={() => setBudget(amount)}
                        style={[styles.budget, amount === budget && styles.chipOn]}
                      >
                        <Label style={[styles.budgetText, amount === budget && styles.chipTextOn]}>Under ₹{amount}</Label>
                      </Press>
                    ))}
                  </ScrollView>
                  {picks.length ? rail(picks) : <Words style={styles.none}>Nothing under ₹{budget} right now. Try a higher budget.</Words>}
                </View>
              )}

              <View style={styles.block}>
                {heading('Restaurants Near You', icons.store)}
                {!loadingShops && (shops.data?.length ?? 0) > 0 && (
                  <ScrollView
                    contentContainerStyle={styles.chips}
                    horizontal
                    keyboardShouldPersistTaps="handled"
                    showsHorizontalScrollIndicator={false}
                    style={styles.bleed}
                  >
                    {on.length > 0 && (
                      <Press accessibilityLabel="Clear restaurant filters" onPress={() => setOn([])} style={styles.chip}>
                        <Icon size={13} source={icons.close} tint={color.text} />
                        <Label style={styles.chipText}>Clear</Label>
                      </Press>
                    )}
                    {(Object.keys(filters) as Filter[]).map((name) => {
                      const isOn = on.includes(name)
                      return (
                        <Press
                          accessibilityLabel={filters[name]}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isOn }}
                          key={name}
                          onPress={() => setOn((now) => (isOn ? now.filter((other) => other !== name) : [...now, name]))}
                          style={[styles.chip, isOn && styles.chipOn]}
                        >
                          <Label style={[styles.chipText, isOn && styles.chipTextOn]}>{filters[name]}</Label>
                        </Press>
                      )
                    })}
                  </ScrollView>
                )}
                {loadingShops ? [0, 1, 2].map((i) => <ShopRowSkeleton key={i} />) : shopList}
              </View>
            </>
          )}
          <View accessibilityLabel="Infinity. Good food, delivered fast." accessible style={styles.footer}>
            <Label style={styles.footerBrand}>Infinity</Label>
            <View style={styles.footerBar} />
            <Words style={styles.footerText}>Good food from restaurants near you, delivered fast.</Words>
          </View>
        </View>
      </Animated.ScrollView>

      {showingTop && (
        <View pointerEvents="box-none" style={[styles.topHost, { bottom: bottom + (cart ? 90 : 16) }]}>
          <Appear>
            <Press
              accessibilityLabel="Back to top"
              hitSlop={8}
              onPress={() => {
                page.current?.scrollTo({ animated: true, y: 0 })
                setShowingTop(false)
              }}
              style={styles.topPill}
            >
              <View style={styles.up}>
                <Icon size={13} source={icons.chevron} tint={color.white} />
              </View>
              <Label style={styles.topText}>Back to top</Label>
            </Press>
          </Appear>
        </View>
      )}

      <Animated.View pointerEvents="none" style={[styles.statusCover, { height: top, opacity: covered }]} />
      {isInFront && <LiveOrder />}
      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
    </View>
  )
}

/** "Search for 'Pizza'" with the dish changing every few seconds, while the search box is empty. */
function SearchHint() {
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTurn((now) => (now + 1) % hints.length), 2600)
    return () => clearInterval(timer)
  }, [])
  return (
    <View pointerEvents="none" style={styles.hint}>
      <Appear key={turn}>
        <Label style={styles.hintText}>Search for '{hints[turn]}'</Label>
      </Appear>
    </View>
  )
}

/** "VEG MODE" over a small switch: only pure veg restaurants and veg dishes while it is on. */
function VegMode({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const at = useAnimatedValue(on ? 1 : 0)
  useEffect(() => {
    Animated.spring(at, { friction: 8, tension: 140, toValue: on ? 1 : 0, useNativeDriver: true }).start()
  }, [at, on])
  return (
    <Press
      accessibilityLabel="Veg mode"
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      style={styles.veg}
    >
      <Label style={[styles.vegLabel, on && styles.vegLabelOn]}>VEG MODE</Label>
      <View style={[styles.vegTrack, on && styles.vegTrackOn]}>
        <Animated.View
          style={[styles.vegKnob, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [2, 26] }) }] }]}
        />
      </View>
    </Press>
  )
}

const fetchLive = async () => (await api('/food/orders?limit=5', ordersSchema)).find((order) => isLive(order.status))

/** The order that is on its way, one tap from its page. */
function LiveOrder() {
  const { cart, open } = useFood()
  const { data: order } = useLoad(fetchLive, 20_000)
  if (!order) return null
  return (
    <LiveBar
      body={describeStatus(order.status)}
      icon={icons.bike}
      onPress={() => open({ name: 'order', id: order.id })}
      raised={cart !== null}
      title={order.restaurant.name}
    />
  )
}

const glass = {
  alignItems: 'center',
  backgroundColor: '#FFFFFF29',
  borderColor: '#FFFFFF38',
  borderWidth: 1,
  justifyContent: 'center',
} as const

const styles = StyleSheet.create({
  page: { backgroundColor: color.page, flex: 1 },
  fill: { flex: 1 },
  bleed: { flexGrow: 0, marginHorizontal: -16 },
  block: { marginTop: 16 },

  hero: {
    backgroundColor: color.purple,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    paddingBottom: 22,
  },
  glowA: { backgroundColor: '#FFFFFF12', borderRadius: 120, height: 240, position: 'absolute', right: -80, top: -70, width: 240 },
  glowB: { backgroundColor: '#FFFFFF0D', borderRadius: 90, bottom: -60, height: 180, left: -60, position: 'absolute', width: 180 },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  glass: { ...glass, borderRadius: 14, height: 44, width: 44 },
  left: { transform: [{ rotate: '90deg' }] },
  place: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 48 },
  placeIcon: { ...glass, borderRadius: 12, height: 36, width: 36 },
  placeTop: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  placeName: { color: color.white, flexShrink: 1, fontSize: 16, fontWeight: '800', lineHeight: 22 },
  placeLine: { color: '#FFFFFFD1', fontSize: 12, fontWeight: '500', lineHeight: 16 },
  greet: { marginTop: 16, paddingHorizontal: 16 },
  greeting: { color: '#FFFFFFE0', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  headline: { color: color.white, fontSize: 24, fontWeight: '800', letterSpacing: -0.4, lineHeight: 30, marginTop: 2 },
  headlineAccent: { color: color.yellow },
  statusCover: { backgroundColor: color.page, left: 0, position: 'absolute', right: 0, top: 0 },

  sticky: { backgroundColor: color.page, paddingBottom: 4 },
  searchRow: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 12, paddingHorizontal: 16 },
  search: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    boxShadow: '0px 4px 12px #503CB414',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    height: 50,
    paddingHorizontal: 14,
  },
  searchInput: { color: color.text, flex: 1, fontSize: 14, fontWeight: '500', height: 50, padding: 0 },
  hint: { bottom: 0, justifyContent: 'center', left: 44, overflow: 'hidden', position: 'absolute', right: 44, top: 0 },
  hintText: { color: color.textMuted, fontSize: 14, fontWeight: '500' },
  viewAll: { alignItems: 'center', flexDirection: 'row', gap: 3, marginLeft: 'auto', paddingLeft: 8 },
  viewAllText: { color: color.purple, fontSize: 13, fontWeight: '700' },
  right: { transform: [{ rotate: '-90deg' }] },
  up: { transform: [{ rotate: '180deg' }] },
  topHost: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  topPill: {
    alignItems: 'center',
    backgroundColor: '#1D1B3AD9',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 6,
    height: 32,
    paddingHorizontal: 14,
  },
  topText: { color: color.white, fontSize: 12, fontWeight: '700' },
  footer: { alignItems: 'center', paddingBottom: 20, paddingHorizontal: 24, paddingTop: 44 },
  footerBrand: { color: color.text, fontSize: 46, fontWeight: '700', letterSpacing: -1.5, opacity: 0.13 },
  footerBar: { backgroundColor: color.purple, borderRadius: 2, height: 3, marginTop: 6, opacity: 0.85, width: 28 },
  footerText: { fontSize: 13, fontWeight: '500', lineHeight: 19, marginTop: 12, textAlign: 'center' },
  veg: { alignItems: 'center', gap: 6, height: 50, justifyContent: 'center', minWidth: 52 },
  vegLabel: { color: color.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 0.9, lineHeight: 10 },
  vegLabelOn: { color: tint.greenText },
  vegTrack: { backgroundColor: '#CFC8EC', borderRadius: 10, height: 20, justifyContent: 'center', width: 44 },
  vegTrackOn: { backgroundColor: color.success },
  vegKnob: { backgroundColor: color.white, borderRadius: 8, height: 16, width: 16 },

  circles: { gap: 4, paddingBottom: 8, paddingHorizontal: 12, paddingTop: 12 },
  circle: { alignItems: 'center', width: 74 },
  circleLine: { marginTop: 8 },
  circlePhotoBox: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 31,
    borderWidth: 2,
    boxShadow: '0px 4px 10px #503CB414',
    height: 62,
    overflow: 'hidden',
    width: 62,
  },
  circleOn: { borderColor: color.purple, borderWidth: 2.5 },
  circlePhoto: { height: '100%', width: '100%' },
  circleAll: { alignItems: 'center', backgroundColor: color.field, flex: 1, justifyContent: 'center' },
  circleAllOn: { backgroundColor: color.purple },
  circleName: { color: color.textMuted, fontSize: 12, fontWeight: '500', lineHeight: 15, marginTop: 6, textAlign: 'center' },
  circleNameOn: { color: color.purple, fontWeight: '700' },

  body: { marginTop: 2, paddingHorizontal: 16 },
  banner: { borderRadius: 20, height: 128, justifyContent: 'center', marginTop: 6, overflow: 'hidden' },
  bannerArt: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  bannerTitle: { color: color.white, fontSize: 24, fontWeight: '800', marginLeft: 18, width: '46%' },
  bannerText: { color: '#E9E0FF', marginLeft: 18, width: '46%' },

  headingRow: { alignItems: 'center', flexDirection: 'row', marginBottom: 12, marginTop: 14 },
  headingIcon: {
    alignItems: 'center',
    backgroundColor: tint.purple,
    borderRadius: 8,
    height: 28,
    justifyContent: 'center',
    marginRight: 8,
    width: 28,
  },
  heading: { color: color.text, flexShrink: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.3, lineHeight: 24 },
  rail: { flexDirection: 'row', gap: 12, paddingBottom: 6, paddingHorizontal: 16 },
  none: { paddingVertical: 12 },

  chips: { gap: 8, paddingBottom: 10, paddingHorizontal: 16 },
  chip: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
  },
  chipOn: { backgroundColor: color.purple, borderColor: color.purple },
  chipText: { color: color.text, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: color.white },
  budget: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 15,
    borderWidth: 1,
    height: 30,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  budgetText: { color: color.text, fontSize: 12, fontWeight: '600' },
})
