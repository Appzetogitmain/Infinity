/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Animated, RefreshControl, ScrollView, StyleSheet, TextInput, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodCategorySchema, foodOrderSchema, restaurantSchema } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import voice from '../../NativeVoice'
import { Appear, Icon, Label } from '../../ui'
import { DishRow, ShopRow, ShopRowSkeleton } from './Cards'
import type { FeedDish } from './Cards'
import { useAdminChanges } from './changes'
import { Customize } from './Customize'
import { fetchBanners, fetchDishes } from './feed'
import { CHEAP, describeStatus, isCancelled, isLive, isNearAndFast, pickShops } from './model'
import type { Filter, Item, Sort } from './model'
import { Banners, CartBar, f, Failed, icons, LiveBar, Notice, Photo, Press, Skeleton } from './parts'
import { FilterButton, FilterSheet, Recommended, ShopCard, ShopsSkeleton, Title } from './Shops'
import { useFood } from './store'
import type { Banner } from '../../kit/look'
import { useLoad } from '../../kit/useLoad'

const shopsSchema = z.array(restaurantSchema)
const categoriesSchema = z.array(foodCategorySchema)
const allSchema = foodCategorySchema.pick({ image: true })
const ordersSchema = z.array(foodOrderSchema)

const PAGE = 15
/** The height of the banners for a width of 1, as the app's own picture has it. */
const BANNER = 492 / 1080
/** The width of one category. */
const TAB = 92
/** How many small restaurants "Recommended for you" shows at most. */
const RECOMMENDED = 16
const noIds: ReadonlySet<string> = new Set()
const noDishes: Item[] = []
const hints = ['butter chicken', 'biryani', 'pizza', 'paneer tikka', 'momos', 'burger']

/** The first page: address, search, banners, categories, then the restaurants that deliver here, or what a search finds. */
export function Browse({ isInFront }: { isInFront: boolean }) {
  const { top, bottom } = useSafeAreaInsets()
  const { address, cart, open, onClose, tabSpace } = useFood()
  const scrollY = useAnimatedValue(0)
  const { height, width } = useWindowDimensions()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [vegMode, setVegMode] = useState(false)
  const [on, setOn] = useState<Filter[]>([])
  const [sort, setSort] = useState<Sort>('best')
  const [isFiltering, setIsFiltering] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [refreshing, setRefreshing] = useState(false)
  const [choosing, setChoosing] = useState<FeedDish>()
  const [showingTop, setShowingTop] = useState(false)
  const page = useRef<ComponentRef<typeof ScrollView>>(null)
  const scroll = useRef({ down: 0, up: 0, y: 0 })
  const isSearching = search !== ''

  /** How high the banners are. After that much the categories stay under the search box. */
  const [stop, setStop] = useState(0)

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

  // A new list is read from its start, so the page goes back to where the categories stop.
  useEffect(() => {
    if (scroll.current.y > stop) page.current?.scrollTo({ animated: false, y: stop })
  }, [categoryId, on, search, sort, stop, vegMode])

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

  // Remembered under the place and the filters, so coming back to Food shows the page at once.
  const at = `${latitude},${longitude}|${categoryId}|${vegMode}`
  // Again and again, because restaurants open and close while the page is open.
  const shops = useLoad(fetchShops, isInFront ? 30_000 : 0, `food:shops:${at}|${search}`)
  // Some categories are only for the zone the customer is in.
  const fetchCategories = useCallback(async () => {
    const [list, all] = await Promise.all([
      api(`/food/categories${latitude === undefined ? '' : `?latitude=${latitude}&longitude=${longitude}`}`, categoriesSchema),
      // The admin's picture for "All". Without one, "All" shows the icon of the app.
      api('/food/categories/all', allSchema).catch(() => ({ image: '' })),
    ])
    return [{ id: '', image: all.image, name: 'All' }, ...list]
  }, [latitude, longitude])
  // The server tells at once what an admin changes. The 15 seconds are for what it does not hear of, such as a change from another PC.
  const categories = useLoad(fetchCategories, isInFront ? 15_000 : 0, `food:categories:${latitude},${longitude}`)
  // Extras from the admin. The page is whole without them, so they never show an error.
  const adminBanners = useLoad(fetchBanners, 0, 'food:banners')

  // The dish rows are chosen by the server from the open restaurants that deliver here.
  const place = useMemo(() => (latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }), [latitude, longitude])
  const veg = vegMode || undefined
  const loadStore99 = useCallback(() => fetchDishes(place, { categoryId, kind: 'store99', limit: 10, veg }), [categoryId, place, veg])
  const loadFound = useCallback(() => (search ? fetchDishes(place, { limit: 20, search, veg }) : Promise.resolve([])), [place, search, veg])
  const store99Dishes = useLoad(loadStore99, 0, `food:store99:${at}`)
  const foundDishes = useLoad(loadFound)
  const store99 = store99Dishes.data ?? []
  const dishesFound = search && !foundDishes.isLoading ? (foundDishes.data ?? []) : []

  // The two dishes named on the photo of each restaurant.
  const loadPopular = useCallback(() => fetchDishes(place, { categoryId, kind: 'popular', limit: 60, veg }), [categoryId, place, veg])
  const popular = useLoad(loadPopular, 0, `food:popular:${at}`)
  const named = useMemo(() => {
    const byShop = new Map<string, Item[]>()
    for (const { item, shop } of popular.data ?? []) {
      const dishes = byShop.get(shop.id) ?? noDishes
      if (dishes.length < 2) byShop.set(shop.id, [...dishes, item])
    }
    return byShop
  }, [popular.data])

  // What two of the filters need to know. Only asked for while they are on.
  const [needsCheap, needsKnown] = [on.includes('cheap'), on.includes('fresh')]
  // ponytail: looks at the 60 dearest dishes under the price. With many restaurants the server has to do this filter.
  const loadCheap = useCallback(async () => {
    if (!needsCheap) return noIds
    const dishes = await fetchDishes(place, { categoryId, kind: 'budget', limit: 60, maxPaise: CHEAP * 100, veg })
    return new Set(dishes.map(({ shop }) => shop.id))
  }, [categoryId, needsCheap, place, veg])
  const cheap = useLoad(loadCheap)
  const loadKnown = useCallback(async () => {
    if (!needsKnown) return noIds
    const orders = await api('/food/orders?limit=100', ordersSchema)
    return new Set(orders.filter(({ status }) => !isCancelled(status)).map(({ restaurant }) => restaurant.id))
  }, [needsKnown])
  const known = useLoad(loadKnown)

  const all = shops.data ?? []
  // A filter that still waits for its answer does nothing yet, so the page does not go empty for a moment.
  const ready = on.filter((name) => !(name === 'cheap' && cheap.isLoading) && !(name === 'fresh' && known.isLoading))
  const shown = isSearching ? all : pickShops(all, ready, sort, cheap.data ?? noIds, known.data ?? noIds)
  const recommended = shown.filter((shop) => shop.isOpen).slice(0, RECOMMENDED)
  // The server puts open ones first and then the nearest. Without a location nobody knows which one that is.
  const nearestId = all[0] && all[0].distanceKm !== null && isNearAndFast(all[0]) ? all[0].id : ''
  /** How many filters are on, with the order of the list as one of them. */
  const filters = on.length + (sort === 'best' ? 0 : 1)
  const isWaiting = shops.isLoading || cheap.isLoading || known.isLoading
  const loadingShops = shops.isLoading && !shown.length
  const failed = shops.error && !shops.data ? shops : needsCheap && cheap.error ? cheap : needsKnown && known.error ? known : undefined

  const toggle = (name: Filter) => setOn((now) => (now.includes(name) ? now.filter((other) => other !== name) : [...now, name]))
  const clearFilters = () => {
    setOn([])
    setSort('best')
  }
  const clear = () => {
    setQuery('')
    setSearch('')
    setCategoryId('')
    setVegMode(false)
    clearFilters()
  }
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([shops, categories, adminBanners, store99Dishes, popular, cheap, known].map((load) => load.reload()))
    setRefreshing(false)
  }
  const openShop = useCallback((id: string) => open({ name: 'restaurant', id }), [open])

  // What an admin changes shows at once.
  useAdminChanges(isInFront, shops.reload)
  useAdminChanges(isInFront, categories.reload)
  useAdminChanges(isInFront, adminBanners.reload)
  useAdminChanges(isInFront, store99Dishes.reload)
  useAdminChanges(isInFront, popular.reload)

  // The banners the admin made. A tap follows the link; a banner without one is only a picture.
  const served: Banner[] = (adminBanners.data ?? []).map((banner) => {
    const { linkType, linkValue } = banner
    const onPress =
      linkType === 'restaurant'
        ? () => openShop(linkValue)
        : linkType === 'category'
          ? () => setCategoryId(linkValue)
          : linkType === 'search'
            ? () => setQuery(linkValue)
            : undefined
    return {
      id: banner.id,
      image: banner.image,
      position: banner.textPosition,
      title: banner.title,
      ...(banner.accentColor && { accent: banner.accentColor }),
      ...(banner.badge && { badge: banner.badge }),
      ...(banner.ctaText && { cta: banner.ctaText }),
      ...(banner.subtitle && { subtitle: banner.subtitle }),
      ...(onPress && { onPress }),
    }
  })

  // The app's own picture always comes first.
  const banners: Banner[] = [
    { id: 'fresh', image: require('./images/fresh-tasty.webp'), label: 'Good food, good mood. Fresh, tasty and healthy.' },
    ...served,
    // Only while the 99 Store has something in it.
    ...(store99.length > 0
      ? [
          {
            accent: '#0E9F6E',
            badge: '99 STORE',
            cta: 'Explore',
            id: 'store99',
            image: require('./images/banner-store99.jpg'),
            onPress: () => open({ name: 'dishes', id: 'store99' }),
            position: 'center-left',
            subtitle: 'Special-price dishes from restaurants near you.',
            title: 'Great food at ₹99',
          } satisfies Banner,
        ]
      : []),
  ]

  const heading = (title: string, icon: number) => (
    <View style={styles.headingRow}>
      <View style={styles.headingIcon}>
        <Icon size={16} source={icon} tint={f.red} />
      </View>
      <Label accessibilityRole="header" style={styles.heading}>
        {title}
      </Label>
    </View>
  )
  const noMatch = <Notice action={{ label: 'Clear filters', onPress: clear }} icon={icons.search} title="No restaurants match" />
  const shopList = shown.length === 0 ? noMatch : shown.slice(0, limit).map((shop, i) => <ShopRow index={i} key={shop.id} onOpen={openShop} shop={shop} />)
  const isFiltered = Boolean(categoryId || vegMode || on.length)

  return (
    <View style={[styles.page, { paddingTop: top }]}>
      {/* Stays where it is. The page moves below it. */}
      <View style={styles.header}>
        <View style={styles.topRow}>
          <Press accessibilityLabel="Back to home" onPress={onClose} style={styles.back}>
            <View style={styles.left}>
              <Icon size={18} source={icons.chevron} tint={f.text} />
            </View>
          </Press>
          <Press
            accessibilityLabel={`Delivery location: ${address?.line ?? 'no address yet'}. Change`}
            onPress={() => open({ name: 'addresses' })}
            style={styles.place}
          >
            <View style={styles.placeIcon}>
              <Icon size={18} source={icons.pin} tint={f.red} />
            </View>
            <View style={styles.fill}>
              <View style={styles.placeTop}>
                <Label adjustsFontSizeToFit={false} style={styles.placeName}>
                  {address ? address.label || 'Deliver to' : 'Add address'}
                </Label>
                <Icon size={15} source={icons.chevron} tint={f.text} />
              </View>
              <Label adjustsFontSizeToFit={false} style={styles.placeLine}>
                {address ? `${address.line}, ${address.city}` : 'See who delivers to you'}
              </Label>
            </View>
          </Press>
        </View>
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <Icon size={21} source={icons.search} tint={f.red} />
            <TextInput
              accessibilityLabel="Search"
              autoCorrect={false}
              cursorColor={f.red}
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
                <Icon size={18} source={icons.close} tint={f.sub} />
              </Press>
            )}
            {voice && (
              <>
                <View style={styles.divider} />
                <Press accessibilityLabel="Search by voice" hitSlop={10} onPress={() => void listen()}>
                  <Icon size={20} source={require('../../images/mic.png')} tint={f.red} />
                </Press>
              </>
            )}
          </View>
          <VegMode on={vegMode} onChange={setVegMode} />
        </View>
      </View>
      <Animated.ScrollView
        // Never too short for the categories to stay at the top, so a short list does not make the page jump.
        contentContainerStyle={{ minHeight: height + stop, paddingBottom: bottom + tabSpace + (cart ? 110 : 32) }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onMomentumScrollEnd={() => setLimit((now) => (now < shown.length ? now + PAGE : now))}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        ref={page}
        onScrollEndDrag={() => setLimit((now) => (now < shown.length ? now + PAGE : now))}
        refreshControl={
          <RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />
        }
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
      >
        <View onLayout={(event) => setStop(event.nativeEvent.layout.height)} style={styles.top}>
          {/* As high as the strip from the start: the strip has to measure its width before it shows. */}
          {!isSearching && (
            <View style={{ minHeight: Math.round((width - 32) * BANNER) }}>
              <Banners banners={banners} dots={false} ratio={BANNER} round={14} />
            </View>
          )}
        </View>

        <View>
          {/* Lies behind the categories. Only its shadow shows, once the page moves below them. */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.shade,
              { opacity: scrollY.interpolate({ extrapolate: 'clamp', inputRange: [stop, stop + 16], outputRange: [0, 1] }) },
            ]}
          />
          <View style={styles.sticky}>
            <Categories
              chosenId={categoryId}
              list={categories.data ?? (categories.isLoading ? undefined : [{ id: '', image: '', name: 'All' }])}
              onChoose={setCategoryId}
            />
          </View>
        </View>

        {isSearching ? (
          <View style={styles.body}>
            {shops.error && !shown.length ? (
              <Failed error={shops.error} onRetry={() => void shops.reload()} />
            ) : (
              <>
                {heading(loadingShops ? 'Searching...' : `Results (${shown.length})`, icons.search)}
                {!loadingShops && dishesFound.map((dish) => <DishRow dish={dish} key={dish.item.id} onOpen={setChoosing} />)}
                {loadingShops ? [0, 1, 2].map((i) => <ShopRowSkeleton key={i} />) : shown.length || !dishesFound.length ? shopList : null}
              </>
            )}
          </View>
        ) : loadingShops ? (
          <ShopsSkeleton />
        ) : (
          <View style={isWaiting && styles.waiting}>
            {/* One alone would only say the same as the card below. With a filter the page begins with what was asked for. */}
            {filters === 0 && recommended.length > 1 && <Recommended nearestId={nearestId} onOpen={openShop} shops={recommended} />}
            {(shown.length > 0 || isFiltered) && (
              <Title
                name={shown.length > 0 ? `${shown.length} ${shown.length === 1 ? 'restaurant' : 'restaurants'} delivering to you` : 'Restaurants'}
              >
                <FilterButton count={filters} onPress={() => setIsFiltering(true)} />
              </Title>
            )}
            {failed?.error ? (
              <Failed error={failed.error} onRetry={() => void failed.reload()} />
            ) : shown.length > 0 ? (
              shown
                .slice(0, limit)
                .map((shop, i) => <ShopCard dishes={named.get(shop.id) ?? noDishes} index={i} key={shop.id} onOpen={openShop} shop={shop} />)
            ) : isFiltered ? (
              noMatch
            ) : (
              <Notice
                action={address && { label: 'Change address', onPress: () => open({ name: 'addresses' }) }}
                body={address ? 'No restaurant delivers to this address yet.' : 'Please check again soon.'}
                icon={icons.store}
                title="No restaurants yet"
              />
            )}
          </View>
        )}
      </Animated.ScrollView>

      {showingTop && (
        <View pointerEvents="box-none" style={[styles.topHost, { bottom: bottom + tabSpace + (cart ? 90 : 16) }]}>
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
                <Icon size={13} source={icons.chevron} tint={f.white} />
              </View>
              <Label style={styles.topText}>Back to top</Label>
            </Press>
          </Appear>
        </View>
      )}

      {isInFront && <LiveOrder />}
      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
      {isFiltering && (
        <FilterSheet
          found={shown.length}
          on={on}
          onClear={clearFilters}
          onClose={() => setIsFiltering(false)}
          onSort={setSort}
          onToggle={toggle}
          sort={sort}
        />
      )}
    </View>
  )
}

/**
 * The categories. The name of the chosen one is red, and the row moves until that one is in the middle.
 * Without a `list` it shows that they are loading.
 */
function Categories({
  list,
  chosenId,
  onChoose,
}: {
  list: { id: string; image: string; name: string }[] | undefined
  chosenId: string
  onChoose: (id: string) => void
}) {
  const { width } = useWindowDimensions()
  const row = useRef<ComponentRef<typeof ScrollView>>(null)
  const chosen = Math.max(0, list?.findIndex(({ id }) => id === chosenId) ?? 0)
  useEffect(() => {
    row.current?.scrollTo({ animated: true, x: Math.max(0, (chosen + 0.5) * TAB + 9 - width / 2) })
  }, [chosen, width])
  return (
    <ScrollView
      contentContainerStyle={styles.tabs}
      horizontal
      keyboardShouldPersistTaps="handled"
      ref={row}
      showsHorizontalScrollIndicator={false}
    >
      {list
        ? list.map(({ id, image, name }, i) => (
            <Press
              accessibilityLabel={name}
              accessibilityState={{ selected: i === chosen }}
              key={id}
              onPress={() => onChoose(id)}
              style={styles.tab}
            >
              {image === '' ? (
                <View style={styles.tabIcon}>
                  <Icon size={28} source={icons.utensils} tint={f.sub} />
                </View>
              ) : (
                <Photo style={styles.tabPhoto} uri={image} />
              )}
              <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.tabName, i === chosen && styles.tabNameOn]}>
                {name}
              </Label>
            </Press>
          ))
        : [0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.tab}>
              <Skeleton height={52} radius={26} width={72} />
              <Skeleton height={9} radius={5} style={styles.tabWait} width={40} />
            </View>
          ))}
    </ScrollView>
  )
}

/** `Search "pizza"` while the search box is empty. "Search" stands still. The dish leaves upwards and the next one comes from below. */
function SearchHint() {
  const [turn, setTurn] = useState(0)
  const at = useAnimatedValue(0) // 1 below, 0 in its place, -1 above
  useEffect(() => {
    const move = (toValue: number) => Animated.timing(at, { duration: 240, toValue, useNativeDriver: true })
    const timer = setInterval(
      () =>
        move(-1).start(({ finished }) => {
          if (!finished) return
          setTurn((now) => (now + 1) % hints.length)
          at.setValue(1)
          move(0).start()
        }),
      2600
    )
    return () => {
      clearInterval(timer)
      at.stopAnimation()
    }
  }, [at])
  return (
    <View aria-hidden pointerEvents="none" style={styles.hint}>
      <Label adjustsFontSizeToFit={false} style={styles.hintText}>
        Search
      </Label>
      <Animated.View
        style={{
          opacity: at.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
          transform: [{ translateY: at.interpolate({ inputRange: [-1, 1], outputRange: [-18, 18] }) }],
        }}
      >
        <Label adjustsFontSizeToFit={false} style={styles.hintText}>
          {`"${hints[turn]}"`}
        </Label>
      </Animated.View>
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
      hitSlop={6}
      onPress={() => onChange(!on)}
      style={styles.veg}
    >
      <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.vegLabel, on && styles.vegLabelOn]}>
        {'VEG\nMODE'}
      </Label>
      <View style={styles.vegSwitch}>
        <View style={[styles.vegTrack, on && styles.vegTrackOn]} />
        <Animated.View
          style={[styles.vegKnob, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 17] }) }] }]}
        />
      </View>
    </Press>
  )
}

const fetchLive = async () => (await api('/food/orders?limit=5', ordersSchema)).find((order) => isLive(order.status))

/** The order that is on its way, one tap from its page. */
function LiveOrder() {
  const { cart, open, tabSpace } = useFood()
  const { data: order } = useLoad(fetchLive, 20_000)
  if (!order) return null
  return (
    <LiveBar
      body={describeStatus(order.status)}
      lift={tabSpace}
      onPress={() => open({ name: 'order', id: order.id })}
      raised={cart !== null}
      title={order.restaurant.name}
    />
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: f.page, flex: 1 },
  fill: { flex: 1 },

  header: { gap: 10, paddingBottom: 8, paddingHorizontal: 16, paddingTop: 6 },
  top: { paddingHorizontal: 16 },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  back: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 14,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  left: { transform: [{ rotate: '90deg' }] },
  place: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 48 },
  placeIcon: { alignItems: 'center', backgroundColor: f.tint, borderRadius: 12, height: 36, justifyContent: 'center', width: 36 },
  placeTop: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  placeName: { color: f.text, flexShrink: 1, fontSize: 16, fontWeight: '800', lineHeight: 22 },
  placeLine: { color: f.sub, fontSize: 12, fontWeight: '500', lineHeight: 16 },

  shade: { backgroundColor: f.page, boxShadow: '0px 3px 10px #0000001F', inset: 0, position: 'absolute' },
  sticky: { backgroundColor: f.page },
  searchRow: { flexDirection: 'row', gap: 10 },
  search: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 14,
    borderWidth: 1,
    boxShadow: '0px 2px 8px #1118270F',
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 47,
    paddingHorizontal: 11,
  },
  searchInput: { color: f.text, flex: 1, fontSize: 16, height: 47, padding: 0 },
  hint: { alignItems: 'center', bottom: 0, flexDirection: 'row', gap: 4, left: 38, overflow: 'hidden', position: 'absolute', right: 43, top: 0 },
  hintText: { color: '#6B7280', fontSize: 16 },
  divider: { backgroundColor: f.line, height: 21, width: 1 },

  up: { transform: [{ rotate: '180deg' }] },
  topHost: { alignItems: 'center', left: 0, position: 'absolute', right: 0 },
  topPill: {
    alignItems: 'center',
    backgroundColor: '#111827B8',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 6,
    height: 32,
    paddingHorizontal: 14,
  },
  topText: { color: f.white, fontSize: 12, fontWeight: '700' },
  veg: { alignItems: 'center', width: 38 },
  vegLabel: { color: f.text, fontSize: 9, fontWeight: '800', lineHeight: 11, textAlign: 'center' },
  vegLabelOn: { color: f.successText },
  vegSwitch: { height: 21, justifyContent: 'center', width: 38 },
  vegTrack: { backgroundColor: '#AEB8C4', borderRadius: 8, height: 15, marginLeft: 2 },
  vegTrackOn: { backgroundColor: f.rate },
  vegKnob: { backgroundColor: f.white, borderRadius: 11, boxShadow: '0px 1px 3px #00000040', height: 21, position: 'absolute', width: 21 },

  tabs: { paddingBottom: 6, paddingHorizontal: 9, paddingTop: 9 },
  tab: { alignItems: 'center', width: TAB },
  // The whole photo, with nothing behind it. The photos have empty room around the food, so they may reach over their place.
  tabPhoto: { height: 68, marginBottom: -7, marginTop: -9, resizeMode: 'contain', width: TAB },
  tabIcon: { alignItems: 'center', height: 52, justifyContent: 'center' },
  tabName: { color: f.sub, fontSize: 12, fontWeight: '500', lineHeight: 15, marginTop: 6, textAlign: 'center', width: 84 },
  tabNameOn: { color: f.red, fontWeight: '700' },
  tabWait: { marginBottom: 3, marginTop: 9 },

  body: { marginTop: 2, paddingHorizontal: 16 },
  waiting: { opacity: 0.5 },

  headingRow: { alignItems: 'center', flexDirection: 'row', marginBottom: 12, marginTop: 14 },
  headingIcon: {
    alignItems: 'center',
    backgroundColor: f.tint,
    borderRadius: 8,
    height: 28,
    justifyContent: 'center',
    marginRight: 8,
    width: 28,
  },
  heading: { color: f.text, flexShrink: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.3, lineHeight: 24 },
})
