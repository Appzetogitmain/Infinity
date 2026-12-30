/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { memo, useCallback } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useLoad } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { useAdminChanges } from './changes'
import { fetchServed } from './feed'
import { distanceOf, filterNames, ratingOf, shortCount, sortNames, timeOf } from './model'
import type { Filter, Item, Shop, Sort } from './model'
import { Btn, f, FoodMark, icons, Notice, Option, Photo, Press, Sheet, Skeleton, TextLink, Words } from './parts'
import { useFood } from './store'

/** The restaurants of the first page: the recommended ones, the list and the filters. */

const bolt = require('./images/bolt.png')
const star = require('./images/star.png')
/** The width and the height of a recommended restaurant. */
const BOX = 156

/* ---------- Filters ---------- */

/** Opens the sheet with the filters. Says how many are on. */
export function FilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  const isOn = count > 0
  return (
    <Press hitSlop={8} onPress={onPress} style={[styles.filter, isOn && styles.filterOn]}>
      <Icon size={14} source={require('./images/sliders.png')} tint={isOn ? f.dark : f.text} />
      <Label style={[styles.filterText, isOn && styles.filterTextOn]}>{isOn ? `Filters (${count})` : 'Filters'}</Label>
    </Press>
  )
}

export function FilterSheet({
  on,
  sort,
  found,
  onClear,
  onClose,
  onSort,
  onToggle,
}: {
  on: Filter[]
  sort: Sort
  /** How many restaurants are left. */
  found: number
  onClear: () => void
  onClose: () => void
  onSort: (sort: Sort) => void
  onToggle: (name: Filter) => void
}) {
  return (
    <Sheet
      footer={<Btn label={found === 1 ? 'Show 1 restaurant' : `Show ${found} restaurants`} onPress={onClose} />}
      onClose={onClose}
      title="Filters"
    >
      <View accessibilityRole="radiogroup">
        <View style={styles.sheetTop}>
          <Label accessibilityRole="header" style={styles.sheetTitle}>
            Sort by
          </Label>
          {(on.length > 0 || sort !== 'best') && <TextLink label="Clear all" onPress={onClear} />}
        </View>
        {(Object.keys(sortNames) as Sort[]).map((name) => (
          <Option key={name} label={sortNames[name]} on={name === sort} onPress={() => onSort(name)} role="radio" />
        ))}
      </View>
      <View>
        <Label accessibilityRole="header" style={styles.sheetTitle}>
          Show only
        </Label>
        {(Object.keys(filterNames) as Filter[]).map((name) => (
          <Option key={name} label={filterNames[name]} on={on.includes(name)} onPress={() => onToggle(name)} role="checkbox" />
        ))}
      </View>
    </Sheet>
  )
}

/* ---------- Outside the zones ---------- */

/** True once the server said that the address is outside every zone of the admin. */
export function useNotServed(isInFront: boolean) {
  const { latitude, longitude } = useFood().address?.location ?? {}
  const load = useCallback(
    () => fetchServed(latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }),
    [latitude, longitude]
  )
  const served = useLoad(load, isInFront ? 30_000 : 0, `food:served:${latitude},${longitude}`)
  useAdminChanges(isInFront, served.reload)
  return !served.isLoading && served.data === false
}

export function NotServed() {
  const { pickLocation } = useFood()
  return (
    <Notice
      action={{ label: 'Change address', onPress: pickLocation }}
      body="Infinity Food does not deliver to this address yet."
      icon={icons.pin}
      title="Service not available in your area"
    />
  )
}

/* ---------- Restaurants ---------- */

/** "RECOMMENDED FOR YOU": the name of a part of the page. `children` stand at the end of its line. */
export const Title = ({ name, children }: { name: string; children?: ReactNode }) => (
  <View style={styles.titleRow}>
    <Label accessibilityLabel={name} accessibilityRole="header" adjustsFontSizeToFit={false} numberOfLines={2} style={styles.title}>
      {name.toUpperCase()}
    </Label>
    {children}
  </View>
)

/** A recommended restaurant as a small box: the photo with the time and the heart on it, then the name, what it cooks and its rating. */
const ShopBox = memo(function ShopBox({ shop, isNearest, onOpen }: { shop: Shop; isNearest: boolean; onOpen: (id: string) => void }) {
  const { isSaved, toggleSaved } = useFood()
  const isKept = isSaved('restaurant', shop.id)
  return (
    <View>
      <Press
        accessibilityLabel={[shop.name, shop.rating ? `rated ${ratingOf(shop)}` : 'new', timeOf(shop), ...(isNearest ? ['the nearest'] : [])].join(', ')}
        onPress={() => onOpen(shop.id)}
        style={styles.box}
      >
        <Photo icon={icons.store} style={styles.boxPhoto} uri={shop.coverImage} />
        <View style={styles.boxTime}>
          <Icon size={11} source={isNearest ? bolt : icons.clock} tint={isNearest ? f.rate : f.text} />
          <Label style={styles.boxTimeText}>{timeOf(shop)}</Label>
        </View>
        <View style={styles.boxBody}>
          <Label adjustsFontSizeToFit={false} style={styles.boxName}>
            {shop.name}
          </Label>
          <View style={styles.boxRow}>
            <Label adjustsFontSizeToFit={false} style={styles.boxLine}>
              {shop.cuisines.join(' • ')}
            </Label>
            <Icon size={10} source={star} tint={f.star} />
            <Label style={styles.boxRate}>{ratingOf(shop)}</Label>
            {shop.ratingCount > 0 && <Label style={styles.boxCount}>({shortCount(shop.ratingCount)})</Label>}
          </View>
        </View>
      </Press>
      {/* Beside the box, not in it: a screen reader cannot reach a button inside a button. */}
      <Press
        accessibilityLabel={isKept ? `Remove ${shop.name} from saved` : `Save ${shop.name}`}
        accessibilityState={{ selected: isKept }}
        bounce
        hitSlop={8}
        onPress={() => toggleSaved('restaurant', shop.id)}
        style={styles.boxHeart}
      >
        <Icon size={14} source={isKept ? icons.heartFull : icons.heart} tint={f.red} />
      </Press>
    </View>
  )
})

/** The recommended restaurants, side by side. More than two scroll sideways. */
export function Recommended({ shops, nearestId, onOpen }: { shops: Shop[]; nearestId: string; onOpen: (id: string) => void }) {
  return (
    <>
      <Title name="Recommended for you" />
      <ScrollView
        contentContainerStyle={styles.boxes}
        decelerationRate="fast"
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        snapToInterval={BOX + 12}
      >
        {shops.map((shop) => (
          <ShopBox isNearest={shop.id === nearestId} key={shop.id} onOpen={onOpen} shop={shop} />
        ))}
      </ScrollView>
    </>
  )
}

/** The mark of everything on a plate: one dish that is not vegetarian decides. */
const markOf = (dishes: Item[]) => ['non_veg', 'egg'].find((type) => dishes.some((dish) => dish.foodType === type)) ?? 'veg'

/** A restaurant of the list: the photo at the left, everything about it at the right. `dishes` are the ones it is known for. */
export const ShopCard = memo(function ShopCard({ shop, dishes, index, onOpen }: { shop: Shop; dishes: Item[]; index: number; onOpen: (id: string) => void }) {
  const { isSaved, toggleSaved } = useFood()
  const isKept = isSaved('restaurant', shop.id)
  // "Pani Puri (8 pcs)" is long for one line, so what is in brackets stays off it.
  const names = dishes.map(({ name }) => name.replace(/\s*\([^)]*\)/g, '')).join(' & ')
  const about = shop.isOpen ? [timeOf(shop), ...(shop.distanceKm === null ? [] : [distanceOf(shop.distanceKm)])] : []
  return (
    <Appear delay={Math.min(index, 6) * 40}>
      <Press
        accessibilityLabel={[shop.name, shop.rating ? `rated ${ratingOf(shop)}` : 'new', ...(shop.isOpen ? about : [shop.closedReason]), ...(shop.isPureVeg ? ['pure veg'] : [])].join(', ')}
        onPress={() => onOpen(shop.id)}
        style={styles.card}
      >
        <View style={styles.cardPhoto}>
          <Photo icon={icons.store} style={[styles.fill, !shop.isOpen && styles.dim]} uri={shop.coverImage} />
          {!shop.isOpen && (
            <View style={styles.tag}>
              <Label style={styles.tagText}>Closed</Label>
            </View>
          )}
        </View>
        <View style={styles.cardBody}>
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.cardName}>
            {shop.name}
          </Label>
          <Label adjustsFontSizeToFit={false} style={styles.cuisines}>
            {shop.cuisines.join(' • ')}
          </Label>
          <View style={styles.cardRow}>
            <View style={styles.cardRate}>
              <Icon size={9} source={star} tint={f.white} />
              <Label style={styles.cardRateText}>{ratingOf(shop)}</Label>
            </View>
            {shop.ratingCount > 0 && <Label style={styles.by}>By {shortCount(shop.ratingCount)}</Label>}
            {shop.isPureVeg && (
              <View style={styles.pureVeg}>
                <FoodMark isSmall type="veg" />
                <Label style={styles.pureVegText}>Pure Veg</Label>
              </View>
            )}
          </View>
          <View style={styles.cardRow}>
            {shop.isOpen ? (
              <>
                <Icon size={12} source={icons.clock} tint={f.sub} />
                <Label style={styles.cardFact}>{about[0]}</Label>
                {about.length > 1 && (
                  <>
                    <View style={styles.bar} />
                    <Label style={styles.cardFact}>{about[1]}</Label>
                  </>
                )}
              </>
            ) : (
              <Words style={styles.closed}>{shop.closedReason}</Words>
            )}
          </View>
          {names !== '' && shop.isOpen && (
            <View style={styles.cardRow}>
              <FoodMark isSmall type={markOf(dishes)} />
              <Label adjustsFontSizeToFit={false} style={styles.dishes}>
                {names}
              </Label>
            </View>
          )}
        </View>
      </Press>
      {/* Beside the card, not in it: a screen reader cannot reach a button inside a button. */}
      <Press
        accessibilityLabel={isKept ? `Remove ${shop.name} from saved` : `Save ${shop.name}`}
        accessibilityState={{ selected: isKept }}
        bounce
        hitSlop={8}
        onPress={() => toggleSaved('restaurant', shop.id)}
        style={styles.keep}
      >
        <Icon size={15} source={isKept ? require('./images/bookmark-full.png') : require('./images/bookmark.png')} tint={f.white} />
      </Press>
    </Appear>
  )
})

/** The shape of the restaurants while they load. */
export const ShopsSkeleton = () => (
  <View accessibilityLabel="Loading restaurants" accessible>
    <Skeleton height={12} radius={6} style={styles.titleWait} width={164} />
    <View style={styles.boxesWait}>
      {[0, 1].map((i) => (
        <Skeleton height={BOX} key={i} radius={16} width={BOX} />
      ))}
    </View>
    <Skeleton height={12} radius={6} style={styles.titleWait} width={230} />
    <View style={styles.cardWait}>
      {[0, 1, 2].map((i) => (
        <Skeleton height={136} key={i} radius={18} />
      ))}
    </View>
  </View>
)

const styles = StyleSheet.create({
  dim: { opacity: 0.5 },

  filter: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
  },
  filterOn: { backgroundColor: f.tint, borderColor: f.red },
  filterText: { color: f.text, fontSize: 13, fontWeight: '700' },
  filterTextOn: { color: f.dark },
  sheetTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sheetTitle: { color: f.text, fontSize: 15, fontWeight: '700' },

  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 4, marginTop: 4, minHeight: 34, paddingHorizontal: 16 },
  title: { color: f.text, flex: 1, fontSize: 12, fontWeight: '700', letterSpacing: 1.2, lineHeight: 16 },
  titleWait: { marginBottom: 15, marginHorizontal: 16, marginTop: 15 },

  boxes: { gap: 12, paddingBottom: 10, paddingHorizontal: 16, paddingTop: 2 },
  box: {
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 16,
    borderWidth: 1,
    boxShadow: '0px 3px 8px #1118270F',
    height: BOX,
    overflow: 'hidden',
    width: BOX,
  },
  boxPhoto: { flex: 1, width: '100%' },
  boxTime: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderRadius: 10,
    bottom: 60,
    flexDirection: 'row',
    gap: 3,
    height: 20,
    left: 8,
    paddingHorizontal: 7,
    position: 'absolute',
  },
  boxTimeText: { color: f.text, fontSize: 10.5, fontWeight: '700' },
  boxBody: { height: 52, justifyContent: 'center', paddingHorizontal: 9 },
  boxName: { color: f.text, fontSize: 13.5, fontWeight: '700', lineHeight: 18 },
  boxRow: { alignItems: 'center', flexDirection: 'row', gap: 2, marginTop: 1 },
  boxLine: { color: f.sub, flex: 1, fontSize: 10.5, lineHeight: 15, marginRight: 4 },
  boxRate: { color: f.text, fontSize: 10.5, fontWeight: '700' },
  boxCount: { color: f.sub, fontSize: 10 },
  boxHeart: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderRadius: 13,
    height: 26,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    top: 8,
    width: 26,
  },
  boxesWait: { flexDirection: 'row', gap: 12, paddingBottom: 10, paddingHorizontal: 16 },

  card: {
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 18,
    borderWidth: 1,
    boxShadow: '0px 3px 10px #1118270D',
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
    marginHorizontal: 16,
    padding: 9,
  },
  cardWait: { gap: 12, paddingHorizontal: 16 },
  fill: { flex: 1 },
  // As high as the words beside it.
  cardPhoto: { borderRadius: 13, minHeight: 116, overflow: 'hidden', width: 126 },
  cardBody: { flex: 1, gap: 5, justifyContent: 'center', paddingVertical: 2 },
  cardName: { color: f.text, fontSize: 16, fontWeight: '700', lineHeight: 20 },
  cuisines: { color: f.sub, fontSize: 12, lineHeight: 16 },
  cardRow: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 16 },
  cardFact: { color: f.text, fontSize: 12, fontWeight: '600' },
  bar: { backgroundColor: f.muted, height: 10, marginHorizontal: 4, width: 1 },
  closed: { color: f.danger, flex: 1, fontSize: 12, lineHeight: 16 },
  pureVeg: { alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: 'auto' },
  pureVegText: { color: f.successText, fontSize: 11, fontWeight: '700' },
  cardRate: { alignItems: 'center', backgroundColor: f.rate, borderRadius: 6, flexDirection: 'row', gap: 3, height: 20, paddingHorizontal: 6 },
  cardRateText: { color: f.white, fontSize: 11, fontWeight: '700' },
  by: { color: f.sub, fontSize: 11 },
  dishes: { color: f.sub, flex: 1, fontSize: 11.5, lineHeight: 16 },
  tag: { backgroundColor: '#111827A6', borderRadius: 6, bottom: 7, left: 7, paddingHorizontal: 7, paddingVertical: 3, position: 'absolute' },
  tagText: { color: f.white, fontSize: 11, fontWeight: '700' },
  // In the corner of the photo.
  keep: {
    alignItems: 'center',
    backgroundColor: '#11182780',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    left: 118,
    position: 'absolute',
    top: 16,
    width: 28,
  },
})
