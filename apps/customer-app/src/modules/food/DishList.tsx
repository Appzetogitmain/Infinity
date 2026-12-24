import { useMemo, useState } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Label, color } from '../../ui'
import { AddButton, budgets, feedNow } from './Cards'
import type { FeedDish } from './Cards'
import { Customize } from './Customize'
import { lowestPrice, rupees } from './model'
import { CartBar, FoodMark, IconButton, Notice, Photo, Press, SearchBox, icons } from './parts'
import { useFood } from './store'

const kinds = {
  popular: { title: 'Popular Dishes', icon: icons.utensils, hint: 'Search popular dishes' },
  budget: { title: 'Pocket Friendly', icon: icons.wallet, hint: 'Search budget dishes' },
}

/** All the dishes behind a row of the first page: "Popular Dishes" or "Pocket Friendly". */
export function DishList({ kind, isInFront }: { kind: keyof typeof kinds; isInFront: boolean }) {
  const { back, cart } = useFood()
  const { top, bottom } = useSafeAreaInsets()
  const [dishes] = useState(feedNow.dishes)
  const [query, setQuery] = useState('')
  const [budget, setBudget] = useState(149)
  const [choosing, setChoosing] = useState<FeedDish>()
  const { title, icon, hint } = kinds[kind]

  // Two cards in a row. An odd number gets an empty place, so the last card keeps its width.
  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    const list: (FeedDish | null)[] = dishes.filter(
      ({ item, shop }) =>
        (kind !== 'budget' || lowestPrice(item) <= budget * 100) && `${item.name} ${shop.name}`.toLowerCase().includes(wanted)
    )
    return list.length % 2 ? [...list, null] : list
  }, [budget, dishes, kind, query])

  return (
    <View style={styles.page}>
      <FlatList
        ListEmptyComponent={
          query.trim() ? (
            <Notice action={{ label: 'Clear search', onPress: () => setQuery('') }} body="Try another name." icon={icons.search} title="No dishes found" />
          ) : (
            <Notice body="Nothing is that cheap right now. Try a higher budget." icon={icon} title="Nothing here yet" />
          )
        }
        ListHeaderComponent={
          <View style={styles.lead}>
            <View style={styles.head}>
              <IconButton icon={icons.chevron} label="Back" onPress={back} style={styles.back} />
              <Icon size={20} source={icon} tint={color.purple} />
              <Label accessibilityRole="header" style={styles.title}>
                {title}
              </Label>
            </View>
            <SearchBox editable={isInFront} label={hint} onChange={setQuery} value={query} />
            {kind === 'budget' && (
              <ScrollView contentContainerStyle={styles.chips} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
                {budgets.map((amount) => (
                  <Press
                    accessibilityLabel={`Under ${amount} rupees`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: amount === budget }}
                    key={amount}
                    onPress={() => setBudget(amount)}
                    style={[styles.chip, amount === budget && styles.chipOn]}
                  >
                    <Label style={[styles.chipText, amount === budget && styles.chipTextOn]}>Under ₹{amount}</Label>
                  </Press>
                ))}
              </ScrollView>
            )}
          </View>
        }
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + (cart ? 110 : 32), paddingTop: top + 8 }]}
        data={shown}
        keyExtractor={(dish, i) => dish?.item.id ?? `empty-${i}`}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        numColumns={2}
        renderItem={({ item: dish }) =>
          dish ? (
            <View style={styles.card}>
              <Press accessibilityLabel={`${dish.item.name}, details`} onPress={() => setChoosing(dish)}>
                <Photo style={styles.photo} uri={dish.item.image} />
                <View style={styles.mark}>
                  <FoodMark type={dish.item.foodType} />
                </View>
              </Press>
              <View style={styles.body}>
                <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.name}>
                  {dish.item.name}
                </Label>
                <View style={styles.shop}>
                  <Icon size={12} source={icons.store} tint={color.textMuted} />
                  <Label adjustsFontSizeToFit={false} style={styles.shopName}>
                    {dish.shop.name}
                  </Label>
                </View>
                <Label style={styles.price}>
                  {dish.item.variants.length > 0 && 'From '}
                  {rupees(lowestPrice(dish.item))}
                </Label>
                <View style={styles.add}>
                  <AddButton dish={dish} onChoose={setChoosing} />
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.cell} />
          )
        }
        showsVerticalScrollIndicator={false}
      />
      <CartBar />
      {choosing && <Customize item={choosing.item} onClose={() => setChoosing(undefined)} shop={choosing.shop} />}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: color.page, flex: 1 },
  content: { gap: 12, paddingHorizontal: 16 },
  lead: { gap: 12, marginBottom: 2 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  back: { backgroundColor: color.white, transform: [{ rotate: '90deg' }] },
  title: { color: color.text, flex: 1, fontSize: 24, fontWeight: '700' },
  bleed: { flexGrow: 0, marginHorizontal: -16 },
  chips: { gap: 8, paddingHorizontal: 16 },
  chip: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    height: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  chipOn: { backgroundColor: color.purple, borderColor: color.purple },
  chipText: { color: color.text, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: color.white },

  row: { gap: 12 },
  cell: { flexBasis: '40%', flexGrow: 1 },
  card: {
    backgroundColor: color.white,
    borderRadius: 16,
    boxShadow: '0px 4px 10px #503CB414',
    flexBasis: '40%',
    flexGrow: 1,
    overflow: 'hidden',
  },
  photo: { height: 120, width: '100%' },
  mark: { backgroundColor: color.white, borderRadius: 4, left: 8, padding: 1.5, position: 'absolute', top: 8 },
  body: { padding: 10 },
  name: { color: color.text, fontSize: 14, fontWeight: '600', lineHeight: 18, minHeight: 36 },
  shop: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 },
  shopName: { color: color.textMuted, flex: 1, fontSize: 11 },
  price: { color: color.purple, fontSize: 16, fontWeight: '700', marginTop: 6 },
  add: { alignItems: 'flex-start', marginTop: 8 },
})
