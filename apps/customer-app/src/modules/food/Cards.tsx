import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import { Appear, Icon, Label, color } from '../../ui'
import { lowestPrice, needsChoice, rupees, stepLine, toLine } from './model'
import type { Item, Shop } from './model'
import { FoodMark, Photo, Press, Skeleton, Stepper, icons, tint } from './parts'
import { useFood } from './store'

export type FeedDish = { item: Item; shop: Shop }

/** The dishes of the first page, kept for the "View All" page. Set when that page opens. */
export const feedNow: { dishes: FeedDish[] } = { dishes: [] }
export const budgets = [99, 149, 199, 249]

const DISH_WIDE = 124
const ROW_PHOTO = { height: 132, width: 112 }

/** A dish in a row that scrolls sideways: the photo leads, with the time and "add" in its corners. */
export const DishCard = memo(function DishCard({
  dish,
  index,
  onOpen,
}: {
  dish: FeedDish
  index: number
  onOpen: (dish: FeedDish) => void
}) {
  const { item, shop } = dish
  return (
    <Appear delay={Math.min(index, 6) * 40}>
      <View style={styles.dish}>
        <View>
          <Press accessibilityLabel={`${item.name}, from ${shop.name}`} onPress={() => onOpen(dish)}>
            <Photo style={styles.dishPhoto} uri={item.image} />
          </Press>
          <View pointerEvents="none" style={styles.topLeft}>
            <View style={styles.markBox}>
              <FoodMark type={item.foodType} />
            </View>
          </View>
          <View pointerEvents="none" style={styles.timeBadge}>
            <Icon size={10} source={icons.clock} tint={color.white} />
            <Label style={styles.timeBadgeText}>{shop.prepMinutes} min</Label>
          </View>
          <CornerAdd dish={dish} onChoose={onOpen} />
        </View>
        <Press accessibilityLabel={`${item.name}, details`} onPress={() => onOpen(dish)} style={styles.dishBody}>
          <View style={styles.dishTop}>
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.dishName}>
              {item.name}
            </Label>
            <View style={styles.from}>
              <Icon size={11} source={icons.store} tint={color.textMuted} />
              <Label adjustsFontSizeToFit={false} style={styles.sub}>
                {shop.name}
              </Label>
            </View>
          </View>
          <Label style={styles.price}>
            {item.variants.length > 0 && 'From '}
            {rupees(lowestPrice(item))}
          </Label>
        </Press>
      </View>
    </Appear>
  )
})

/** The round "add" in the corner of a dish photo. It becomes − 1 + once the dish is in the cart. */
function CornerAdd({ dish, onChoose }: { dish: FeedDish; onChoose: (dish: FeedDish) => void }) {
  const { item, shop } = dish
  const { add, cart, setLines } = useFood()
  const lines = cart?.lines.filter((line) => line.itemId === item.id) ?? []
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
  const last = lines.at(-1)
  const more = () => (needsChoice(item) ? onChoose(dish) : add(shop, [toLine(item, null, [], 1)]))

  if (!quantity || !last) {
    return (
      <Press accessibilityLabel={`Add ${item.name}`} bounce hitSlop={6} onPress={more} style={styles.cornerAdd}>
        <Icon size={15} source={icons.plus} tint={color.white} />
      </Press>
    )
  }
  return (
    <View style={styles.cornerStepper}>
      <Press
        accessibilityLabel={`One less ${item.name}`}
        hitSlop={8}
        onPress={() => setLines((now) => stepLine(now, last.key, -1))}
        style={styles.cornerStep}
      >
        <Icon size={13} source={icons.minus} tint={color.white} />
      </Press>
      <Label style={styles.cornerCount}>{quantity}</Label>
      <Press accessibilityLabel={`One more ${item.name}`} bounce hitSlop={8} onPress={more} style={styles.cornerStep}>
        <Icon size={13} source={icons.plus} tint={color.white} />
      </Press>
    </View>
  )
}

/** "ADD" with a border. It becomes − 1 + once the dish is in the cart. */
export function AddButton({ dish, onChoose }: { dish: FeedDish; onChoose: (dish: FeedDish) => void }) {
  const { item, shop } = dish
  const { add, cart, setLines } = useFood()
  const lines = cart?.lines.filter((line) => line.itemId === item.id) ?? []
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
  const last = lines.at(-1)
  const more = () => (needsChoice(item) ? onChoose(dish) : add(shop, [toLine(item, null, [], 1)]))
  if (!shop.isOpen) return <Label style={styles.off}>Closed</Label>
  if (quantity && last) {
    return <Stepper name={item.name} onStep={(by) => (by === 1 ? more() : setLines((now) => stepLine(now, last.key, -1)))} quantity={quantity} />
  }
  return (
    <Press accessibilityLabel={`Add ${item.name}`} bounce onPress={more} style={styles.add}>
      <Label style={styles.addText}>ADD</Label>
      <Icon size={13} source={icons.plus} tint={color.purple} />
    </Press>
  )
}

/** A dish found by the search: a small photo, the restaurant, the price and "add". */
export function DishRow({ dish, onOpen }: { dish: FeedDish; onOpen: (dish: FeedDish) => void }) {
  const { item, shop } = dish
  return (
    <View style={styles.found}>
      <Press accessibilityLabel={`${item.name}, from ${shop.name}`} onPress={() => onOpen(dish)}>
        <Photo style={styles.foundPhoto} uri={item.image} />
      </Press>
      <View style={styles.foundBody}>
        <View style={styles.from}>
          <FoodMark type={item.foodType} />
          <Label adjustsFontSizeToFit={false} style={styles.foundName}>
            {item.name}
          </Label>
        </View>
        <Label adjustsFontSizeToFit={false} style={styles.rowSub}>
          {shop.name}
          {shop.distanceKm !== null && ` • ${shop.distanceKm.toFixed(1)} km`}
        </Label>
        <View style={styles.foundEnd}>
          <Label style={styles.foundPrice}>
            {item.variants.length > 0 && 'From '}
            {rupees(lowestPrice(item))}
          </Label>
          <AddButton dish={dish} onChoose={onOpen} />
        </View>
      </View>
    </View>
  )
}

export const DishCardSkeleton = () => (
  <View style={[styles.dish, styles.fixed]}>
    <Skeleton height={98} radius={0} />
    <View style={[styles.dishBody, styles.skeletonBody]}>
      <Skeleton height={10} radius={5} width="80%" />
      <Skeleton height={10} radius={5} width="55%" />
      <Skeleton height={10} radius={5} width="40%" />
    </View>
  </View>
)

/** A restaurant in the list: the photo on the left, then its name, time, cuisines and place. */
export const ShopRow = memo(function ShopRow({ shop, index, onOpen }: { shop: Shop; index: number; onOpen: (id: string) => void }) {
  const place = [shop.area || shop.city, shop.distanceKm !== null && `${shop.distanceKm.toFixed(1)} km`].filter(Boolean).join(' • ')
  return (
    <Appear delay={Math.min(index, 6) * 40}>
      <Press
        accessibilityLabel={`${shop.name}, ${shop.isOpen ? 'open' : shop.closedReason}`}
        onPress={() => onOpen(shop.id)}
        style={styles.row}
      >
        <View style={styles.rowPhotoBox}>
          <Photo icon={icons.store} style={[styles.rowPhoto, !shop.isOpen && styles.dim]} uri={shop.coverImage} />
          {shop.isOpen ? (
            <View style={styles.openChip}>
              <View style={styles.openDot} />
              <Label style={styles.openText}>Open</Label>
            </View>
          ) : (
            <Label style={styles.closedChip}>Closed</Label>
          )}
        </View>
        <View style={styles.rowBody}>
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.rowName}>
            {shop.name}
          </Label>
          <View style={styles.rowFacts}>
            <View style={styles.from}>
              <Icon size={12} source={icons.clock} tint={color.textMuted} />
              <Label style={styles.timeText}>{shop.prepMinutes} min</Label>
            </View>
            {shop.isPureVeg && <Label style={styles.vegPill}>Pure veg</Label>}
          </View>
          {!shop.isOpen && (
            <Label adjustsFontSizeToFit={false} style={[styles.rowSub, styles.closedText]}>
              {shop.closedReason}
            </Label>
          )}
          {shop.cuisines.length > 0 && (
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.rowSub}>
              {shop.cuisines.join(', ')}
            </Label>
          )}
          {place !== '' && (
            <View style={styles.place}>
              <Icon size={13} source={icons.pin} tint={color.textMuted} />
              <Label adjustsFontSizeToFit={false} style={[styles.rowSub, styles.fill]}>
                {place}
              </Label>
            </View>
          )}
        </View>
      </Press>
    </Appear>
  )
})

export const ShopRowSkeleton = () => (
  <View style={styles.row}>
    <Skeleton height={ROW_PHOTO.height} width={ROW_PHOTO.width} />
    <View style={[styles.rowBody, styles.skeletonBody]}>
      <Skeleton height={13} radius={6} width="75%" />
      <Skeleton height={11} radius={6} width="50%" />
      <Skeleton height={11} radius={6} width="65%" />
      <Skeleton height={11} radius={6} width="45%" />
    </View>
  </View>
)

const card = {
  backgroundColor: color.white,
  borderColor: color.line,
  borderRadius: 22,
  borderWidth: 1,
  boxShadow: '0px 4px 10px #503CB40F',
} as const

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dim: { opacity: 0.5 },
  fixed: { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 },
  skeletonBody: { gap: 8, justifyContent: 'flex-start' },

  dish: { ...card, flex: 1, overflow: 'hidden', width: DISH_WIDE },
  dishPhoto: { height: 98, width: DISH_WIDE },
  topLeft: { left: 8, position: 'absolute', top: 8 },
  markBox: { backgroundColor: color.white, borderRadius: 4, padding: 1.5 },
  timeBadge: {
    alignItems: 'center',
    backgroundColor: '#00001AA6',
    borderRadius: 8,
    bottom: 6,
    flexDirection: 'row',
    gap: 3,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    position: 'absolute',
  },
  timeBadgeText: { color: color.white, fontSize: 10, fontWeight: '700' },
  cornerAdd: {
    alignItems: 'center',
    backgroundColor: color.purple,
    borderRadius: 15,
    bottom: 8,
    boxShadow: '0px 3px 6px #00001A40',
    height: 30,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    width: 30,
  },
  cornerStepper: {
    alignItems: 'center',
    backgroundColor: color.purple,
    borderRadius: 14,
    bottom: 8,
    boxShadow: '0px 3px 6px #00001A40',
    flexDirection: 'row',
    height: 28,
    position: 'absolute',
    right: 8,
  },
  cornerStep: { alignItems: 'center', height: 28, justifyContent: 'center', width: 28 },
  cornerCount: { color: color.white, fontSize: 12, fontWeight: '700', minWidth: 18, textAlign: 'center' },
  add: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.purple,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 3,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 18,
  },
  addText: { color: color.purple, fontSize: 13, fontWeight: '700' },
  off: { color: color.textMuted, fontSize: 12, fontWeight: '700' },
  dishBody: { flex: 1, gap: 5, justifyContent: 'space-between', padding: 9 },
  dishTop: { gap: 3 },
  dishName: { color: color.text, fontSize: 12, fontWeight: '600', lineHeight: 16 },
  from: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  sub: { color: color.textMuted, flexShrink: 1, fontSize: 11 },
  price: { color: color.purple, fontSize: 12, fontWeight: '700' },

  found: { ...card, borderRadius: 16, flexDirection: 'row', gap: 12, marginVertical: 5, padding: 10 },
  foundPhoto: { borderRadius: 16, height: 84, width: 84 },
  foundBody: { flex: 1, justifyContent: 'space-between' },
  foundName: { color: color.text, flexShrink: 1, fontSize: 15, fontWeight: '600' },
  foundEnd: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  foundPrice: { color: color.purple, fontSize: 15, fontWeight: '700' },

  row: { ...card, flexDirection: 'row', gap: 12, marginVertical: 6, padding: 10 },
  rowPhotoBox: { borderRadius: 16, overflow: 'hidden', ...ROW_PHOTO },
  rowPhoto: ROW_PHOTO,
  openChip: {
    alignItems: 'center',
    backgroundColor: '#FFFFFFF0',
    borderRadius: 999,
    flexDirection: 'row',
    gap: 4,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    position: 'absolute',
    top: 8,
  },
  openDot: { backgroundColor: color.success, borderRadius: 3, height: 6, width: 6 },
  openText: { color: tint.greenText, fontSize: 10, fontWeight: '600' },
  closedChip: {
    backgroundColor: '#00001AB3',
    borderRadius: 8,
    color: color.white,
    fontSize: 10,
    fontWeight: '700',
    left: 8,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
    position: 'absolute',
    top: 8,
  },
  rowBody: { flex: 1, gap: 5, paddingTop: 2 },
  rowName: { color: color.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
  rowFacts: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  timeText: { color: color.textMuted, fontSize: 11, fontWeight: '600' },
  vegPill: {
    backgroundColor: tint.green,
    borderRadius: 6,
    color: tint.greenText,
    fontSize: 10.5,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  rowSub: { color: color.textMuted, fontSize: 12, lineHeight: 16 },
  closedText: { color: color.error },
  place: {
    alignItems: 'center',
    borderTopColor: color.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 4,
    marginTop: 'auto',
    paddingTop: 7,
  },
})
