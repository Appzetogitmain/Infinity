import { useCallback, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ProductDto } from '@shared/contracts/grocery'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Appear, Label } from '../../ui'
import { ProductSheet, SellerCard, SellerCardSkeleton } from './Cards'
import { canBuy, matches, packOf } from './model'
import { Arrow, Bone, CartBar, Chip, Failed, Header, Notice, Photo, Press, SearchBox, box, g, icons, text } from './parts'
import { fetchShelf, fetchStores } from './shelves'
import { useGrocery } from './store'

/** Every store that delivers to the address: "View All" of Top Sellers. */
export function Sellers({ isInFront }: { isInFront: boolean }) {
  const { address, back, cart, open } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const { latitude, longitude } = address?.location ?? {}
  const load = useCallback(() => fetchStores(latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }), [latitude, longitude])
  const { data, error, reload } = useLoad(load)

  const wanted = query.trim().toLowerCase()
  const shown = useMemo(
    () =>
      [...(data ?? [])]
        .filter((store) => `${store.name} ${store.area}`.toLowerCase().includes(wanted))
        .sort((a, b) => Number(b.isOpen) - Number(a.isOpen)),
    [data, wanted]
  )
  const openStore = useCallback((id: string) => open({ name: 'store', id }), [open])
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  return (
    <View style={box.page}>
      <Header icon={icons.store} onBack={back} title="Top Sellers" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + (cart ? 110 : 32) }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={g.green} />}
        showsVerticalScrollIndicator={false}
      >
        <SearchBox editable={isInFront} label="Search sellers" onChange={setQuery} value={query} />
        {!data ? (
          error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : (
            [0, 1, 2].map((i) => <SellerCardSkeleton key={i} width="100%" />)
          )
        ) : shown.length === 0 ? (
          <Notice
            action={wanted ? { label: 'Clear search', onPress: () => setQuery('') } : { label: 'Refresh', onPress: () => void reload() }}
            body={wanted ? 'Try another name.' : 'Grocery sellers that deliver to you will show up here.'}
            icon={icons.store}
            title={wanted ? 'No sellers found' : 'No sellers near you yet'}
          />
        ) : (
          shown.map((store, i) => (
            <Appear delay={Math.min(i, 6) * 40} key={store.id}>
              <SellerCard onOpen={openStore} store={store} width="100%" />
            </Appear>
          ))
        )}
      </ScrollView>
      <CartBar />
    </View>
  )
}

const shades = ['#15803D', '#B45309', '#1D4ED8', '#BE185D', '#6D28D9', '#0F766E']

/** The categories of one store, three in a row, with a way to its whole shelf. */
export function Categories({ isInFront }: { isInFront: boolean }) {
  const { address, back, cart, open, tabSpace } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const [wide, setWide] = useState(0)
  const [query, setQuery] = useState('')
  const [chosenId, setChosenId] = useState('')
  const [opened, setOpened] = useState<ProductDto>()
  const { latitude, longitude } = address?.location ?? {}
  const loadStores = useCallback(
    () => fetchStores(latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }),
    [latitude, longitude]
  )
  const stores = useLoad(loadStores, 0, `grocery:stores:${latitude},${longitude}`)
  const sellers = useMemo(() => [...(stores.data ?? [])].sort((a, b) => Number(b.isOpen) - Number(a.isOpen)), [stores.data])
  const storeId = chosenId || sellers[0]?.id || ''
  const loadShelf = useCallback(() => (storeId ? fetchShelf(storeId) : Promise.resolve(undefined)), [storeId])
  const shelf = useLoad(loadShelf, 0, storeId && `grocery:shelf:${storeId}`)

  const wanted = query.trim().toLowerCase()
  const products = useMemo(() => shelf.data?.products ?? [], [shelf.data])
  const cards = useMemo(() => {
    const categories = shelf.data?.categories ?? []
    const mainOf = new Map(categories.map((c) => [c.id, c.parentId ?? c.id]))
    return categories
      .filter((c) => !c.parentId)
      .map((category) => {
        const inside = products.filter((product) => mainOf.get(product.categoryId) === category.id)
        return { ...category, count: inside.length, photo: category.image || inside.find((product) => product.image)?.image || '' }
      })
      .filter(({ count, name }) => count > 0 && name.toLowerCase().includes(wanted))
  }, [products, shelf.data, wanted])
  const found = wanted ? products.filter((product) => product.isAvailable && matches(product, wanted)).slice(0, 12) : []
  const photos = products.filter((product) => product.image).slice(0, 3)
  const store = shelf.data?.store
  const isLoading = (stores.isLoading && !stores.data) || (storeId !== '' && shelf.isLoading)
  const side = wide ? Math.floor((wide - 20) / 3) : 0

  return (
    <View style={box.page}>
      <Header icon={icons.grid} onBack={back} title="Categories" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + (cart ? 110 : 32) }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View onLayout={(event) => setWide(event.nativeEvent.layout.width)}>
          {store && !isLoading && (
            <Label style={styles.sub}>
              {cards.length} categories · {products.length} products
            </Label>
          )}
          <SearchBox editable={isInFront} label="Search categories or products" onChange={setQuery} value={query} />
        </View>

        {sellers.length > 1 && (
          <ScrollView contentContainerStyle={box.chips} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={box.bleed}>
            {sellers.map(({ id, name }) => (
              <Chip key={id} label={name} on={id === storeId} onPress={() => setChosenId(id)} />
            ))}
          </ScrollView>
        )}

        {isLoading ? (
          <View accessibilityLabel="Loading categories" accessible style={styles.grid}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Bone height={side + 44} key={i} radius={22} width={side || 100} />
            ))}
          </View>
        ) : stores.error && !stores.data ? (
          <Failed error={stores.error} onRetry={() => void stores.reload()} />
        ) : shelf.error && !store ? (
          <Failed error={shelf.error} onRetry={() => void shelf.reload()} />
        ) : !store ? (
          <Notice body="Products will show up here soon." title="No categories yet" />
        ) : (
          <>
            {!wanted && (
              <Press accessibilityLabel={`Shop all ${products.length} products`} onPress={() => open({ name: 'store', id: store.id })} style={styles.banner}>
                <View style={box.fill}>
                  <Label style={styles.bannerTitle}>Shop all products</Label>
                  <Label style={styles.bannerText}>
                    {products.length} items from {store.name}
                  </Label>
                </View>
                <View style={styles.bannerPhotos}>
                  {photos.map((product, i) => (
                    <Photo icon={icons.basket} key={product.id} style={[styles.bannerPhoto, i > 0 && styles.overlap, { zIndex: 3 - i }]} uri={product.image} />
                  ))}
                </View>
                <Arrow tint={g.white} to="right" />
              </Press>
            )}

            {cards.length === 0 && found.length === 0 ? (
              <Notice
                action={{ label: 'Clear search', onPress: () => setQuery('') }}
                body={`No category or product matches "${query.trim()}".`}
                icon={icons.search}
                title="Nothing found"
              />
            ) : (
              <View style={styles.grid}>
                {cards.map((category, i) => {
                  const shade = shades[i % shades.length]
                  return (
                    <Appear delay={Math.min(i, 8) * 40} key={category.id}>
                      <Press
                        accessibilityLabel={`${category.name}, ${category.count} products`}
                        onPress={() => open({ name: 'store', id: store.id, categoryId: category.id })}
                        style={[styles.card, { width: side }]}
                      >
                        <Photo icon={icons.basket} style={{ backgroundColor: `${shade}1A`, height: side, width: side }} uri={category.photo} />
                        <View style={styles.cardBody}>
                          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.cardName}>
                            {category.name}
                          </Label>
                          <Label style={[styles.cardCount, { color: shade }]}>{category.count} items</Label>
                        </View>
                      </Press>
                    </Appear>
                  )
                })}
              </View>
            )}

            {found.length > 0 && (
              <>
                <Label style={styles.section}>PRODUCTS</Label>
                {found.map((product) => {
                  const pack = packOf(product)
                  return (
                    <Press accessibilityLabel={`${product.name}, details`} key={product.id} onPress={() => setOpened(product)} style={styles.product}>
                      <Photo icon={icons.basket} style={[styles.productPhoto, !canBuy(product) && styles.faded]} uri={product.image} />
                      <View style={box.fill}>
                        <Label adjustsFontSizeToFit={false} style={text.strong}>
                          {product.name}
                        </Label>
                        <Label style={text.small}>{pack?.label}</Label>
                      </View>
                      {pack && <Label style={styles.productPrice}>{rupees(pack.pricePaise)}</Label>}
                    </Press>
                  )
                })}
              </>
            )}
          </>
        )}
      </ScrollView>
      <CartBar />
      {opened && store && <ProductSheet onClose={() => setOpened(undefined)} product={opened} store={store} />}
    </View>
  )
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16, paddingTop: 4 },
  faded: { opacity: 0.45 },
  sub: { color: g.sub, fontSize: 13, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  banner: {
    alignItems: 'center',
    backgroundColor: g.green,
    borderRadius: 22,
    boxShadow: '0px 4px 10px #0000000F',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerTitle: { color: g.white, fontSize: 16, fontWeight: '800' },
  bannerText: { color: '#FFFFFFE6', fontSize: 12, marginTop: 2 },
  bannerPhotos: { alignItems: 'center', flexDirection: 'row' },
  bannerPhoto: { backgroundColor: g.lineLight, borderColor: g.white, borderRadius: 20, borderWidth: 2, height: 40, width: 40 },
  overlap: { marginLeft: -14 },
  card: { backgroundColor: g.white, borderColor: g.lineLight, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  cardBody: { minHeight: 56, padding: 8 },
  cardName: { color: g.text, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  cardCount: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  section: { color: g.sub, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, marginTop: 4 },
  product: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.lineLight,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 64,
    padding: 8,
  },
  productPhoto: { backgroundColor: g.chip, borderRadius: 10, height: 48, width: 48 },
  productPrice: { color: g.text, fontSize: 14, fontWeight: '800' },
})
