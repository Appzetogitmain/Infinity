/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useState } from 'react'
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodCategorySchema, foodOrderSchema, restaurantSchema } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Icon, Label, color } from '../../ui'
import { describeStatus, isLive } from './model'
import type { Shop } from './model'
import { CartBar, Chip, Chips, Failed, IconButton, Loading, Notice, Photo, Words, box, icons, text } from './parts'
import { useFood } from './store'
import { useLoad } from './useLoad'

const shopsSchema = z.array(restaurantSchema)
const categoriesSchema = z.array(foodCategorySchema)
const ordersSchema = z.array(foodOrderSchema)
const fetchCategories = () => api('/food/categories', categoriesSchema)

/** The first page: address, search, categories and the restaurants that deliver there. */
export function Browse({ isInFront }: { isInFront: boolean }) {
  const { top, bottom } = useSafeAreaInsets()
  const { address, cart, open, onClose } = useFood()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [openOnly, setOpenOnly] = useState(false)
  const [vegOnly, setVegOnly] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Asks the server when the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])

  const { latitude, longitude } = address?.location ?? {}
  const fetchShops = useCallback(() => {
    const filters = {
      ...(latitude === undefined ? {} : { latitude: String(latitude), longitude: String(longitude) }),
      ...(search && { search }),
      ...(categoryId && { categoryId }),
      ...(vegOnly && { pureVeg: 'true' }),
    }
    const wanted = Object.entries(filters).map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    return api(`/food/restaurants?${wanted.join('&')}`, shopsSchema)
  }, [latitude, longitude, search, categoryId, vegOnly])

  const shops = useLoad(fetchShops)
  const categories = useLoad(fetchCategories)
  const shown = shops.data?.filter((shop) => !openOnly || shop.isOpen) ?? []
  const filtered = Boolean(search || categoryId || openOnly || vegOnly)
  const clear = () => {
    setQuery('')
    setSearch('')
    setCategoryId('')
    setOpenOnly(false)
    setVegOnly(false)
  }

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([shops.reload(), categories.reload()])
    setRefreshing(false)
  }

  return (
    <View style={box.fill}>
      <View style={[styles.top, { paddingTop: top + 8 }]}>
        <View style={box.row}>
          <IconButton icon={icons.chevron} label="Back to home" onPress={onClose} style={styles.back} />
          <Pressable
            accessibilityLabel={`Deliver to ${address?.line ?? 'no address yet'}. Change`}
            accessibilityRole="button"
            onPress={() => open({ name: 'addresses' })}
            style={box.fill}
          >
            <View style={styles.place}>
              <Icon size={17} source={icons.pin} tint={color.purple} />
              <Label style={styles.placeName}>{address ? address.label || 'Deliver to' : 'Add address'}</Label>
              <Icon size={15} source={icons.chevron} tint={color.textMuted} />
            </View>
            <Label numberOfLines={1} style={text.small}>
              {address ? `${address.line}, ${address.city}` : 'See who delivers to you'}
            </Label>
          </Pressable>
          <IconButton icon={icons.receipt} label="Your orders" onPress={() => open({ name: 'orders' })} />
        </View>
        <View style={styles.search}>
          <Icon size={20} source={icons.search} tint={color.textMuted} />
          <TextInput
            accessibilityLabel="Search restaurants and dishes"
            cursorColor={color.purple}
            editable={isInFront}
            maxFontSizeMultiplier={1.2}
            maxLength={60}
            onChangeText={setQuery}
            placeholder="Search restaurants and dishes"
            placeholderTextColor={color.textMuted}
            returnKeyType="search"
            style={styles.searchInput}
            value={query}
          />
          {query !== '' && (
            <IconButton icon={icons.close} label="Clear search" onPress={() => setQuery('')} style={styles.clear} />
          )}
        </View>
      </View>

      <FlatList
        ListEmptyComponent={
          shops.error ? (
            <Failed error={shops.error} onRetry={() => void shops.reload()} />
          ) : shops.isLoading ? (
            <Loading />
          ) : filtered ? (
            <Notice action={{ label: 'Clear filters', onPress: clear }} icon={icons.search} title="No restaurant matches" />
          ) : (
            <Notice
              action={address && { label: 'Change address', onPress: () => open({ name: 'addresses' }) }}
              body={address ? 'No restaurant delivers to this address yet.' : 'Please check again soon.'}
              icon={icons.store}
              title="No restaurants yet"
            />
          )
        }
        ListHeaderComponent={
          <View style={styles.lead}>
            {!filtered && (
              <View style={styles.promo}>
                <Image source={require('../../images/banner-food.jpg')} style={styles.promoArt} />
                <Label style={styles.promoTitle}>Hungry?</Label>
                <Words style={styles.promoText}>Fresh food from restaurants near you</Words>
              </View>
            )}
            {(categories.data?.length ?? 0) > 0 && (
              <>
                <Label style={text.title}>What are you in the mood for?</Label>
                <Chips>
                  {categories.data?.map((category) => (
                    <Pressable
                      accessibilityLabel={category.name}
                      accessibilityRole="button"
                      accessibilityState={{ selected: category.id === categoryId }}
                      key={category.id}
                      onPress={() => setCategoryId(category.id === categoryId ? '' : category.id)}
                      style={styles.category}
                    >
                      <Photo
                        style={[styles.categoryPhoto, category.id === categoryId && styles.categoryOn]}
                        uri={category.image}
                      />
                      <Label style={styles.categoryName}>{category.name}</Label>
                    </Pressable>
                  ))}
                </Chips>
              </>
            )}
            <Chips>
              <Chip label="All" on={!openOnly && !vegOnly} onPress={() => (setOpenOnly(false), setVegOnly(false))} />
              <Chip label="Open now" on={openOnly} onPress={() => setOpenOnly(!openOnly)} />
              <Chip label="Pure veg" on={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
            </Chips>
            {shown.length > 0 && (
              <Label style={text.title}>
                {filtered ? `${shown.length} found` : address ? 'Restaurants near you' : 'Restaurants'}
              </Label>
            )}
          </View>
        }
        contentContainerStyle={[box.content, { paddingBottom: bottom + (cart ? 100 : 24) }]}
        data={shown}
        keyExtractor={(shop) => shop.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl colors={[color.purple]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={color.purple} />
        }
        renderItem={({ item }) => <ShopCard onPress={() => open({ name: 'restaurant', id: item.id })} shop={item} />}
      />
      {isInFront && <LiveOrder />}
      <CartBar />
    </View>
  )
}

function ShopCard({ shop, onPress }: { shop: Shop; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={`${shop.name}, ${shop.isOpen ? 'open' : shop.closedReason}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.shop, pressed && styles.pressed]}
    >
      <View>
        <Photo style={[styles.cover, !shop.isOpen && styles.closedPhoto]} uri={shop.coverImage} />
        {!shop.isOpen && <Label style={styles.closed}>Closed</Label>}
      </View>
      <View style={styles.shopText}>
        <View style={box.between}>
          <Label adjustsFontSizeToFit={false} style={[styles.shopName, box.fill]}>
            {shop.name}
          </Label>
          {shop.isPureVeg && <Label style={styles.pureVeg}>Pure veg</Label>}
        </View>
        <Label adjustsFontSizeToFit={false} style={text.body}>
          {shop.cuisines.join(', ') || shop.area || shop.city}
        </Label>
        {shop.isOpen ? (
          <ShopFacts shop={shop} />
        ) : (
          <Words style={styles.reason}>{shop.closedReason}</Words>
        )}
      </View>
    </Pressable>
  )
}

/** How long the kitchen needs and how far it is. */
export const ShopFacts = ({ shop }: { shop: Shop }) => (
  <View style={styles.facts}>
    <Icon size={14} source={icons.clock} tint={color.purple} />
    <Label style={styles.fact}>Ready in about {shop.prepMinutes} min</Label>
    {shop.distanceKm !== null && (
      <>
        <Icon size={15} source={icons.bike} tint={color.purple} />
        <Label style={styles.fact}>{shop.distanceKm.toFixed(1)} km</Label>
      </>
    )}
  </View>
)

const fetchLive = async () => (await api('/food/orders?limit=5', ordersSchema)).find((order) => isLive(order.status))

/** The order that is on its way, one tap from its page. */
function LiveOrder() {
  const { cart, open } = useFood()
  const { bottom } = useSafeAreaInsets()
  const { data: order } = useLoad(fetchLive, 20_000)
  if (!order) return null
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open({ name: 'order', id: order.id })}
      style={({ pressed }) => [styles.live, { bottom: bottom + (cart ? 80 : 12) }, pressed && styles.pressed]}
    >
      <Icon size={22} source={icons.bike} tint={color.purple} />
      <View style={box.fill}>
        <Label style={text.strong}>{order.restaurant.name}</Label>
        <Label style={text.small}>{describeStatus(order.status)}</Label>
      </View>
      <Label style={styles.track}>Track</Label>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  top: {
    backgroundColor: color.white,
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    gap: 10,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  back: { transform: [{ rotate: '90deg' }] },
  place: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  placeName: { color: color.text, flexShrink: 1, fontSize: 16, fontWeight: '800' },
  search: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    paddingLeft: 14,
    paddingRight: 4,
  },
  searchInput: { color: color.text, flex: 1, fontSize: 14.5, height: 48, padding: 0 },
  clear: { backgroundColor: 'transparent' },

  lead: { gap: 14 },
  promo: { borderRadius: 20, height: 128, justifyContent: 'center', overflow: 'hidden' },
  promoArt: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  promoTitle: { color: color.white, fontSize: 24, fontWeight: '800', marginLeft: 18, width: '42%' },
  promoText: { color: '#E9E0FF', marginLeft: 18, width: '42%' },

  category: { alignItems: 'center', gap: 5, width: 72 },
  categoryPhoto: { borderColor: color.white, borderRadius: 34, borderWidth: 2.5, height: 68, width: 68 },
  categoryOn: { borderColor: color.purple },
  categoryName: { color: color.text, fontSize: 12, fontWeight: '600' },

  shop: {
    backgroundColor: color.white,
    borderRadius: 20,
    boxShadow: '0px 4px 14px #503CB41F',
    overflow: 'hidden',
  },
  cover: { height: 148, width: '100%' },
  closedPhoto: { opacity: 0.45 },
  closed: {
    backgroundColor: color.error,
    borderRadius: 9,
    color: color.white,
    fontSize: 11.5,
    fontWeight: '700',
    left: 12,
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 3,
    position: 'absolute',
    top: 12,
  },
  shopText: { gap: 3, padding: 14 },
  shopName: { color: color.text, fontSize: 17, fontWeight: '800' },
  pureVeg: {
    backgroundColor: '#E5F7EF',
    borderRadius: 8,
    color: '#0B7A4B',
    fontSize: 11.5,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  reason: { color: color.error },
  facts: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 4 },
  fact: { color: color.navy, fontSize: 12.5, fontWeight: '600', marginRight: 8 },

  live: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    boxShadow: '0px 6px 18px #503CB433',
    flexDirection: 'row',
    gap: 12,
    left: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    position: 'absolute',
    right: 16,
  },
  track: { color: color.purple, fontSize: 14, fontWeight: '700' },
})
