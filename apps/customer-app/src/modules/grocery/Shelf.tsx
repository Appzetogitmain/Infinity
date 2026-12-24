import { useCallback, useMemo, useState } from 'react'
import { ScrollView, Share, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { reviewSchema } from '@shared/contracts/grocery'
import type { ProductDto, ShelfDto, StoreDto } from '@shared/contracts/grocery'
import { z } from 'zod'
import { api } from '../../api'
import { rupees, showDate } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'
import { FilterRail, GAP, ProductCardSkeleton, ProductGrid, ProductSheet } from './Cards'
import { Heart } from './Heart'
import { applyFilters, canBuy, matches, noFilters, productOff } from './model'
import { Arrow, Bone, CartBar, Chip, Failed, Header, Notice, Photo, Press, SearchBox, Sheet, Stars, Words, box, g, icons, text } from './parts'
import { fetchShelf } from './shelves'
import { useGrocery } from './store'

const HERO = 220
const PAGE = 24
const reviewsSchema = z.array(reviewSchema)

/** A store with its products. Can open on one category, or on the offers only. */
export function Shelf({ id, categoryId, offers, isInFront }: { id: string; categoryId?: string; offers?: boolean; isInFront: boolean }) {
  const { back } = useGrocery()
  const load = useCallback(() => fetchShelf(id), [id])
  const { data, error, reload } = useLoad(load)
  if (data) return <Products categoryId={categoryId} isInFront={isInFront} offers={offers} shelf={data} />
  return (
    <View style={box.page}>
      <Header onBack={back} title="Store" />
      {error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <View accessibilityLabel="Loading" accessible style={styles.loading}>
          <Bone height={HERO} radius={22} />
          <Bone height={22} width="60%" />
          <Bone height={14} width="40%" />
          <View style={styles.loadingRow}>
            <ProductCardSkeleton width={150} />
            <ProductCardSkeleton width={150} />
          </View>
        </View>
      )}
    </View>
  )
}

function Products({
  shelf: { store, categories, products },
  categoryId = '',
  offers = false,
  isInFront,
}: {
  shelf: ShelfDto
  categoryId?: string
  offers?: boolean
  isInFront: boolean
}) {
  const { back, cart } = useGrocery()
  const { top, bottom } = useSafeAreaInsets()
  const startMain = categories.find((c) => c.id === categoryId)?.parentId ?? categoryId
  const [wide, setWide] = useState(0)
  const [query, setQuery] = useState('')
  const [mainId, setMainId] = useState(startMain)
  const [subId, setSubId] = useState(startMain === categoryId ? '' : categoryId)
  const [filters, setFilters] = useState(noFilters)
  const [offersOnly, setOffersOnly] = useState(offers)
  const [limit, setLimit] = useState(PAGE)
  const [opened, setOpened] = useState<ProductDto>()
  const [showingReviews, setShowingReviews] = useState(false)

  const mains = categories.filter((c) => !c.parentId)
  const subs = categories.filter((c) => c.parentId && c.parentId === mainId)
  const shown = useMemo(() => {
    const inside = new Set(categories.filter((c) => c.id === mainId || c.parentId === mainId).map((c) => c.id))
    const wanted = query.trim().toLowerCase()
    return applyFilters(
      products.filter(
        (product) =>
          (!mainId || inside.has(product.categoryId)) &&
          (!subId || product.categoryId === subId) &&
          (!offersOnly || productOff(product) > 0) &&
          matches(product, wanted)
      ),
      filters
    ).sort((a, b) => Number(canBuy(b)) - Number(canBuy(a)))
  }, [categories, filters, mainId, offersOnly, products, query, subId])

  const clear = () => {
    setQuery('')
    setMainId('')
    setSubId('')
    setOffersOnly(false)
    setFilters(noFilters)
  }
  const more = () => setLimit((now) => (now < shown.length ? now + PAGE : now))
  const share = () => void Share.share({ message: [store.name, store.addressLine, store.area].filter(Boolean).join(', ') }).catch(() => {})
  const away = store.distanceKm === null ? '' : `${store.distanceKm.toFixed(1)} km`
  const rated = store.ratingCount > 0
  const ratings = `${store.ratingCount} ${store.ratingCount === 1 ? 'rating' : 'ratings'}`

  return (
    <View style={box.page}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom + (cart ? 110 : 32) }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onMomentumScrollEnd={more}
        onScrollEndDrag={more}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Photo icon={icons.store} style={styles.heroPhoto} uri={store.image} />
          <View style={styles.heroShade} />
          <View style={[styles.heroButtons, { top: top + 12 }]}>
            <Press accessibilityLabel="Back" onPress={back} style={styles.round}>
              <Arrow tint={g.text} to="left" />
            </Press>
            <View style={styles.heroEnd}>
              <Heart id={store.id} kind="store" name={store.name} size={44} style={styles.roundShadow} tone="white" />
              <Press accessibilityLabel={`Share ${store.name}`} onPress={share} style={styles.round}>
                <Icon size={20} source={icons.share} tint={g.text} />
              </Press>
            </View>
          </View>
          <Label style={[styles.tag, !store.isOpen && styles.tagOff]}>{store.isOpen ? 'Open now' : 'Closed now'}</Label>
        </View>

        <View style={styles.sheet}>
          <View style={styles.logo}>
            <Photo icon={icons.store} style={styles.logoPhoto} uri={store.image} />
          </View>
          <Words style={styles.name}>{store.name}</Words>
          {store.area !== '' && <Label style={text.body}>{store.area}</Label>}

          <View style={styles.stats}>
            <Press
              accessibilityLabel={`${rated ? `Rated ${store.rating.toFixed(1)}, ${ratings}` : 'No ratings yet'}. Show ratings and reviews`}
              onPress={() => setShowingReviews(true)}
              style={styles.stat}
            >
              <View style={styles.statTop}>
                <Icon size={14} source={icons.star} tint={rated ? g.star : g.dark} />
                <Label style={styles.statValue}>{rated ? store.rating.toFixed(1) : 'New'}</Label>
              </View>
              <Label style={styles.statLabel}>{rated ? ratings : 'No ratings yet'}</Label>
            </Press>
            <View style={styles.sep} />
            <Stat icon={icons.bike} label="Delivery" value={`${store.deliveryMinutes} min`} />
            <View style={styles.sep} />
            <Stat icon={icons.package} label="Products" value={String(products.length)} />
            {store.minOrderPaise > 0 && (
              <>
                <View style={styles.sep} />
                <Stat icon={icons.tag} label="Min order" value={rupees(store.minOrderPaise)} />
              </>
            )}
            {away !== '' && (
              <>
                <View style={styles.sep} />
                <Stat icon={icons.pin} label="Away" value={away} />
              </>
            )}
          </View>

          <View style={styles.about}>
            <View style={styles.aboutIcon}>
              <Icon size={16} source={icons.pin} tint={g.sub} />
            </View>
            <View style={box.fill}>
              <Label style={styles.aboutTitle}>Address</Label>
              <Words style={styles.aboutText}>{[store.addressLine, store.area, store.city].filter(Boolean).join(', ')}</Words>
            </View>
          </View>
        </View>

        <View onLayout={(event) => setWide(event.nativeEvent.layout.width - 32)} style={styles.body}>
          <SearchBox editable={isInFront} label="Search for products..." onChange={setQuery} value={query} />
          {!store.isOpen && (
            <Words style={styles.closed}>
              {store.closedReason || 'The store is closed right now'}. You can browse, but ordering is paused.
            </Words>
          )}
          <Label accessibilityRole="header" style={styles.heading}>
            {offersOnly ? 'Top Offers' : mains.find((c) => c.id === mainId)?.name || 'Products'}
          </Label>
          <FilterRail
            count={shown.length}
            lead={
              <>
                <Chip label="All" on={!mainId && !offersOnly} onPress={() => (setMainId(''), setSubId(''), setOffersOnly(false))} />
                <Chip icon={icons.percent} label="Offers" on={offersOnly} onPress={() => setOffersOnly(!offersOnly)} />
                {mains.map(({ id, name }) => (
                  <Chip key={id} label={name} on={id === mainId} onPress={() => (setMainId(id === mainId ? '' : id), setSubId(''))} />
                ))}
              </>
            }
            onChange={setFilters}
            value={filters}
          />
          {subs.length > 0 && (
            <ScrollView contentContainerStyle={box.chips} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={box.bleed}>
              {subs.map(({ id, name }) => (
                <Chip key={id} label={name} on={id === subId} onPress={() => setSubId(id === subId ? '' : id)} />
              ))}
            </ScrollView>
          )}
          {shown.length === 0 ? (
            products.length ? (
              <Notice action={{ label: 'Clear search', onPress: clear }} body="Try another name or filter." icon={icons.search} title="No products found" />
            ) : (
              <Notice body="Please check again soon." title="No products yet" />
            )
          ) : (
            <ProductGrid columns={2} onOpen={setOpened} products={shown.slice(0, limit)} storeOf={() => store} wide={wide} />
          )}
        </View>
      </ScrollView>
      <CartBar />
      {opened && <ProductSheet onClose={() => setOpened(undefined)} product={opened} store={store} />}
      {showingReviews && <Reviews onClose={() => setShowingReviews(false)} store={store} />}
    </View>
  )
}

/** What customers said about the store after their orders. */
function Reviews({ store, onClose }: { store: StoreDto; onClose: () => void }) {
  const { id } = store
  const load = useCallback(() => api(`/grocery/stores/${id}/reviews`, reviewsSchema), [id])
  const { data, error } = useLoad(load)
  return (
    <Sheet onClose={onClose} title="Ratings & reviews">
      {store.ratingCount > 0 && (
        <View style={styles.reviewTop}>
          <Label style={styles.reviewScore}>{store.rating.toFixed(1)}</Label>
          <View style={styles.reviewText}>
            <Stars size={18} value={Math.round(store.rating)} />
            <Label style={text.small}>
              {store.ratingCount} {store.ratingCount === 1 ? 'rating' : 'ratings'}
            </Label>
          </View>
        </View>
      )}
      {data ? (
        data.length === 0 ? (
          // The store page may be older than the list, so the list decides what is said here.
          <Words>
            {store.ratingCount > 0 ? 'No written reviews yet.' : 'No ratings yet. You can rate this store once your order from it is delivered.'}
          </Words>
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
          <Bone height={64} radius={14} />
          <Bone height={64} radius={14} />
        </View>
      )}
    </Sheet>
  )
}

const Stat = ({ icon, value, label }: { icon: number; value: string; label: string }) => (
  <View accessible style={styles.stat}>
    <View style={styles.statTop}>
      <Icon size={14} source={icon} tint={g.dark} />
      <Label style={styles.statValue}>{value}</Label>
    </View>
    <Label style={styles.statLabel}>{label}</Label>
  </View>
)

const styles = StyleSheet.create({
  loading: { gap: 12, padding: 16 },
  loadingRow: { flexDirection: 'row', gap: GAP },

  hero: { backgroundColor: g.lineLight, height: HERO },
  heroPhoto: { height: HERO, width: '100%' },
  heroShade: { backgroundColor: '#00000033', inset: 0, position: 'absolute' },
  heroButtons: { flexDirection: 'row', justifyContent: 'space-between', left: 16, position: 'absolute', right: 16 },
  heroEnd: { flexDirection: 'row', gap: 10 },
  // The same soft shadow as the round buttons beside it.
  roundShadow: { boxShadow: '0px 4px 10px #0000000F' },
  round: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderRadius: 22,
    boxShadow: '0px 4px 10px #0000000F',
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  tag: {
    backgroundColor: g.green,
    borderRadius: 999,
    bottom: 40,
    color: g.white,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
    position: 'absolute',
    right: 16,
  },
  tagOff: { backgroundColor: g.text },

  sheet: { backgroundColor: g.page, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -24, paddingHorizontal: 16, paddingTop: 40 },
  logo: {
    backgroundColor: g.chip,
    borderColor: g.page,
    borderRadius: 16,
    borderWidth: 3,
    boxShadow: '0px 4px 10px #0000000F',
    height: 64,
    left: 16,
    overflow: 'hidden',
    position: 'absolute',
    top: -28,
    width: 64,
  },
  logoPhoto: { height: '100%', width: '100%' },
  name: { color: g.text, fontSize: 22, fontWeight: '800', lineHeight: 28 },
  stats: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 16,
    paddingVertical: 12,
  },
  stat: { alignItems: 'center', flex: 1, gap: 2, paddingHorizontal: 4 },
  statTop: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  statValue: { color: g.text, fontSize: 14, fontWeight: '700' },
  statLabel: { color: g.sub, fontSize: 11 },
  sep: { backgroundColor: g.line, height: 28, width: 1 },
  about: {
    backgroundColor: g.white,
    borderColor: g.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    padding: 12,
  },
  aboutIcon: { alignItems: 'center', backgroundColor: g.chip, borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  aboutTitle: { color: g.sub, fontSize: 12, fontWeight: '600' },
  aboutText: { color: g.text, fontSize: 14, lineHeight: 20, marginTop: 2 },

  reviewTop: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  reviewScore: { color: g.text, fontSize: 40, fontWeight: '800', lineHeight: 46 },
  reviewText: { gap: 6 },
  review: { borderTopColor: g.line, borderTopWidth: 1, gap: 6, paddingTop: 12 },
  reviewComment: { color: g.text, fontSize: 14, lineHeight: 20 },

  body: { marginTop: 16, paddingHorizontal: 16 },
  closed: { color: g.danger, marginTop: 10 },
  heading: { color: g.text, fontSize: 18, fontWeight: '700', marginBottom: 10, marginTop: 16 },
})
