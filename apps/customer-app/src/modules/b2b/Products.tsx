import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { b2bProductSchema, unitPriceOf } from '@shared/contracts/b2b'
import type { B2bProduct, B2bSort } from '@shared/contracts/b2b'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { fetchProducts, knownList, productKey, queryOf } from './known'
import type { Listed } from './known'
import { quantityProblem } from './model'
import { CartButton } from './Home'
import { Btn, Chip, DealNote, Failed, Field, Footer, Header, Label, Line, Loading, Notice, Photo, Press, ProductGrid, Rail, SearchBox, Slabs, Stars, Words, box, color, count, icons, text } from './parts'
import { useB2b } from './store'

const sorts: readonly (readonly [B2bSort, string])[] = [['popular', 'Popular'], ['price_low', 'Price: low to high'], ['price_high', 'Price: high to low'], ['newest', 'Newest']]
const smallOrders = [10, 50, 100, 500]

/** Loads a list page by page. One that was open before shows at once. A new search starts from the first one. */
function useProducts(query: string) {
  const [state, setState] = useState<Listed>(() => knownList(query) ?? { error: '', hasMore: false, page: 0, products: [] })
  const isFirst = useRef(true)
  const latest = useRef('')
  const load = useCallback(async (page: number) => {
    const turn = `${query}#${page}`
    latest.current = turn
    try {
      const next = await fetchProducts(query, page)
      if (latest.current !== turn) return
      setState((now) => ({ error: '', hasMore: next.hasMore, page, products: page ? [...now.products, ...next.products] : next.products, query }))
    } catch (e) {
      if (latest.current === turn) setState((now) => ({ ...now, error: messageOf(e), query }))
    }
  }, [query])
  useEffect(() => {
    // While someone types, only the last word is asked for. The first list does not wait.
    const timer = setTimeout(() => void load(0), isFirst.current ? 0 : 250)
    isFirst.current = false
    return () => clearTimeout(timer)
  }, [load])
  return { ...state, isLoading: state.query !== query, more: () => load(state.page + 1), retry: () => load(0) }
}

export function ProductsPage({ title, category, q = '', sort: first = 'popular', deals }: { title: string; deals?: true; category?: string; q?: string; sort?: B2bSort }) {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const [words, setWords] = useState(q)
  const [sort, setSort] = useState<B2bSort>(first)
  const [maxMoq, setMaxMoq] = useState<number>()
  const query = queryOf({ category, deals, maxMoq, q: words.trim(), sort })
  const { products, hasMore, error, isLoading, more, retry } = useProducts(query)
  const [isAdding, setAdding] = useState(false)
  return (
    <>
      <Header onBack={back} right={<CartButton />} title={title} />
      <View style={styles.filters}>
        <SearchBox editable isSmall label="Search products" onChange={setWords} value={words} />
        <Rail>
          {sorts.map(([key, name]) => <Chip key={key} label={name} on={key === sort} onPress={() => setSort(key)} />)}
          {smallOrders.map((most) => <Chip key={most} label={`Min. order up to ${most}`} on={most === maxMoq} onPress={() => setMaxMoq(most === maxMoq ? undefined : most)} />)}
        </Rail>
      </View>
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {isLoading ? <Loading /> : (
          <>
            {error !== '' && !products.length && <Failed error={error} onRetry={() => void retry()} />}
            {!error && !products.length && <Notice action={{ label: 'Request quotations', onPress: () => open({ name: 'new-rfq' }) }} body="Ask suppliers for it and get their price." icon={icons.search} title="Nothing found" />}
            <ProductGrid onOpen={(id) => open({ id, name: 'product' })} products={products} />
            {hasMore && <Btn busy={isAdding} label="Show more" onPress={() => { setAdding(true); void more().finally(() => setAdding(false)) }} tone="plain" />}
          </>
        )}
      </ScrollView>
    </>
  )
}

export function ProductPage({ id }: { id: string }) {
  const { back } = useB2b()
  const { data, error, reload } = useLoad(useCallback(() => api(`/b2b/products/${id}`, b2bProductSchema), [id]), 0, productKey(id))
  return (
    <>
      <Header onBack={back} right={<CartButton />} title={data?.categoryName ?? 'Product'} />
      {data ? <Product product={data} /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
    </>
  )
}

function Product({ product }: { product: B2bProduct }) {
  const { cart, open, setLine } = useB2b()
  const inCart = cart.find((line) => line.product.id === product.id)?.quantity
  const [typed, setTyped] = useState(String(inCart ?? product.moq))
  const [shown, setShown] = useState(0)
  const quantity = Number(typed)
  const problem = quantityProblem(product, quantity)
  const amountPaise = unitPriceOf(product, quantity || product.moq) * (quantity || 0)
  const saving = (product.pricePaise - unitPriceOf(product, quantity || product.moq)) * (quantity || 0)
  return (
    <>
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <Photo style={styles.photo} uri={product.images[shown] ?? ''} />
        {product.images.length > 1 && (
          <Rail>
            {product.images.map((image, i) => (
              <Press accessibilityLabel={`Photo ${i + 1}`} key={image} onPress={() => setShown(i)} style={[styles.small, i === shown && styles.smallOn]}><Photo style={styles.smallPhoto} uri={image} /></Press>
            ))}
          </Rail>
        )}
        <View style={box.card}>
          {product.brand !== '' && <Label style={styles.brand}>{product.brand}</Label>}
          <Words style={styles.name}>{product.name}</Words>
          <Label style={styles.price}>{rupees(unitPriceOf(product, quantity || product.moq))}<Label style={text.body}>{` / ${product.unit} + ${product.gstPercent}% GST`}</Label></Label>
          <Words style={text.small}>Delivery is included in this price.</Words>
          <Slabs product={product} quantity={quantity || product.moq} />
          <Field error={problem} keyboardType="number-pad" label={`Quantity in ${product.unit}`} maxLength={8} onChangeText={(value) => setTyped(value.replace(/\D/g, ''))} value={typed} />
          {!problem && <Line isTotal label="Amount before GST" value={rupees(amountPaise)} />}
          {product.supplier.deal && <DealNote deal={product.supplier.deal} />}
          {!problem && saving > 0 && <Words style={styles.saving}>{`You save ${rupees(saving)} with the bulk price.`}</Words>}
        </View>
        <Press onPress={() => open({ id: product.supplier.id, name: 'supplier' })} style={[box.card, box.row]}>
          <Photo icon={icons.store} style={styles.logo} uri="" />
          <View style={box.fill}>
            <Label adjustsFontSizeToFit={false} style={text.strong}>{product.supplier.name}</Label>
            <Label style={text.small}>{product.supplier.city}</Label>
            <Stars rating={product.supplier.rating} ratingCount={product.supplier.ratingCount} />
          </View>
          <Label style={styles.link}>View</Label>
        </Press>
        <View style={box.card}>
          <Label style={text.strong}>Details</Label>
          <Line label="Minimum order" value={`${count(product.moq)} ${product.unit}`} />
          <Line label="In stock" value={`${count(product.stock)} ${product.unit}`} />
          <Line label="Shipped in" value={product.leadDays ? `${product.leadDays} days` : 'The same day'} />
          <Line label="HSN code" value={product.hsn} />
          {product.specs.map(({ label, value }) => <Line key={label} label={label} value={value} />)}
        </View>
        {product.description !== '' && <View style={box.card}><Label style={text.strong}>About this product</Label><Words>{product.description}</Words></View>}
      </ScrollView>
      <Footer problem="">
        <View style={box.row}>
          <View style={box.fill}><Btn label="Request quote" onPress={() => open({ name: 'new-rfq', product, supplierId: product.supplier.id })} tone="plain" /></View>
          <View style={box.fill}>
            <Btn disabled={problem !== ''} label={inCart === quantity ? 'Go to cart' : inCart ? 'Update cart' : 'Add to cart'} onPress={() => (inCart === quantity ? open({ name: 'cart' }) : setLine(product, quantity))} />
          </View>
        </View>
      </Footer>
    </>
  )
}

const styles = StyleSheet.create({
  filters: { gap: 10, paddingHorizontal: 16 },
  photo: { backgroundColor: color.white, borderRadius: 20, height: 280, width: '100%' },
  small: { borderColor: color.line, borderRadius: 12, borderWidth: 1.5, overflow: 'hidden' },
  smallOn: { borderColor: color.brand },
  smallPhoto: { height: 56, width: 56 },
  brand: { color: color.brand, fontSize: 13, fontWeight: '700' },
  name: { color: color.text, fontSize: 18, fontWeight: '700', lineHeight: 24 },
  price: { color: color.text, fontSize: 24, fontWeight: '800' },
  saving: { color: color.success, fontWeight: '700' },
  logo: { borderRadius: 14, height: 48, width: 48 },
  link: { color: color.brand, fontSize: 13, fontWeight: '700' },
})
