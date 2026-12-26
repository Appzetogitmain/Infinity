import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { Appear } from '../../ui'
import { SellerCard, SellerCardSkeleton } from './Cards'
import { CartBar, Failed, Header, Notice, SearchField, box, g, icons, useEndSpace } from './parts'
import { useShop } from './shop'
import { useGrocery } from './store'

/** Every store that delivers to the address: "All stores" on the first page. */
export function Sellers() {
  const { back, open } = useGrocery()
  const { error, isLoading, reload, stores } = useShop()
  const end = useEndSpace()
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const wanted = query.trim().toLowerCase()
  const shown = stores.filter((store) => `${store.name} ${store.area}`.toLowerCase().includes(wanted))
  const openStore = useCallback((id: string) => open({ name: 'store', id }), [open])
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  return (
    <View style={box.page}>
      <Header about={stores.length ? `${stores.length} deliver to you` : undefined} onBack={back} title="All stores" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: end }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={g.green} />}
        showsVerticalScrollIndicator={false}
      >
        <SearchField label="Search stores" onChange={setQuery} value={query} />
        {isLoading ? (
          [0, 1, 2].map((i) => <SellerCardSkeleton key={i} width="100%" />)
        ) : error && !stores.length ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : shown.length === 0 ? (
          <Notice
            action={wanted ? { label: 'Clear search', onPress: () => setQuery('') } : { label: 'Refresh', onPress: () => void reload() }}
            body={wanted ? 'Try another name.' : 'Stores that deliver to you will show up here.'}
            icon={icons.store}
            title={wanted ? 'No stores found' : 'No stores near you yet'}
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

const styles = StyleSheet.create({
  content: { gap: 14, padding: 12 },
})
