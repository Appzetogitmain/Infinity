import { useCallback, useState } from 'react'
import { Package } from 'lucide-react-native'
import { b2bAddressSchema, b2bPurchaseSchema, b2bSupplyBillSchema, unitPriceOf } from '@shared/contracts/b2b'
import type { B2bAddress, B2bStockItem, B2bSupplyShop } from '@shared/contracts/b2b'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Failed, Fill, Input, Link, Loading, Page, Row, Strong, Tag, Text, Thumb } from '../../ui'
import { useLoad } from '../../useLoad'
import { count, newId, problemsOf, quantityProblem, rupees, toCount } from './model'
import { AddressFields, Items, Line, path, useAct, useBack } from './parts'

/** What the supplier wants to buy from Infinity: the quantity of each product. Kept while B2B is open. */
export type SupplyCart = Record<string, number>

/** The offers of Infinity that run now. */
export const Deals = ({ deals }: { deals: B2bSupplyShop['deals'] }) =>
  deals.map((deal) => (
    <Box key={deal.title}>
      <Row>
        <Fill><Strong>{deal.title}</Strong></Fill>
        <Tag label={`${deal.percent}% off`} tone="success" />
      </Row>
      <Text tone="muted">{[deal.minOrderPaise ? `On goods from ${rupees(deal.minOrderPaise)}` : 'On every purchase', deal.maxDiscountPaise !== null && `up to ${rupees(deal.maxDiscountPaise)}`].filter(Boolean).join(', ')}</Text>
    </Box>
  ))

export function ItemCard({ item, inCart, onPress }: { item: B2bStockItem; inCart: number | undefined; onPress: () => void }) {
  const isOut = item.stock < item.moq
  return (
    <Box onPress={onPress}>
      <Row>
        <Thumb icon={Package} image={item.images[0] ? photoUrl(item.images[0]) : ''} size={56} />
        <Fill>
          <Strong>{item.name}</Strong>
          <Text>{`${rupees(item.pricePaise)} / ${item.unit}`}</Text>
          <Text tone="muted">{`Minimum ${count(item.moq)} ${item.unit}`}</Text>
        </Fill>
        {isOut ? <Tag label="Out of stock" tone="danger" /> : inCart ? <Tag label={`${count(inCart)} in cart`} tone="success" /> : null}
      </Row>
    </Box>
  )
}

export function ItemPage({ item, inCart, onBack, onCart }: { item: B2bStockItem; inCart: number | undefined; onBack: () => void; onCart: (quantity: number) => void }) {
  const [typed, setTyped] = useState(String(inCart ?? item.moq))
  useBack(onBack)
  const quantity = toCount(typed)
  const problem = quantityProblem(item, quantity)
  const put = (next: number) => {
    onCart(next)
    onBack()
  }
  return (
    <Page bar={<Button disabled={problem !== ''} label={inCart ? 'Update cart' : 'Add to cart'} onPress={() => put(quantity)} />} onBack={onBack} title={item.categoryName}>
      <Box>
        <Row>
          <Thumb icon={Package} image={item.images[0] ? photoUrl(item.images[0]) : ''} size={84} />
          <Fill>
            <Strong>{item.name}</Strong>
            {item.brand !== '' && <Text tone="muted">{item.brand}</Text>}
            <Text>{`${rupees(item.pricePaise)} / ${item.unit} + ${item.gstPercent}% GST`}</Text>
          </Fill>
        </Row>
      </Box>
      <Card title="Quantity">
        <Input error={problem || undefined} keyboardType="number-pad" label={`Quantity in ${item.unit}, at least ${count(item.moq)}`} maxLength={8} onChangeText={setTyped} value={typed} />
        {!problem && <Line label="Amount before GST" value={rupees(unitPriceOf(item, quantity) * quantity)} />}
        {inCart ? <Link danger label="Remove from cart" onPress={() => put(0)} /> : null}
      </Card>
      {item.tiers.length > 0 && (
        <Card title="Bulk prices">
          <Line label={`From ${count(item.moq)} ${item.unit}`} value={rupees(item.pricePaise)} />
          {item.tiers.map((tier) => <Line key={tier.minQuantity} label={`From ${count(tier.minQuantity)} ${item.unit}`} value={rupees(tier.pricePaise)} />)}
        </Card>
      )}
      <Card title="Details">
        <Line label="In stock" value={`${count(item.stock)} ${item.unit}`} />
        <Line label="Shipped in" value={item.leadDays ? `${item.leadDays} days` : 'The same day'} />
        <Line label="HSN code" value={item.hsn} />
        {item.specs.map((spec) => <Line key={spec.label} label={spec.label} value={spec.value} />)}
        {item.description !== '' && <Text>{item.description}</Text>}
      </Card>
    </Page>
  )
}

/** The bill comes from the server, with the best offer and the advance. */
export function CheckoutPage({ cart, address, onBack, onPlaced }: { cart: SupplyCart; address: B2bAddress; onBack: () => void; onPlaced: (id: string) => void }) {
  // As it was when the page opened, so the bill does not change under it.
  const [items] = useState(() => Object.entries(cart).map(([productId, quantity]) => ({ productId, quantity })))
  const [key] = useState(newId)
  const { data: bill, error, reload } = useLoad(useCallback(() => api(`${path}/shop/cart`, b2bSupplyBillSchema, { body: { items }, method: 'POST' }), [items]))
  const [deliverTo, setDeliverTo] = useState(address)
  const [note, setNote] = useState('')
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { act, busy } = useAct()
  useBack(onBack)
  const send = async () => {
    if (!bill) return
    const checked = b2bAddressSchema.safeParse(deliverTo)
    setProblems(checked.success ? {} : problemsOf(checked.error.issues.map((issue) => ({ message: issue.message, path: ['address', ...issue.path] }))))
    if (!checked.success) return
    const worked = await act(async () => {
      const { id } = await api(`${path}/purchases`, b2bPurchaseSchema, { body: { deliverTo: checked.data, expectedTotalPaise: bill.totalPaise, items, note }, headers: { 'Idempotency-Key': key }, method: 'POST' })
      onPlaced(id)
    }, 'Sent to Infinity.')
    if (!worked) await reload() // a price may have changed
  }
  return (
    <Page bar={bill ? <Button busy={busy} label={`Send order, ${rupees(bill.totalPaise)}`} onPress={() => void send()} /> : undefined} onBack={onBack} title="Buy from Infinity">
      {!bill && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {bill && (
        <>
          <Items bill={bill} />
          <Card title="Payment">
            <Line label="Advance, after we accept" value={bill.advancePaise ? rupees(bill.advancePaise) : 'None'} />
            <Line label="When the goods arrive" value={rupees(bill.totalPaise - bill.advancePaise)} />
          </Card>
          <Card title="Deliver to">
            <AddressFields errors={problems} onChange={setDeliverTo} value={deliverTo} />
            <Input label="Note (optional)" maxLength={500} multiline onChangeText={setNote} value={note} />
          </Card>
        </>
      )}
    </Page>
  )
}
