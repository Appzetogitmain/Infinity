/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useState } from 'react'
import { Image, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { bookableIds, homeSchema, shopCardSchema } from '@shared/contracts/laundry'
import type { OrderCard, Unit } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { FilterSheet, noFilter } from './Filter'
import { box, CartBar, Failed, hero, Icon, icons, Label, letters, Notice, Photo, Press, SearchBox, SkeletonList, text, TextLink, v, washer, Words } from './look'
import { columnsFor, dayOf, heroHeight, heroPlace, liveText, planBars, servicesHere } from './model'
import { cartPaise, Head, OrderRow, ServiceTiles, ShopRow } from './parts'
import { useLaundry } from './store'

const sign = require('../../images/infinity-sign.webp') as number
const fetchHome = () => api('/laundry/home', homeSchema)
const shopsSchema = z.array(shopCardSchema)
const pricedBy: readonly (readonly [Unit, string])[] = [['kg', 'Per kg'], ['piece', 'Per cloth'], ['bag', 'Per bag']]

export function Home({ isInFront }: { isInFront: boolean }) {
  const { book, cart, onClose, open } = useLaundry()
  const [width, setWidth] = useState(0)
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [unit, setUnit] = useState<Unit>('kg')
  const [filter, setFilter] = useState(noFilter)
  const [isFiltering, setFiltering] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 350)
    return () => clearTimeout(timer)
  }, [typed])
  const home = useLoad(fetchHome, isInFront ? 20_000 : 0, 'laundry-home')
  const at = book?.address?.location
  // Whoever searches wants every match, whatever its price is counted in.
  const path = at && `/laundry/shops?latitude=${at.latitude}&longitude=${at.longitude}&sort=${filter.sort}&only=${filter.only.join(',')}${search ? `&search=${encodeURIComponent(search)}` : `&unit=${unit}`}`
  const load = useCallback(async () => (path ? api(path, shopsSchema) : []), [path])
  const shops = useLoad(load, 0, path ?? '')
  const everyPath = at && `/laundry/shops?latitude=${at.latitude}&longitude=${at.longitude}`
  const loadEvery = useCallback(async () => (everyPath ? api(everyPath, shopsSchema) : []), [everyPath])
  const every = useLoad(loadEvery, 0, everyPath ?? '')
  const { shops: across, tiles } = columnsFor(width)
  const plan = home.data?.subscription
  const active = home.data?.active ?? []
  const isFiltered = filter !== noFilter

  return (
    <View style={box.page}>
      <Top cartCount={cart?.lines.length ?? 0} onClose={onClose} />
      <ScrollView
        contentContainerStyle={[styles.content, cart && styles.aboveCart]}
        keyboardShouldPersistTaps="handled"
        onLayout={({ nativeEvent: { layout } }) => setWidth(Math.round(layout.width))}
        refreshControl={<RefreshControl colors={[v.blue]} onRefresh={() => void Promise.all([home.reload(), shops.reload(), every.reload()])} refreshing={false} tintColor={v.blue} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.name}>
          <Image accessible={false} resizeMode="contain" source={sign} style={styles.sign} />
          <Label style={styles.brand}>INFINITY</Label>
          <View style={styles.rule} />
          <Label accessibilityRole="header" style={styles.title}>Laundry</Label>
        </View>
        <SearchBox label="Search services or laundry stores" onChange={setTyped} value={typed} />

        {search === '' && (
          <>
            <Hero onPress={() => open({ name: 'quick' })} />
            {active.slice(0, 2).map((order) => <Live key={order.id} order={order} />)}
            {active.length > 2 && <TextLink label={`See all ${active.length} orders`} onPress={() => open({ name: 'orders' })} />}
            {home.error && !home.data && <Words style={text.error}>{home.error}</Words>}

            <View>
              <Head right={<TextLink label="View all" onPress={() => open({ name: 'services' })} />} title="Services" />
              <ServiceTiles across={tiles} ids={servicesHere(every.data, bookableIds, tiles)} />
            </View>

            {plan && (
              <Press onPress={() => open({ id: plan.id, name: 'plan' })} style={[box.card, styles.plan]}>
                <View style={box.between}><Label style={[text.strong, box.fill]}>{`${plan.name} plan`}</Label><Label style={text.small}>{plan.isPaused ? 'Paused' : `${plan.daysLeft} days left`}</Label></View>
                <Words>{planBars(plan).map(({ all, name, unit: of, used }) => `${name} ${used}/${all}${of ? ` ${of}` : ''}`).join('  ·  ')}</Words>
              </Press>
            )}
            {home.data?.banners.map((banner) => (
              <View key={banner.image + banner.title} style={styles.banner}>
                <Photo style={styles.bannerPhoto} uri={banner.image} />
                {(banner.title !== '' || banner.text !== '') && <View style={styles.bannerWords}><Label style={text.strong}>{banner.title}</Label><Words>{banner.text}</Words></View>}
              </View>
            ))}
            {(home.data?.coupons.length ?? 0) > 0 && (
              <View style={styles.group}>
                <Head title="Offers" />
                {home.data?.coupons.map(({ code, text: offer }) => <View key={code} style={[box.card, box.between]}><Words style={[text.strong, box.fill]}>{offer}</Words><Label style={styles.code}>{code}</Label></View>)}
              </View>
            )}
          </>
        )}

        <View style={styles.group}>
          <Head
            right={<Press accessibilityLabel={isFiltered ? 'Filter, in use' : 'Filter'} hitSlop={10} onPress={() => setFiltering(true)}><Icon size={24} source={icons.filter} tint={v.blue} />{isFiltered && <View style={styles.dot} />}</Press>}
            title={search ? 'Results' : 'Nearby laundries'}
          />
          {search === '' && (
            <View accessibilityRole="tablist" style={styles.segment}>
              {pricedBy.map(([id, label]) => (
                <Press accessibilityLabel={label} accessibilityRole="tab" accessibilityState={{ selected: unit === id }} key={id} onPress={() => setUnit(id)} style={[styles.part, unit === id && styles.partOn]}>
                  <Label style={[styles.partText, unit === id && styles.partTextOn]}>{label}</Label>
                </Press>
              ))}
            </View>
          )}
          {!at ? (
            <Notice action={{ label: 'Choose an address', onPress: () => open({ name: 'addresses' }) }} body="Then we show the shops that come to you." icon={icons.pin} title="Where should we collect it?" />
          ) : shops.isLoading && !shops.data ? <SkeletonList heights={[112, 112]} /> : shops.error && !shops.data ? <Failed error={shops.error} onRetry={() => void shops.reload()} /> : shops.data?.length ? (
            <View style={styles.shops}>{shops.data.slice(0, 10).map((shop) => <View key={shop.id} style={[styles.shop, { width: `${100 / across}%` }]}><ShopRow onPress={() => open({ id: shop.id, name: 'shop' })} shop={shop} /></View>)}</View>
          ) : search || isFiltered || every.data?.length ? (
            <Notice body={search ? 'Try another word.' : 'Look at the other prices, or change the filter.'} icon={icons.store} title="No shop found" />
          ) : (
            <Notice action={{ label: 'Change the address', onPress: () => open({ name: 'addresses' }) }} body="No laundry shop comes to this address yet." icon={icons.store} title="Not here yet" />
          )}
          {(shops.data?.length ?? 0) > 10 && <TextLink label="See all shops" onPress={() => open({ name: 'shops', title: 'Shops near you' })} />}
        </View>
        {search === '' && (home.data?.recent.length ?? 0) > 0 && <View style={styles.group}><Head title="Order again" />{home.data?.recent.map((order) => <OrderRow key={order.id} order={order} />)}</View>}
      </ScrollView>
      {cart && isInFront && <CartBar count={cart.lines.length} name={cart.shopName} onPress={() => open({ name: 'cart' })} paise={cartPaise(cart)} />}
      {isFiltering && <FilterSheet filter={filter} onChange={setFilter} onClose={() => setFiltering(false)} />}
    </View>
  )
}

/** Back, where we collect, the notifications and the cart. */
function Top({ onClose, cartCount }: { onClose: () => void; cartCount: number }) {
  const { book, onNotifications, open } = useLaundry()
  const { top } = useSafeAreaInsets()
  const address = book?.address
  return (
    <View style={[styles.top, { paddingTop: top + 8 }]}>
      <Press accessibilityLabel="Back to home" hitSlop={12} onPress={onClose}><Icon size={26} source={icons.back} tint={v.text} /></Press>
      <Press accessibilityLabel={`Collect at ${address?.line ?? 'no address yet'}. Change`} onPress={() => open({ name: 'addresses' })} style={[box.fill, styles.where]}>
        <Icon size={24} source={icons.pin} tint={v.blue} />
        <View style={styles.shrink}>
          <View style={styles.place}><Label adjustsFontSizeToFit={false} style={styles.placeName}>{address ? address.label || address.line : 'Add your address'}</Label><Icon size={15} source={icons.chevron} tint={v.text} /></View>
          <Label adjustsFontSizeToFit={false} style={styles.placeLine}>{address ? [address.label ? address.line : '', address.city].filter(Boolean).join(', ') : 'Choose where we collect it'}</Label>
        </View>
      </Press>
      <Press accessibilityLabel="Notifications" hitSlop={10} onPress={onNotifications}><Icon size={25} source={icons.bell} tint={v.text} /></Press>
      <Press accessibilityLabel={cartCount ? `Cart, ${cartCount} things` : 'Cart'} hitSlop={10} onPress={() => open({ name: 'cart' })}>
        <Icon size={25} source={icons.bag} tint={v.text} />
        {cartCount > 0 && <View style={styles.count}><Label maxFontSizeMultiplier={1} style={styles.countText}>{String(cartCount)}</Label></View>}
      </Press>
    </View>
  )
}

/** The words make the card as high as they need, also with large letters. The picture then follows its size. */
function Hero({ onPress }: { onPress: () => void }) {
  const [size, setSize] = useState({ height: 0, width: 0 })
  return (
    <View onLayout={({ nativeEvent: { layout } }) => setSize({ height: Math.round(layout.height), width: Math.round(layout.width) })} style={[styles.hero, { minHeight: heroHeight(size.width) }]}>
      {size.width > 0 && <Image accessible={false} source={hero} style={[styles.heroPhoto, heroPlace(size.width, size.height)]} />}
      <View style={styles.heroWords}>
        <Label adjustsFontSizeToFit={false} numberOfLines={3} style={styles.heroTitle}>Schedule a pickup</Label>
        <Words style={styles.heroText}>No need to count or weigh now</Words>
        <Press accessibilityLabel="Book pickup" onPress={onPress} style={styles.heroButton}><Label style={styles.heroButtonText}>Book pickup</Label><Icon size={17} source={icons.arrow} tint={v.white} /></Press>
      </View>
    </View>
  )
}

function Live({ order }: { order: OrderCard }) {
  const { open } = useLaundry()
  const [today] = useState(() => dayOf(Date.now()))
  const { action, body, title } = liveText(order, today)
  return (
    <Press accessibilityLabel={`${title}, order ${order.number}, ${action}`} onPress={() => open({ id: order.id, name: 'order' })} style={[styles.live, order.status === 'awaiting_approval' && styles.asks]}>
      <Image accessible={false} resizeMode="contain" source={washer} style={styles.washer} />
      <View style={styles.liveRule} />
      <View style={box.fill}><Label adjustsFontSizeToFit={false} numberOfLines={2} style={text.strong}>{title}</Label><Words style={text.small}>{body}</Words></View>
      <Label style={styles.track}>{action}</Label>
      <Icon size={17} source={icons.arrow} tint={v.blue} />
    </Press>
  )
}

const styles = StyleSheet.create({
  content: { gap: 16, padding: 16, paddingBottom: 28, paddingTop: 4 },
  aboveCart: { paddingBottom: 104 },
  group: { gap: 10 },

  top: { alignItems: 'center', backgroundColor: v.page, flexDirection: 'row', gap: 14, paddingBottom: 10, paddingHorizontal: 16 },
  where: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  shrink: { flexShrink: 1 },
  place: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  placeName: { ...letters.price, color: v.text, flexShrink: 1 },
  placeLine: { ...letters.line, color: v.sub },
  count: { alignItems: 'center', backgroundColor: v.blue, borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 4, position: 'absolute', right: -7, top: -6 },
  countText: { ...letters.badge, color: v.white },

  name: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  sign: { height: 17, tintColor: v.blue, width: 34 },
  brand: { ...letters.button, color: v.blue, letterSpacing: 0.4 },
  rule: { backgroundColor: v.edge, height: 20, marginHorizontal: 6, width: 1.5 },
  title: { ...letters.page, color: v.text },

  hero: { backgroundColor: '#D8EBFD', borderRadius: 20, justifyContent: 'center', overflow: 'hidden' },
  heroPhoto: { position: 'absolute' },
  heroWords: { gap: 5, paddingLeft: 16, paddingVertical: 14, width: '47%' },
  heroTitle: { ...letters.heroTitle, color: v.text },
  heroText: { ...letters.heroText, color: v.sub },
  heroButton: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: v.blue, borderRadius: 14, flexDirection: 'row', gap: 8, marginTop: 6, minHeight: 42, paddingHorizontal: 14 },
  heroButtonText: { ...letters.button, color: v.white },

  live: { alignItems: 'center', backgroundColor: '#F6FAFF', borderColor: v.edge, borderRadius: 18, borderWidth: 1.5, flexDirection: 'row', gap: 9, padding: 11 },
  asks: { backgroundColor: '#FFF9EB', borderColor: '#F5D48A' },
  washer: { height: 46, width: 42 },
  liveRule: { alignSelf: 'stretch', backgroundColor: v.edge, width: 1.5 },
  track: { ...letters.button, color: v.blue },

  plan: { backgroundColor: v.tint, borderColor: v.edge },
  banner: { backgroundColor: v.white, borderColor: v.line, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  bannerPhoto: { aspectRatio: 2.4, width: '100%' },
  bannerWords: { padding: 12 },
  code: { ...letters.link, borderColor: v.blue, borderRadius: 8, borderStyle: 'dashed', borderWidth: 1, color: v.blue, paddingHorizontal: 10, paddingVertical: 5 },

  segment: { backgroundColor: '#F6FAFF', borderColor: v.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', padding: 3 },
  part: { alignItems: 'center', borderRadius: 11, flex: 1, height: 38, justifyContent: 'center', paddingHorizontal: 4 },
  partOn: { backgroundColor: v.blue },
  partText: { ...letters.button, color: v.sub, fontWeight: '500' },
  partTextOn: { color: v.white, fontWeight: '700' },
  dot: { backgroundColor: v.danger, borderRadius: 4, height: 8, position: 'absolute', right: -2, top: -2, width: 8 },
  shops: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 10 },
  shop: { paddingHorizontal: 5 },
})
