import { memo } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import type { DimensionValue, GestureResponderEvent } from 'react-native'
import type { PackDto, ProductDto, StoreDto } from '@shared/contracts/grocery'
import { rupees } from '../../kit/format'
import { Icon, Label } from '../../ui'
import { flyToCart } from './Flight'
import { Heart } from './Heart'
import { bands, canBuy, filterCount, noFilters, offOf, packOf, stepLine, toLine } from './model'
import type { Filters, Item } from './model'
import { Bone, Choice, Later, Photo, Press, Sheet, Stepper, Words, box, g, icons, letters, text } from './parts'
import { useActions, useGrocery } from './store'

const km = (store: StoreDto) => (store.distanceKm === null ? '' : `${store.distanceKm < 10 ? store.distanceKm.toFixed(1) : Math.round(store.distanceKm)} km`)

/* ---------- Products ---------- */

/** The space between cards that stand beside each other. */
export const GAP = 12
/** How wide a card is in a row that scrolls sideways. */
export const CARD = 110
/** "₹82 OFF", or "9% OFF on MRP" where the amount is small. */
function offerOf({ pricePaise, mrpPaise }: PackDto) {
  const saved = mrpPaise - pricePaise
  const off = offOf({ mrpPaise, pricePaise } as PackDto)
  return off < 1 ? '' : off >= 50 ? 'Half Price' : saved >= 2000 ? `${rupees(saved)} OFF` : `${off}% OFF on MRP`
}

/**
 * A product: the photo with its size and an ADD button that becomes − 1 +, the price, the name and how soon it comes.
 * The photo is the one the store or the admin uploaded.
 */
export const ProductCard = memo(function ProductCard({
  item,
  width,
  showStore = false,
}: {
  item: Item
  width: number
  /** In results from several stores: whose product it is. */
  showStore?: boolean
}) {
  const { showItem } = useActions()
  const { product, store } = item
  const pack = packOf(product)
  if (!pack) return null
  const buyable = canBuy(product) && store.isOpen
  const offer = offerOf(pack)
  const show = () => showItem(item)
  const isKnown = product.brand !== '' && !product.name.toLowerCase().includes(product.brand.toLowerCase())
  return (
    <View style={{ width }}>
      <View>
        <Press accessibilityLabel={`${product.name}, details`} onPress={show} style={styles.shot}>
          <Photo icon={icons.basket} style={[styles.photo, { height: Math.round(width * 1.12) }, !buyable && styles.faded]} uri={product.image} />
          <View style={styles.packSlot}>
            <Label style={styles.pack}>{pack.label}</Label>
          </View>
          {isKnown && (
            <Label adjustsFontSizeToFit={false} style={styles.brandChip}>
              {product.brand}
            </Label>
          )}
        </Press>
        <AddButton item={item} />
      </View>
      <Press accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={show} style={styles.words}>
        <View style={styles.prices}>
          <Label style={styles.price}>{rupees(pack.pricePaise)}</Label>
          {pack.mrpPaise > pack.pricePaise && <Label style={styles.mrp}>{rupees(pack.mrpPaise)}</Label>}
        </View>
        {offer !== '' && <Label style={styles.offer}>{offer}</Label>}
        <Label adjustsFontSizeToFit={false} numberOfLines={3} style={styles.name}>
          {product.name}
        </Label>
        {showStore && (
          <Label adjustsFontSizeToFit={false} style={styles.from}>
            {store.name}
          </Label>
        )}
        <View style={styles.soon}>
          <Icon size={11} source={icons.pie} tint={g.sub} />
          <Label style={styles.minutes}>{store.isOpen ? `${store.deliveryMinutes} mins` : 'Closed now'}</Label>
        </View>
      </Press>
    </View>
  )
})

/** ADD, which becomes − 1 +. A product with several pack sizes asks which one first. */
function AddButton({ item }: { item: Item }) {
  const { product, store } = item
  const { showItem } = useActions()
  const { add, cart, setLines } = useGrocery()
  const lines = cart?.storeId === store.id ? cart.lines.filter((line) => line.productId === product.id) : []
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
  const last = lines.at(-1)
  const pack = packOf(product)
  const more = ({ nativeEvent: { pageX: x, pageY: y } }: GestureResponderEvent) => {
    if (product.packs.length > 1 || !pack) return showItem(item)
    const fly = () => flyToCart({ uri: product.image, x, y })
    // The cart of another store: asks first.
    if (cart && cart.storeId !== store.id) return add(store, [toLine(product, pack)], fly)
    fly()
    // One frame later, so the photo is already on its way when all cards look at the new cart.
    requestAnimationFrame(() => (last ? setLines((now) => stepLine(now, last.packId, 1)) : add(store, [toLine(product, pack)])))
  }
  if (!store.isOpen || !canBuy(product)) {
    return (
      <View style={[styles.add, styles.gone]}>
        <Label style={styles.goneText}>{!store.isOpen ? 'Closed' : product.isAvailable ? 'Sold out' : 'Not now'}</Label>
      </View>
    )
  }
  if (!quantity || !last) {
    return (
      <Press accessibilityLabel={`Add ${product.name}`} bounce hitSlop={6} onPress={more} style={styles.add}>
        <Label style={styles.addText}>ADD</Label>
        {product.packs.length > 1 && <Label style={styles.options}>{product.packs.length} options</Label>}
      </Press>
    )
  }
  return (
    <View style={[styles.add, styles.added]}>
      <Press accessibilityLabel={`One less ${product.name}`} hitSlop={8} onPress={() => setLines((now) => stepLine(now, last.packId, -1))} style={styles.step}>
        <Icon size={12} source={icons.minus} tint={g.white} />
      </Press>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={[letters, styles.quantity]}>
        {quantity}
      </Text>
      <Press accessibilityLabel={`One more ${product.name}`} bounce hitSlop={8} onPress={more} style={styles.step}>
        <Icon size={12} source={icons.plus} tint={g.white} />
      </Press>
    </View>
  )
}

export const ProductCardSkeleton = ({ width }: { width: number }) => (
  <View style={[{ width }, styles.bones]}>
    <Bone height={Math.round(width * 1.12) + 32} radius={12} />
    <Bone height={18} radius={6} width="50%" />
    <Bone height={12} radius={6} width="90%" />
    <Bone height={12} radius={6} width="65%" />
  </View>
)

/** Products in a grid, a few in each row. The last row keeps the width of the others. */
export function ProductGrid({
  items,
  wide,
  columns = 3,
  ...card
}: {
  items: Item[]
  /** The room for the grid, as measured. */
  wide: number
  columns?: 2 | 3
  showStore?: boolean
}) {
  if (!wide) return null
  const width = Math.floor((wide - GAP * (columns - 1)) / columns)
  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <ProductCard item={item} key={item.product.id} width={width} {...card} />
      ))}
    </View>
  )
}

/** Cards that scroll sideways, to the edges of the screen. */
export const ProductRow = ({ items }: { items: Item[] }) => (
  <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false}>
    {items.slice(0, 4).map((item) => (
      <ProductCard item={item} key={item.product.id} width={CARD} />
    ))}
    <Later>
      {items.slice(4, 12).map((item) => (
        <ProductCard item={item} key={item.product.id} width={CARD} />
      ))}
    </Later>
  </ScrollView>
)

/** One product with all its pack sizes. */
export function ProductSheet({ item: { product, store }, onClose }: { item: Item; onClose: () => void }) {
  const { cart } = useGrocery()
  /** On iPhones the "new cart?" question cannot open over a sheet, so the sheet closes first. */
  const isOtherStore = cart !== null && cart.storeId !== store.id
  return (
    <Sheet onClose={onClose} title={product.name}>
      {product.image !== '' && <Photo icon={icons.basket} style={styles.bigPhoto} uri={product.image} />}
      <View style={box.row}>
        <Label adjustsFontSizeToFit={false} style={[text.small, box.fill]}>
          From {store.name}
        </Label>
        {product.brand !== '' && <Label style={styles.brand}>{product.brand}</Label>}
        <Heart id={product.id} kind="product" name={product.name} tone="chip" />
      </View>
      {product.description !== '' && <Words style={styles.about}>{product.description}</Words>}
      <Label accessibilityRole="header" style={text.strong}>
        {product.packs.length > 1 ? 'Choose a size' : 'Size'}
      </Label>
      {product.packs.map((pack) => {
        const off = offOf(pack)
        return (
          <View key={pack.id} style={styles.size}>
            <View style={box.fill}>
              <Label style={text.strong}>{pack.label}</Label>
              <View style={styles.priceRow}>
                <Label style={styles.packPrice}>{rupees(pack.pricePaise)}</Label>
                {off > 0 && <Label style={styles.packMrp}>{rupees(pack.mrpPaise)}</Label>}
                {off > 0 && <Label style={styles.save}>{off}% off</Label>}
              </View>
              {pack.stock !== null && pack.stock > 0 && pack.stock <= 5 && <Words style={text.error}>Only {pack.stock} left</Words>}
            </View>
            <View onTouchEndCapture={isOtherStore ? onClose : undefined}>
              <PackButton pack={pack} product={product} store={store} />
            </View>
          </View>
        )
      })}
    </Sheet>
  )
}

/** "ADD" with a border for one pack. It becomes − 1 + once the pack is in the cart. */
function PackButton({ product, pack, store }: { product: ProductDto; pack: PackDto; store: StoreDto }) {
  const { add, cart, setLines } = useGrocery()
  const line = cart?.storeId === store.id ? cart.lines.find((l) => l.packId === pack.id) : undefined
  if (!store.isOpen) return <Label style={styles.none}>Store closed</Label>
  if (pack.stock === 0 || !product.isAvailable) return <Label style={styles.none}>Out of stock</Label>
  if (line) return <Stepper name={product.name} onStep={(by) => setLines((now) => stepLine(now, pack.id, by))} quantity={line.quantity} />
  return (
    <Press accessibilityLabel={`Add ${product.name}, ${pack.label}`} bounce onPress={() => add(store, [toLine(product, pack)])} style={styles.choose}>
      <Label style={styles.addText}>ADD</Label>
    </Press>
  )
}

/* ---------- Stores ---------- */

/** A store: its photo with "Open now", then the name, the place and how soon it delivers. */
export const SellerCard = memo(function SellerCard({
  store,
  width,
  onOpen,
}: {
  store: StoreDto
  width: DimensionValue
  onOpen: (id: string) => void
}) {
  const place = [store.area || store.city, km(store)].filter(Boolean).join(' · ')
  const rated = store.ratingCount > 0
  const rating = store.rating.toFixed(1)
  return (
    <View style={[styles.card, styles.seller, { width }]}>
      <Press
        accessibilityLabel={`${store.name}, ${store.isOpen ? 'open' : 'closed'}, ${rated ? `rated ${rating}` : 'not rated yet'}, see products`}
        onPress={() => onOpen(store.id)}
        style={styles.sellerPress}
      >
        <View>
          <Photo icon={icons.store} style={[styles.cover, !store.isOpen && styles.faded]} uri={store.image} />
          <Label style={[styles.sellerTag, !store.isOpen && styles.sellerTagOff]}>{store.isOpen ? 'Open now' : 'Closed'}</Label>
          <View style={styles.rated}>
            <Icon size={11} source={icons.star} tint={rated ? g.star : g.white} />
            <Label style={styles.ratedText}>{rated ? rating : 'New'}</Label>
          </View>
        </View>
        <View style={styles.sellerBody}>
          <View style={styles.logo}>
            <Photo icon={icons.store} style={styles.logoPhoto} uri={store.image} />
          </View>
          <Label adjustsFontSizeToFit={false} style={styles.sellerName}>
            {store.name}
          </Label>
          {place !== '' && (
            <View style={styles.metaRow}>
              <Icon size={12} source={icons.pin} tint={g.sub} />
              <Label adjustsFontSizeToFit={false} style={[styles.sellerPlace, box.fill]}>
                {place}
              </Label>
            </View>
          )}
          <View style={styles.sellerChips}>
            <View style={styles.sellerChip}>
              <Icon size={12} source={icons.bike} tint={g.dark} />
              <Label style={[styles.sellerChipText, styles.ink]}>{store.deliveryMinutes} min</Label>
            </View>
            {store.minOrderPaise > 0 && (
              <View style={styles.sellerChip}>
                <Label style={styles.sellerChipText}>Min {rupees(store.minOrderPaise)}</Label>
              </View>
            )}
          </View>
          {!store.isOpen && store.closedReason !== '' && (
            <Label adjustsFontSizeToFit={false} style={styles.closedReason}>
              {store.closedReason}
            </Label>
          )}
        </View>
      </Press>
      {/* Beside the card's own button, not inside it: a button cannot hold another one. */}
      <Heart id={store.id} kind="store" name={store.name} style={styles.sellerHeart} />
    </View>
  )
})

export const SellerCardSkeleton = ({ width }: { width: DimensionValue }) => (
  <View style={[styles.card, styles.seller, { width }]}>
    <Bone height={88} radius={0} />
    <View style={[styles.sellerBody, styles.bones]}>
      <Bone height={16} radius={8} width="70%" />
      <Bone height={12} radius={6} width="50%" />
      <Bone height={22} radius={11} width={64} />
    </View>
  </View>
)

/* ---------- Filters ---------- */

const sorts = [
  { icon: icons.priceDown, key: 'low', label: 'Price: low to high' },
  { icon: icons.priceUp, key: 'high', label: 'Price: high to low' },
  { icon: icons.percent, key: 'disc', label: 'Biggest discount' },
] as const

/** One row of filter chips, then how many products are listed. `lead` comes first, such as the categories. */
export function FilterRail({
  value,
  onChange,
  count,
  lead,
}: {
  value: Filters
  onChange: (value: Filters) => void
  count?: number
  lead?: ReactNode
}) {
  return (
    <View>
      <ScrollView contentContainerStyle={styles.filters} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
        {lead}
        {lead ? <View style={styles.divider} /> : null}
        {filterCount(value) > 0 && <Choice icon={icons.close} label="Clear" onPress={() => onChange(noFilters)} />}
        {sorts.map(({ key, label, icon }) => (
          <Choice icon={icon} key={key} label={label} on={value.sort === key} onPress={() => onChange({ ...value, sort: value.sort === key ? '' : key })} />
        ))}
        {bands.map(({ key, label }) => (
          <Choice icon={icons.tag} key={key} label={label} on={value.band === key} onPress={() => onChange({ ...value, band: value.band === key ? '' : key })} />
        ))}
        {[10, 25, 40].map((percent) => (
          <Choice
            icon={icons.percent}
            key={percent}
            label={`${percent}% off or more`}
            on={value.minOff === percent}
            onPress={() => onChange({ ...value, minOff: value.minOff === percent ? 0 : percent })}
          />
        ))}
        <Choice icon={icons.package} label="In stock" on={value.inStock} onPress={() => onChange({ ...value, inStock: !value.inStock })} />
      </ScrollView>
      {count !== undefined && (
        <Label style={styles.count}>
          {count} {count === 1 ? 'item' : 'items'}
        </Label>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  faded: { opacity: 0.45 },
  bones: { gap: 7 },
  ink: { color: g.dark },

  shot: { backgroundColor: g.lineLight, borderColor: g.line, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  photo: { backgroundColor: g.lineLight, width: '100%' },
  pack: { color: g.text, fontSize: 11.5, fontWeight: '600', lineHeight: 15 },
  packSlot: { height: 32, justifyContent: 'center', paddingLeft: 7, width: '52%' },
  add: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.green,
    borderRadius: 9,
    borderWidth: 1.2,
    bottom: -4,
    height: 36,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'absolute',
    right: -4,
    width: 57,
  },
  addText: { color: g.green, fontSize: 14, fontWeight: '800', lineHeight: 18 },
  options: { alignSelf: 'stretch', backgroundColor: g.tint, color: g.sub, fontSize: 9.5, fontWeight: '500', height: 14, letterSpacing: 0, lineHeight: 13, textAlign: 'center' },
  added: { backgroundColor: g.green, flexDirection: 'row', justifyContent: 'space-between' },
  step: { alignItems: 'center', height: 36, justifyContent: 'center', width: 19 },
  quantity: { color: g.white, fontSize: 13.5, fontWeight: '800' },
  gone: { borderColor: g.line },
  goneText: { color: g.muted, fontSize: 10.5, fontWeight: '700' },

  words: { alignItems: 'flex-start', marginTop: 8 },
  prices: { alignItems: 'center', flexDirection: 'row', gap: 3, height: 25 },
  price: { color: g.text, fontSize: 18, fontWeight: '800', letterSpacing: 0, lineHeight: 24 },
  mrp: { color: g.sub, flexShrink: 1, fontSize: 12, letterSpacing: 0, textDecorationLine: 'line-through' },
  offer: { color: g.blue, fontSize: 12, fontWeight: '700', lineHeight: 17 },
  name: { color: '#2F2F37', fontSize: 13, fontWeight: '600', lineHeight: 16.5, marginTop: 1 },
  brandChip: {
    backgroundColor: g.beige,
    borderColor: g.beigeLine,
    borderRadius: 5,
    borderWidth: 1,
    color: g.beigeInk,
    fontSize: 10.5,
    fontWeight: '700',
    left: 6,
    lineHeight: 16,
    maxWidth: '85%',
    overflow: 'hidden',
    paddingHorizontal: 5,
    position: 'absolute',
    top: 6,
  },
  from: { color: g.sub, fontSize: 11, fontWeight: '500', lineHeight: 15, marginTop: 4 },
  soon: { alignItems: 'center', flexDirection: 'row', gap: 3, marginTop: 5 },
  minutes: { color: g.sub, fontSize: 11, fontWeight: '600', letterSpacing: 0.1, lineHeight: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, rowGap: 22 },
  row: { gap: 13, paddingBottom: 4, paddingHorizontal: 12 },

  bigPhoto: { aspectRatio: 1.12, borderRadius: 16, width: '100%' },
  brand: { backgroundColor: g.chip, borderRadius: 8, color: g.sub, fontSize: 11, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  about: { fontSize: 14, lineHeight: 20 },
  size: {
    alignItems: 'center',
    borderColor: g.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  priceRow: { alignItems: 'baseline', flexDirection: 'row', gap: 6 },
  packPrice: { color: g.text, fontSize: 16, fontWeight: '800' },
  packMrp: { color: g.sub, fontSize: 12, textDecorationLine: 'line-through' },
  save: { color: g.blue, fontSize: 12, fontWeight: '700' },
  none: { color: g.danger, fontSize: 12, fontWeight: '700' },
  choose: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.green,
    borderRadius: 9,
    borderWidth: 1.2,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 24,
  },

  card: { backgroundColor: g.white, borderColor: g.line, borderRadius: 14, borderWidth: 1, flex: 1, overflow: 'hidden' },
  // Its width is given by the page. In a browser `flex: 0` would mean "no width at all".
  seller: { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 },
  cover: { backgroundColor: g.lineLight, height: 88, width: '100%' },
  sellerTag: {
    backgroundColor: g.green,
    borderRadius: 999,
    color: g.white,
    fontSize: 11,
    fontWeight: '700',
    left: 8,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
    position: 'absolute',
    top: 8,
  },
  sellerTagOff: { backgroundColor: g.text },
  sellerPress: { flexGrow: 1 },
  sellerHeart: { position: 'absolute', right: 8, top: 8 },
  rated: {
    alignItems: 'center',
    backgroundColor: g.floating,
    borderRadius: 999,
    bottom: 8,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    position: 'absolute',
    right: 8,
  },
  ratedText: { color: g.white, fontSize: 11, fontWeight: '700' },
  sellerBody: { gap: 6, padding: 12, paddingTop: 28 },
  logo: {
    backgroundColor: g.white,
    borderColor: g.white,
    borderRadius: 16,
    borderWidth: 2,
    boxShadow: '0px 4px 10px #0000000F',
    height: 48,
    left: 12,
    overflow: 'hidden',
    position: 'absolute',
    top: -24,
    width: 48,
  },
  logoPhoto: { height: '100%', width: '100%' },
  sellerName: { color: g.text, fontSize: 16, fontWeight: '700' },
  sellerPlace: { color: g.sub, fontSize: 12, fontWeight: '500' },
  sellerChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sellerChip: { alignItems: 'center', backgroundColor: g.chip, borderRadius: 12, flexDirection: 'row', gap: 4, height: 24, paddingHorizontal: 8 },
  sellerChipText: { color: g.sub, fontSize: 11, fontWeight: '600' },
  closedReason: { color: g.danger, fontSize: 12, fontWeight: '600' },
  metaRow: { alignItems: 'center', flexDirection: 'row', gap: 3 },

  filters: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  divider: { alignSelf: 'center', backgroundColor: g.line, height: 24, width: 1 },
  count: { color: g.sub, fontSize: 12.5, fontWeight: '500', paddingHorizontal: 12 },
})
