import { useCallback, useState } from 'react'
import { b2bQuoteInputSchema, b2bSupplierRfqSchema, stateName } from '@shared/contracts/b2b'
import type { B2bOwnProduct, B2bSupplierRfq } from '@shared/contracts/b2b'
import { api } from '../../api'
import { Box, Button, Card, Choices, Failed, Fill, Input, Loading, Page, Row, Strong, Tag, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { count, dayAfter, problemsOf, rupees, showDay, showTime, toCount, toPaise, toRupees } from './model'
import { Line, Pick, path, useAct, useBack } from './parts'

/** What the supplier can still do, in the words of the list. */
export function stateOf({ status, answer, quote, closesAt }: B2bSupplierRfq) {
  if (quote?.status === 'accepted') return ['You got the order', 'success'] as const
  if (quote?.status === 'rejected' || status !== 'open') return ['Closed', 'neutral'] as const
  if (quote?.counterPaise != null) return ['Buyer asks another price', 'warning'] as const
  if (answer === 'quoted') return ['Price sent', 'info'] as const
  if (answer === 'declined') return ['Declined', 'neutral'] as const
  return Date.parse(closesAt) < Date.now() ? (['Too late', 'neutral'] as const) : (['New', 'warning'] as const)
}
export const waitsForMe = (rfq: B2bSupplierRfq) => stateOf(rfq)[1] === 'warning'

export function RfqCard({ rfq, onPress }: { rfq: B2bSupplierRfq; onPress: () => void }) {
  const [label, tone] = stateOf(rfq)
  return (
    <Box alert={tone === 'warning'} onPress={onPress}>
      <Row>
        <Fill><Strong>{rfq.title}</Strong></Fill>
        <Tag label={label} tone={tone} />
      </Row>
      <Text>{`${count(rfq.quantity)} ${rfq.unit}${rfq.targetPricePaise === null ? '' : ` · wants ${rupees(rfq.targetPricePaise)}`}`}</Text>
      <Text tone="muted">{`${rfq.buyerName}, ${rfq.deliverTo.city} · until ${showDay(rfq.closesAt)}`}</Text>
    </Box>
  )
}

export function RfqPage({ id, products, onBack, onChanged, onOrder }: { id: string; products: B2bOwnProduct[]; onBack: () => void; onChanged: () => void; onOrder: (id: string) => void }) {
  const { data: rfq, error, reload } = useLoad(useCallback(() => api(`${path}/rfqs/${id}`, b2bSupplierRfqSchema), [id]), 20_000)
  const { act, busy } = useAct()
  const now = useNow()
  useBack(onBack)
  if (!rfq) return <Page onBack={onBack} title="Request">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const [label, tone] = stateOf(rfq)
  const isLate = Date.parse(rfq.closesAt) < now
  const canQuote = rfq.status === 'open' && (rfq.quote ? rfq.quote.status === 'sent' : !isLate)
  const changed = async () => {
    await reload()
    onChanged()
  }
  const decline = async () => {
    await act(() => api(`${path}/rfqs/${id}/decline`, b2bSupplierRfqSchema, { method: 'POST' }), 'Declined.')
    await changed()
  }
  const { orderId } = rfq
  return (
    <Page onBack={onBack} onRefresh={reload} title={rfq.number}>
      <Card title={rfq.title}>
        <Row><Fill><Text tone="muted">{rfq.categoryName}</Text></Fill><Tag label={label} tone={tone} /></Row>
        <Line label="Quantity" value={`${count(rfq.quantity)} ${rfq.unit}`} />
        {rfq.targetPricePaise !== null && <Line label="Price the buyer wants" value={`${rupees(rfq.targetPricePaise)} / ${rfq.unit}`} />}
        <Line label="Buyer" value={rfq.buyerName} />
        <Line label="Deliver to" value={`${rfq.deliverTo.city}, ${stateName(rfq.deliverTo.stateCode)} ${rfq.deliverTo.pincode}`} />
        <Line label="Answer until" value={showDay(rfq.closesAt)} />
        {rfq.details !== '' && <Text>{rfq.details}</Text>}
        {orderId && <Button label="Open the order" onPress={() => onOrder(orderId)} />}
      </Card>
      {rfq.quote && (
        <Card title="Negotiation">
          {rfq.quote.offers.map((offer) => (
            <Row key={offer.id}>
              <Fill>
                <Text size="caption" tone="muted">{`${offer.by === 'supplier' ? 'You' : rfq.buyerName} · ${showTime(offer.createdAt)}`}</Text>
                {offer.message !== '' && <Text>{offer.message}</Text>}
              </Fill>
              {offer.pricePaise !== null && <Strong>{rupees(offer.pricePaise)}</Strong>}
            </Row>
          ))}
        </Card>
      )}
      {/* A new form when the price or the wish of the buyer has changed. */}
      {canQuote && <QuoteForm key={`${rfq.quote?.pricePaise}-${rfq.quote?.counterPaise}`} onSaved={changed} products={products} rfq={rfq} />}
      {canQuote && !rfq.quote && rfq.answer !== 'declined' && <Button busy={busy} label="I cannot supply this" onPress={() => void decline()} tone="danger" />}
    </Page>
  )
}

const validDays = ['7', '15', '30'] as const

function QuoteForm({ rfq, products, onSaved }: { rfq: B2bSupplierRfq; products: B2bOwnProduct[]; onSaved: () => Promise<void> }) {
  const { quote } = rfq
  const [price, setPrice] = useState(quote ? toRupees(quote.counterPaise ?? quote.pricePaise) : '')
  // Only goods that are here, in the unit and quantity the buyer asks for.
  const enough = products.filter(({ stock, unit }) => unit === rfq.unit && stock >= rfq.quantity)
  const [productId, setProductId] = useState(quote?.productId ?? (enough.length === 1 ? (enough[0]?.id ?? '') : ''))
  const [freight, setFreight] = useState(quote ? toRupees(quote.freightPaise) : '0')
  const [leadDays, setLeadDays] = useState(String(quote?.leadDays ?? 5))
  const [days, setDays] = useState<(typeof validDays)[number]>('15')
  const [message, setMessage] = useState('')
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { act, busy } = useAct()
  const beforeTax = toPaise(price) * rfq.quantity + toPaise(freight)
  const send = async () => {
    const checked = b2bQuoteInputSchema.safeParse({
      freightPaise: toPaise(freight), leadDays: toCount(leadDays), message, pricePaise: toPaise(price), productId, validUntil: dayAfter(Number(days)),
    })
    setProblems(checked.success ? {} : problemsOf(checked.error.issues))
    if (!checked.success) return
    await act(() => api(`${path}/rfqs/${rfq.id}/quote`, b2bSupplierRfqSchema, { body: checked.data, method: 'PUT' }), 'Sent to the buyer.')
    await onSaved()
  }
  if (!enough.length) {
    return <Card title="Your quotation"><Text>{`You need ${count(rfq.quantity)} ${rfq.unit} of a product in your stock to send a price. Buy from Infinity first.`}</Text></Card>
  }
  return (
    <Card title={quote ? 'Change your price' : 'Your quotation'}>
      {quote?.counterPaise != null && <Text>{`The buyer asks for ${rupees(quote.counterPaise)}. It is filled in below: send it to agree, or change it.`}</Text>}
      <Pick error={problems.productId ? 'Choose the product.' : undefined} label="Product from your stock" onPick={setProductId} options={enough.map(({ id, name, stock, unit }) => [id, `${name} (${count(stock)} ${unit})`] as const)} value={productId} />
      <Input error={problems.pricePaise} keyboardType="decimal-pad" label={`Price for one ${rfq.unit} in rupees, before GST`} maxLength={12} onChangeText={setPrice} value={price} />
      <Input error={problems.freightPaise} keyboardType="decimal-pad" label="Freight in rupees, 0 when it is included" maxLength={10} onChangeText={setFreight} value={freight} />
      <Input error={problems.leadDays} keyboardType="number-pad" label="Days until you dispatch" maxLength={3} onChangeText={setLeadDays} value={leadDays} />
      <Choices label="The price is valid for" onPress={setDays} options={validDays.map((one) => [one, `${one} days`] as const)} value={days} />
      <Input label="Message (optional)" maxLength={500} multiline onChangeText={setMessage} value={message} />
      {Number.isFinite(beforeTax) && <Line label="Total before GST" value={rupees(beforeTax)} />}
      <Button busy={busy} label={quote ? 'Send new price' : 'Send quotation'} onPress={() => void send()} />
    </Card>
  )
}
