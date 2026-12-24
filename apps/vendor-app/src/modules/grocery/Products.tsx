import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { categorySchema } from '@shared/contracts/grocery'
import type { CategoryDto, PackDto, ProductDto } from '@shared/contracts/grocery'
import { LOW_STOCK } from '@shared/contracts/grocery/partner'
import { sellerProductSchema } from '@shared/contracts/grocery/products'
import type { SellerProductDto } from '@shared/contracts/grocery/products'
import { Minus, Plus, ShoppingBasket } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Row, Text, Toggle } from '../../ui'
import { messageOf } from '../../useLoad'
import { useLive, usePatches } from './live'
import { percentOff, priceOf, productStock, rupees, stockLabels, stockOf, toStock } from './model'
import type { Stock } from './model'

export type StockFilter = 'all' | 'in' | 'low' | 'out'
const productsSchema = z.array(sellerProductSchema)
const categoriesSchema = z.array(categorySchema)
const tones: Record<Stock, string> = { in: colors.success, low: colors.warning, out: colors.danger, free: colors.textSecondary }
/** Taps on − and + are sent together once they stop. */
const QUIET = 500

/** The shelf of one store: every product with its pack sizes, a switch for selling it and the count of each pack. */
export function Products({ storeId, stock, onStock, onOpen }: {
  storeId: string
  stock: StockFilter
  onStock: (stock: StockFilter) => void
  onOpen: (product?: ProductDto) => void
}) {
  const base = `/grocery/partner/stores/${storeId}`
  const load = useCallback(
    async () => {
      const [products, categories] = await Promise.all([api(`${base}/products`, productsSchema), api('/grocery/partner/categories', categoriesSchema)])
      return { categories, products }
    },
    [base]
  )
  // Stock goes down with every order, so the counts are loaded again now and then.
  const { data, error, reload } = useLive(load, 20_000)
  const { put, drop, apply } = usePatches<SellerProductDto>()
  const [categoryId, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState('')

  /** What the server answered is shown until the list has it too. */
  const saved = useCallback(
    async (product: SellerProductDto) => {
      put(product)
      await reload()
      drop(product.id)
    },
    [put, drop, reload]
  )

  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />

  const products = apply(data.products)
  const byId = new Map(data.categories.map((category) => [category.id, category]))
  const mainOf = (id: string) => byId.get(id)?.parentId ?? id
  const nameOf = (id: string) => {
    const category = byId.get(id)
    const parent = category?.parentId ? byId.get(category.parentId) : undefined
    return [parent?.name, category?.name].filter(Boolean).join(' › ')
  }

  /** The switch moves at once and moves back when the server refuses. */
  const setAvailable = async (product: SellerProductDto, isAvailable: boolean) => {
    put({ ...product, isAvailable })
    setFailed('')
    try {
      await saved(await api(`${base}/products/${product.id}`, sellerProductSchema, { body: { isAvailable }, method: 'PATCH' }))
    } catch (e) {
      setFailed(messageOf(e))
      drop(product.id)
    }
  }

  const count = (filter: StockFilter) => products.filter((product) => matches(product, filter)).length
  const stockOptions = [['all', `All (${products.length})`], ['in', `In stock (${count('in')})`], ['low', `Low (${count('low')})`], ['out', `Out (${count('out')})`]] as const
  const used = new Set(products.map((product) => mainOf(product.categoryId)))
  const mains: CategoryDto[] = data.categories.filter((category) => used.has(category.id))
  const q = query.trim().toLowerCase()
  const shown = products.filter(
    (product) =>
      matches(product, stock) &&
      (categoryId === 'all' || mainOf(product.categoryId) === categoryId) &&
      `${product.name} ${product.brand} ${product.packs.map((pack) => pack.label).join(' ')}`.toLowerCase().includes(q)
  )

  return (
    <>
      <Button label="+ New product" onPress={() => onOpen()} />
      <Input label="Search products or pack sizes" onChangeText={setQuery} value={query} />
      <Choices label="Stock" onPress={onStock} options={stockOptions} value={stock} />
      {mains.length > 1 && (
        <Choices
          label="Category"
          onPress={setCategory}
          options={[['all', 'All'] as const, ...mains.map(({ id, name }) => [id, name] as const)]}
          value={categoryId}
        />
      )}
      {(failed || error) && <Text tone="danger">{failed || error}</Text>}
      {shown.length === 0 && (
        <Empty icon={ShoppingBasket}>
          {products.length ? 'Nothing matches. Try another filter or search.' : 'No products yet. Add your first product with its pack sizes and stock.'}
        </Empty>
      )}
      {shown.map((product) => {
        const state = productStock(product, LOW_STOCK)
        const off = Math.max(...product.packs.map(percentOff))
        return (
          <Box key={product.id}>
            <Row>
              <Pressable accessibilityLabel={`Edit ${product.name}`} accessibilityRole="button" onPress={() => onOpen(product)} style={styles.item}>
                {product.image ? (
                  <Image source={{ uri: photoUrl(product.image) }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.noPhoto]}>
                    <ShoppingBasket color={colors.primary} size={22} />
                  </View>
                )}
                <Fill>
                  <NativeText numberOfLines={2} style={styles.name}>{product.name}</NativeText>
                  <NativeText numberOfLines={1} style={styles.sub}>{[product.brand, nameOf(product.categoryId)].filter(Boolean).join(' · ')}</NativeText>
                  <NativeText style={styles.price}>
                    {priceOf(product)}
                    {off > 0 && <NativeText style={styles.off}>  {off}% off</NativeText>}
                  </NativeText>
                  <NativeText style={[styles.sub, styles.bold, { color: tones[state] }]}>{stockLabels[state]}</NativeText>
                  <Approval product={product} />
                </Fill>
              </Pressable>
              <View style={styles.live}>
                <Toggle label={`Sell ${product.name}`} onChange={(on) => void setAvailable(product, on)} value={product.isAvailable} />
                <NativeText style={styles.sub}>{!product.isAvailable ? 'Off' : product.approvalStatus === 'approved' ? 'Live' : 'Not live'}</NativeText>
              </View>
            </Row>
            {product.packs.map((pack) => (
              <PackRow base={base} key={pack.id} onSaved={saved} pack={pack} product={product.name} />
            ))}
          </Box>
        )
      })}
    </>
  )
}

/** Whether an admin still has to approve the product or its last change. Nothing when all is approved. */
function Approval({ product: { approvalStatus, edit, rejectionReason } }: { product: SellerProductDto }) {
  const isRejected = approvalStatus === 'rejected' || edit === 'rejected'
  if (approvalStatus === 'approved' && !edit) return null
  const what = approvalStatus === 'approved' ? 'Your change' : 'This product'
  return (
    <NativeText style={[styles.sub, { color: isRejected ? colors.danger : colors.warning }]}>
      {isRejected ? `${what} was not approved. ${rejectionReason}` : `${what} is waiting for approval.`}
    </NativeText>
  )
}

function matches(product: ProductDto, filter: StockFilter) {
  const state = productStock(product, LOW_STOCK)
  return filter === 'all' || (filter === 'in' ? state === 'in' || state === 'free' : state === filter)
}

/**
 * One pack size with its count. − and + change the number at once and send it when the taps stop.
 * Tapping the number opens a box to type the count, or to stop counting.
 */
function PackRow({ pack, product, base, onSaved }: { pack: PackDto; product: string; base: string; onSaved: (product: SellerProductDto) => Promise<void> }) {
  const [draft, setDraft] = useState<{ stock: number | null }>()
  const [typed, setTyped] = useState<string>()
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The count that was not sent yet. */
  const waiting = useRef<{ stock: number | null }>(undefined)
  const path = `${base}/packs/${pack.id}`
  const stock = draft ? draft.stock : pack.stock
  const state = stockOf({ stock }, LOW_STOCK)
  const what = `${product}, ${pack.label}`

  const send = async (next: number | null) => {
    waiting.current = undefined
    try {
      const saved = await api(path, sellerProductSchema, { body: { stock: next }, method: 'PATCH' })
      setError('')
      void onSaved(saved)
    } catch (e) {
      // Without the draft the row shows the count the server has.
      setError(messageOf(e))
    }
    // A tap that came in the meantime keeps its own number on screen.
    setDraft((now) => (now?.stock === next ? undefined : now))
  }
  const set = (next: number | null, wait = QUIET) => {
    setDraft({ stock: next })
    setError('')
    waiting.current = { stock: next }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void send(next), wait)
  }

  // Leaving the page sends a count that was still waiting, so that it is not lost.
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      const left = waiting.current
      if (left) void api(path, sellerProductSchema, { body: left, method: 'PATCH' }).then(onSaved, () => {})
    },
    [path, onSaved]
  )

  const saveTyped = () => {
    const next = toStock(typed ?? '')
    if (next === undefined || next === null) return setError('Enter the count on your shelf.')
    set(next, 0)
    setTyped(undefined)
  }

  return (
    <View style={styles.pack}>
      <Row>
        <Fill>
          <NativeText style={styles.packLabel}>{pack.label} · {rupees(pack.pricePaise)}</NativeText>
          <NativeText style={[styles.sub, { color: tones[state] }]}>{stockLabels[state]}</NativeText>
        </Fill>
        {stock === null ? (
          <Link label="Count stock" onPress={() => setTyped('')} />
        ) : (
          <View style={styles.stepper}>
            <Pressable accessibilityLabel={`One less of ${what}`} accessibilityRole="button" disabled={stock === 0} hitSlop={6} onPress={() => set(Math.max(0, stock - 1))} style={[styles.step, stock === 0 && styles.dim]}>
              <Minus color={colors.deep} size={16} />
            </Pressable>
            <Pressable accessibilityLabel={`${stock} of ${what} in stock. Type the count`} accessibilityRole="button" onPress={() => setTyped(String(stock))} style={styles.count}>
              <NativeText style={styles.countText}>{stock}</NativeText>
            </Pressable>
            <Pressable accessibilityLabel={`One more of ${what}`} accessibilityRole="button" hitSlop={6} onPress={() => set(Math.min(100_000, stock + 1))} style={styles.step}>
              <Plus color={colors.deep} size={16} />
            </Pressable>
          </View>
        )}
      </Row>
      {typed !== undefined && (
        <>
          <Input autoFocus keyboardType="number-pad" label={`Count of ${pack.label} on your shelf`} maxLength={6} onChangeText={setTyped} onSubmitEditing={saveTyped} value={typed} />
          <Row>
            <Link label="Save stock" onPress={saveTyped} />
            {stock !== null && <Link danger label="Stop counting" onPress={() => { set(null, 0); setTyped(undefined) }} />}
            <Link label="Close" onPress={() => { setTyped(undefined); setError('') }} />
          </Row>
        </>
      )}
      {error !== '' && <Text size="caption" tone="danger">{error}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  item: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  thumb: { borderRadius: 14, height: 68, width: 68 },
  noPhoto: { alignItems: 'center', backgroundColor: colors.soft, justifyContent: 'center' },
  name: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  bold: { fontWeight: '600' },
  price: { color: colors.text, fontSize: fs.card, fontWeight: '600', marginTop: 2 },
  off: { color: colors.success, fontSize: fs.label, fontWeight: '600' },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  live: { alignItems: 'center', flexBasis: 'auto', flexGrow: 0, flexShrink: 0, gap: 2 },
  pack: { borderTopColor: colors.surfaceLight, borderTopWidth: 1, gap: 6, paddingTop: 8 },
  packLabel: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  stepper: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 19, flexBasis: 'auto', flexDirection: 'row', flexGrow: 0, flexShrink: 0, height: 38 },
  step: { alignItems: 'center', height: 38, justifyContent: 'center', width: 38 },
  count: { alignItems: 'center', height: 38, justifyContent: 'center', minWidth: 40, paddingHorizontal: 4 },
  countText: { color: colors.deep, fontSize: fs.card, fontWeight: '700' },
  dim: { opacity: 0.35 },
})
