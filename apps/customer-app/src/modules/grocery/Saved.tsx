import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ProductDto, StoreDto } from '@shared/contracts/grocery'
import { useLoad } from '../../kit/useLoad'
import { GAP, ProductCardSkeleton, ProductGrid, ProductSheet, SellerCard, SellerCardSkeleton } from './Cards'
import { CartBar, Chip, Failed, Header, Notice, box, g, icons } from './parts'
import { fetchSaved } from './shelves'
import { useGrocery } from './store'

const tabs = ['Products', 'Stores'] as const

/** The products and the stores the customer saved with the heart. */
export function Saved({ isInFront }: { isInFront: boolean }) {
  const { back, cart, isSaved, open, tabSpace } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchSaved, 0, 'grocery:saved')
  const [tab, setTab] = useState<(typeof tabs)[number]>('Products')
  const [wide, setWide] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [opened, setOpened] = useState<{ product: ProductDto; store: StoreDto }>()
  const openStore = useCallback((id: string) => open({ name: 'store', id }), [open])
  const openProduct = useCallback((product: ProductDto, store: StoreDto) => setOpened({ product, store }), [])

  // A heart tapped on a page opened from here shows when the customer comes back.
  const wasInFront = useRef(true)
  useEffect(() => {
    if (isInFront && !wasInFront.current) void reload()
    wasInFront.current = isInFront
  }, [isInFront, reload])

  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  const storeOf = useMemo(() => new Map(data?.products.map(({ product, store }) => [product.id, store])), [data])
  // A heart switched off here takes its card away at once.
  const products = data?.products.map(({ product }) => product).filter(({ id }) => isSaved('product', id)) ?? []
  const stores = data?.stores.filter(({ id }) => isSaved('store', id)) ?? []
  const isEmpty = tab === 'Products' ? products.length === 0 : stores.length === 0
  const half = Math.floor((wide - GAP) / 2)

  return (
    <View style={box.page}>
      <Header icon={icons.heart} onBack={back} title="Saved" />
      <View>
        <ScrollView contentContainerStyle={box.chips} horizontal showsHorizontalScrollIndicator={false}>
          {tabs.map((name) => (
            <Chip key={name} label={name} on={name === tab} onPress={() => setTab(name)} />
          ))}
        </ScrollView>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + (cart ? 110 : 24) }]}
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={g.green} />}
        showsVerticalScrollIndicator={false}
      >
        <View onLayout={(event) => setWide(event.nativeEvent.layout.width)} style={styles.list}>
          {!data ? (
            error ? (
              <Failed error={error} onRetry={() => void reload()} />
            ) : tab === 'Stores' ? (
              <View accessibilityLabel="Loading" accessible style={styles.list}>
                <SellerCardSkeleton width="100%" />
                <SellerCardSkeleton width="100%" />
              </View>
            ) : (
              wide > 0 && (
                <View accessibilityLabel="Loading" accessible style={styles.row}>
                  <ProductCardSkeleton width={half} />
                  <ProductCardSkeleton width={half} />
                </View>
              )
            )
          ) : isEmpty ? (
            <Notice
              action={{ label: 'Find groceries', onPress: back }}
              body={`Tap the heart on a ${tab === 'Products' ? 'product' : 'store'} to keep it here.`}
              icon={icons.heart}
              title="Nothing saved yet"
            />
          ) : tab === 'Products' ? (
            <ProductGrid columns={2} onOpen={openProduct} products={products} showStore storeOf={(product) => storeOf.get(product.id)} wide={wide} />
          ) : (
            stores.map((store) => <SellerCard key={store.id} onOpen={openStore} store={store} width="100%" />)
          )}
        </View>
      </ScrollView>
      <CartBar />
      {opened && <ProductSheet onClose={() => setOpened(undefined)} product={opened.product} store={opened.store} />}
    </View>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 2 },
  list: { gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
})
