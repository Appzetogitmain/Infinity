/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Animated, RefreshControl, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { groceryOrderSchema } from '@shared/contracts/grocery'
import type { ProductDto, StoreDto } from '@shared/contracts/grocery'
import { z } from 'zod'
import { api } from '../../api'
import type { Banner } from '../../kit/look'
import { useLoad } from '../../kit/useLoad'
import voice from '../../NativeVoice'
import { Appear, Icon, Label } from '../../ui'
import { Brands, FilterRail, ProductCard, ProductCardSkeleton, ProductGrid, ProductSheet, SellerCard, SellerCardSkeleton, brandsOf, offersOf } from './Cards'
import { applyFilters, canBuy, describeStatus, filterCount, isLive, matches, noFilters } from './model'
import { Arrow, Banners, Bone, CartBar, Failed, LiveBar, Notice, Photo, Press, SearchBox, SectionHead, Words, box, g, icons } from './parts'
import { fetchShelf, fetchStores, forgetShelves } from './shelves'
import { useGrocery } from './store'

const PAGE = 15
const hints = ['atta', 'milk', 'vegetables', 'eggs', 'rice', 'fruits']
const ordersSchema = z.array(groceryOrderSchema)

const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

type Opened = { product: ProductDto; store: StoreDto }

/**
 * The first page. It shows the shelf of the nearest open store: offers, a row for each category, brands and filters.
 * The other stores are in "Top Sellers", and a search looks in them too.
 */
export function Browse({ isInFront }: { isInFront: boolean }) {
  const { top, bottom } = useSafeAreaInsets()
  const { address, cart, open, onClose, tabSpace, user } = useGrocery()
  const scrollY = useAnimatedValue(0)
  const page = useRef<ComponentRef<typeof ScrollView>>(null)
  const scroll = useRef({ down: 0, up: 0, y: 0 })
  const [heroHeight, setHeroHeight] = useState(190)
  const [wide, setWide] = useState(0)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [brand, setBrand] = useState('')
  const [filters, setFilters] = useState(noFilters)
  const [limit, setLimit] = useState(PAGE)
  const [refreshing, setRefreshing] = useState(false)
  const [showingTop, setShowingTop] = useState(false)
  const [opened, setOpened] = useState<Opened>()

  // The other stores are asked when the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])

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

  const { latitude, longitude } = address?.location ?? {}
  const place = useMemo(() => (latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }), [latitude, longitude])
  const loadStores = useCallback(() => fetchStores(place), [place])
  const stores = useLoad(loadStores, 0, `grocery:stores:${latitude},${longitude}`)
  // Open stores first. The first of them is the store whose shelf this page shows.
  const sellers = useMemo(() => [...(stores.data ?? [])].sort((a, b) => Number(b.isOpen) - Number(a.isOpen)), [stores.data])
  const mainId = sellers[0]?.id ?? ''
  const loadShelf = useCallback(() => (mainId ? fetchShelf(mainId) : Promise.resolve(undefined)), [mainId])
  const shelf = useLoad(loadShelf, 0, mainId && `grocery:shelf:${mainId}`)

  const store = shelf.data?.store
  const { mains, mainOf, products } = useMemo(() => {
    const categories = shelf.data?.categories ?? []
    const mainOf = new Map(categories.map((category) => [category.id, category.parentId ?? category.id]))
    return { mainOf, mains: categories.filter((category) => !category.parentId), products: shelf.data?.products ?? [] }
  }, [shelf.data])

  const wanted = query.trim().toLowerCase()
  const isNarrowed = wanted !== '' || categoryId !== '' || brand !== '' || filterCount(filters) > 0
  const shown = useMemo(
    () =>
      applyFilters(
        products.filter(
          (product) =>
            product.isAvailable &&
            (!categoryId || mainOf.get(product.categoryId) === categoryId) &&
            (!brand || product.brand === brand) &&
            matches(product, wanted)
        ),
        filters
      ),
    [brand, categoryId, filters, mainOf, products, wanted]
  )

  // A search also looks in up to three other stores that sell something like it.
  const loadOthers = useCallback(async () => {
    if (!search) return []
    const found = (await fetchStores(place, search)).filter(({ id }) => id !== mainId).slice(0, 3)
    const shelves = await Promise.all(found.map(({ id }) => fetchShelf(id).catch(() => undefined)))
    const term = search.toLowerCase()
    return shelves.flatMap((other) =>
      other ? other.products.filter((product) => product.isAvailable && matches(product, term)).map((product) => ({ product, store: other.store })) : []
    )
  }, [mainId, place, search])
  const others = useLoad(loadOthers)
  const otherStores = useMemo(() => new Map((search ? (others.data ?? []) : []).map(({ product, store }) => [product.id, store])), [others.data, search])
  const otherProducts = useMemo(
    () => applyFilters((search ? (others.data ?? []) : []).map(({ product }) => product).filter((product) => !brand || product.brand === brand), filters),
    [brand, filters, others.data, search]
  )

  const sections = useMemo(() => {
    const buyable = products.filter(canBuy)
    const offers = offersOf(buyable).slice(0, 10)
    return [
      ...(offers.length >= 3 ? [{ id: 'offers', items: offers, title: 'Top Offers' }] : []),
      ...mains.flatMap(({ id, name }) => {
        const items = buyable.filter((product) => mainOf.get(product.categoryId) === id).slice(0, 10)
        return items.length ? [{ id, items, title: name }] : []
      }),
    ]
  }, [mainOf, mains, products])
  const brands = useMemo(() => brandsOf(products), [products])

  const clear = () => {
    setQuery('')
    setCategoryId('')
    setBrand('')
    setFilters(noFilters)
  }
  const refresh = async () => {
    setRefreshing(true)
    forgetShelves()
    await stores.reload()
    await shelf.reload()
    setRefreshing(false)
  }
  const listen = async () => {
    const heard = await voice?.listen('Say a product, like milk or rice').catch(() => undefined)
    if (heard?.[0]) setQuery(heard[0])
  }
  const openStore = useCallback((id: string) => open({ name: 'store', id }), [open])
  const openProduct = useCallback((product: ProductDto, from: StoreDto) => setOpened({ product, store: from }), [])
  const more = () => setLimit((now) => (now < Math.max(shown.length, otherProducts.length) ? now + PAGE : now))

  const isLoading = (stores.isLoading && !stores.data) || (mainId !== '' && shelf.isLoading && !shelf.data)
  // The page colour covers the status bar once the green top has scrolled away.
  const covered = scrollY.interpolate({
    extrapolate: 'clamp',
    inputRange: [Math.max(heroHeight - top - 24, 0), Math.max(heroHeight - top, 1)],
    outputRange: [0, 1],
  })
  const railWidth = 104
  // A tap opens the shelf of the store this page shows, on what the banner is about.
  const toShelf = store ? () => open({ name: 'store', id: store.id }) : undefined
  const banners: Banner[] = [
    {
      accent: '#15803D',
      badge: 'FRESH PICKS',
      cta: 'Shop now',
      id: 'fresh',
      image: require('./images/banner-fresh.jpg'),
      onPress: toShelf,
      position: 'center-left',
      subtitle: 'Fruits and vegetables, delivered to your door.',
      title: 'Fresh from the market',
    },
    {
      accent: '#E11D48',
      badge: 'SNACK TIME',
      cta: 'Explore',
      id: 'snacks',
      image: require('./images/banner-snacks.jpg'),
      onPress: toShelf,
      position: 'bottom-left',
      subtitle: 'Chocolates, biscuits and sweets in one place.',
      title: 'Treats for every craving',
    },
    {
      accent: '#F59E0B',
      badge: 'HOME ESSENTIALS',
      cta: 'Shop now',
      id: 'kitchen',
      image: require('./images/banner-kitchen.jpg'),
      onPress: toShelf,
      position: 'top-right',
      subtitle: 'Staples, dairy and drinks, all in one order.',
      title: 'Stock up the kitchen',
    },
  ]
  const afterSecond = Math.min(1, sections.length - 1)

  return (
    <View style={box.page}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: bottom + tabSpace + (cart ? 110 : 32) }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onMomentumScrollEnd={more}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        onScrollEndDrag={more}
        ref={page}
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={g.green} />}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
      >
        {/* The search row below has an empty top as high as the status bar. It lies under the end of this green part. */}
        <View onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)} style={[styles.hero, { marginBottom: -top, paddingTop: top + 6 }]}>
          <View style={styles.glowA} />
          <View style={styles.glowB} />
          <View style={styles.topRow}>
            <Press accessibilityLabel="Back to home" onPress={onClose} style={styles.glass}>
              <Arrow tint={g.white} to="left" />
            </Press>
            <Press
              accessibilityLabel={`Delivery location: ${address?.line ?? 'no address yet'}. Change`}
              onPress={() => open({ name: 'addresses' })}
              style={styles.place}
            >
              <View style={styles.placeIcon}>
                <Icon size={18} source={icons.pin} tint={g.white} />
              </View>
              <View style={box.fill}>
                <View style={styles.placeTop}>
                  <Label adjustsFontSizeToFit={false} style={styles.placeName}>
                    {address ? address.label || 'Deliver to' : 'Add address'}
                  </Label>
                  <Arrow size={15} tint={g.white} to="down" />
                </View>
                <Label adjustsFontSizeToFit={false} style={styles.placeLine}>
                  {address ? `${address.line}, ${address.city}` : 'See which stores deliver to you'}
                </Label>
              </View>
            </Press>
            <Press accessibilityLabel="All categories" onPress={() => open({ name: 'categories' })} style={styles.glass}>
              <Icon size={18} source={icons.grid} tint={g.white} />
            </Press>
            <Press accessibilityLabel="Your orders" onPress={() => open({ name: 'orders' })} style={styles.glass}>
              <Icon size={18} source={icons.receipt} tint={g.white} />
            </Press>
          </View>
          <View style={styles.greet}>
            <Label accessibilityRole="header" style={styles.greeting}>
              {user.name ? `${greeting()}, ${user.name.split(' ')[0]}` : greeting()}
            </Label>
            <Label style={styles.headline}>
              Daily needs, <Label style={styles.headlineAccent}>delivered fast.</Label>
            </Label>
          </View>
        </View>

        <View pointerEvents="box-none">
          <View pointerEvents="none" style={{ height: top }} />
          <View style={styles.sticky}>
            <View style={styles.searchRow}>
              <SearchBox
                editable={isInFront}
                hint={<SearchHint />}
                label="Search"
                onChange={setQuery}
                onVoice={voice ? () => void listen() : undefined}
                value={query}
              />
            </View>
            <ScrollView contentContainerStyle={styles.circles} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
              {isLoading
                ? [0, 1, 2, 3, 4].map((i) => (
                    <View key={i} style={styles.circle}>
                      <Bone height={62} radius={31} width={62} />
                      <Bone height={10} radius={5} style={styles.circleLine} width={44} />
                    </View>
                  ))
                : [{ id: '', image: '', name: 'All' }, ...mains].map((category) => {
                    const isOn = category.id === categoryId
                    const photo = category.image || products.find((product) => mainOf.get(product.categoryId) === category.id && product.image)?.image || ''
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
                              <Icon size={22} source={icons.grid} tint={isOn ? g.white : g.sub} />
                            </View>
                          ) : (
                            <Photo icon={icons.basket} style={styles.circlePhoto} uri={photo} />
                          )}
                        </View>
                        <Words style={[styles.circleName, isOn && styles.circleNameOn]}>{category.name}</Words>
                      </Press>
                    )
                  })}
            </ScrollView>
          </View>
        </View>

        <View onLayout={(event) => setWide(event.nativeEvent.layout.width - 32)} style={styles.body}>
          {wanted === '' && <Banners banners={banners} />}

          {isLoading ? (
            <View accessibilityLabel="Loading" accessible>
              <View style={styles.block}>
                <Bone height={18} radius={9} width={110} />
                <View style={[box.rail, box.bleed, styles.loadingRail]}>
                  {[0, 1].map((i) => (
                    <SellerCardSkeleton key={i} width={216} />
                  ))}
                </View>
              </View>
              {[0, 1].map((row) => (
                <View key={row} style={styles.block}>
                  <Bone height={18} radius={9} width={150} />
                  <View style={[box.rail, box.bleed, styles.loadingRail]}>
                    {[0, 1, 2, 3].map((i) => (
                      <ProductCardSkeleton key={i} width={railWidth} />
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : stores.error && !stores.data ? (
            <Failed error={stores.error} onRetry={() => void stores.reload()} />
          ) : !store ? (
            shelf.error ? (
              <Failed error={shelf.error} onRetry={() => void shelf.reload()} />
            ) : (
              <Notice
                action={address ? { label: 'Change address', onPress: () => open({ name: 'addresses' }) } : { label: 'Refresh', onPress: () => void stores.reload() }}
                body={address ? 'No store delivers to this address yet.' : 'The grocery store is not available in your area yet.'}
                title="No store near you yet"
              />
            )
          ) : !isNarrowed ? (
            <>
              <View style={styles.block}>
                <SectionHead icon={icons.store} onAll={() => open({ name: 'sellers' })} title="Top Sellers" />
                <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
                  {sellers.map((seller) => (
                    <SellerCard key={seller.id} onOpen={openStore} store={seller} width={216} />
                  ))}
                </ScrollView>
              </View>
              {sections.map((section, i) => (
                <View key={section.id}>
                  <View style={styles.block}>
                    <SectionHead
                      icon={section.id === 'offers' ? icons.percent : undefined}
                      onAll={() =>
                        open(section.id === 'offers' ? { name: 'store', id: store.id, offers: true } : { name: 'store', id: store.id, categoryId: section.id })
                      }
                      title={section.title}
                    />
                    <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
                      {section.items.map((product, at) => (
                        <ProductCard index={at} key={product.id} onOpen={openProduct} product={product} store={store} width={railWidth} />
                      ))}
                    </ScrollView>
                  </View>
                  {i === afterSecond && (
                    <View style={styles.block}>
                      <Brands brands={brands} onSelect={setBrand} selected={brand} />
                      <FilterRail onChange={setFilters} value={filters} />
                    </View>
                  )}
                </View>
              ))}
              {sections.length === 0 && (
                <Notice action={{ label: 'Refresh', onPress: () => void refresh() }} body="Products will show up here soon." title="No products yet" />
              )}
            </>
          ) : (
            <View style={styles.block}>
              <Brands brands={brands} onSelect={setBrand} selected={brand} />
              <FilterRail onChange={setFilters} value={filters} />
              <SectionHead
                onAll={shown.length && categoryId ? () => open({ name: 'store', id: store.id, categoryId }) : undefined}
                title={brand || mains.find(({ id }) => id === categoryId)?.name || 'Results'}
              />
              {shown.length > 0 ? (
                <ProductGrid columns={3} onOpen={openProduct} products={shown.slice(0, limit)} storeOf={() => store} wide={wide} />
              ) : otherProducts.length > 0 ? null : search && others.isLoading ? (
                <View style={box.rail}>
                  {[0, 1, 2].map((i) => (
                    <ProductCardSkeleton key={i} width={railWidth} />
                  ))}
                </View>
              ) : (
                <Notice action={{ label: 'Clear filters', onPress: clear }} body="Try another name, brand or category." title="No products match" />
              )}
              {otherProducts.length > 0 && (
                <View style={shown.length > 0 && styles.block}>
                  {shown.length > 0 && <SectionHead title="From other stores" />}
                  <ProductGrid
                    columns={3}
                    onOpen={openProduct}
                    products={otherProducts.slice(0, limit)}
                    showStore
                    storeOf={(product) => otherStores.get(product.id)}
                    wide={wide}
                  />
                </View>
              )}
            </View>
          )}

          <View accessibilityLabel="Infinity. Daily needs, delivered fast." accessible style={styles.footer}>
            <Label style={styles.footerBrand}>Infinity</Label>
            <View style={styles.footerBar} />
            <Words style={styles.footerText}>Groceries and daily needs from stores near you.</Words>
          </View>
        </View>
      </Animated.ScrollView>

      <Animated.View pointerEvents="none" style={[styles.statusCover, { height: top, opacity: covered }]} />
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
              <Arrow size={13} tint={g.white} to="up" />
              <Label style={styles.topText}>Back to top</Label>
            </Press>
          </Appear>
        </View>
      )}
      {isInFront && <LiveOrder />}
      <CartBar />
      {opened && <ProductSheet onClose={() => setOpened(undefined)} product={opened.product} store={opened.store} />}
    </View>
  )
}

/** "Search for 'milk'" with the word changing every few seconds, while the search box is empty. */
function SearchHint() {
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTurn((now) => (now + 1) % hints.length), 2600)
    return () => clearInterval(timer)
  }, [])
  return (
    <Appear key={turn}>
      <Label style={styles.hintText}>Search for '{hints[turn]}'</Label>
    </Appear>
  )
}

const fetchLive = async () => (await api('/grocery/orders?limit=5', ordersSchema)).find((order) => isLive(order.status))

/** The order that is on its way, one tap from its page. */
function LiveOrder() {
  const { cart, open, tabSpace } = useGrocery()
  const { data: order } = useLoad(fetchLive, 20_000)
  if (!order) return null
  return (
    <LiveBar
      body={describeStatus(order.status)}
      lift={tabSpace}
      onPress={() => open({ name: 'order', id: order.id })}
      raised={cart !== null}
      title={order.store.name}
    />
  )
}

const glass = { alignItems: 'center', backgroundColor: '#FFFFFF29', borderColor: '#FFFFFF38', borderWidth: 1, justifyContent: 'center' } as const

const styles = StyleSheet.create({
  block: { marginTop: 14 },
  loadingRail: { marginTop: 12, overflow: 'hidden' },

  hero: { backgroundColor: g.hero, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden', paddingBottom: 22 },
  glowA: { backgroundColor: '#FFFFFF12', borderRadius: 120, height: 240, position: 'absolute', right: -80, top: -70, width: 240 },
  glowB: { backgroundColor: '#FFFFFF0D', borderRadius: 90, bottom: -60, height: 180, left: -60, position: 'absolute', width: 180 },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  glass: { ...glass, borderRadius: 14, height: 44, width: 44 },
  place: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10, minHeight: 48 },
  placeIcon: { ...glass, borderRadius: 12, height: 36, width: 36 },
  placeTop: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  placeName: { color: g.white, flexShrink: 1, fontSize: 16, fontWeight: '800', lineHeight: 22 },
  placeLine: { color: '#FFFFFFD1', fontSize: 12, fontWeight: '500', lineHeight: 16 },
  greet: { marginTop: 16, paddingHorizontal: 16 },
  greeting: { color: '#FFFFFFE0', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  headline: { color: g.white, fontSize: 24, fontWeight: '800', letterSpacing: -0.4, lineHeight: 30, marginTop: 2 },
  headlineAccent: { color: g.gold },
  statusCover: { backgroundColor: g.page, left: 0, position: 'absolute', right: 0, top: 0 },

  sticky: { backgroundColor: g.page, paddingBottom: 4 },
  searchRow: { marginTop: 12, paddingHorizontal: 16 },
  hintText: { color: g.muted, fontSize: 14, fontWeight: '500' },
  circles: { gap: 4, paddingBottom: 8, paddingHorizontal: 12, paddingTop: 12 },
  circle: { alignItems: 'center', width: 74 },
  circleLine: { marginTop: 8 },
  circlePhotoBox: {
    backgroundColor: g.white,
    borderColor: g.lineLight,
    borderRadius: 31,
    borderWidth: 2,
    boxShadow: '0px 4px 10px #0000000F',
    height: 62,
    overflow: 'hidden',
    width: 62,
  },
  circleOn: { borderColor: g.green, borderWidth: 2.5 },
  circlePhoto: { height: '100%', width: '100%' },
  circleAll: { alignItems: 'center', backgroundColor: g.chip, flex: 1, justifyContent: 'center' },
  circleAllOn: { backgroundColor: g.green },
  circleName: { color: g.sub, fontSize: 12, fontWeight: '500', lineHeight: 15, marginTop: 6, textAlign: 'center' },
  circleNameOn: { color: g.green, fontWeight: '700' },

  body: { marginTop: 2, paddingHorizontal: 16 },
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
  topText: { color: g.white, fontSize: 12, fontWeight: '700' },
  footer: { alignItems: 'center', paddingBottom: 20, paddingHorizontal: 24, paddingTop: 44 },
  footerBrand: { color: g.text, fontSize: 46, fontWeight: '700', letterSpacing: -1.5, opacity: 0.13 },
  footerBar: { backgroundColor: g.green, borderRadius: 2, height: 3, marginTop: 6, opacity: 0.85, width: 28 },
  footerText: { fontSize: 13, fontWeight: '500', lineHeight: 19, marginTop: 12, textAlign: 'center' },
})
