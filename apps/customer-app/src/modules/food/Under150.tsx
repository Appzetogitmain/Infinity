import { useCallback, useMemo, useState } from 'react'
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Label } from '../../ui'
import { useLoad } from '../../kit/useLoad'
import { CornerAdd } from './Cards'
import type { FeedDish } from './Cards'
import { useAdminChanges } from './changes'
import { Customize } from './Customize'
import { fetchDishes } from './feed'
import { byShop, distanceOf, lowestPrice, offOf, ratingOf, rupees, timeOf } from './model'
import { Arrow, CartBar, Chip, Chips, f, Failed, FoodMark, Header, icons, Notice, Photo, Press, Skeleton } from './parts'
import { NotServed, useNotServed } from './Shops'
import { useFood } from './store'

const TOP = 150
const prices = [TOP, 100, 50]
/** The height of the photo of a dish. */
const PHOTO = 104

/** The page of the bar at the bottom with every dish that costs less than ₹150, under the name of its restaurant. */
export function Under150({ isInFront }: { isInFront: boolean }) {
  const { address, back, cart, open, tabSpace } = useFood()
  const { bottom } = useSafeAreaInsets()
  const [price, setPrice] = useState(TOP)
  const [vegOnly, setVegOnly] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [choosing, setChoosing] = useState<FeedDish>()
  const { latitude, longitude } = address?.location ?? {}
  // ponytail: the server gives at most 60 dishes, the dearest first. More than that needs pages on the server.
  const load = useCallback(
    () =>
      fetchDishes(latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }, {
        kind: 'budget',
        limit: 60,
        maxPaise: price * 100 - 1,
        veg: vegOnly || undefined,
      }),
    [latitude, longitude, price, vegOnly]
  )
  const { data, error, isLoading, reload } = useLoad(load, isInFront ? 30_000 : 0, `food:under:${latitude},${longitude}|${price}|${vegOnly}`)
  useAdminChanges(isInFront, reload)
  const isNotServed = useNotServed(isInFront)
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  const shops = useMemo(() => byShop(data ?? []), [data])
  const isFiltered = price !== TOP || vegOnly

  return (
    <>
      <Header onBack={back} title={`Under ₹${TOP}`} />
      <FlatList
        ListEmptyComponent={
          isNotServed ? (
            <NotServed />
          ) : isLoading ? (
            <View accessibilityLabel="Loading dishes" accessible style={styles.row}>
              <Skeleton height={160} style={styles.cell} />
              <Skeleton height={160} style={styles.cell} />
            </View>
          ) : error ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : isFiltered ? (
            <Notice
              action={{ label: 'Show all', onPress: () => (setPrice(TOP), setVegOnly(false)) }}
              body={`Nothing${vegOnly ? ' vegetarian' : ''} costs less than ₹${price} right now.`}
              icon={icons.coupon}
              title="No dishes found"
            />
          ) : (
            <Notice body="Dishes from open restaurants show up here." icon={icons.coupon} title="Nothing here yet" />
          )
        }
        ListHeaderComponent={
          <Chips>
            {prices.map((amount) => (
              <Chip key={amount} label={amount === TOP ? 'All' : `Under ₹${amount}`} on={amount === price} onPress={() => setPrice(amount)} />
            ))}
            <Chip label="Veg only" on={vegOnly} onPress={() => setVegOnly(!vegOnly)} />
          </Chips>
        }
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + (cart ? 110 : 24) }]}
        data={isLoading ? [] : shops}
        keyExtractor={([{ shop }]) => shop.id}
        refreshControl={<RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />}
        renderItem={({ item: dishes }) => <ShopDishes dishes={dishes} onChoose={setChoosing} onOpen={() => open({ name: 'restaurant', id: dishes[0].shop.id })} />}
        showsVerticalScrollIndicator={false}
      />
      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
    </>
  )
}

/** The name of a restaurant, which opens its menu, and its dishes below it in one line that scrolls sideways. */
function ShopDishes({ dishes, onChoose, onOpen }: { dishes: FeedDish[]; onChoose: (dish: FeedDish) => void; onOpen: () => void }) {
  const { shop } = dishes[0]
  const about = [timeOf(shop), ...(shop.distanceKm === null ? [] : [distanceOf(shop.distanceKm)])].join(' • ')
  return (
    <View style={styles.shop}>
      <Press accessibilityLabel={`${shop.name}, ${shop.rating ? `rated ${ratingOf(shop)}` : 'new'}, ${about}, open the menu`} onPress={onOpen} style={styles.head}>
        <View style={styles.fill}>
          <Label adjustsFontSizeToFit={false} style={styles.name}>
            {shop.name}
          </Label>
          <View style={styles.facts}>
            <Icon size={11} source={icons.star} tint={f.rate} />
            <Label adjustsFontSizeToFit={false} style={styles.about}>
              {ratingOf(shop)} • {about}
            </Label>
          </View>
        </View>
        <Arrow tint={f.sub} to="right" />
      </Press>
      <ScrollView contentContainerStyle={styles.dishes} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
        {dishes.map((dish) => (
          <Dish dish={dish} key={dish.item.id} onChoose={onChoose} />
        ))}
      </ScrollView>
    </View>
  )
}

/** A dish, plain on the page: the photo with "add" in its corner, the name and the price. */
function Dish({ dish, onChoose }: { dish: FeedDish; onChoose: (dish: FeedDish) => void }) {
  const { item } = dish
  const off = offOf(item)
  return (
    <View style={styles.dish}>
      <Press accessibilityLabel={`${item.name}, ${rupees(lowestPrice(item))}, details`} onPress={() => onChoose(dish)}>
        <Photo style={styles.photo} uri={item.image} />
        <View style={styles.mark}>
          <FoodMark type={item.foodType} />
        </View>
        <Label adjustsFontSizeToFit={false} style={styles.dishName}>
          {item.name}
        </Label>
        <View style={styles.prices}>
          <Label style={styles.price}>
            {item.variants.length > 0 && 'From '}
            {rupees(lowestPrice(item))}
          </Label>
          {off > 0 && <Label style={styles.mrp}>{rupees(item.mrpPaise)}</Label>}
          {off > 0 && <Label style={styles.off}>{off}% OFF</Label>}
        </View>
      </Press>
      {/* Beside the dish, not in it: a screen reader cannot reach a button inside a button. */}
      <View pointerEvents="box-none" style={styles.corner}>
        <CornerAdd dish={dish} onChoose={onChoose} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: 20, paddingHorizontal: 16, paddingTop: 4 },
  shop: { gap: 10 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  name: { color: f.text, fontSize: 18, fontWeight: '700', lineHeight: 24 },
  facts: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  about: { color: f.sub, flex: 1, fontSize: 12.5, lineHeight: 18 },
  bleed: { flexGrow: 0, marginHorizontal: -16 },
  dishes: { gap: 12, paddingHorizontal: 16 },
  dish: { width: 140 },
  photo: { borderRadius: 14, height: PHOTO, width: 140 },
  mark: { backgroundColor: f.white, borderRadius: 4, left: 8, padding: 1.5, position: 'absolute', top: 8 },
  corner: { height: PHOTO, left: 0, position: 'absolute', right: 0, top: 0 },
  dishName: { color: f.text, fontSize: 13.5, fontWeight: '600', lineHeight: 18, marginTop: 7 },
  prices: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 1 },
  price: { color: f.dark, fontSize: 14, fontWeight: '700', lineHeight: 19 },
  mrp: { color: f.muted, fontSize: 11.5, textDecorationLine: 'line-through' },
  off: { color: f.success, fontSize: 11, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12 },
  cell: { flexBasis: '40%', flexGrow: 1 },
})
