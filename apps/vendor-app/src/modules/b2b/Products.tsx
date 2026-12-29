import { useState } from 'react'
import { Alert } from 'react-native'
import { Package } from 'lucide-react-native'
import { b2bOwnProductSchema, b2bProductInputSchema, b2bUnits, gstRates } from '@shared/contracts/b2b'
import type { B2bCategory, B2bOwnProduct } from '@shared/contracts/b2b'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Choices, Fill, Input, Link, Page, Row, Strong, Tag, Text, Thumb, Toggle } from '../../ui'
import { count, formOf, inputOf, problemsOf, rupees, toCount } from './model'
import type { ProductForm } from './model'
import { Photos, Pick, path, useAct, useBack } from './parts'

const states = { approved: ['On sale', 'success'], pending: ['Being checked', 'warning'], rejected: ['Refused', 'danger'] } as const

/** One product in the list, with its stock to change at once. */
export function ProductCard({ product, onEdit, onSaved }: { product: B2bOwnProduct; onEdit: () => void; onSaved: (product: B2bOwnProduct) => void }) {
  const { act, busy } = useAct()
  const [stock, setStock] = useState<string>()
  const [label, tone] = product.status === 'approved' && !product.isActive ? (['Hidden', 'neutral'] as const) : states[product.status]
  const save = async (next: { stock: number; isActive: boolean }) => {
    const worked = await act(async () => onSaved(await api(`${path}/products/${product.id}`, b2bOwnProductSchema, { body: next, method: 'PATCH' })), 'Saved.')
    if (worked) setStock(undefined)
  }
  return (
    <Box>
      <Row>
        <Thumb icon={Package} image={product.images[0] ? photoUrl(product.images[0]) : ''} size={56} />
        <Fill>
          <Strong>{product.name}</Strong>
          <Text tone="muted">{`${rupees(product.pricePaise)} / ${product.unit} · min. ${count(product.moq)}`}</Text>
        </Fill>
        <Tag label={label} tone={tone} />
      </Row>
      {product.rejectionReason !== '' && <Text tone="danger">{product.rejectionReason}</Text>}
      {stock === undefined ? (
        <Row>
          <Fill><Text tone={product.stock < product.moq ? 'danger' : 'body'}>{`Stock: ${count(product.stock)} ${product.unit}`}</Text></Fill>
          <Link label="Change stock" onPress={() => setStock(String(product.stock))} />
        </Row>
      ) : (
        <>
          <Input keyboardType="number-pad" label={`Stock in ${product.unit}`} maxLength={9} onChangeText={setStock} value={stock} />
          <Button busy={busy} disabled={Number.isNaN(toCount(stock))} label="Save stock" onPress={() => void save({ isActive: product.isActive, stock: toCount(stock) })} />
        </>
      )}
      <Row>
        <Fill><Text tone="muted">Shown to buyers</Text></Fill>
        <Toggle disabled={busy} label={`${product.name} is shown`} onChange={(isActive) => void save({ isActive, stock: product.stock })} value={product.isActive} />
        <Link label="Edit" onPress={onEdit} />
      </Row>
    </Box>
  )
}

export function ProductPage({ product, categories, onBack, onSaved }: { product?: B2bOwnProduct | undefined; categories: B2bCategory[]; onBack: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(() => formOf(product))
  const [images, setImages] = useState(product?.images ?? [])
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { act, busy } = useAct()
  const isChanged = JSON.stringify([form, images]) !== JSON.stringify([formOf(product), product?.images ?? []])
  const leave = () => {
    if (!isChanged) return onBack()
    Alert.alert('Leave without saving?', 'What you typed is lost.', [{ style: 'cancel', text: 'Stay' }, { onPress: onBack, style: 'destructive', text: 'Leave' }])
  }
  useBack(leave)
  const change = (patch: Partial<ProductForm>) => setForm((now) => ({ ...now, ...patch }))
  const save = async () => {
    const checked = b2bProductInputSchema.safeParse(inputOf(form, images))
    setProblems(checked.success ? {} : problemsOf(checked.error.issues))
    if (!checked.success) return
    const worked = await act(
      () => api(product ? `${path}/products/${product.id}` : `${path}/products`, b2bOwnProductSchema, { body: checked.data, method: product ? 'PUT' : 'POST' }),
      'Saved.'
    )
    if (!worked) return
    onSaved()
    onBack()
  }
  const setTier = (index: number, patch: Partial<ProductForm['tiers'][number]>) => change({ tiers: form.tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)) })
  const setSpec = (index: number, patch: Partial<ProductForm['specs'][number]>) => change({ specs: form.specs.map((spec, i) => (i === index ? { ...spec, ...patch } : spec)) })
  return (
    <Page
      bar={
        <>
          {Object.keys(problems).length > 0 && <Text tone="danger">Please correct the marked fields.</Text>}
          <Button busy={busy} label="Save product" onPress={() => void save()} />
        </>
      }
      onBack={leave}
      title={product ? 'Edit product' : 'New product'}
    >
      <Text tone="muted">Our team checks a new product, and changes to what it is. A new price or stock shows at once.</Text>
      <Card title="Product">
        <Input error={problems.name} label="Name" maxLength={120} onChangeText={(name) => change({ name })} value={form.name} />
        <Pick error={problems.categoryId ? 'Choose a category.' : undefined} label="Category" onPick={(categoryId) => change({ categoryId })} options={categories.map(({ id, name }) => [id, name] as const)} value={form.categoryId} />
        <Input label="Brand (optional)" maxLength={80} onChangeText={(brand) => change({ brand })} value={form.brand} />
        <Input label="Description" maxLength={3000} multiline onChangeText={(description) => change({ description })} value={form.description} />
        <Photos label="Up to 8 photos. The first one is shown in lists." list={images} max={8} onChange={setImages} />
      </Card>
      <Card title="Price and minimum order">
        <Pick label="Sold by" onPick={(unit) => change({ unit })} options={b2bUnits.map((unit) => [unit, unit] as const)} value={form.unit} />
        <Input error={problems.moq} keyboardType="number-pad" label={`Minimum order quantity (${form.unit})`} maxLength={8} onChangeText={(moq) => change({ moq })} value={form.moq} />
        <Input error={problems.pricePaise} keyboardType="decimal-pad" label={`Price for one ${form.unit} in rupees, before GST`} maxLength={12} onChangeText={(price) => change({ price })} value={form.price} />
        <Text size="caption" tone="muted">The price includes delivery to the buyer. For freight of its own, buyers ask for a quotation.</Text>
        {form.tiers.map((tier, i) => (
          <Row key={i}>
            <Fill><Input keyboardType="number-pad" label={`From (${form.unit})`} maxLength={8} onChangeText={(minQuantity) => setTier(i, { minQuantity })} value={tier.minQuantity} /></Fill>
            <Fill><Input keyboardType="decimal-pad" label="Price (₹)" maxLength={12} onChangeText={(price) => setTier(i, { price })} value={tier.price} /></Fill>
            <Link danger label="Remove" onPress={() => change({ tiers: form.tiers.filter((_, at) => at !== i) })} />
          </Row>
        ))}
        {problems.tiers ? <Text tone="danger">{problems.tiers}</Text> : null}
        {form.tiers.length < 6 && <Button label="Add a bulk price" onPress={() => change({ tiers: [...form.tiers, { minQuantity: '', price: '' }] })} tone="soft" />}
      </Card>
      <Card title="Tax and stock">
        <Choices label="GST" onPress={(gst) => change({ gst })} options={gstRates.map((rate) => [String(rate), `${rate}%`] as const)} value={form.gst} />
        <Input error={problems.hsn} keyboardType="number-pad" label="HSN code" maxLength={8} onChangeText={(hsn) => change({ hsn })} value={form.hsn} />
        <Input error={problems.stock} keyboardType="number-pad" label={`Stock (${form.unit})`} maxLength={9} onChangeText={(stock) => change({ stock })} value={form.stock} />
        <Input error={problems.leadDays} keyboardType="number-pad" label="Days until you dispatch" maxLength={3} onChangeText={(leadDays) => change({ leadDays })} value={form.leadDays} />
      </Card>
      <Card title="Specifications">
        {form.specs.map((spec, i) => (
          <Row key={i}>
            <Fill><Input label="Name" maxLength={60} onChangeText={(label) => setSpec(i, { label })} value={spec.label} /></Fill>
            <Fill><Input label="Value" maxLength={200} onChangeText={(value) => setSpec(i, { value })} value={spec.value} /></Fill>
            <Link danger label="Remove" onPress={() => change({ specs: form.specs.filter((_, at) => at !== i) })} />
          </Row>
        ))}
        {problems.specs ? <Text tone="danger">{problems.specs}</Text> : null}
        {form.specs.length < 20 && <Button label="Add a specification" onPress={() => change({ specs: [...form.specs, { label: '', value: '' }] })} tone="soft" />}
      </Card>
    </Page>
  )
}
