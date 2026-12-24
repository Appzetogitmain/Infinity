import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Animated, FlatList, ScrollView, StyleSheet, TextInput, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { listOffersSchema, menuSchema, offerSchema, reviewSchema } from '@shared/contracts/food'
import type { MenuDto } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Icon, Label } from '../../ui'
import { Customize } from './Customize'
import { describeOffer, lowestPrice, needsChoice, offOf, rupees, showDate, stepLine, toLine } from './model'
import type { Item } from './model'
import { box, CartBar, f, Failed, FoodMark, Header, icons, Notice, Photo, Press, Sheet, Skeleton, Stars, Stepper, Switch, text, Words } from './parts'
import { useFood } from './store'
import { useLoad } from '../../kit/useLoad'

const offersSchema = z.array(offerSchema)
const reviewsSchema = z.array(reviewSchema)
export const fetchOffers = (restaurantId: string) =>
  api(`/food/offers?restaurantId=${listOffersSchema.parse({ restaurantId }).restaurantId}`, offersSchema)

const HERO = 224
const BAR = 52

type Row =
  | { key: string; kind: 'controls' }
  | { key: string; kind: 'head'; title: string; count: number; isFolded: boolean }
  | { key: string; kind: 'dish'; item: Item }

/** A restaurant with its menu. Tapping a dish shows it with its sizes and add-ons. */
export function Restaurant({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back } = useFood()
  const load = useCallback(async () => {
    const [menu, offers] = await Promise.all([
      api(`/food/restaurants/${id}`, menuSchema),
      fetchOffers(id).catch(() => []),
    ])
    return { menu, offers }
  }, [id])
  const { data, error, reload } = useLoad(load)

  if (!data) {
    return (
      <>
        <Header onBack={back} title="Restaurant" />
        {error ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : (
          <View accessibilityLabel="Loading" accessible style={styles.loading}>
            <Skeleton height={HERO} radius={22} />
            <Skeleton height={22} width="60%" />
            <Skeleton height={14} width="40%" />
            <Skeleton height={120} radius={18} />
            <Skeleton height={120} radius={18} />
          </View>
        )}
      </>
    )
  }
  return <Menu isInFront={isInFront} menu={data.menu} offers={data.offers} />
}

function Menu({
  isInFront,
  menu,
  offers,
}: {
  isInFront: boolean
  menu: MenuDto
  offers: z.infer<typeof offersSchema>
}) {
  const { restaurant: shop, categories } = menu
  const { back, cart, isSaved, toggleSaved } = useFood()
  const saved = isSaved('restaurant', shop.id)
  const { top, bottom } = useSafeAreaInsets()
  const list = useRef<FlatList<Row>>(null)
  const scrollY = useAnimatedValue(0)
  const [query, setQuery] = useState('')
  const [vegOnly, setVegOnly] = useState(false)
  const [active, setActive] = useState('')
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [controlsHeight, setControlsHeight] = useState(190)
  const [showingIndex, setShowingIndex] = useState(false)
  const [choosing, setChoosing] = useState<Item>()
  const [showingReviews, setShowingReviews] = useState(false)

  const barHeight = top + BAR
  const isFiltering = query.trim() !== '' || vegOnly

  // One flat list: the search row that stays on top, then a heading and its dishes for each category.
  const { rows, heads } = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    const rows: Row[] = categories.length ? [{ key: 'controls', kind: 'controls' }] : []
    const heads: { title: string; count: number }[] = []
    for (const { name, items } of categories) {
      const dishes = items.filter(
        (item) =>
          (!vegOnly || item.foodType === 'veg') && `${item.name} ${item.description}`.toLowerCase().includes(wanted)
      )
      if (!dishes.length) continue
      const isFolded = !isFiltering && Boolean(folded[name])
      heads.push({ count: dishes.length, title: name })
      rows.push({ count: dishes.length, isFolded, key: `head-${name}`, kind: 'head', title: name })
      if (!isFolded) for (const item of dishes) rows.push({ item, key: item.id, kind: 'dish' })
    }
    return { heads, rows }
  }, [categories, folded, isFiltering, query, vegOnly])

  const jump = (title: string) => {
    const target = title || heads[0]?.title
    const index = rows.findIndex((row) => row.kind === 'head' && row.title === target)
    if (index < 0) return
    setActive(title)
    if (target && folded[target]) setFolded((now) => ({ ...now, [target]: false }))
    list.current?.scrollToIndex({ animated: true, index, viewOffset: controlsHeight + 4 })
  }
  const toggle = useCallback((title: string) => setFolded((now) => ({ ...now, [title]: !now[title] })), [])

  // The white bar fades in as the photo leaves the screen.
  const shown = scrollY.interpolate({
    extrapolate: 'clamp',
    inputRange: [HERO - barHeight - 48, HERO - barHeight],
    outputRange: [0, 1],
  })
  const hidden = shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
  const place = [shop.distanceKm !== null && `${shop.distanceKm.toFixed(1)} km`, shop.area || shop.city].filter(Boolean).join(' | ')

  return (
    <View style={styles.page}>
      <Animated.FlatList
        ListFooterComponent={
          categories.length === 0 ? (
            <Notice body="This restaurant has not added any dishes yet." icon={icons.store} title="Menu not ready" />
          ) : heads.length === 0 ? (
            <Notice
              action={{ label: 'Clear', onPress: () => (setQuery(''), setVegOnly(false)) }}
              body="Try a different name, or switch off Veg only."
              icon={icons.search}
              title="No dish matches"
            />
          ) : undefined
        }
        ListHeaderComponent={
          <View style={styles.bleed}>
            <Photo icon={icons.store} style={styles.hero} uri={shop.coverImage} />
            <View style={styles.summary}>
              <View style={styles.summaryBar} />
              <View style={styles.nameRow}>
                <Words style={[styles.name, box.fill]}>{shop.name}</Words>
                {shop.ratingCount > 0 && (
                  <Press
                    accessibilityLabel={`Rated ${shop.rating} by ${shop.ratingCount} customers. Show reviews`}
                    hitSlop={8}
                    onPress={() => setShowingReviews(true)}
                    style={styles.rating}
                  >
                    <View style={styles.ratePill}>
                      <Icon size={12} source={icons.star} tint={f.white} />
                      <Label style={styles.rateText}>{shop.rating.toFixed(1)}</Label>
                    </View>
                    <Label style={styles.rateCount}>{shop.ratingCount} reviews</Label>
                  </Press>
                )}
              </View>
              {shop.cuisines.length > 0 && (
                <View style={styles.meta}>
                  <Icon size={14} source={icons.utensils} tint={f.sub} />
                  <Label adjustsFontSizeToFit={false} style={styles.metaText}>
                    {shop.cuisines.join(', ')}
                  </Label>
                </View>
              )}
              <View style={styles.summaryRow}>
                <View style={[styles.meta, box.fill]}>
                  <Icon size={14} source={icons.pin} tint={f.sub} />
                  <Label adjustsFontSizeToFit={false} style={styles.metaText}>
                    {place}
                  </Label>
                </View>
                <Label style={[styles.openBadge, !shop.isOpen && styles.closedBadge]}>
                  {shop.isOpen ? 'Open now' : 'Closed now'}
                </Label>
              </View>
              <View style={styles.summaryRow}>
                <View style={styles.meta}>
                  <Icon size={15} source={icons.bike} tint={f.sub} />
                  <Label style={styles.metaText}>Ready in about {shop.prepMinutes} min</Label>
                </View>
                {shop.isPureVeg && <Label style={styles.vegBadge}>Pure veg</Label>}
              </View>
              {offers.map((offer) => (
                <View accessible key={offer.code} style={styles.offer}>
                  <Icon size={16} source={icons.coupon} tint={f.red} />
                  <Words style={styles.offerText}>
                    {offer.code}: {describeOffer(offer)}
                  </Words>
                </View>
              ))}
              {!shop.isOpen && (
                <Words style={text.error}>{shop.closedReason}. You can still look at the menu.</Words>
              )}
            </View>
          </View>
        }
        // The search row has an empty top as high as the bar, so it stops just below the bar. Until then that
        // empty part lies over the end of the summary card.
        ListHeaderComponentStyle={{ marginBottom: 10 - barHeight }}
        contentContainerStyle={{ paddingBottom: bottom + (cart ? 150 : 90), paddingHorizontal: 16 }}
        data={rows}
        keyExtractor={(row) => row.key}
        keyboardShouldPersistTaps="handled"
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        onScrollToIndexFailed={({ averageItemLength, index }) => {
          // Rows further down are not measured yet: go near them first, then to the row.
          list.current?.scrollToOffset({ animated: false, offset: averageItemLength * index })
          setTimeout(() => list.current?.scrollToIndex({ animated: true, index, viewOffset: controlsHeight + 4 }), 120)
        }}
        ref={list}
        renderItem={({ item: row }) =>
          row.kind === 'controls' ? (
            <View
              onLayout={(event) => setControlsHeight(event.nativeEvent.layout.height)}
              pointerEvents="box-none"
              style={{ paddingTop: barHeight }}
            >
              <View style={styles.controls}>
                <View style={box.row}>
                  <View style={styles.search}>
                    <Icon size={18} source={icons.search} tint={f.sub} />
                    <TextInput
                      accessibilityLabel="Search in the menu"
                      autoCorrect={false}
                      cursorColor={f.red}
                      editable={isInFront}
                      maxFontSizeMultiplier={1.2}
                      onChangeText={setQuery}
                      placeholder="Search in menu"
                      placeholderTextColor={f.sub}
                      returnKeyType="search"
                      style={styles.searchInput}
                      value={query}
                    />
                    {query !== '' && (
                      <Press accessibilityLabel="Clear search" hitSlop={10} onPress={() => setQuery('')} style={styles.clear}>
                        <Icon size={18} source={icons.close} tint={f.sub} />
                      </Press>
                    )}
                  </View>
                  {!shop.isPureVeg && <Switch label="Veg Only" on={vegOnly} onChange={setVegOnly} />}
                </View>
                {heads.length > 1 && <CategoryChips active={active} names={heads.map(({ title }) => title)} onPick={jump} />}
              </View>
            </View>
          ) : row.kind === 'head' ? (
            <Heading count={row.count} isFiltering={isFiltering} isFolded={row.isFolded} onToggle={toggle} title={row.title} />
          ) : (
            <Dish item={row.item} onChoose={setChoosing} shop={shop} />
          )
        }
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={categories.length ? [1] : undefined} // the photo and summary are cell 0
      />

      <View pointerEvents="box-none" style={[styles.bar, { height: barHeight, paddingTop: top }]}>
        <Animated.View style={[styles.barFill, { opacity: shown }]} />
        <Press accessibilityLabel="Back" hitSlop={6} onPress={back} style={styles.barButton}>
          <Animated.View style={[styles.barRound, { opacity: hidden }]} />
          <Animated.View style={[styles.barIcon, { opacity: hidden }]}>
            <Icon size={21} source={icons.chevron} tint={f.white} />
          </Animated.View>
          <Animated.View style={[styles.barIcon, { opacity: shown }]}>
            <Icon size={21} source={icons.chevron} tint={f.text} />
          </Animated.View>
        </Press>
        <Animated.View style={[box.fill, { opacity: shown }]}>
          <Label adjustsFontSizeToFit={false} style={styles.barTitle}>
            {shop.name}
          </Label>
        </Animated.View>
        {/* Like "back": on a dark circle over the photo, plain on the white bar. */}
        <Press
          accessibilityLabel={saved ? `Remove ${shop.name} from saved` : `Save ${shop.name}`}
          accessibilityState={{ selected: saved }}
          bounce
          hitSlop={6}
          onPress={() => toggleSaved('restaurant', shop.id)}
          style={styles.barButton}
        >
          <Animated.View style={[styles.barRound, saved && styles.barRoundSaved, { opacity: hidden }]} />
          {saved ? (
            <Icon size={20} source={icons.heartFull} tint={f.red} />
          ) : (
            <>
              <Animated.View style={[styles.barHeart, { opacity: hidden }]}>
                <Icon size={20} source={icons.heart} tint={f.white} />
              </Animated.View>
              <Animated.View style={[styles.barHeart, { opacity: shown }]}>
                <Icon size={20} source={icons.heart} tint={f.text} />
              </Animated.View>
            </>
          )}
        </Press>
      </View>

      {heads.length > 1 && (
        <Press
          accessibilityLabel="Open menu categories"
          onPress={() => setShowingIndex(true)}
          style={[styles.menuButton, { bottom: bottom + (cart ? 84 : 20) }]}
        >
          <Icon size={19} source={icons.utensils} tint={f.white} />
          <Label style={styles.menuButtonText}>Menu</Label>
        </Press>
      )}
      <CartBar />

      {showingIndex && (
        <Sheet onClose={() => setShowingIndex(false)} title="Menu categories">
          <View>
            {heads.map(({ title, count }, i) => (
              <Press
                accessibilityLabel={`${title}, ${count} dishes`}
                key={title}
                onPress={() => {
                  setShowingIndex(false)
                  setTimeout(() => jump(title), 260)
                }}
                style={[styles.indexRow, i > 0 && styles.indexLine]}
              >
                <Label adjustsFontSizeToFit={false} style={styles.indexName}>
                  {title}
                </Label>
                <Label style={styles.indexCount}>{count}</Label>
              </Press>
            ))}
          </View>
        </Sheet>
      )}
      {choosing && <Customize item={choosing} onClose={() => setChoosing(undefined)} shop={shop} />}
      {showingReviews && <Reviews onClose={() => setShowingReviews(false)} shop={shop} />}
    </View>
  )
}

/** What customers said about the restaurant after their orders. */
function Reviews({ shop, onClose }: { shop: MenuDto['restaurant']; onClose: () => void }) {
  const { id } = shop
  const load = useCallback(() => api(`/food/restaurants/${id}/reviews`, reviewsSchema), [id])
  const { data, error } = useLoad(load)
  return (
    <Sheet onClose={onClose} title="Ratings & reviews">
      <View style={styles.reviewTop}>
        <Label style={styles.reviewScore}>{shop.rating.toFixed(1)}</Label>
        <View style={styles.reviewText}>
          <Stars size={18} value={Math.round(shop.rating)} />
          <Label style={text.small}>
            {shop.ratingCount} {shop.ratingCount === 1 ? 'rating' : 'ratings'}
          </Label>
        </View>
      </View>
      {data ? (
        // A restaurant can have a rating and nothing written: the ratings it came with have no words.
        data.length === 0 ? (
          <Words>No written reviews yet.</Words>
        ) : (
          data.map((review) => (
            <View key={review.id} style={styles.review}>
              <View style={box.between}>
                <Label adjustsFontSizeToFit={false} style={[text.strong, box.fill]}>
                  {review.customerName || 'Customer'}
                </Label>
                <Label style={text.small}>{showDate(review.createdAt)}</Label>
              </View>
              <Stars value={review.rating} />
              {review.comment !== '' && <Words style={styles.reviewComment}>{review.comment}</Words>}
            </View>
          ))
        )
      ) : error ? (
        <Words style={text.error}>{error}</Words>
      ) : (
        <View accessibilityLabel="Loading" accessible style={styles.reviewText}>
          <Skeleton height={64} radius={14} />
          <Skeleton height={64} radius={14} />
        </View>
      )}
    </Sheet>
  )
}

/** "All" and one chip for each category. Slides a little when the page opens, to show there is more. */
function CategoryChips({ names, active, onPick }: { names: string[]; active: string; onPick: (name: string) => void }) {
  const row = useRef<ComponentRef<typeof ScrollView>>(null)
  const places = useRef<Record<string, number>>({})
  useEffect(() => {
    const out = setTimeout(() => row.current?.scrollTo({ animated: true, x: 90 }), 500)
    const home = setTimeout(() => row.current?.scrollTo({ animated: true, x: 0 }), 1200)
    return () => (clearTimeout(out), clearTimeout(home))
  }, [])
  useEffect(() => {
    const x = places.current[active]
    if (x !== undefined) row.current?.scrollTo({ animated: true, x: Math.max(0, x - 40) })
  }, [active])
  return (
    <ScrollView
      contentContainerStyle={styles.chips}
      horizontal
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      ref={row}
      showsHorizontalScrollIndicator={false}
      style={styles.chipRow}
    >
      {['', ...names].map((name) => (
        <Press
          accessibilityLabel={name ? `Jump to ${name}` : 'Show the whole menu'}
          accessibilityState={{ selected: active === name }}
          key={name}
          onLayout={(event) => {
            places.current[name] = event.nativeEvent.layout.x
          }}
          onPress={() => onPick(name)}
          style={[styles.chip, active === name && styles.chipOn]}
        >
          <Label style={[styles.chipText, active === name && styles.chipTextOn]}>{name || 'All'}</Label>
        </Press>
      ))}
    </ScrollView>
  )
}

/** The name of a category. A tap hides or shows its dishes. */
const Heading = memo(function Heading({
  title,
  count,
  isFolded,
  isFiltering,
  onToggle,
}: {
  title: string
  count: number
  isFolded: boolean
  isFiltering: boolean
  onToggle: (title: string) => void
}) {
  return (
    <Press
      accessibilityLabel={`${title}, ${count} dishes, ${isFolded ? 'show' : 'hide'}`}
      accessibilityState={{ expanded: !isFolded }}
      disabled={isFiltering}
      onPress={() => onToggle(title)}
      style={styles.head}
    >
      <View style={styles.headBar} />
      <Label accessibilityRole="header" adjustsFontSizeToFit={false} style={styles.headTitle}>
        {title} ({count})
      </Label>
      {!isFiltering && (
        <View style={!isFolded && styles.up}>
          <Icon size={18} source={icons.chevron} tint={f.sub} />
        </View>
      )}
    </Press>
  )
})

function Dish({ item, shop, onChoose }: { item: Item; shop: MenuDto['restaurant']; onChoose: (item: Item) => void }) {
  const { add, cart, setLines } = useFood()
  const lines = cart?.lines.filter((line) => line.itemId === item.id) ?? []
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
  const single = lines.length === 1 ? lines[0] : undefined
  const choose = needsChoice(item)
  const hasPhoto = item.image !== ''

  // One more of a dish with choices asks again, so another size or add-on can be taken.
  const step = (by: 1 | -1) =>
    single && (by === -1 || !choose) ? setLines((now) => stepLine(now, single.key, by)) : onChoose(item)

  return (
    <Press accessibilityLabel={`${item.name}, details`} onPress={() => onChoose(item)} style={styles.dish}>
      <View style={[styles.dishText, !item.isAvailable && styles.gone]}>
        <View style={box.row}>
          <FoodMark type={item.foodType} />
          {item.dietaryTags.map((tag) => (
            <Label key={tag} style={styles.tag}>
              {tag === 'jain' ? 'Jain' : 'Vegan'}
            </Label>
          ))}
          {item.isFreeDelivery && <Label style={styles.tag}>Free delivery</Label>}
        </View>
        <Words style={styles.dishName}>{item.name}</Words>
        <Words style={styles.price}>
          {item.variants.length > 0 && 'From '}
          {rupees(lowestPrice(item))}
          {offOf(item) > 0 && <Words style={styles.mrp}>  {rupees(item.mrpPaise)}</Words>}
        </Words>
        {offOf(item) > 0 && <Words style={styles.save}>You save {rupees(item.mrpPaise - item.pricePaise)}</Words>}
        {item.description !== '' && (
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.about}>
            {item.description}
          </Label>
        )}
      </View>
      <View style={styles.media}>
        <View style={hasPhoto && styles.mediaPhoto}>
          {hasPhoto && <Photo style={[styles.dishPhoto, !item.isAvailable && styles.gone]} uri={item.image} />}
          <View style={hasPhoto ? styles.addOver : styles.addPlain}>
            {!shop.isOpen || !item.isAvailable ? (
              <Label style={styles.off}>{shop.isOpen ? 'Unavailable' : 'Closed'}</Label>
            ) : quantity > 0 ? (
              <Stepper name={item.name} onStep={step} quantity={quantity} />
            ) : (
              <Press
                accessibilityLabel={`Add ${item.name}`}
                bounce
                onPress={() => (choose ? onChoose(item) : add(shop, [toLine(item, null, [], 1)]))}
                style={styles.add}
              >
                <Label style={styles.addText}>ADD</Label>
                <Icon size={13} source={icons.plus} tint={f.red} />
              </Press>
            )}
          </View>
        </View>
        {choose && item.isAvailable && shop.isOpen && <Label style={styles.choices}>Customisable</Label>}
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: f.white, flex: 1 },
  loading: { gap: 12, padding: 16 },
  bleed: { marginHorizontal: -16 },
  gone: { opacity: 0.5 },

  hero: { height: HERO, width: '100%' },
  summary: {
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: '0px 12px 20px #0000001F',
    gap: 10,
    marginHorizontal: 16,
    marginTop: -28,
    overflow: 'hidden',
    padding: 16,
    paddingTop: 20,
  },
  summaryBar: { backgroundColor: f.red, height: 5, left: 0, position: 'absolute', right: 0, top: 0 },
  nameRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  name: { color: f.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.3, lineHeight: 28 },
  rating: { alignItems: 'center' },
  ratePill: { alignItems: 'center', backgroundColor: f.success, borderRadius: 999, flexDirection: 'row', gap: 4, paddingHorizontal: 10, paddingVertical: 4 },
  rateText: { color: f.white, fontSize: 13, fontWeight: '700' },
  rateCount: { color: f.sub, fontSize: 11, marginTop: 4 },
  reviewTop: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  reviewScore: { color: f.text, fontSize: 40, fontWeight: '800', lineHeight: 46 },
  reviewText: { gap: 6 },
  review: { borderTopColor: f.line, borderTopWidth: 1, gap: 6, paddingTop: 12 },
  reviewComment: { color: f.text, fontSize: 14, lineHeight: 20 },
  mrp: { color: f.muted, fontSize: 11, fontWeight: '500', textDecorationLine: 'line-through' },
  save: { color: f.success, fontSize: 12, fontWeight: '600', marginTop: 2 },
  meta: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  metaText: { color: f.sub, flexShrink: 1, fontSize: 14, lineHeight: 20 },
  summaryRow: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  openBadge: {
    backgroundColor: f.success,
    borderRadius: 12,
    color: f.white,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  closedBadge: { backgroundColor: f.danger },
  vegBadge: {
    backgroundColor: f.successTint,
    borderRadius: 13,
    color: f.successText,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  offer: {
    alignItems: 'center',
    backgroundColor: f.tint,
    borderColor: f.red,
    borderRadius: 14,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  offerText: { color: f.red, flex: 1, fontSize: 13, fontWeight: '700' },

  controls: {
    backgroundColor: f.white,
    borderBottomColor: f.line,
    borderBottomWidth: 1,
    gap: 10,
    marginHorizontal: -16,
    paddingBottom: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  search: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 23,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    height: 46,
    paddingLeft: 14,
    paddingRight: 4,
  },
  searchInput: { color: f.text, flex: 1, fontSize: 14, height: 46, padding: 0 },
  clear: { paddingHorizontal: 10 },
  chipRow: { flexGrow: 0, marginHorizontal: -16 },
  chips: { gap: 8, paddingHorizontal: 16 },
  chip: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 18,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  chipOn: { backgroundColor: f.tint, borderColor: f.red },
  chipText: { color: f.sub, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: f.red, fontWeight: '700' },

  bar: { alignItems: 'center', flexDirection: 'row', left: 0, paddingHorizontal: 12, position: 'absolute', right: 0, top: 0 },
  barFill: {
    backgroundColor: f.white,
    borderBottomColor: f.line,
    borderBottomWidth: 1,
    inset: 0,
    position: 'absolute',
  },
  barButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  barRound: { backgroundColor: '#11182780', borderRadius: 22, inset: 0, position: 'absolute' },
  barRoundSaved: { backgroundColor: f.white },
  barIcon: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  barHeart: { position: 'absolute' },
  barTitle: { color: f.text, fontSize: 15, fontWeight: '700', textAlign: 'center' },

  head: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderBottomColor: f.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    minHeight: 48,
    paddingBottom: 4,
  },
  headBar: { backgroundColor: f.red, borderRadius: 2, height: 20, width: 4 },
  headTitle: { color: f.text, flex: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  up: { transform: [{ rotate: '180deg' }] },

  dish: {
    backgroundColor: f.white,
    borderBottomColor: f.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 16,
    paddingVertical: 18,
  },
  dishText: { flex: 1, justifyContent: 'center' },
  tag: { color: f.successText, fontSize: 11.5, fontWeight: '700' },
  dishName: { color: f.text, fontSize: 17, fontWeight: '700', lineHeight: 22, marginTop: 6 },
  price: { color: f.text, fontSize: 16, fontWeight: '700', lineHeight: 22, marginTop: 4 },
  about: { color: f.sub, fontSize: 13, lineHeight: 18, marginTop: 6 },
  media: { alignItems: 'center', gap: 4, justifyContent: 'center', width: 124 },
  mediaPhoto: { paddingBottom: 18 },
  dishPhoto: { borderRadius: 18, height: 124, width: 124 },
  addOver: { alignItems: 'center', bottom: 0, left: 0, position: 'absolute', right: 0 },
  addPlain: { alignItems: 'center' },
  add: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.red,
    borderRadius: 10,
    borderWidth: 1.5,
    boxShadow: '0px 3px 8px #00000026',
    flexDirection: 'row',
    gap: 3,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 18,
  },
  addText: { color: f.red, fontSize: 13, fontWeight: '700' },
  off: {
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 10,
    borderWidth: 1,
    color: f.text,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  choices: { color: f.sub, fontSize: 10 },

  menuButton: {
    alignItems: 'center',
    backgroundColor: f.floating,
    borderColor: '#FFFFFF2E',
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: '0px 8px 18px #11182759',
    flexDirection: 'row',
    gap: 10,
    height: 48,
    paddingHorizontal: 20,
    position: 'absolute',
    right: 16,
  },
  menuButtonText: { color: f.white, fontSize: 16, fontWeight: '600', letterSpacing: 0.3 },
  indexRow: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between', minHeight: 52 },
  indexLine: { borderTopColor: f.line, borderTopWidth: 1 },
  indexName: { color: f.text, flex: 1, fontSize: 15, fontWeight: '600' },
  indexCount: {
    backgroundColor: f.tint,
    borderRadius: 14,
    color: f.red,
    fontSize: 13,
    fontWeight: '700',
    minWidth: 32,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 5,
    textAlign: 'center',
  },
})
