import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, Keyboard, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLoad } from '../../kit/useLoad'
import voice from '../../NativeVoice'
import { Label } from '../../ui'
import { FilterRail, GAP, ProductCard, ProductCardSkeleton } from './Cards'
import { applyFilters, brandsOf, filterCount, findItems, itemsOf, noFilters, offersOf } from './model'
import { Arrow, CartBar, Choice, Notice, Photo, Press, SearchField, box, g, icons, text, useEndSpace } from './parts'
import { Products, SIDE, Tiles } from './Sections'
import { fetchShelves, fetchStores } from './shelves'
import { usePlace, useShop } from './shop'
import { useActions, useGrocery } from './store'
import { artOf } from './tabs'

/** Looks for products in the stores near the customer, and in up to three more that sell something like it. */
export function Search({ query: first = '' }: { query?: string }) {
  const { back, searchedFor } = useGrocery()
  const { open } = useActions()
  const { categories, near, stores } = useShop()
  const place = usePlace()
  const { top } = useSafeAreaInsets()
  const end = useEndSpace()
  const { width } = useWindowDimensions()
  const [query, setQuery] = useState(first)
  const [asked, setAsked] = useState(first.trim())
  const [filters, setFilters] = useState(noFilters)
  const wanted = query.trim()

  // The server is asked when the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setAsked(wanted), 350)
    return () => clearTimeout(timer)
  }, [wanted])
  const known = near.map(({ store }) => store.id).join()
  const loadOthers = useCallback(async () => {
    if (asked.length < 2) return []
    const sellers = await fetchStores(place, { search: asked })
    return fetchShelves(sellers.map(({ id }) => id).filter((id) => !known.includes(id)).slice(0, 3))
  }, [asked, known, place])
  const others = useLoad(loadOthers)

  const found = useMemo(() => findItems(itemsOf([...near, ...(others.data ?? [])]), wanted), [near, others.data, wanted])
  const shown = useMemo(() => applyFilters(found, filters), [filters, found])
  const has = (name: string) => name.toLowerCase().includes(wanted.toLowerCase())
  const shops = wanted ? stores.filter(({ name }) => has(name)).slice(0, 5) : []
  const aisles = wanted.length > 1 ? categories.filter(({ name }) => has(name)).slice(0, 8) : []
  const isWaiting = !found.length && (asked !== wanted || others.isLoading)

  // Words that found something, once the customer looks at the answer.
  const isFound = found.length > 0 && wanted.length > 2
  useEffect(() => {
    if (!isFound) return
    const timer = setTimeout(() => searchedFor(wanted), 1500)
    return () => clearTimeout(timer)
  }, [isFound, searchedFor, wanted])

  const look = (words: string) => {
    Keyboard.dismiss()
    setQuery(words)
    setFilters(noFilters)
  }
  const listen = async () => {
    const heard = await voice?.listen('Say a product, like milk or rice').catch(() => undefined)
    if (heard?.[0]) look(heard[0])
  }
  const wide = Math.floor((width - 2 * SIDE - 2 * GAP) / 3)
  return (
    <View style={styles.page}>
      <View style={[styles.top, { paddingTop: top + 8 }]}>
        <SearchField
          isNew={first === ''}
          label="Search for atta, dal, coke and more"
          onBack={back}
          onChange={setQuery}
          onSubmit={() => wanted.length > 1 && searchedFor(wanted)}
          onVoice={voice ? () => void listen() : undefined}
          value={query}
        />
      </View>
      {wanted === '' ? (
        <Ideas end={end} onLook={look} />
      ) : (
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
            ) : (
              <Notice
                action={{ label: 'Clear search', onPress: () => setQuery('') }}
                body="Check the spelling or try another word."
                icon={icons.search}
                title={`Nothing found for "${wanted}"`}
              />
            )
          }
          ListHeaderComponent={
            <View style={styles.head}>
              {shops.map(({ area, city, deliveryMinutes, id, image, isOpen, name }) => (
                <Press accessibilityLabel={`${name}, store`} key={id} onPress={() => open({ id, name: 'store' })} style={styles.shop}>
                  <Photo icon={icons.store} style={styles.shopPhoto} uri={image} />
                  <View style={box.fill}>
                    <Label adjustsFontSizeToFit={false} style={text.strong}>
                      {name}
                    </Label>
                    <Label adjustsFontSizeToFit={false} style={text.small}>
                      {[area || city, isOpen ? `${deliveryMinutes} mins` : 'Closed now'].filter(Boolean).join(' · ')}
                    </Label>
                  </View>
                  <Arrow size={16} tint={g.sub} to="right" />
                </Press>
              ))}
              {aisles.length > 0 && (
                <ScrollView contentContainerStyle={styles.aisles} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
                  {aisles.map(({ id, name }) => (
                    <Choice icon={icons.grid} key={id} label={name} onPress={() => open({ id, name: 'aisle' })} />
                  ))}
                </ScrollView>
              )}
              {found.length > 1 && <FilterRail onChange={setFilters} value={filters} />}
              {found.length > 0 && (
                <Label accessibilityLiveRegion="polite" style={styles.count}>
                  {`${shown.length} ${shown.length === 1 ? 'result' : 'results'} for "${wanted}"`}
                </Label>
              )}
            </View>
          }
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.grid, { paddingBottom: end }]}
          data={shown}
          initialNumToRender={9}
          keyExtractor={({ product }) => product.id}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          numColumns={3}
          renderItem={({ item }) => <ProductCard item={item} showStore={item.store.id !== near[0]?.store.id} width={wide} />}
          showsVerticalScrollIndicator={false}
        />
      )}
      <CartBar />
    </View>
  )
}

/** Before the first letter: what was searched last, the brands, the categories and the offers. */
function Ideas({ end, onLook }: { end: number; onLook: (words: string) => void }) {
  const { forgetSearches, searched } = useGrocery()
  const { categories, items } = useShop()
  const brands = brandsOf(items).slice(0, 10)
  const mains = categories.filter(({ parentId }) => !parentId).slice(0, 8)
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: end }} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {searched.length > 0 && (
        <>
          <View style={styles.line}>
            <Label accessibilityRole="header" style={styles.title}>
              Recent searches
            </Label>
            <Press accessibilityLabel="Clear recent searches" hitSlop={10} onPress={forgetSearches}>
              <Label style={styles.clear}>Clear</Label>
            </Press>
          </View>
          <View style={styles.choices}>
            {searched.map((words) => (
              <Choice icon={icons.clock} key={words} label={words} onPress={() => onLook(words)} />
            ))}
          </View>
        </>
      )}
      {brands.length > 0 && (
        <>
          <View style={styles.line}>
            <Label accessibilityRole="header" style={styles.title}>
              Brands near you
            </Label>
          </View>
          <View style={styles.choices}>
            {brands.map(({ name }) => (
              <Choice icon={icons.find} key={name} label={name} onPress={() => onLook(name)} />
            ))}
          </View>
        </>
      )}
      <Tiles aisles={mains.map((category) => ({ ...category, art: artOf(category.name) }))} title="Shop by category" />
      <Products isRow items={offersOf(items)} title="Today’s best offers" />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: g.white, flex: 1 },
  top: { borderBottomColor: g.line, borderBottomWidth: 1, paddingBottom: 9, paddingHorizontal: SIDE },
  head: { gap: 10, marginHorizontal: -SIDE },
  shop: { alignItems: 'center', borderBottomColor: g.line, borderBottomWidth: 1, flexDirection: 'row', gap: 12, marginHorizontal: SIDE, paddingBottom: 10 },
  shopPhoto: { backgroundColor: g.lineLight, borderRadius: 10, height: 44, width: 44 },
  aisles: { gap: 8, paddingHorizontal: SIDE },
  count: { color: g.text, fontSize: 14, fontWeight: '700', paddingHorizontal: SIDE },
  grid: { flexGrow: 1, paddingHorizontal: SIDE, paddingTop: 12, rowGap: 22 },
  row: { gap: GAP },
  bones: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, rowGap: 22 },

  line: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 11, marginTop: 20, paddingHorizontal: SIDE },
  title: { color: g.text, fontSize: 16, fontWeight: '800', lineHeight: 21 },
  clear: { color: g.green, fontSize: 13, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: SIDE },
})
