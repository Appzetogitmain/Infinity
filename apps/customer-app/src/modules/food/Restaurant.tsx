import { useCallback, useMemo, useRef, useState } from 'react'
import { Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { listOffersSchema, menuSchema, offerSchema } from '@shared/contracts/food'
import type { MenuDto } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { Icon, Label, color } from '../../ui'
import { ShopFacts } from './Browse'
import { Customize } from './Customize'
import { describeOffer, lowestPrice, needsChoice, rupees, stepLine, toLine } from './model'
import type { Item } from './model'
import { CartBar, Chip, Chips, Failed, FoodMark, Header, IconButton, Loading, Notice, Photo, Stepper, Words, box, icons, text } from './parts'
import { useFood } from './store'
import { useLoad } from './useLoad'

const offersSchema = z.array(offerSchema)
export const fetchOffers = (restaurantId: string) =>
  api(`/food/offers?restaurantId=${listOffersSchema.parse({ restaurantId }).restaurantId}`, offersSchema)

/** A restaurant with its menu. Dishes with sizes or add-ons open a sheet first. */
export function Restaurant({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back } = useFood()
  const load = useCallback(async () => {
    const [menu, offers] = await Promise.all([
      api(`/food/restaurants/${id}`, menuSchema),
      fetchOffers(id).catch(() => []),
    ])
    return { menu, offers }
  }, [id])
  const { data, error, reload } = useLoad(load)

  if (!data) {
    return (
      <>
        <Header onBack={back} title="Restaurant" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  return <Menu isInFront={isInFront} menu={data.menu} offers={data.offers} />
}

function Menu({
  isInFront,
  menu,
  offers,
}: {
  isInFront: boolean
  menu: MenuDto
  offers: z.infer<typeof offersSchema>
}) {
  const { restaurant: shop, categories } = menu
  const { back, cart } = useFood()
  const { bottom } = useSafeAreaInsets()
  const list = useRef<SectionList<Item, { title: string }>>(null)
  const [query, setQuery] = useState('')
  const [vegOnly, setVegOnly] = useState(false)
  const [choosing, setChoosing] = useState<Item>()

  const sections = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    return categories
      .map(({ name, items }) => ({
        data: items.filter(
          (item) =>
            (!vegOnly || item.foodType === 'veg') &&
            `${item.name} ${item.description}`.toLowerCase().includes(wanted)
        ),
        title: name,
      }))
      .filter(({ data }) => data.length > 0)
  }, [categories, query, vegOnly])

  const jump = (sectionIndex: number) =>
    list.current?.scrollToLocation({ animated: true, itemIndex: 0, sectionIndex, viewPosition: 0 })

  return (
    <View style={box.fill}>
      <Header onBack={back} title={shop.name} />
      <View style={styles.tools}>
        <View style={styles.search}>
          <Icon size={18} source={icons.search} tint={color.textMuted} />
          <TextInput
            accessibilityLabel="Search in the menu"
            cursorColor={color.purple}
            editable={isInFront}
            maxFontSizeMultiplier={1.2}
            onChangeText={setQuery}
            placeholder="Search in the menu"
            placeholderTextColor={color.textMuted}
            style={styles.searchInput}
            value={query}
          />
          {query !== '' && <IconButton icon={icons.close} label="Clear search" onPress={() => setQuery('')} style={styles.clear} />}
        </View>
        <Chips>
          {!shop.isPureVeg && <Chip label="Veg only" on={vegOnly} onPress={() => setVegOnly(!vegOnly)} />}
          {sections.map(({ title }, i) => (
            <Chip key={title} label={title} onPress={() => jump(i)} />
          ))}
        </Chips>
      </View>

      <SectionList
        ListEmptyComponent={
          categories.length ? (
            <Notice
              action={{ label: 'Clear', onPress: () => (setQuery(''), setVegOnly(false)) }}
              icon={icons.search}
              title="No dish matches"
            />
          ) : (
            <Notice body="This restaurant has not added any dishes yet." title="Menu not ready" />
          )
        }
        ListHeaderComponent={
          <View style={styles.lead}>
            <Photo style={styles.cover} uri={shop.coverImage} />
            <View style={[box.card, styles.about]}>
              <Words style={text.title}>{shop.name}</Words>
              {shop.cuisines.length > 0 && <Words>{shop.cuisines.join(', ')}</Words>}
              <Words style={text.small}>{[shop.addressLine, shop.area, shop.city].filter(Boolean).join(', ')}</Words>
              {shop.isOpen ? <ShopFacts shop={shop} /> : <Words style={text.error}>{shop.closedReason}</Words>}
            </View>
            {offers.length > 0 && (
              <Chips>
                {offers.map((offer) => (
                  <View accessible key={offer.code} style={styles.offer}>
                    <Icon size={20} source={icons.coupon} tint={color.purple} />
                    <View style={styles.offerText}>
                      <Label style={styles.offerCode}>{offer.code}</Label>
                      <Words style={text.small}>{describeOffer(offer)}</Words>
                    </View>
                  </View>
                ))}
              </Chips>
            )}
          </View>
        }
        contentContainerStyle={{ paddingBottom: bottom + (cart ? 100 : 24), paddingHorizontal: 16 }}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        onScrollToIndexFailed={({ averageItemLength, index }) => {
          // Rows further down are not measured yet: go near them first.
          list.current?.getScrollResponder()?.scrollTo({ y: averageItemLength * index })
        }}
        ref={list}
        renderItem={({ item }) => <Dish item={item} onChoose={setChoosing} shop={shop} />}
        renderSectionHeader={({ section: { title } }) => (
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={styles.section}>
            {title}
          </Text>
        )}
        sections={sections}
        stickySectionHeadersEnabled
      />
      <CartBar />
      {choosing && <Customize item={choosing} onClose={() => setChoosing(undefined)} shop={shop} />}
    </View>
  )
}

function Dish({ item, shop, onChoose }: { item: Item; shop: MenuDto['restaurant']; onChoose: (item: Item) => void }) {
  const { add, cart, setLines } = useFood()
  const lines = cart?.lines.filter((line) => line.itemId === item.id) ?? []
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
  const single = lines.length === 1 ? lines[0] : undefined
  const canBuy = shop.isOpen && item.isAvailable
  const choose = needsChoice(item)

  // One more of a dish with choices asks again, so another size or add-on can be taken.
  const step = (by: 1 | -1) =>
    single && (by === -1 || !choose) ? setLines((now) => stepLine(now, single.key, by)) : onChoose(item)

  return (
    <View style={[styles.dish, !item.isAvailable && styles.gone]}>
      <View style={styles.dishText}>
        <View style={box.row}>
          <FoodMark type={item.foodType} />
          {item.dietaryTags.map((tag) => (
            <Label key={tag} style={styles.tag}>
              {tag === 'jain' ? 'Jain' : 'Vegan'}
            </Label>
          ))}
          {item.isFreeDelivery && <Label style={styles.tag}>Free delivery</Label>}
        </View>
        <Words style={text.strong}>{item.name}</Words>
        <Words style={styles.price}>
          {item.variants.length > 0 && 'From '}
          {rupees(lowestPrice(item))}
        </Words>
        {item.description !== '' && <Words style={text.small}>{item.description}</Words>}
      </View>
      <View style={styles.dishSide}>
        {item.image !== '' && <Photo style={styles.dishPhoto} uri={item.image} />}
        {!item.isAvailable ? (
          <Label style={styles.soldOut}>Not available now</Label>
        ) : quantity > 0 ? (
          <Stepper name={item.name} onStep={step} quantity={quantity} />
        ) : (
          <Pressable
            accessibilityLabel={`Add ${item.name}`}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canBuy }}
            disabled={!canBuy}
            onPress={() => (choose ? onChoose(item) : add(shop, [toLine(item, null, [], 1)]))}
            style={({ pressed }) => [styles.add, !canBuy && styles.gone, pressed && styles.pressed]}
          >
            <Label style={styles.addText}>ADD</Label>
          </Pressable>
        )}
        {choose && item.isAvailable && <Label style={styles.choices}>Choices</Label>}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  tools: {
    backgroundColor: color.white,
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  search: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 44,
    paddingLeft: 12,
  },
  searchInput: { color: color.text, flex: 1, fontSize: 14, height: 44, padding: 0 },
  clear: { backgroundColor: 'transparent' },

  lead: { gap: 12, paddingTop: 16 },
  cover: { borderRadius: 20, height: 170, width: '100%' },
  about: { gap: 3 },
  offer: {
    alignItems: 'center',
    backgroundColor: '#ECE7FC',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    width: 250,
  },
  offerText: { flex: 1 },
  offerCode: { color: color.purple, fontSize: 14, fontWeight: '800' },

  section: {
    backgroundColor: color.page,
    color: color.text,
    fontSize: 17,
    fontWeight: '800',
    paddingBottom: 6,
    paddingTop: 16,
  },
  dish: {
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 14,
  },
  gone: { opacity: 0.5 },
  dishText: { flex: 1, gap: 3 },
  tag: { color: '#0B7A4B', fontSize: 11.5, fontWeight: '700' },
  price: { color: color.navy, fontWeight: '700' },
  dishSide: { alignItems: 'center', gap: 6, justifyContent: 'center', minWidth: 108 },
  dishPhoto: { borderRadius: 16, height: 96, width: 108 },
  add: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.purple,
    borderRadius: 11,
    borderWidth: 1.4,
    height: 36,
    justifyContent: 'center',
    width: 92,
  },
  addText: { color: color.purple, fontSize: 14, fontWeight: '800' },
  choices: { color: color.textMuted, fontSize: 11 },
  soldOut: { color: color.error, fontSize: 12, fontWeight: '600' },
})
