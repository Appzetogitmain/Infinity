/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { restaurantSchema } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import voice from '../../NativeVoice'
import { Icon } from '../../ui'
import { CategoryTile } from './Browse'
import { DishRow, ShopRow, ShopRowSkeleton } from './Cards'
import type { FeedDish } from './Cards'
import { useAdminChanges } from './changes'
import { Customize } from './Customize'
import { fetchCategories, fetchDishes, listen } from './feed'
import type { Category } from './feed'
import { CartBar, f, Failed, icons, Notice, Press } from './parts'
import { NotServed, Title, useNotServed } from './Shops'
import { useFood } from './store'

const shopsSchema = z.array(restaurantSchema)
const PAGE = 15

/**
 * The search page. While the box is empty it offers the categories.
 * Typing looks for dishes and restaurants by name, a tap on a category shows what is in it.
 */
export function Search({ isInFront, veg, words }: { isInFront: boolean; veg: boolean; words: string }) {
  const { top, bottom } = useSafeAreaInsets()
  const { address, back, cart, open } = useFood()
  const [query, setQuery] = useState(words)
  const [search, setSearch] = useState(words.trim())
  const [picked, setPicked] = useState<Category>()
  const [limit, setLimit] = useState(PAGE)
  const [choosing, setChoosing] = useState<FeedDish>()
  const typed = query.trim()
  const isNotServed = useNotServed(isInFront)

  const type = (text: string) => {
    setPicked(undefined)
    setQuery(text)
    setLimit(PAGE)
  }
  const pick = (category: Category) => {
    Keyboard.dismiss()
    setPicked(category)
    setQuery(category.name)
    setLimit(PAGE)
  }
  const speak = async () => {
    const heard = await listen()
    if (heard) type(heard)
  }

  // Asks the server when the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 350)
    return () => clearTimeout(timer)
  }, [typed])

  const { latitude, longitude } = address?.location ?? {}
  const place = useMemo(() => (latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }), [latitude, longitude])
  const loadCategories = useCallback(() => fetchCategories(place), [place])
  const categories = useLoad(loadCategories, 0, `food:categories:${latitude},${longitude}`)
  // "All" is for the first page.
  const offered = (categories.data ?? []).filter(({ id }) => id !== '')

  const categoryId = picked?.id ?? ''
  const load = useCallback(async () => {
    if (!categoryId && !search) return null
    const wanted: Record<string, string> = categoryId ? { categoryId } : { search }
    const asked = new URLSearchParams({
      ...(place && { latitude: String(place.latitude), longitude: String(place.longitude) }),
      ...wanted,
      ...(veg && { pureVeg: 'true' }),
    })
    const [dishes, shops] = await Promise.all([
      fetchDishes(place, { ...wanted, limit: 20, veg }),
      api(`/food/restaurants?${asked.toString()}`, shopsSchema),
    ])
    return { dishes, shops }
  }, [categoryId, place, search, veg])
  // Again and again, because restaurants open and close while the page is open.
  const found = useLoad(load, isInFront && typed ? 30_000 : 0)
  const isWaiting = found.isLoading || (!picked && search !== typed)
  const { dishes, shops } = found.data ?? { dishes: [], shops: [] }

  // What an admin changes shows at once.
  useAdminChanges(isInFront, categories.reload)
  useAdminChanges(isInFront, found.reload)

  const openShop = useCallback((id: string) => open({ name: 'restaurant', id }), [open])

  return (
    <View style={[styles.page, { paddingTop: top }]}>
      <View style={styles.header}>
        <Press accessibilityLabel="Back" hitSlop={6} onPress={back} style={styles.back}>
          <View style={styles.left}>
            <Icon size={24} source={icons.chevron} tint={f.red} />
          </View>
        </Press>
        <View style={styles.box}>
          <TextInput
            accessibilityLabel="Search"
            autoCorrect={false}
            autoFocus={words === ''}
            cursorColor={f.red}
            editable={isInFront}
            maxFontSizeMultiplier={1.2}
            maxLength={60}
            onChangeText={type}
            placeholder="Restaurant name or a dish..."
            placeholderTextColor={f.muted}
            returnKeyType="search"
            style={styles.input}
            value={query}
          />
          {query !== '' ? (
            <Press accessibilityLabel="Clear search" hitSlop={10} onPress={() => type('')}>
              <Icon size={18} source={icons.close} tint={f.sub} />
            </Press>
          ) : (
            voice && (
              <Press accessibilityLabel="Search by voice" hitSlop={10} onPress={() => void speak()}>
                <Icon size={21} source={require('../../images/mic.png')} tint={f.red} />
              </Press>
            )
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom + (cart ? 110 : 32) }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onMomentumScrollEnd={() => setLimit((now) => (now < shops.length ? now + PAGE : now))}
        onScrollEndDrag={() => setLimit((now) => (now < shops.length ? now + PAGE : now))}
        showsVerticalScrollIndicator={false}
      >
        {isNotServed ? (
          <NotServed />
        ) : typed === '' ? (
          offered.length > 0 && (
            <>
              <Title name="What's on your mind?" />
              <View style={styles.grid}>
                {offered.map((category) => (
                  <CategoryTile category={category} columns={3} isOn={false} key={category.id} onPress={() => pick(category)} />
                ))}
              </View>
            </>
          )
        ) : found.error && !isWaiting && !found.data ? (
          <Failed error={found.error} onRetry={() => void found.reload()} />
        ) : isWaiting && !dishes.length && !shops.length ? (
          <View style={styles.waitingList}>
            {[0, 1, 2].map((i) => (
              <ShopRowSkeleton key={i} />
            ))}
          </View>
        ) : !dishes.length && !shops.length ? (
          <Notice
            action={{ label: 'Clear search', onPress: () => type('') }}
            body="Try another dish or restaurant."
            icon={icons.search}
            title={`Nothing found for "${typed}"`}
          />
        ) : (
          <View style={isWaiting && styles.waiting}>
            {dishes.length > 0 && (
              <>
                <Title name="Dishes" />
                <View style={styles.list}>
                  {dishes.map((dish) => (
                    <DishRow dish={dish} key={dish.item.id} onOpen={setChoosing} />
                  ))}
                </View>
              </>
            )}
            {shops.length > 0 && (
              <>
                <Title name="Restaurants" />
                <View style={styles.list}>
                  {shops.slice(0, limit).map((shop, i) => (
                    <ShopRow index={i} key={shop.id} onOpen={openShop} shop={shop} />
                  ))}
                </View>
              </>
            )}
          </View>
        )}
      </ScrollView>

      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: f.page, flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomColor: f.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingBottom: 12,
    paddingLeft: 8,
    paddingRight: 16,
    paddingTop: 8,
  },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  left: { transform: [{ rotate: '90deg' }] },
  box: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 14,
    borderWidth: 1,
    boxShadow: '0px 2px 8px #1118270F',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    height: 47,
    paddingHorizontal: 14,
  },
  input: { color: f.text, flex: 1, fontSize: 16, height: 47, padding: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingTop: 12, rowGap: 28 },
  list: { paddingHorizontal: 16 },
  waitingList: { paddingHorizontal: 16, paddingTop: 16 },
  waiting: { opacity: 0.5 },
})
