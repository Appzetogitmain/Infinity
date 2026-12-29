import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { b2bProductPageSchema, b2bSupplierCardSchema, b2bSupplierPageSchema } from '@shared/contracts/b2b'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { CartButton } from './Home'
import { Btn, Failed, Header, Icon, Label, Line, Loading, Notice, Photo, ProductGrid, SearchBox, SectionHead, Stars, SupplierRow, Words, box, color, icons, showDay, text } from './parts'
import { useB2b } from './store'

export const fetchSuppliers = (category = '') => api(`/b2b/suppliers${category ? `?category=${category}` : ''}`, z.array(b2bSupplierCardSchema))
const fetchAll = () => fetchSuppliers()

/** Vendor discovery: every verified supplier, to search by name or city. */
export function SuppliersPage() {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchAll, 0, 'b2b-suppliers')
  const [words, setWords] = useState('')
  const shown = data?.filter(({ name, city, state }) => `${name} ${city} ${state}`.toLowerCase().includes(words.trim().toLowerCase()))
  return (
    <>
      <Header onBack={back} title="Verified suppliers" />
      <View style={styles.search}><SearchBox editable label="Name or city" onChange={setWords} value={words} /></View>
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {!shown && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {shown?.length === 0 && <Notice icon={icons.store} title="No supplier found" />}
        {shown?.map((supplier) => <SupplierRow key={supplier.id} onPress={() => open({ id: supplier.id, name: 'supplier' })} supplier={supplier} />)}
      </ScrollView>
    </>
  )
}

export function SupplierPage({ id }: { id: string }) {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const load = useCallback(async () => {
    const [supplier, { products }] = await Promise.all([api(`/b2b/suppliers/${id}`, b2bSupplierPageSchema), api(`/b2b/products?supplier=${id}`, b2bProductPageSchema)])
    return { products, supplier }
  }, [id])
  const { data, error, reload } = useLoad(load)
  if (!data) return <><Header onBack={back} title="Supplier" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { supplier, products } = data
  return (
    <>
      <Header onBack={back} right={<CartButton />} title={supplier.name} />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <View style={box.card}>
          <View style={box.row}>
            <Photo icon={icons.store} style={styles.logo} uri={supplier.logo} />
            <View style={box.fill}>
              <Label style={text.strong}>{supplier.name}</Label>
              <Label style={text.small}>{[supplier.city, supplier.state].filter(Boolean).join(', ')}</Label>
              <View style={styles.verified}><Icon size={13} source={icons.shield} tint={color.brand} /><Label style={styles.verifiedText}>Verified by Infinity</Label></View>
            </View>
            <Stars rating={supplier.rating} ratingCount={supplier.ratingCount} />
          </View>
          {supplier.about !== '' && <Words>{supplier.about}</Words>}
          <Line label="GST number" value={supplier.gstin} />
          <Line label="With Infinity since" value={showDay(supplier.since)} />
          <Btn icon={icons.document} label="Request a quotation" onPress={() => open({ name: 'new-rfq', supplierId: id })} tone="plain" />
        </View>
        <SectionHead title="Products" />
        <ProductGrid onOpen={(product) => open({ id: product, name: 'product' })} products={products} />
        {!products.length && <Notice icon={icons.bag} title="No products yet" />}
        {supplier.reviews.length > 0 && <SectionHead title="Ratings of buyers" />}
        {supplier.reviews.map((review, i) => (
          <View key={i} style={box.card}>
            <View style={box.between}><Label style={text.strong}>{`${review.rating} of 5`}</Label><Label style={text.small}>{showDay(review.createdAt)}</Label></View>
            {review.review !== '' && <Words>{review.review}</Words>}
          </View>
        ))}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: 16 },
  logo: { borderRadius: 16, height: 64, width: 64 },
  verified: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 },
  verifiedText: { color: color.brand, fontSize: 12, fontWeight: '700' },
})
