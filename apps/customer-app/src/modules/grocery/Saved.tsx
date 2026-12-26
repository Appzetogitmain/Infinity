import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useLoad } from '../../kit/useLoad'
import { GAP, ProductCardSkeleton, ProductGrid, SellerCard, SellerCardSkeleton } from './Cards'
import { CartBar, Choice, Failed, Header, Notice, g, icons, useEndSpace } from './parts'
import { SIDE } from './Sections'
import { fetchSaved } from './shelves'
import { useGrocery } from './store'

const tabs = ['Products', 'Stores'] as const

/** The products and the stores the customer saved with the heart. */
export function Saved({ isInFront }: { isInFront: boolean }) {
  const { back, isSaved, open } = useGrocery()
  const end = useEndSpace()
  const { width } = useWindowDimensions()
  const { data, error, reload } = useLoad(fetchSaved, 0, 'grocery:saved')
  const [tab, setTab] = useState<(typeof tabs)[number]>('Products')
  const [refreshing, setRefreshing] = useState(false)
  const openStore = useCallback((id: string) => open({ name: 'store', id }), [open])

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

  // A heart switched off here takes its card away at once.
  const items = data?.products.filter(({ product }) => isSaved('product', product.id)).map((saved) => ({ ...saved, aisle: '' })) ?? []
  const stores = data?.stores.filter(({ id }) => isSaved('store', id)) ?? []
  const isEmpty = tab === 'Products' ? items.length === 0 : stores.length === 0
  const wide = width - 2 * SIDE

  return (
    <View style={styles.page}>
      <Header onBack={back} title="Saved items" />
      <View style={styles.tabs}>
        {tabs.map((name) => (
          <Choice key={name} label={name} on={name === tab} onPress={() => setTab(name)} />
        ))}
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: end }]}
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={g.green} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.list}>
          {!data ? (
            error ? (
              <Failed error={error} onRetry={() => void reload()} />
            ) : tab === 'Stores' ? (
              <View accessibilityLabel="Loading" accessible style={styles.list}>
                <SellerCardSkeleton width="100%" />
                <SellerCardSkeleton width="100%" />
              </View>
            ) : (
              <View accessibilityLabel="Loading" accessible style={styles.row}>
                {[0, 1, 2].map((i) => (
                  <ProductCardSkeleton key={i} width={(wide - 2 * GAP) / 3} />
                ))}
              </View>
            )
          ) : isEmpty ? (
            <Notice
              action={{ label: 'Find groceries', onPress: back }}
              body={`Tap the heart on a ${tab === 'Products' ? 'product' : 'store'} to keep it here.`}
              icon={icons.heart}
              title="Nothing saved yet"
            />
          ) : tab === 'Products' ? (
            <ProductGrid items={items} showStore wide={wide} />
          ) : (
            stores.map((store) => <SellerCard key={store.id} onOpen={openStore} store={store} width="100%" />)
          )}
        </View>
      </ScrollView>
      <CartBar />
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: g.white, flex: 1 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: SIDE, paddingVertical: 10 },
  content: { paddingHorizontal: SIDE, paddingTop: 4 },
  list: { gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
})
