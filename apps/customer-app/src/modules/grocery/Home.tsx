/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, ScrollView, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import type { Banner } from '../../kit/look'
import { useLoad } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'
import { ProductCardSkeleton } from './Cards'
import { Deals } from './Deals'
import { groupAisles, mainAisles, offersOf, under } from './model'
import type { Item } from './model'
import { AislePicture, Banners, Failed, Later, Notice, Press, g, icons, wash } from './parts'
import { Cards, Products, SIDE, Tiles, Title } from './Sections'
import { fetchCampaigns } from './shelves'
import { useShop } from './shop'
import { useActions, useGrocery } from './store'
import { allTab, artOf, tabOf } from './tabs'
import type { TopTab } from './tabs'
import { Screen } from './Top'

type Mains = ReturnType<typeof mainAisles>

/** The first page: "All" and a tab for each main category of the admin, each with its own colours. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { categories, error, isLoading, items, reload, stores } = useShop()
  const { address, onLocation } = useGrocery()
  const [key, setKey] = useState('all')
  const mains = useMemo(() => mainAisles(categories, items), [categories, items])
  const tabs = useMemo(() => [allTab, ...mains.map((main) => tabOf(main, main.items.map(({ product }) => product.name)))], [mains])
  const tab = tabs.find((one) => one.key === key) ?? tabs[0]!
  const isNowhere = !isLoading && !stores.length
  return (
    <Screen isInFront={isInFront} onTab={(next) => setKey(next.key)} tab={tab} tabs={tabs}>
      <Arrive key={tab.key}>
        {error ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : (
          <>
            {isNowhere && (
              <Notice
                action={{ label: address ? 'Change address' : 'Add your address', onPress: onLocation }}
                body={address ? 'No store delivers to this address yet.' : 'Then you see the stores that deliver to you.'}
                icon={icons.store}
                title="No store near you yet"
              />
            )}
            {tab.isCategory ? <OneCategory mains={mains} tab={tab} /> : <All isPlain={isNowhere} mains={mains} />}
          </>
        )}
        <Later>
          <View accessibilityLabel="Infinity. Daily needs, delivered fast." accessible style={styles.end}>
            <Label adjustsFontSizeToFit={false} numberOfLines={3} style={styles.endText}>
              Daily needs,{'\n'}delivered fast
            </Label>
            <Label style={styles.endName}>Infinity</Label>
          </View>
        </Later>
      </Arrive>
    </Screen>
  )
}

/** The page of a tab comes in softly, while the header changes its colours. */
function Arrive({ children }: { children: ReactNode }) {
  const shown = useAnimatedValue(0)
  useEffect(() => {
    Animated.timing(shown, { duration: 220, toValue: 1, useNativeDriver: true }).start()
  }, [shown])
  return <Animated.View style={{ opacity: shown }}>{children}</Animated.View>
}

/* ---------- The tab "All" ---------- */

/** The height of the banners for a width of 1, as in Food. */
const BANNER = 492 / 1080
/** They come after the first one until the admin has made some. */
const ownBanners = [
  { id: 'treats', image: require('./images/banner-treats.webp'), label: 'Treats and snacks. Chocolates, biscuits and sweets.' },
  { id: 'kitchen', image: require('./images/banner-kitchen.webp'), label: 'Stock up your kitchen. Staples, dairy and drinks.' },
]

function All({ mains, isPlain }: { mains: Mains; /** Without the offers: nothing is sold here. */ isPlain: boolean }) {
  const { banners, items, near, shelf } = useShop()
  const { open } = useActions()
  const { width } = useWindowDimensions()
  const campaigns = useLoad(fetchCampaigns, 60_000, 'grocery:campaigns').data ?? []
  const groups = useMemo(() => groupAisles(mains.map((aisle) => ({ ...aisle, art: artOf(aisle.name) }))), [mains])

  const toStore = (id: string) => () => open({ id, name: 'store' })
  const strip: Banner[] = [
    { id: 'hero', image: require('./images/banner-hero.webp'), label: 'Fresh groceries. Fruits, dairy, snacks and more.' },
    ...(banners.length
      ? banners.map(({ id, image, linkId, linkType, title }): Banner => ({
          id,
          image,
          label: title,
          ...(linkId !== null && linkType !== 'none' && { onPress: () => open({ id: linkId, name: linkType === 'store' ? 'store' : 'aisle' }) }),
        }))
      : ownBanners.map((banner): Banner => ({ ...banner, ...(shelf && { onPress: toStore(shelf.store.id) }) }))),
  ]

  return (
    <>
      <View style={wash(allTab.under!)}>
        {/* As high as the strip from the start: the strip has to measure its width before it shows. */}
        <View style={[styles.banners, { minHeight: Math.round((width - 2 * SIDE) * BANNER) }]}>
          <Banners banners={strip} dots={false} ratio={BANNER} round={14} />
        </View>
        {campaigns.map(({ id, title, endTime }) => (
          <View key={id} style={styles.campaign}>
            <Label adjustsFontSizeToFit={false} style={styles.campaignTitle}>
              {title}
            </Label>
            <Label style={styles.campaignEnd}>Today until {endTime}</Label>
          </View>
        ))}
        {!isPlain && (
          <>
            <Deals mains={mains} />
            <Offers items={items} />
          </>
        )}
      </View>
      <Later>
        <Continue />
        {groups.map(({ title, aisles }) => (
          <Tiles aisles={aisles} key={title} title={title} />
        ))}
        <Later>
          {sectionsOf(mains, items, near).map(({ id, title, about, sold, storeId }) => (
            <Products about={about} items={sold} key={id} onAll={storeId ? toStore(storeId) : () => open({ id, name: 'aisle' })} title={title} />
          ))}
        </Later>
      </Later>
    </>
  )
}

/** The products under their titles: the nearest store by category, then what the next ones have. */
function sectionsOf(mains: Mains, items: Item[], near: ReturnType<typeof useShop>['near']) {
  const [main, ...others] = near.map(({ store }) => store)
  if (!main) return []
  const about = `From ${main.name} · ${main.deliveryMinutes} mins`
  const large = mains.map((aisle) => ({ about, id: aisle.id, sold: aisle.items.filter(({ store }) => store.id === main.id), storeId: '', title: aisle.name })).filter(({ sold }) => sold.length > 2)
  const rest = items.filter((item) => item.store.id === main.id && !large.some(({ sold }) => sold.includes(item)))
  return [
    ...large,
    { about, id: 'rest', sold: rest, storeId: main.id, title: large.length ? 'More picks for you' : 'Picks for you' },
    ...others.slice(0, 4).map((store) => ({
      about: [store.area || store.city, `${store.deliveryMinutes} mins`].filter(Boolean).join(' · '),
      id: store.id,
      sold: items.filter((item) => item.store.id === store.id),
      storeId: store.id,
      title: store.name,
    })),
  ]
}

function Offers({ items }: { items: Item[] }) {
  const { isLoading, shelf } = useShop()
  const { open } = useActions()
  if (isLoading) return <Loading />
  return <Products about="The biggest discounts near you" isRow items={offersOf(items)} onAll={shelf && (() => open({ id: shelf.store.id, name: 'store', offers: true }))} title="Today’s best offers" />
}

function Loading() {
  const { width } = useWindowDimensions()
  const wide = Math.floor((width - 2 * SIDE - 24) / 3)
  return (
    <View accessibilityLabel="Loading" accessible style={styles.loading}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <ProductCardSkeleton key={i} width={wide} />
      ))}
    </View>
  )
}

/** The categories the customer looked at, as the admin has them now. */
function Continue() {
  const { forgetAisle, open, seen } = useGrocery()
  const { categories } = useShop()
  const found = seen.flatMap(({ id, count }) => categories.filter((category) => category.id === id).map((category) => ({ ...category, count })))
  if (!found.length) return null
  return (
    <View>
      <Title title="Continue browsing for" />
      <ScrollView contentContainerStyle={styles.seenRow} horizontal showsHorizontalScrollIndicator={false}>
        {found.map(({ id, name, image, count }) => (
          <View key={id}>
            <Press accessibilityLabel={`${name}, ${count} products`} onPress={() => open({ id, name: 'aisle' })} style={styles.seen}>
              <View style={styles.seenTile}>
                <AislePicture aisle={{ art: artOf(name), image }} style={styles.whole} />
              </View>
              <Label adjustsFontSizeToFit={false} style={styles.seenName}>
                {name}
              </Label>
              <Label style={styles.seenCount}>
                {count} {count === 1 ? 'product' : 'products'}
              </Label>
            </Press>
            <View pointerEvents="none" style={styles.seenTag}>
              <Icon size={13} source={icons.eye} tint={g.text} />
              <Label adjustsFontSizeToFit={false} style={styles.seenTagText}>
                Viewed
              </Label>
            </View>
            <Press accessibilityLabel={`Remove ${name}`} hitSlop={8} onPress={() => forgetAisle(id)} style={styles.seenClose}>
              <Icon size={11} source={icons.close} tint={g.text} />
            </Press>
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

/* ---------- The tab of a category ---------- */

function OneCategory({ tab, mains }: { tab: TopTab; mains: Mains }) {
  const { categories, isLoading, items, shelf } = useShop()
  const { open } = useActions()
  const sold = mains.find(({ id }) => id === tab.key)?.items ?? []
  const below = categories.filter(({ parentId }) => parentId === tab.key).map((category) => ({ ...category, art: artOf(category.name) }))
  const offers = offersOf(sold)
  const toAll = (id: string) => () => open({ id, name: 'aisle' })
  if (isLoading) return <Loading />
  return (
    <>
      <View style={tab.under && wash(tab.under)}>
        {below.length > 0 && <Cards aisles={below} title="Shop by category" />}
        {offers.length > 2 ? (
          <Products about={`The biggest discounts in ${tab.label}`} isRow items={offers} title="Top deals" />
        ) : (
          <Products about="Near you" items={sold} onAll={toAll(tab.key)} title={tab.label} />
        )}
      </View>
      <Later>
        {below.map(({ id, name }) => {
          const ids = under(categories, id)
          return <Products items={sold.filter(({ product }) => ids.has(product.categoryId))} key={id} onAll={toAll(id)} title={name} />
        })}
        {offers.length > 2 && <Products about="Near you" items={sold} max={12} onAll={toAll(tab.key)} title={`All in ${tab.label}`} />}
        {!sold.length && (
          <Products
            about={`No store near you sells ${tab.label} yet`}
            items={offersOf(items)}
            onAll={shelf && (() => open({ id: shelf.store.id, name: 'store', offers: true }))}
            title="Meanwhile, today’s best offers"
          />
        )}
      </Later>
    </>
  )
}

const styles = StyleSheet.create({
  whole: { height: '100%', width: '100%' },
  banners: { paddingHorizontal: SIDE, paddingTop: 10 },
  campaign: { alignItems: 'center', backgroundColor: g.white, borderRadius: 12, flexDirection: 'row', gap: 8, marginHorizontal: SIDE, marginTop: 10, paddingHorizontal: 12, paddingVertical: 10 },
  campaignTitle: { color: g.text, flex: 1, fontSize: 14, fontWeight: '800' },
  campaignEnd: { color: g.sub, fontSize: 12, fontWeight: '600' },
  loading: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: SIDE, paddingTop: 20, rowGap: 22 },

  seenRow: { gap: 13, paddingHorizontal: SIDE },
  seen: { backgroundColor: g.white, borderColor: '#E8EAF0', borderRadius: 11, borderWidth: 1, height: 172, padding: 3, width: 122 },
  seenTile: { backgroundColor: '#F2ECFF', borderRadius: 8, height: 116, overflow: 'hidden' },
  seenTag: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderRadius: 11,
    flexDirection: 'row',
    gap: 3,
    height: 21,
    left: 6,
    paddingHorizontal: 6,
    position: 'absolute',
    top: 6,
    width: 84,
  },
  seenTagText: { color: g.text, flex: 1, fontSize: 10, fontWeight: '600', letterSpacing: 0.1 },
  seenClose: { alignItems: 'center', backgroundColor: g.white, borderRadius: 11, height: 21, justifyContent: 'center', position: 'absolute', right: 6, top: 6, width: 21 },
  seenName: { color: g.text, fontSize: 13, fontWeight: '700', letterSpacing: 0.1, lineHeight: 18, marginTop: 7, paddingHorizontal: 7 },
  seenCount: { color: g.text, fontSize: 11, letterSpacing: 0.2, lineHeight: 15, marginTop: 1, paddingHorizontal: 7 },

  end: { gap: 8, marginTop: 40, paddingBottom: 26, paddingHorizontal: SIDE + 4 },
  endText: { color: '#D5D8E0', fontSize: 34, fontWeight: '800', letterSpacing: -0.3, lineHeight: 39 },
  endName: { color: '#C3C8D3', fontSize: 15, fontWeight: '700' },
})
