import { useCallback, useMemo, useState } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Label } from '../../ui'
import { useLoad } from '../../kit/useLoad'
import { AddButton, budgets } from './Cards'
import type { FeedDish } from './Cards'
import { Customize } from './Customize'
import { fetchDishes } from './feed'
import type { DishKind } from './feed'
import { lowestPrice, offOf, rupees } from './model'
import { Arrow, CartBar, f, Failed, FoodMark, icons, Notice, Photo, Press, SearchBox, Skeleton } from './parts'
import { useFood } from './store'

const kinds: Record<DishKind, { title: string; icon: number; hint: string; empty: string }> = {
  popular: { title: 'Popular Dishes', icon: icons.utensils, hint: 'Search popular dishes', empty: 'Dishes from open restaurants will show up here.' },
  deals: { title: 'Best Deals', icon: icons.coupon, hint: 'Search deals', empty: 'Discounted dishes will show up here. Check back soon.' },
  budget: { title: 'Pocket Friendly', icon: icons.wallet, hint: 'Search budget dishes', empty: 'Nothing is that cheap right now. Try a higher budget.' },
  store99: { title: '99 Store', icon: icons.wallet, hint: 'Search the 99 Store', empty: 'Nothing is in the 99 Store right now.' },
}

/** All the dishes behind a row of the first page: "Popular Dishes" or "Pocket Friendly". */
export function DishList({ kind, isInFront }: { kind: DishKind; isInFront: boolean }) {
  const { address, back, cart } = useFood()
  const { top, bottom } = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [budget, setBudget] = useState(149)
  const [choosing, setChoosing] = useState<FeedDish>()
  const { title, icon, hint, empty } = kinds[kind]
  const { latitude, longitude } = address?.location ?? {}
  const load = useCallback(
    () =>
      fetchDishes(latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }, {
        kind,
        limit: 60,
        maxPaise: kind === 'budget' ? budget * 100 : undefined,
      }),
    [budget, kind, latitude, longitude]
  )
  const { data, error, isLoading, reload } = useLoad(load)
  const dishes = useMemo(() => data ?? [], [data])

  // Two cards in a row. An odd number gets an empty place, so the last card keeps its width.
  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    const list: (FeedDish | null)[] = dishes.filter(({ item, shop }) => `${item.name} ${shop.name}`.toLowerCase().includes(wanted))
    return list.length % 2 ? [...list, null] : list
  }, [dishes, query])

  return (
    <View style={styles.page}>
      <FlatList
        ListEmptyComponent={
          error && !data ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : isLoading ? (
            <View accessibilityLabel={`Loading ${title}`} accessible style={styles.row}>
              <Skeleton height={230} style={styles.cell} />
              <Skeleton height={230} style={styles.cell} />
            </View>
          ) : query.trim() ? (
            <Notice action={{ label: 'Clear search', onPress: () => setQuery('') }} body="Try another name." icon={icons.search} title="No dishes found" />
          ) : (
            <Notice body={empty} icon={icon} title="Nothing here yet" />
          )
        }
        ListHeaderComponent={
          <View style={styles.lead}>
            <View style={styles.head}>
              <Press accessibilityLabel="Back" hitSlop={6} onPress={back} style={styles.back}>
                <Arrow tint={f.text} to="left" />
              </Press>
              <Icon size={20} source={icon} tint={f.dark} />
              <Label accessibilityRole="header" style={styles.title}>
                {title}
              </Label>
            </View>
            <SearchBox editable={isInFront} label={hint} onChange={setQuery} value={query} />
            {kind === 'budget' && (
              <ScrollView contentContainerStyle={styles.chips} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
                {budgets.map((amount) => (
                  <Press
                    accessibilityLabel={`Under ${amount} rupees`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: amount === budget }}
                    key={amount}
                    onPress={() => setBudget(amount)}
                    style={[styles.chip, amount === budget && styles.chipOn]}
                  >
                    <Label style={[styles.chipText, amount === budget && styles.chipTextOn]}>Under ₹{amount}</Label>
                  </Press>
                ))}
              </ScrollView>
            )}
          </View>
        }
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + (cart ? 110 : 32), paddingTop: top + 8 }]}
        data={isLoading && !query ? [] : shown}
        keyExtractor={(dish, i) => dish?.item.id ?? `empty-${i}`}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        numColumns={2}
        renderItem={({ item: dish }) =>
          dish ? (
            <View style={styles.card}>
              <Press accessibilityLabel={`${dish.item.name}, details`} onPress={() => setChoosing(dish)}>
                <Photo style={styles.photo} uri={dish.item.image} />
                <View style={styles.mark}>
                  <FoodMark type={dish.item.foodType} />
                </View>
                {offOf(dish.item) > 0 && <Label style={styles.off}>{offOf(dish.item)}% OFF</Label>}
              </Press>
              <View style={styles.body}>
                <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.name}>
                  {dish.item.name}
                </Label>
                <View style={styles.shop}>
                  <Icon size={12} source={icons.store} tint={f.sub} />
                  <Label adjustsFontSizeToFit={false} style={styles.shopName}>
                    {dish.shop.name}
                  </Label>
                </View>
                <View style={styles.priceRow}>
                  <Label style={styles.price}>
                    {dish.item.variants.length > 0 && 'From '}
                    {rupees(lowestPrice(dish.item))}
                  </Label>
                  {offOf(dish.item) > 0 && <Label style={styles.mrp}>{rupees(dish.item.mrpPaise)}</Label>}
                </View>
                <View style={styles.add}>
                  <AddButton dish={dish} onChoose={setChoosing} />
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.cell} />
          )
        }
        showsVerticalScrollIndicator={false}
      />
      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: f.page, flex: 1 },
  content: { gap: 12, paddingHorizontal: 16 },
  lead: { gap: 12, marginBottom: 2 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  back: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderRadius: 22,
    boxShadow: '0px 4px 10px #0000000F',
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  title: { color: f.text, flex: 1, fontSize: 24, fontWeight: '700' },
  bleed: { flexGrow: 0, marginHorizontal: -16 },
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
  chipOn: { backgroundColor: f.red, borderColor: f.red },
  chipText: { color: f.text, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: f.white },

  row: { gap: 12 },
  cell: { flexBasis: '40%', flexGrow: 1 },
  card: {
    backgroundColor: f.white,
    borderRadius: 16,
    boxShadow: '0px 4px 10px #00000014',
    flexBasis: '40%',
    flexGrow: 1,
    overflow: 'hidden',
  },
  photo: { height: 120, width: '100%' },
  mark: { backgroundColor: f.white, borderRadius: 4, left: 8, padding: 1.5, position: 'absolute', top: 8 },
  body: { padding: 10 },
  name: { color: f.text, fontSize: 14, fontWeight: '600', lineHeight: 18, minHeight: 36 },
  shop: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 },
  shopName: { color: f.sub, flex: 1, fontSize: 11 },
  priceRow: { alignItems: 'baseline', flexDirection: 'row', gap: 6, marginTop: 6 },
  price: { color: f.dark, fontSize: 16, fontWeight: '700' },
  mrp: { color: f.muted, fontSize: 12, textDecorationLine: 'line-through' },
  off: {
    backgroundColor: f.red,
    borderRadius: 10,
    color: f.white,
    fontSize: 11,
    fontWeight: '700',
    left: 8,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
    position: 'absolute',
    top: 32,
  },
  add: { alignItems: 'flex-start', marginTop: 8 },
})
