import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLoad } from '../../kit/useLoad'
import { DishRow, ShopRow, ShopRowSkeleton } from './Cards'
import type { FeedDish } from './Cards'
import { Customize } from './Customize'
import { fetchSaved } from './feed'
import { CartBar, Chip, Chips, f, Failed, Header, icons, Notice, Skeleton } from './parts'
import { useFood } from './store'

const tabs = ['Dishes', 'Restaurants'] as const

/** The dishes and the restaurants the customer saved with the heart. */
export function Saved({ isInFront }: { isInFront: boolean }) {
  const { back, cart, isSaved, open, tabSpace } = useFood()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchSaved, 0, 'food:saved')
  const [tab, setTab] = useState<(typeof tabs)[number]>('Dishes')
  const [refreshing, setRefreshing] = useState(false)
  const [choosing, setChoosing] = useState<FeedDish>()
  const openShop = useCallback((id: string) => open({ name: 'restaurant', id }), [open])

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

  // A heart switched off here takes its row away at once.
  const dishes = data?.dishes.filter(({ item }) => isSaved('item', item.id)) ?? []
  const shops = data?.shops.filter(({ id }) => isSaved('restaurant', id)) ?? []
  const isEmpty = tab === 'Dishes' ? dishes.length === 0 : shops.length === 0

  return (
    <>
      <Header icon={icons.heart} onBack={back} title="Saved" />
      <View style={styles.rail}>
        <Chips>
          {tabs.map((name) => (
            <Chip key={name} label={name} on={name === tab} onPress={() => setTab(name)} />
          ))}
        </Chips>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + (cart ? 110 : 24) }]}
        refreshControl={
          <RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />
        }
        showsVerticalScrollIndicator={false}
      >
        {!data ? (
          error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : (
            <View accessibilityLabel="Loading" accessible>
              {[0, 1, 2].map((i) =>
                tab === 'Dishes' ? <Skeleton height={106} key={i} radius={16} style={styles.bone} /> : <ShopRowSkeleton key={i} />
              )}
            </View>
          )
        ) : isEmpty ? (
          <Notice
            action={{ label: 'Find food', onPress: back }}
            body={`Tap the heart on a ${tab === 'Dishes' ? 'dish' : 'restaurant'} to keep it here.`}
            icon={icons.heart}
            title="Nothing saved yet"
          />
        ) : tab === 'Dishes' ? (
          dishes.map((dish) => <DishRow dish={dish} key={dish.item.id} onOpen={setChoosing} />)
        ) : (
          shops.map((shop, i) => <ShopRow index={i} key={shop.id} onOpen={openShop} shop={shop} />)
        )}
      </ScrollView>
      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
    </>
  )
}

const styles = StyleSheet.create({
  rail: { paddingHorizontal: 16, paddingVertical: 10 },
  content: { paddingHorizontal: 16, paddingTop: 2 },
  bone: { marginVertical: 5 },
})
