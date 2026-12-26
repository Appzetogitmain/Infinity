import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { CategoryDto } from '@shared/contracts/grocery'
import { useLoad } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'
import { FilterRail, GAP, ProductCard, ProductCardSkeleton } from './Cards'
import { applyFilters, filterCount, groupAisles, itemsOf, noFilters, under } from './model'
import type { Aisle } from './model'
import { AislePicture, Bone, CartBar, Failed, Header, Notice, Press, box, g, icons, useEndSpace } from './parts'
import { SIDE, Tiles } from './Sections'
import { fetchShelves, fetchStores } from './shelves'
import { NEAR, usePlace, useShop } from './shop'
import { useGrocery } from './store'
import { artOf } from './tabs'
import { Screen } from './Top'

const withArt = <T extends { name: string }>(category: T) => ({ ...category, art: artOf(category.name) })

/** The tab "Categories": all the admin made, under their headings. */
export function Categories({ isInFront }: { isInFront: boolean }) {
  const { categories, error, isLoading, reload } = useShop()
  const groups = useMemo(() => groupAisles(categories.filter(({ parentId }) => !parentId).map(withArt)), [categories])
  return (
    <Screen isInFront={isInFront}>
      {groups.map(({ title, aisles }) => (
        <Tiles aisles={aisles} key={title} title={title} />
      ))}
      {groups.length === 0 &&
        (error ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : isLoading ? (
          <View accessibilityLabel="Loading" accessible style={styles.loading}>
            {Array.from({ length: 12 }, (_, i) => (
              <Bone height={90} key={i} radius={12} width="22.8%" />
            ))}
          </View>
        ) : (
          <Notice body="New ones show up here at once." icon={icons.grid} title="No categories yet" />
        ))}
    </Screen>
  )
}

/** Where one can go on to from a category: to those below the same main one, or else to its neighbours under the same heading. */
function railOf(categories: CategoryDto[], id: string): Aisle[] {
  const here = categories.find((category) => category.id === id)
  const main = here?.parentId ? categories.find((category) => category.id === here.parentId) : here
  if (!main) return []
  const below = categories.filter(({ parentId }) => parentId === main.id)
  if (below.length) return [{ ...withArt(main), name: 'All' }, ...below.map(withArt)]
  const mains = categories.filter(({ parentId }) => !parentId)
  return (groupAisles(mains).find(({ aisles }) => aisles.includes(main))?.aisles ?? [main]).map(withArt)
}

/** What the stores near the customer sell in one category, with its neighbours at the left side. */
export function AislePage({ id: first }: { id: string }) {
  const { back, open, sawAisle } = useGrocery()
  const { categories, isLoading, near } = useShop()
  const place = usePlace()
  const end = useEndSpace()
  const { width } = useWindowDimensions()
  const [id, setId] = useState(first)
  const [filters, setFilters] = useState(noFilters)
  const rail = useMemo(() => railOf(categories, first), [categories, first])
  const aisle = rail.find((one) => one.id === id)
  const title = categories.find((category) => category.id === id)?.name ?? aisle?.name ?? 'Category'

  // Stores further away, or closed now, can have it too.
  const known = near.map(({ store }) => store.id).join()
  const loadMore = useCallback(async () => {
    const sellers = await fetchStores(place, { categoryId: id })
    return fetchShelves(sellers.map((store) => store.id).filter((storeId) => !known.includes(storeId)).slice(0, NEAR))
  }, [id, known, place])
  const more = useLoad(loadMore, 0, `grocery:aisle:${id}:${known}`)

  const sold = useMemo(() => {
    const ids = under(categories, id)
    return itemsOf([...near, ...(more.data ?? [])]).filter((item) => ids.has(item.product.categoryId))
  }, [categories, id, more.data, near])
  const shown = useMemo(() => applyFilters(sold, filters), [filters, sold])
  const count = sold.length
  const isWaiting = !count && (isLoading || more.isLoading)

  // The first page offers to go on with it.
  const isReal = aisle !== undefined
  useEffect(() => {
    if (isReal && count) sawAisle({ count, id })
  }, [count, id, isReal, sawAisle])

  const hasRail = rail.length > 1
  const columns = hasRail ? 2 : 3
  const wide = Math.floor((width - (hasRail ? RAIL : 0) - 2 * SIDE - (columns - 1) * GAP) / columns)
  const choose = (next: string) => {
    setId(next)
    setFilters(noFilters)
  }
  return (
    <View style={styles.page}>
      <Header
        about={count ? `${count} ${count === 1 ? 'product' : 'products'} near you` : undefined}
        onBack={back}
        right={
          <Press accessibilityLabel="Search" hitSlop={6} onPress={() => open({ name: 'search' })} style={styles.find}>
            <Icon size={20} source={icons.find} tint={g.text} />
          </Press>
        }
        title={title}
      />
      <View style={styles.columns}>
        {hasRail && (
          <ScrollView accessibilityRole="tablist" contentContainerStyle={{ paddingBottom: end }} showsVerticalScrollIndicator={false} style={styles.rail}>
            {rail.map((one) => {
              const isOn = one.id === id
              return (
                <Press accessibilityLabel={one.name} accessibilityRole="tab" accessibilityState={{ selected: isOn }} key={one.id} onPress={() => choose(one.id)} style={styles.stop}>
                  <View style={[styles.stopPicture, isOn && styles.stopPictureOn]}>
                    <AislePicture aisle={one} fit={styles.stopArt} style={styles.whole} />
                  </View>
                  <Label adjustsFontSizeToFit={false} numberOfLines={3} style={[styles.stopName, isOn && styles.stopNameOn]}>
                    {one.name}
                  </Label>
                  {isOn && <View style={styles.mark} />}
                </Press>
              )
            })}
          </ScrollView>
        )}
        <View style={box.fill}>
          {count > 1 && <FilterRail onChange={setFilters} value={filters} />}
          <FlatList
            ListEmptyComponent={
              isWaiting ? (
                <View accessibilityLabel="Loading" accessible style={styles.bones}>
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <ProductCardSkeleton key={i} width={wide} />
                  ))}
                </View>
              ) : filterCount(filters) > 0 ? (
                <Notice action={{ label: 'Clear filters', onPress: () => setFilters(noFilters) }} title="No products match" />
              ) : more.error ? (
                <Failed error={more.error} onRetry={() => void more.reload()} />
              ) : (
                <Notice action={{ label: 'Go back', onPress: back }} body="Stores near you do not sell this yet. New products show up here at once." title="Nothing here yet" />
              )
            }
            columnWrapperStyle={styles.row}
            contentContainerStyle={[styles.grid, { paddingBottom: end }]}
            data={shown}
            initialNumToRender={8}
            key={`${id}-${columns}`}
            keyExtractor={({ product }) => product.id}
            numColumns={columns}
            renderItem={({ item }) => <ProductCard item={item} showStore={item.store.id !== near[0]?.store.id} width={wide} />}
            showsVerticalScrollIndicator={false}
          />
        </View>
      </View>
      <CartBar />
    </View>
  )
}

/** How wide the row of neighbours is. */
const RAIL = 84

const styles = StyleSheet.create({

  whole: { height: '100%', width: '100%' },
  loading: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: SIDE, paddingTop: 24, rowGap: 43 },

  page: { backgroundColor: g.white, flex: 1 },
  find: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  columns: { flex: 1, flexDirection: 'row' },
  rail: { borderRightColor: g.line, borderRightWidth: 1, flexGrow: 0, width: RAIL },
  stop: { alignItems: 'center', paddingBottom: 9, paddingHorizontal: 5, paddingTop: 11 },
  stopPicture: { backgroundColor: g.chip, borderRadius: 27, height: 54, overflow: 'hidden', width: 54 },
  stopPictureOn: { backgroundColor: '#DDF3DF', transform: [{ scale: 1.08 }] },
  stopArt: { bottom: -4, height: '112%', left: '-6%', position: 'absolute', width: '112%' },
  stopName: { color: g.sub, fontSize: 11.5, fontWeight: '500', letterSpacing: 0, lineHeight: 14, marginTop: 6, textAlign: 'center' },
  stopNameOn: { color: g.text, fontWeight: '700' },
  mark: { backgroundColor: g.green, borderBottomRightRadius: 5, borderTopRightRadius: 5, bottom: 8, left: 0, position: 'absolute', top: 8, width: 4 },

  grid: { flexGrow: 1, paddingHorizontal: SIDE, paddingTop: 12, rowGap: 22 },
  row: { gap: GAP },
  bones: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, rowGap: 22 },
})
