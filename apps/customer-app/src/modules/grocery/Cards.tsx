import { memo } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { DimensionValue } from 'react-native'
import type { PackDto, ProductDto, StoreDto } from '@shared/contracts/grocery'
import { rupees } from '../../kit/format'
import { Appear, Icon, Label } from '../../ui'
import { Heart } from './Heart'
import { bands, canBuy, filterCount, noFilters, offOf, packOf, productOff, stepLine, toLine } from './model'
import type { Filters } from './model'
import { Bone, Chip, Photo, Press, Sheet, Stepper, Words, box, g, icons, text } from './parts'
import { useGrocery } from './store'

const km = (store: StoreDto) => (store.distanceKm === null ? '' : `${store.distanceKm < 10 ? store.distanceKm.toFixed(1) : Math.round(store.distanceKm)} km`)

/* ---------- Products ---------- */

/**
 * A product: the photo, "% OFF" only when the price really is below the MRP, and a + in the corner that becomes − 1 +.
 * Narrow in a row that scrolls sideways, wider with larger words in a grid.
 */
export const ProductCard = memo(function ProductCard({
  product,
  store,
  width,
  index = 0,
  showStore = false,
  onOpen,
}: {
  product: ProductDto
  store: StoreDto
  width: number
  index?: number
  /** In results from several stores: whose product it is. */
  showStore?: boolean
  onOpen: (product: ProductDto, store: StoreDto) => void
}) {
  const pack = packOf(product)
  if (!pack) return null
  const isWide = width >= 140
  const off = offOf(pack)
  const buyable = canBuy(product)
  return (
    <Appear delay={Math.min(index, 6) * 40}>
      <View style={[styles.card, { width }]}>
        <View>
          <Press accessibilityLabel={`${product.name}, details`} onPress={() => onOpen(product, store)}>
            <Photo icon={icons.basket} style={[styles.photo, isWide && styles.photoWide, { width }, !buyable && styles.faded]} uri={product.image} />
          </Press>
          {off > 0 && buyable && (
            <View pointerEvents="none" style={styles.off}>
              <Label style={styles.offText}>{off}% OFF</Label>
            </View>
          )}
          {/* Smaller on a narrow card, so it stays clear of the + below it. */}
          <Heart id={product.id} kind="product" name={product.name} size={isWide ? 32 : 26} style={styles.photoHeart} />
          {!store.isOpen ? (
            <Label style={styles.badge}>Store closed</Label>
          ) : !buyable ? (
            <Label style={styles.badge}>{product.isAvailable ? 'Out of stock' : 'Unavailable'}</Label>
          ) : (
            <View style={styles.corner}>
              <AddButton onChoose={() => onOpen(product, store)} product={product} store={store} />
            </View>
          )}
        </View>
        <Press accessibilityLabel={`${product.name}, details`} onPress={() => onOpen(product, store)} style={[styles.body, isWide && styles.bodyWide]}>
          <View style={styles.bodyTop}>
            <Label style={[styles.unit, isWide && styles.unitWide]}>
              {product.packs.length > 1 ? `${product.packs.length} pack sizes` : pack.label}
            </Label>
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.name, isWide && styles.nameWide]}>
              {product.name}
            </Label>
          </View>
          <View style={[styles.priceRow, isWide && styles.priceRowWide]}>
            <Label style={[styles.price, isWide && styles.priceWide]}>
              {product.packs.length > 1 && 'From '}
              {rupees(pack.pricePaise)}
            </Label>
            {pack.mrpPaise > pack.pricePaise && <Label style={[styles.mrp, isWide && styles.mrpWide]}>{rupees(pack.mrpPaise)}</Label>}
          </View>
          {showStore ? (
            <Label adjustsFontSizeToFit={false} style={[styles.meta, isWide && styles.metaWide]}>
              {store.name}
            </Label>
          ) : (
            <View style={styles.metaRow}>
              <Icon size={isWide ? 12 : 10} source={icons.clock} tint={g.dark} />
              <Label style={[styles.meta, isWide && styles.metaWide]}>{store.deliveryMinutes} min</Label>
            </View>
          )}
        </Press>
      </View>
    </Appear>
  )
})

/** A round + that becomes − 1 +. A product with several pack sizes asks which one first. */
function AddButton({ product, store, onChoose }: { product: ProductDto; store: StoreDto; onChoose: () => void }) {
  const { add, cart, setLines } = useGrocery()
  const lines = cart?.storeId === store.id ? cart.lines.filter((line) => line.productId === product.id) : []
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0)
  const last = lines.at(-1)
  const pack = packOf(product)
  const more = () => {
    if (product.packs.length > 1 || !pack) return onChoose()
    if (last) setLines((now) => stepLine(now, last.packId, 1))
    else add(store, [toLine(product, pack)])
  }
  if (!quantity || !last) {
    return (
      <Press accessibilityLabel={`Add ${product.name}`} bounce hitSlop={6} onPress={more} style={styles.plus}>
        <Icon size={15} source={icons.plus} tint={g.white} />
      </Press>
    )
  }
  return (
    <View style={styles.stepperShadow}>
      <Stepper name={product.name} onStep={(by) => (by === 1 ? more() : setLines((now) => stepLine(now, last.packId, -1)))} quantity={quantity} small />
    </View>
  )
}

export const ProductCardSkeleton = ({ width }: { width: number }) => (
  <View style={[styles.card, { width }]}>
    <Bone height={width >= 140 ? 136 : 76} radius={0} />
    <View style={[styles.body, styles.bones]}>
      <Bone height={8} radius={4} width="40%" />
      <Bone height={10} radius={5} width="85%" />
      <Bone height={10} radius={5} width="55%" />
      <Bone height={12} radius={6} width="50%" />
    </View>
  </View>
)

/** Products in a grid, a few in each row. The last row keeps the width of the others. */
export function ProductGrid({
  products,
  storeOf,
  wide,
  columns,
  showStore,
  onOpen,
}: {
  products: ProductDto[]
  storeOf: (product: ProductDto) => StoreDto | undefined
  /** The room for the grid, as measured. */
  wide: number
  columns: 2 | 3
  showStore?: boolean
  onOpen: (product: ProductDto, store: StoreDto) => void
}) {
  if (!wide) return null
  const width = Math.floor((wide - GAP * (columns - 1)) / columns)
  return (
    <View style={styles.grid}>
      {products.map((product, i) => {
        const store = storeOf(product)
        return store ? (
          <ProductCard index={i} key={product.id} onOpen={onOpen} product={product} showStore={showStore} store={store} width={width} />
        ) : null
      })}
    </View>
  )
}
export const GAP = 12

/** One product with all its pack sizes. */
export function ProductSheet({ product, store, onClose }: { product: ProductDto; store: StoreDto; onClose: () => void }) {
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
          <View key={pack.id} style={styles.pack}>
            <View style={box.fill}>
              <Label style={text.strong}>{pack.label}</Label>
              <View style={styles.priceRow}>
                <Label style={styles.packPrice}>{rupees(pack.pricePaise)}</Label>
                {off > 0 && <Label style={styles.mrpWide}>{rupees(pack.mrpPaise)}</Label>}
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
    <Press accessibilityLabel={`Add ${product.name}, ${pack.label}`} bounce onPress={() => add(store, [toLine(product, pack)])} style={styles.add}>
      <Label style={styles.addText}>ADD</Label>
      <Icon size={13} source={icons.plus} tint={g.green} />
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

/* ---------- Brands and filters ---------- */

export type Brand = { name: string; image: string; count: number }

/** The brands sold here, the ones with most products first. */
export function brandsOf(products: ProductDto[]) {
  const found = new Map<string, Brand>()
  for (const product of products) {
    if (!product.brand || !product.isAvailable) continue
    const brand = found.get(product.brand) ?? { count: 0, image: '', name: product.brand }
    found.set(product.brand, { ...brand, count: brand.count + 1, image: brand.image || product.image })
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 14)
}

export function Brands({ brands, selected, onSelect }: { brands: Brand[]; selected: string; onSelect: (name: string) => void }) {
  if (!brands.length) return null
  return (
    <View>
      <View style={styles.brandHead}>
        <View style={styles.brandMark}>
          <Icon size={16} source={icons.tags} tint={g.green} />
        </View>
        <Label accessibilityRole="header" style={styles.brandTitle}>
          Shop by Brand
        </Label>
        {selected !== '' && (
          <Press accessibilityLabel="Clear the brand filter" hitSlop={10} onPress={() => onSelect('')} style={styles.brandClear}>
            <Icon size={13} source={icons.close} tint={g.dark} />
            <Label style={styles.brandClearText}>Clear</Label>
          </Press>
        )}
      </View>
      <ScrollView contentContainerStyle={styles.brandRow} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={box.bleed}>
        {brands.map(({ name, image, count }) => {
          const isOn = name === selected
          return (
            <Press
              accessibilityLabel={`${name}, ${count} products`}
              accessibilityRole="radio"
              accessibilityState={{ selected: isOn }}
              key={name}
              onPress={() => onSelect(isOn ? '' : name)}
              style={styles.brandItem}
            >
              <View style={[styles.disc, isOn && styles.discOn]}>
                <Photo icon={icons.tags} style={styles.discPhoto} uri={image} />
                {isOn && (
                  <View style={styles.tick}>
                    <Icon size={11} source={icons.check} tint={g.white} />
                  </View>
                )}
              </View>
              <Label adjustsFontSizeToFit={false} style={[styles.brandName, isOn && styles.brandNameOn]}>
                {name}
              </Label>
            </Press>
          )
        })}
      </ScrollView>
    </View>
  )
}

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
    <View style={styles.filters}>
      <ScrollView contentContainerStyle={box.chips} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={box.bleed}>
        {lead}
        {lead ? <View style={styles.divider} /> : null}
        {filterCount(value) > 0 && <Chip icon={icons.close} label="Clear" onPress={() => onChange(noFilters)} />}
        {sorts.map(({ key, label, icon }) => (
          <Chip icon={icon} key={key} label={label} on={value.sort === key} onPress={() => onChange({ ...value, sort: value.sort === key ? '' : key })} />
        ))}
        {bands.map(({ key, label }) => (
          <Chip icon={icons.tag} key={key} label={label} on={value.band === key} onPress={() => onChange({ ...value, band: value.band === key ? '' : key })} />
        ))}
        {[10, 25, 40].map((percent) => (
          <Chip
            icon={icons.percent}
            key={percent}
            label={`${percent}% off or more`}
            on={value.minOff === percent}
            onPress={() => onChange({ ...value, minOff: value.minOff === percent ? 0 : percent })}
          />
        ))}
        <Chip icon={icons.package} label="In stock" on={value.inStock} onPress={() => onChange({ ...value, inStock: !value.inStock })} />
      </ScrollView>
      {count !== undefined && (
        <Label style={styles.count}>
          {count} {count === 1 ? 'item' : 'items'}
        </Label>
      )}
    </View>
  )
}

/** The products with a discount, the biggest first. */
export const offersOf = (products: ProductDto[]) =>
  products.filter((product) => productOff(product) > 0).sort((a, b) => productOff(b) - productOff(a))

const styles = StyleSheet.create({
  faded: { opacity: 0.45 },
  bones: { gap: 7 },
  ink: { color: g.dark },

  card: { backgroundColor: g.white, borderRadius: 22, boxShadow: '0px 4px 10px #0000000F', flex: 1, overflow: 'hidden' },
  photo: { backgroundColor: g.lineLight, height: 76 },
  photoWide: { height: 136 },
  off: { backgroundColor: g.green, borderBottomRightRadius: 10, left: 0, paddingHorizontal: 7, paddingVertical: 3, position: 'absolute', top: 0 },
  offText: { color: g.white, fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  badge: {
    backgroundColor: g.floating,
    borderRadius: 8,
    bottom: 8,
    color: g.white,
    fontSize: 10,
    fontWeight: '700',
    left: 8,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
    position: 'absolute',
  },
  corner: { bottom: 8, position: 'absolute', right: 8 },
  photoHeart: { position: 'absolute', right: 5, top: 5 },
  plus: {
    alignItems: 'center',
    backgroundColor: g.green,
    borderRadius: 15,
    boxShadow: '0px 3px 6px #11182740',
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  stepperShadow: { borderRadius: 14, boxShadow: '0px 3px 6px #11182740' },
  body: { flex: 1, gap: 4, justifyContent: 'space-between', padding: 8 },
  bodyWide: { gap: 8, justifyContent: 'flex-start', padding: 12 },
  bodyTop: { gap: 4 },
  unit: { color: g.sub, fontSize: 9, fontWeight: '500' },
  unitWide: { fontSize: 12 },
  name: { color: g.text, fontSize: 11, fontWeight: '500', lineHeight: 15 },
  nameWide: { fontSize: 14, fontWeight: '600', lineHeight: 20, minHeight: 40 },
  priceRow: { alignItems: 'baseline', flexDirection: 'row', gap: 6 },
  priceRowWide: { marginTop: 'auto' },
  price: { color: g.dark, fontSize: 15, fontWeight: '800' },
  priceWide: { fontSize: 18 },
  mrp: { color: g.muted, fontSize: 10, textDecorationLine: 'line-through' },
  mrpWide: { color: g.muted, fontSize: 12, textDecorationLine: 'line-through' },
  metaRow: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  meta: { color: g.dark, flexShrink: 1, fontSize: 9, fontWeight: '700' },
  metaWide: { fontSize: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },

  bigPhoto: { aspectRatio: 2, borderRadius: 16, width: '100%' },
  brand: { backgroundColor: g.chip, borderRadius: 8, color: g.sub, fontSize: 11, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  about: { fontSize: 14, lineHeight: 20 },
  pack: {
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
  packPrice: { color: g.dark, fontSize: 16, fontWeight: '800' },
  save: { color: g.green, fontSize: 12, fontWeight: '700' },
  none: { color: g.danger, fontSize: 12, fontWeight: '700' },
  add: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.green,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 3,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 18,
  },
  addText: { color: g.green, fontSize: 13, fontWeight: '700' },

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

  brandHead: { alignItems: 'center', flexDirection: 'row', marginBottom: 8 },
  brandMark: { alignItems: 'center', backgroundColor: g.tint, borderRadius: 8, height: 28, justifyContent: 'center', marginRight: 8, width: 28 },
  brandTitle: { color: g.text, flex: 1, fontSize: 14, fontWeight: '700', letterSpacing: 0.4 },
  brandClear: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 32, paddingHorizontal: 6 },
  brandClearText: { color: g.dark, fontSize: 12, fontWeight: '600' },
  brandRow: { gap: 14, paddingBottom: 8, paddingHorizontal: 16 },
  brandItem: { alignItems: 'center', width: 64 },
  disc: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: g.line,
    borderRadius: 28,
    borderWidth: 1,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  discOn: { borderColor: g.green, borderWidth: 2.5 },
  discPhoto: { borderRadius: 25, height: 50, width: 50 },
  tick: {
    alignItems: 'center',
    backgroundColor: g.green,
    borderColor: g.white,
    borderRadius: 10,
    borderWidth: 2,
    bottom: -2,
    height: 20,
    justifyContent: 'center',
    position: 'absolute',
    right: -2,
    width: 20,
  },
  brandName: { color: g.sub, fontSize: 11, fontWeight: '500', marginTop: 6, maxWidth: 64, textAlign: 'center' },
  brandNameOn: { color: g.dark, fontWeight: '600' },

  filters: { marginBottom: 12 },
  divider: { alignSelf: 'center', backgroundColor: g.line, height: 24, width: 1 },
  count: { color: g.sub, fontSize: 13, marginTop: 2 },
})
