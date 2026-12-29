import { useCallback, useState } from 'react'
import { Alert, FlatList, Linking, RefreshControl, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { diningPlaceSchema } from '@shared/contracts/food/dining'
import type { DiningPlaceDto } from '@shared/contracts/food/dining'
import { z } from 'zod'
import { api } from '../../api'
import { Icon, Label } from '../../ui'
import { useLoad } from '../../kit/useLoad'
import { BookingCard, useTables } from './Booking'
import { useAdminChanges } from './changes'
import { distanceOf, ratingOf } from './model'
import type { Shop } from './model'
import { CartBar, f, Failed, Header, icons, Notice, Photo, Press, SearchBox, SkeletonList, Words } from './parts'
import { useFood } from './store'
import { isDue, isOpenTable } from './tables'

const placesSchema = z.array(diningPlaceSchema)

export const mapLink = ({ location }: Pick<Shop, 'location'>) => `https://www.google.com/maps/dir/?api=1&destination=${location.latitude},${location.longitude}`
export const showWay = (shop: Shop) =>
  void Linking.openURL(mapLink(shop)).catch(() => Alert.alert('Could not open the map', shop.addressLine))

/** The page of the bar at the bottom for eating out: the tables this customer booked, then every restaurant that takes bookings. */
export function Dining({ isInFront }: { isInFront: boolean }) {
  const { address, back, cart, open, tabSpace } = useFood()
  const { bottom } = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const { latitude, longitude } = address?.location ?? {}
  const load = useCallback(
    () => api(`/food/dining${latitude === undefined ? '' : `?latitude=${latitude}&longitude=${longitude}`}`, placesSchema),
    [latitude, longitude]
  )
  const { data, error, isLoading, reload } = useLoad(load, isInFront ? 30_000 : 0, `food:dining:${latitude},${longitude}`)
  const tables = useTables(isInFront)
  useAdminChanges(isInFront, reload)
  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([reload(), tables.reload()])
    setRefreshing(false)
  }

  const wanted = query.trim().toLowerCase()
  const places = (data ?? []).filter(({ restaurant: { name, area, cuisines } }) => [name, area, ...cuisines].join(' ').toLowerCase().includes(wanted))

  return (
    <>
      <Header onBack={back} title="Dining" />
      <FlatList
        ListEmptyComponent={
          isLoading ? (
            <SkeletonList heights={[230, 230]} />
          ) : error && !data ? (
            <Failed error={error} onRetry={() => void reload()} />
          ) : wanted ? (
            <Notice action={{ label: 'Clear search', onPress: () => setQuery('') }} body="Try another name, area or food." icon={icons.search} title="No restaurants found" />
          ) : (
            <Notice body="Please check again soon." icon={icons.store} title="No restaurants take table bookings yet" />
          )
        }
        ListHeaderComponent={
          <View style={styles.lead}>
            {tables.data?.filter((booking) => isOpenTable(booking) && !isDue(booking)).map((booking) => (
              <BookingCard booking={booking} key={booking.id} onOpen={() => open({ name: 'booking', id: booking.id })} />
            ))}
            <Words>Eat out today. Find a place, see its photos and pick a table.</Words>
            <SearchBox editable={isInFront} label="Search a restaurant or an area" onChange={setQuery} value={query} />
          </View>
        }
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + (cart ? 110 : 24) }]}
        data={places}
        keyExtractor={({ restaurant }) => restaurant.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />}
        renderItem={({ item }) => <Place onOpen={() => open({ name: 'table', id: item.restaurant.id })} place={item} />}
        showsVerticalScrollIndicator={false}
      />
      <CartBar />
    </>
  )
}

/** One restaurant on a card: a wide photo with its rating, what it is and where, and the two things to do. */
function Place({ place: { restaurant: shop, dining }, onOpen }: { place: DiningPlaceDto; onOpen: () => void }) {
  const where = [shop.addressLine, shop.area, shop.city].filter(Boolean).join(', ')
  return (
    <View style={styles.place}>
      <Press accessibilityLabel={`${shop.name}, ${where}`} onPress={onOpen}>
        <Photo icon={icons.store} style={styles.photo} uri={dining.coverImage || shop.coverImage} />
        <View style={styles.rate}>
          <Icon size={11} source={icons.star} tint={f.white} />
          <Label style={styles.rateText}>{ratingOf(dining)}</Label>
        </View>
        <View style={styles.words}>
          <Label adjustsFontSizeToFit={false} style={styles.name}>
            {shop.name}
          </Label>
          <Label adjustsFontSizeToFit={false} style={styles.line}>
            {[...(shop.isPureVeg ? ['Pure Veg'] : []), ...shop.cuisines].join(' • ')}
          </Label>
          <View style={styles.where}>
            <Icon size={13} source={icons.pin} tint={f.red} />
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.line, styles.fill]}>
              {where}
            </Label>
            {shop.distanceKm !== null && <Label style={styles.km}>{distanceOf(shop.distanceKm)}</Label>}
          </View>
        </View>
      </Press>
      <View style={styles.buttons}>
        <Press accessibilityLabel={`Book a table at ${shop.name}`} onPress={onOpen} style={[styles.button, styles.fill]}>
          <Icon size={15} source={icons.utensils} tint={f.white} />
          <Label style={styles.buttonText}>Book table</Label>
        </Press>
        <Press accessibilityLabel={`Directions to ${shop.name}`} onPress={() => showWay(shop)} style={[styles.button, styles.way]}>
          <Icon size={18} source={icons.locate} tint={f.red} />
        </Press>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: 18, paddingHorizontal: 16, paddingTop: 4 },
  lead: { gap: 12 },
  place: { backgroundColor: f.white, borderColor: f.line, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  photo: { height: 180, width: '100%' },
  rate: {
    alignItems: 'center',
    backgroundColor: f.rate,
    borderRadius: 8,
    flexDirection: 'row',
    gap: 3,
    height: 24,
    paddingHorizontal: 8,
    position: 'absolute',
    right: 12,
    top: 12,
  },
  rateText: { color: f.white, fontSize: 11.5, fontWeight: '700' },
  words: { gap: 2, padding: 14, paddingBottom: 12 },
  name: { color: f.text, fontSize: 17, fontWeight: '700', lineHeight: 23 },
  line: { color: f.sub, fontSize: 12.5, lineHeight: 18 },
  where: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 4 },
  km: { color: f.text, fontSize: 12.5, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: 10, paddingBottom: 14, paddingHorizontal: 14 },
  button: {
    alignItems: 'center',
    backgroundColor: f.red,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 7,
    height: 46,
    justifyContent: 'center',
  },
  way: { backgroundColor: f.tint, width: 46 },
  buttonText: { color: f.white, fontSize: 14, fontWeight: '700' },
})
