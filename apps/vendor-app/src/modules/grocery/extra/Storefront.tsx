import { useCallback, useState } from 'react'
import { Image, StyleSheet, Text as NativeText, View } from 'react-native'
import { categorySchema, productSchema, shelfSchema } from '@shared/contracts/grocery'
import type { PackDto, ProductDto } from '@shared/contracts/grocery'
import { LOW_STOCK } from '@shared/contracts/grocery/partner'
import { Clock, MapPin, ShoppingBag, ShoppingBasket, Star, Store } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Choices, Empty, Failed, Fill, Heading, Loading, Page, Tag, Text, Thumb } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { percentOff, plural, rupees } from '../model'
import { placeOf } from './shared'
import type { ExtraScreenProps } from './shared'
import { groupShelf, isSoldOut, previewShelf } from './shelf'

const productsSchema = z.array(productSchema)
const categoriesSchema = z.array(categorySchema)

/**
 * The store as customers see it: its photo, name, rating, delivery time, smallest order, whether it is open,
 * and its products under their categories. Nothing can be changed here.
 */
export function StorefrontScreen({ store, onBack }: ExtraScreenProps) {
  const { id, isActive } = store
  const load = useCallback(async () => {
    const [mine, categories, shelf] = await Promise.all([
      api(`/grocery/partner/stores/${id}/products`, productsSchema),
      api('/grocery/partner/categories', categoriesSchema),
      // The customers' own page. For a store that is not switched on yet it answers "not found".
      isActive ? api(`/grocery/stores/${id}`, shelfSchema) : undefined,
    ])
    return { categories, mine, shelf }
  }, [id, isActive])
  const { data, error, reload } = useLoad(load)
  const [mainId, setMain] = useState('all')

  // Until customers can open the store, the same rules are applied here to the seller's own products.
  const shelf = data ? (data.shelf ?? previewShelf(data.categories, data.mine)) : undefined
  const seen = data?.shelf?.store ?? store
  const groups = shelf ? groupShelf(shelf) : []
  const chosen = groups.some((group) => group.id === mainId) ? mainId : 'all'
  const hidden = data && shelf ? Math.max(0, data.mine.length - shelf.products.length) : 0
  const place = placeOf(seen)

  return (
    <Page onBack={onBack} onRefresh={reload} title="Storefront">
      <Text size="caption" tone="muted">
        {isActive ? 'This is how customers see your store.' : 'Customers cannot see this store yet. This is how it will look once an admin switches it on.'}
      </Text>

      <Box>
        {seen.image !== '' ? (
          <Image accessibilityLabel={`Photo of ${seen.name}`} source={{ uri: photoUrl(seen.image) }} style={styles.cover} />
        ) : (
          <View style={[styles.cover, styles.noCover]}>
            <Store color={colors.primary} size={34} />
          </View>
        )}
        <NativeText accessibilityRole="header" style={styles.name}>{seen.name}</NativeText>
        {place !== '' && (
          <View style={styles.line}>
            <MapPin color={colors.textSecondary} size={14} />
            <NativeText style={styles.place}>{place}</NativeText>
          </View>
        )}
        <View style={styles.facts}>
          <Info icon={Star} label="Rating" value={seen.ratingCount ? `${seen.rating.toFixed(1)} (${seen.ratingCount})` : 'New'} />
          <Info icon={Clock} label="Delivery" value={`${seen.deliveryMinutes} min`} />
          <Info icon={ShoppingBag} label="Smallest order" value={seen.minOrderPaise ? rupees(seen.minOrderPaise) : 'Any'} />
        </View>
        <View style={styles.line}>
          <Tag label={seen.isOpen ? 'Open now' : 'Closed'} tone={seen.isOpen ? 'success' : 'danger'} />
          {!seen.isOpen && <NativeText style={styles.reason}>{seen.closedReason}</NativeText>}
        </View>
      </Box>

      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && error && <Text tone="danger">{error}</Text>}
      {data && groups.length === 0 && (
        <Empty icon={ShoppingBasket}>
          {data.mine.length ? 'Customers see no products: yours are switched off, or in a category that is hidden.' : 'Customers see no products yet. Add your products first.'}
        </Empty>
      )}
      {groups.length > 1 && (
        <Choices
          label="Category"
          onPress={setMain}
          options={[['all', 'All'] as const, ...groups.map(({ id: groupId, name }) => [groupId, name] as const)]}
          value={chosen}
        />
      )}
      {groups
        .filter((group) => chosen === 'all' || group.id === chosen)
        .map((group) => (
          <View key={group.id} style={styles.group}>
            <Heading>{`${group.name} (${group.rows.length})`}</Heading>
            <Box>
              {group.rows.map(({ product, sub }, index) => (
                <ProductRow isFirst={index === 0} isOpen={seen.isOpen} key={product.id} product={product} sub={sub} />
              ))}
            </Box>
          </View>
        ))}
      {hidden > 0 && (
        <Text size="caption" tone="muted">
          {plural(hidden, 'product')} of yours {hidden === 1 ? 'is' : 'are'} not shown to customers: switched off, or in a category that is hidden.
        </Text>
      )}
    </Page>
  )
}

const Info = ({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) => (
  <View accessibilityLabel={`${label}: ${value}`} accessible style={styles.info}>
    <Icon color={colors.primary} size={16} />
    <NativeText numberOfLines={1} style={styles.infoValue}>{value}</NativeText>
    <NativeText numberOfLines={1} style={styles.infoLabel}>{label}</NativeText>
  </View>
)

/** One product with the marks a customer sees: "Store closed" on everything, or "Out of stock" when no pack size is left. */
function ProductRow({ product, sub, isOpen, isFirst }: { product: ProductDto; sub: string; isOpen: boolean; isFirst: boolean }) {
  const soldOut = isSoldOut(product)
  const about = [product.brand, sub].filter(Boolean).join(' · ')
  return (
    <View style={[styles.product, !isFirst && styles.divided]}>
      <View style={soldOut && styles.faded}>
        <Thumb icon={ShoppingBasket} image={photoUrl(product.image)} size={56} />
      </View>
      <Fill>
        <NativeText style={[styles.productName, soldOut && styles.muted]}>{product.name}</NativeText>
        {about !== '' && <NativeText style={styles.small}>{about}</NativeText>}
        {product.packs.map((pack) => (
          <PackLine key={pack.id} pack={pack} />
        ))}
      </Fill>
      {(!isOpen || soldOut) && (
        <View style={styles.mark}>
          <Tag label={isOpen ? 'Out of stock' : 'Store closed'} tone={isOpen ? 'danger' : 'neutral'} />
        </View>
      )}
    </View>
  )
}

/** "500 g ₹85 ₹95 10% off", and what is left when it is little or nothing. */
function PackLine({ pack }: { pack: PackDto }) {
  const off = percentOff(pack)
  return (
    <View style={styles.pack}>
      <NativeText style={styles.packText}>
        {pack.label} · <NativeText style={styles.price}>{rupees(pack.pricePaise)}</NativeText>
        {off > 0 && <>{'  '}<NativeText style={styles.mrp}>{rupees(pack.mrpPaise)}</NativeText></>}
        {off > 0 && <NativeText style={styles.off}>  {off}% off</NativeText>}
      </NativeText>
      {pack.stock === 0 && <NativeText style={styles.left}>Out of stock</NativeText>}
      {pack.stock !== null && pack.stock > 0 && pack.stock <= LOW_STOCK && <NativeText style={styles.left}>Only {pack.stock} left</NativeText>}
    </View>
  )
}

const styles = StyleSheet.create({
  cover: { aspectRatio: 2.2, borderRadius: 14, width: '100%' },
  noCover: { alignItems: 'center', backgroundColor: colors.soft, justifyContent: 'center' },
  name: { color: colors.text, fontSize: fs.title, fontWeight: '700' },
  line: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  place: { color: colors.textSecondary, flexShrink: 1, fontSize: fs.body },
  facts: { flexDirection: 'row', gap: 8 },
  info: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 14, flex: 1, gap: 2, paddingHorizontal: 4, paddingVertical: 10 },
  infoValue: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  infoLabel: { color: colors.textSecondary, fontSize: fs.label },
  reason: { color: colors.danger, flexShrink: 1, fontSize: fs.body },
  group: { gap: 8 },
  product: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  divided: { borderTopColor: colors.surfaceLight, borderTopWidth: 1, paddingTop: 8 },
  faded: { opacity: 0.45 },
  muted: { color: colors.textSecondary },
  productName: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  small: { color: colors.textSecondary, fontSize: fs.label },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  mark: { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 },
  pack: { marginTop: 4 },
  packText: { color: colors.textSecondary, fontSize: fs.secondary },
  price: { color: colors.text, fontWeight: '700' },
  mrp: { color: colors.textMuted, textDecorationLine: 'line-through' },
  off: { color: colors.success, fontWeight: '600' },
  left: { color: colors.danger, fontSize: fs.label, fontWeight: '600' },
})
