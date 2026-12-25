import { useCallback, useState } from 'react'
import { Alert, FlatList, Linking, RefreshControl, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { restaurantSchema } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Icon, Label } from '../../ui'
import { useLoad } from '../../kit/useLoad'
import { useAdminChanges } from './changes'
import { distanceOf, ratingOf } from './model'
import type { Shop } from './model'
import { CartBar, f, Failed, Header, icons, Notice, Photo, Press, SearchBox, SkeletonList, Words } from './parts'
import { useFood } from './store'

const shopsSchema = z.array(restaurantSchema)

const showWay = ({ addressLine, location }: Shop) =>
  void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${location.latitude},${location.longitude}`).catch(() =>
    Alert.alert('Could not open the map', addressLine)
  )

/**
 * The page of the bar at the bottom for eating out: where a restaurant is, how to get there and its menu.
 * ponytail: shows every restaurant, because the server does not know yet which ones have tables. Booking a table needs the server too.
 */
export function Dining({ isInFront }: { isInFront: boolean }) {
  const { address, back, cart, open, tabSpace } = useFood()
  const { bottom } = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const { latitude, longitude } = address?.location ?? {}
  const load = useCallback(
    () => api(`/food/restaurants${latitude === undefined ? '' : `?latitude=${latitude}&longitude=${longitude}`}`, shopsSchema),
    [latitude, longitude]
  )
  const { data, error, isLoading, reload } = useLoad(load, isInFront ? 30_000 : 0, `food:dining:${latitude},${longitude}`)
  useAdminChanges(isInFront, reload)
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  const wanted = query.trim().toLowerCase()
  const shops = (data ?? []).filter(({ name, area, cuisines }) => [name, area, ...cuisines].join(' ').toLowerCase().includes(wanted))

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
            <Notice body="Please check again soon." icon={icons.store} title="No restaurants yet" />
          )
        }
        ListHeaderComponent={
          <View style={styles.lead}>
            <Words>Eat out today. Find a place, see its menu and get there.</Words>
            <SearchBox editable={isInFront} label="Search a restaurant or an area" onChange={setQuery} value={query} />
          </View>
        }
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + (cart ? 110 : 24) }]}
        data={shops}
        keyExtractor={({ id }) => id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />}
        renderItem={({ item: shop }) => <Place onOpen={() => open({ name: 'restaurant', id: shop.id })} shop={shop} />}
        showsVerticalScrollIndicator={false}
      />
      <CartBar />
    </>
  )
}

/** One restaurant, plain on the page: a wide photo, what it is and where, and the two things to do. */
function Place({ shop, onOpen }: { shop: Shop; onOpen: () => void }) {
  const where = [shop.addressLine, shop.area, shop.city].filter(Boolean).join(', ')
  return (
    <View style={styles.place}>
      <Press accessibilityLabel={`${shop.name}, ${shop.isOpen ? 'open now' : shop.closedReason}, ${where}`} onPress={onOpen}>
        <Photo icon={icons.store} style={styles.photo} uri={shop.coverImage} />
        <Label style={[styles.state, !shop.isOpen && styles.closed]}>{shop.isOpen ? 'Open now' : 'Closed'}</Label>
        <View style={styles.nameRow}>
          <Label adjustsFontSizeToFit={false} style={styles.name}>
            {shop.name}
          </Label>
          <View style={styles.rate}>
            <Icon size={11} source={icons.star} tint={f.white} />
            <Label style={styles.rateText}>{ratingOf(shop)}</Label>
          </View>
        </View>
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
      </Press>
      <View style={styles.buttons}>
        <Press accessibilityLabel={`Menu of ${shop.name}`} onPress={onOpen} style={styles.button}>
          <Icon size={15} source={icons.utensils} tint={f.red} />
          <Label style={styles.buttonText}>View menu</Label>
        </Press>
        <Press accessibilityLabel={`Directions to ${shop.name}`} onPress={() => showWay(shop)} style={[styles.button, styles.main]}>
          <Icon size={15} source={icons.locate} tint={f.white} />
          <Label style={[styles.buttonText, styles.mainText]}>Directions</Label>
        </Press>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: 18, paddingHorizontal: 16, paddingTop: 4 },
  lead: { gap: 12 },
  place: { borderBottomColor: f.line, borderBottomWidth: 1, gap: 12, paddingBottom: 18 },
  photo: { borderRadius: 14, height: 160, width: '100%' },
  state: {
    backgroundColor: f.success,
    borderRadius: 8,
    color: f.white,
    fontSize: 11,
    fontWeight: '700',
    left: 10,
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 4,
    position: 'absolute',
    top: 10,
  },
  closed: { backgroundColor: f.danger },
  nameRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 10 },
  name: { color: f.text, flex: 1, fontSize: 17, fontWeight: '700', lineHeight: 23 },
  rate: { alignItems: 'center', backgroundColor: f.rate, borderRadius: 7, flexDirection: 'row', gap: 3, height: 23, paddingHorizontal: 7 },
  rateText: { color: f.white, fontSize: 11.5, fontWeight: '700' },
  line: { color: f.sub, fontSize: 12.5, lineHeight: 18 },
  where: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 4 },
  km: { color: f.text, fontSize: 12.5, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: 10 },
  button: {
    alignItems: 'center',
    borderColor: f.red,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    height: 42,
    justifyContent: 'center',
  },
  main: { backgroundColor: f.red },
  buttonText: { color: f.red, fontSize: 13.5, fontWeight: '700' },
  mainText: { color: f.white },
})
