import { useState } from 'react'
import { Alert } from 'react-native'
import { Package } from 'lucide-react-native'
import { b2bListingInputSchema, b2bOwnProductSchema } from '@shared/contracts/b2b'
import type { B2bOwnProduct } from '@shared/contracts/b2b'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Fill, Input, Link, Page, Row, Strong, Tag, Text, Thumb, Toggle } from '../../ui'
import { count, formOf, inputOf, isNew, problemsOf, rupees, toPaise } from './model'
import type { ListingForm } from './model'
import { Line, path, useAct, useBack } from './parts'

function stateOf(product: B2bOwnProduct) {
  if (isNew(product)) return ['Set your price', 'warning'] as const
  if (!product.isActive) return ['Hidden', 'neutral'] as const
  return product.stock < product.moq ? (['Out of stock', 'danger'] as const) : (['On sale', 'success'] as const)
}

/** One product in the list. Its stock comes from purchases, its price from the supplier. */
export function ProductCard({ product, onEdit }: { product: B2bOwnProduct; onEdit: () => void }) {
  const [label, tone] = stateOf(product)
  return (
    <Box alert={isNew(product)} onPress={onEdit}>
      <Row>
        <Thumb icon={Package} image={product.images[0] ? photoUrl(product.images[0]) : ''} size={56} />
        <Fill>
          <Strong>{product.name}</Strong>
          <Text tone="muted">{isNew(product) ? `Bought at ${rupees(product.buyPricePaise)} / ${product.unit}` : `${rupees(product.pricePaise)} / ${product.unit} · min. ${count(product.moq)}`}</Text>
          <Text tone={product.stock < product.moq ? 'danger' : 'body'}>{`Stock: ${count(product.stock)} ${product.unit}`}</Text>
        </Fill>
        <Tag label={label} tone={tone} />
      </Row>
    </Box>
  )
}

/** What the supplier decides: the price, the smallest order and whether buyers see it. */
export function ProductPage({ product, onBack, onSaved }: { product: B2bOwnProduct; onBack: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(() => formOf(product))
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { act, busy } = useAct()
  const leave = () => {
    if (JSON.stringify(form) === JSON.stringify(formOf(product))) return onBack()
    Alert.alert('Leave without saving?', 'What you typed is lost.', [{ style: 'cancel', text: 'Stay' }, { onPress: onBack, style: 'destructive', text: 'Leave' }])
  }
  useBack(leave)
  const change = (patch: Partial<ListingForm>) => setForm((now) => ({ ...now, ...patch }))
  const setTier = (index: number, patch: Partial<ListingForm['tiers'][number]>) => change({ tiers: form.tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)) })
  const save = async () => {
    const checked = b2bListingInputSchema.safeParse(inputOf(form))
    const found = checked.success ? {} : problemsOf(checked.error.issues)
    if (checked.success && checked.data.isActive && checked.data.moq > product.stock) Object.assign(found, { moq: `You have ${count(product.stock)} ${product.unit}. The minimum order cannot be higher.` })
    setProblems(found)
    if (!checked.success || Object.keys(found).length) return
    const worked = await act(() => api(`${path}/products/${product.id}`, b2bOwnProductSchema, { body: checked.data, method: 'PUT' }), 'Saved.')
    if (!worked) return
    onSaved()
    onBack()
  }
  const profit = toPaise(form.price) - product.buyPricePaise
  return (
    <Page
      bar={
        <>
          {Object.keys(problems).length > 0 && <Text tone="danger">Please correct the marked fields.</Text>}
          <Button busy={busy} label="Save" onPress={() => void save()} />
        </>
      }
      onBack={leave}
      title="My price"
    >
      <Box>
        <Row>
          <Thumb icon={Package} image={product.images[0] ? photoUrl(product.images[0]) : ''} size={64} />
          <Fill><Strong>{product.name}</Strong><Text tone="muted">{product.categoryName}</Text></Fill>
        </Row>
        <Line label="In stock" value={`${count(product.stock)} ${product.unit}`} />
        <Line label="Bought from Infinity" value={`${count(product.boughtCount)} ${product.unit}`} />
        <Line label="Sold" value={`${count(product.soldCount)} ${product.unit}`} />
        <Line label="You paid, before GST" value={`${rupees(product.buyPricePaise)} / ${product.unit}`} />
      </Box>
      <Card title="Price and minimum order">
        <Input error={problems.pricePaise} keyboardType="decimal-pad" label={`Your price for one ${product.unit} in rupees, before GST`} maxLength={12} onChangeText={(price) => change({ price })} value={form.price} />
        {Number.isFinite(profit) && <Text tone={profit < 0 ? 'danger' : 'muted'}>{profit < 0 ? `You lose ${rupees(-profit)} on each ${product.unit}.` : `You earn ${rupees(profit)} on each ${product.unit}, before GST.`}</Text>}
        <Input error={problems.moq} keyboardType="number-pad" label={`Minimum order for a buyer (${product.unit})`} maxLength={8} onChangeText={(moq) => change({ moq })} value={form.moq} />
        <Input error={problems.leadDays} keyboardType="number-pad" label="Days until you ship" maxLength={3} onChangeText={(leadDays) => change({ leadDays })} value={form.leadDays} />
        <Text size="caption" tone="muted">The price includes delivery to the buyer. For freight of its own, buyers ask for a quotation.</Text>
      </Card>
      <Card title="Bulk prices">
        {form.tiers.map((tier, i) => (
          <Row key={i}>
            <Fill><Input keyboardType="number-pad" label={`From (${product.unit})`} maxLength={8} onChangeText={(minQuantity) => setTier(i, { minQuantity })} value={tier.minQuantity} /></Fill>
            <Fill><Input keyboardType="decimal-pad" label="Price (₹)" maxLength={12} onChangeText={(price) => setTier(i, { price })} value={tier.price} /></Fill>
            <Link danger label="Remove" onPress={() => change({ tiers: form.tiers.filter((_, at) => at !== i) })} />
          </Row>
        ))}
        {problems.tiers ? <Text tone="danger">{problems.tiers}</Text> : null}
        {form.tiers.length < 6 && <Button label="Add a bulk price" onPress={() => change({ tiers: [...form.tiers, { minQuantity: '', price: '' }] })} tone="soft" />}
      </Card>
      <Box>
        <Row>
          <Fill><Strong>Show to buyers</Strong></Fill>
          <Toggle label="Show to buyers" onChange={(isActive) => change({ isActive })} value={form.isActive} />
        </Row>
      </Box>
    </Page>
  )
}
