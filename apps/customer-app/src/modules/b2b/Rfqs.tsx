import { useCallback, useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { b2bCategorySchema, b2bCounterSchema, b2bOrderSchema, b2bRfqInputSchema, b2bRfqSchema, b2bUnits } from '@shared/contracts/b2b'
import type { B2bPaymentMethod, B2bProduct, B2bQuote, B2bRfq } from '@shared/contracts/b2b'
import { api } from '../../api'
import { newId, rupees, showDate } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { BuyerGate } from './Business'
import { PayWays, firstWay } from './Cart'
import { dayAfter, toPaise } from './model'
import { UNDER_BAR } from './Home'
import { fetchSuppliers } from './Suppliers'
import { AddressFields, Btn, Chip, Failed, Field, Footer, Header, Label, Line, Loading, Notice, Pick, Press, Rail, Sheet, Stars, StatusPill, SupplierRow, Words, box, color, count, icons, problemsOf, showDay, text, useAction } from './parts'
import { useB2b } from './store'

const states = { awarded: ['Ordered', 'done'], closed: ['Closed', 'off'], open: ['Open', 'live'] } as const
const fetchRfqs = () => api('/b2b/rfqs', z.array(b2bRfqSchema))
const fetchCategories = () => api('/b2b/categories', z.array(b2bCategorySchema))

export function RfqsPage({ isInFront }: { isInFront: boolean }) {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const { data, error, reload } = useLoad(fetchRfqs)
  useEffect(() => {
    if (isInFront) void reload()
  }, [isInFront, reload])
  return (
    <>
      <Header onBack={back} title="Quotations" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + UNDER_BAR }]}>
        <Btn icon={icons.plus} label="New request (RFQ)" onPress={() => open({ name: 'new-rfq' })} />
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {data?.length === 0 && <Notice body="Ask several suppliers for a price at once and compare their answers." icon={icons.document} title="No requests yet" />}
        {data?.map((rfq) => {
          const [label, tone] = states[rfq.status]
          return (
            <Press key={rfq.id} onPress={() => open({ id: rfq.id, name: 'rfq' })} style={box.card}>
              <View style={box.between}><Label style={[text.strong, box.fill]}>{rfq.title}</Label><StatusPill label={label} tone={tone} /></View>
              <Words>{`${count(rfq.quantity)} ${rfq.unit} · ${rfq.number}`}</Words>
              <Label style={styles.answers}>{`${rfq.quotes.length} of ${rfq.suppliers.length} suppliers sent a price`}</Label>
            </Press>
          )
        })}
      </ScrollView>
    </>
  )
}

const deadlines = [3, 7, 14, 30]

export function NewRfqPage({ product, supplierId }: { product?: B2bProduct | undefined; supplierId?: string | undefined }) {
  const { back, buyer, config, reset } = useB2b()
  const { data: categories } = useLoad(fetchCategories, 0, 'b2b-categories')
  const [form, setForm] = useState({
    categoryId: product?.categoryId ?? '',
    details: '',
    quantity: product ? String(product.moq) : '',
    target: '',
    title: product?.name ?? '',
    unit: product?.unit ?? 'kg',
  })
  const [days, setDays] = useState(7)
  const [address, setAddress] = useState(buyer?.address)
  const [chosen, setChosen] = useState<string[]>(supplierId ? [supplierId] : [])
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { busy, error, run } = useAction()
  const change = (patch: Partial<typeof form>) => setForm((now) => ({ ...now, ...patch }))
  const { data: suppliers, error: suppliersError, reload } = useLoad(useCallback(() => (form.categoryId ? fetchSuppliers(form.categoryId) : fetchSuppliers()), [form.categoryId]))
  const most = config?.maxSuppliersPerRfq ?? 10
  const deliverTo = address ?? buyer?.address

  const toggle = (id: string) => setChosen((now) => (now.includes(id) ? now.filter((one) => one !== id) : now.length < most ? [...now, id] : now))
  const send = async () => {
    const target = form.target ? (toPaise(form.target) ?? -1) : null
    const checked = b2bRfqInputSchema.safeParse({
      categoryId: form.categoryId, closesOn: dayAfter(days), deliverTo, details: form.details, productId: product?.id ?? null,
      quantity: Number(form.quantity), supplierIds: chosen, targetPricePaise: target, title: form.title, unit: form.unit,
    })
    // The address fields name themselves "address".
    setProblems(checked.success ? {} : problemsOf(checked.error.issues.map((issue) => ({ ...issue, path: issue.path.map((part) => (part === 'deliverTo' ? 'address' : part)) }))))
    if (!checked.success) return
    await run(async () => {
      const rfq = await api('/b2b/rfqs', b2bRfqSchema, { body: checked.data, method: 'POST' })
      reset({ id: rfq.id, name: 'rfq' })
    })
  }

  if (buyer?.status !== 'approved') return <><Header onBack={back} title="Request quotations" /><ScrollView contentContainerStyle={box.content}><BuyerGate /></ScrollView></>
  return (
    <>
      <Header onBack={back} title="Request quotations" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <View style={box.card}>
          <Field error={problems.title} label="What do you need?" maxLength={120} onChangeText={(title) => change({ title })} value={form.title} />
          <Pick error={problems.categoryId ? 'Choose a category.' : ''} label="Category" onPick={(categoryId) => change({ categoryId })} options={(categories ?? []).map(({ id, name }) => [id, name] as const)} value={form.categoryId} />
          <Field error={problems.quantity} keyboardType="number-pad" label="Quantity" maxLength={8} onChangeText={(value) => change({ quantity: value.replace(/\D/g, '') })} value={form.quantity} />
          <Pick label="Unit" onPick={(unit) => change({ unit })} options={b2bUnits.map((unit) => [unit, unit] as const)} value={form.unit} />
          <Field error={problems.targetPricePaise ? 'Enter a price such as 45 or 45.50.' : ''} keyboardType="decimal-pad" label={`Price you want for one ${form.unit}, in rupees (optional)`} maxLength={12} onChangeText={(target) => change({ target })} value={form.target} />
          <Field label="Details: quality, size, packing (optional)" maxLength={2000} multiline onChangeText={(details) => change({ details })} value={form.details} />
        </View>
        <View style={box.card}>
          <Label style={text.strong}>Suppliers can answer for</Label>
          <Rail>{deadlines.map((one) => <Chip key={one} label={`${one} days`} on={one === days} onPress={() => setDays(one)} />)}</Rail>
        </View>
        <View style={box.card}>
          <Label style={text.strong}>Deliver to</Label>
          {deliverTo && <AddressFields errors={problems} onChange={(next) => setAddress(next)} value={deliverTo} />}
        </View>
        <Label style={text.strong}>{`Ask these suppliers (${chosen.length} of ${most})`}</Label>
        {problems.supplierIds && <Words style={text.error}>{problems.supplierIds}</Words>}
        {!suppliers && (suppliersError ? <Failed error={suppliersError} onRetry={() => void reload()} /> : <Loading />)}
        {suppliers?.length === 0 && <Notice icon={icons.store} title="No supplier in this category yet" />}
        {suppliers?.map((supplier) => <SupplierRow isOn={chosen.includes(supplier.id)} key={supplier.id} onPress={() => toggle(supplier.id)} supplier={supplier} />)}
      </ScrollView>
      <Footer problem={error || (Object.keys(problems).length ? 'Please correct the marked fields.' : '')}>
        <Btn busy={busy} disabled={!chosen.length} label={chosen.length > 1 ? `Ask ${chosen.length} suppliers` : 'Send request'} onPress={() => void send()} />
      </Footer>
    </>
  )
}

const answerNames = { declined: 'Declined', quoted: 'Sent a price', waiting: 'No answer yet' }

/** One request with its quotations side by side, the cheapest first. */
export function RfqPage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const load = useCallback(() => api(`/b2b/rfqs/${id}`, b2bRfqSchema), [id])
  const { data: rfq, error, reload } = useLoad(load, isInFront ? 20_000 : 0)
  const [talkId, setTalkId] = useState<string>()
  const [orderQuote, setOrderQuote] = useState<B2bQuote>()
  const { busy, error: problem, run } = useAction()
  if (!rfq) return <><Header onBack={back} title="Request" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const [label, tone] = states[rfq.status]
  const quotes = [...rfq.quotes].sort((a, b) => a.totalPaise - b.totalPaise)
  const running = quotes.filter(({ status }) => status === 'sent')
  const talk = rfq.quotes.find((quote) => quote.id === talkId)
  const close = () =>
    Alert.alert('Close this request?', 'Suppliers can no longer send a price.', [
      { style: 'cancel', text: 'Keep it open' },
      { onPress: () => void run(async () => { await api(`/b2b/rfqs/${id}/close`, b2bRfqSchema, { method: 'POST' }); await reload() }), style: 'destructive', text: 'Close' },
    ])
  return (
    <>
      <Header onBack={back} right={<StatusPill label={label} tone={tone} />} title={rfq.number} />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <View style={box.card}>
          <Words style={text.strong}>{rfq.title}</Words>
          <Line label="Quantity" value={`${count(rfq.quantity)} ${rfq.unit}`} />
          {rfq.targetPricePaise !== null && <Line label="Your price" value={`${rupees(rfq.targetPricePaise)} / ${rfq.unit}`} />}
          <Line label="Answers until" value={showDay(rfq.closesAt)} />
          {rfq.details !== '' && <Words>{rfq.details}</Words>}
          {rfq.orderId && <Btn icon={icons.receipt} label="Open the order" onPress={() => { if (rfq.orderId) open({ id: rfq.orderId, name: 'order' }) }} />}
        </View>
        {running.length > 1 && <Compare quotes={running} unit={rfq.unit} />}
        {quotes.map((quote, i) => (
          <View key={quote.id} style={[box.card, i === 0 && quotes.length > 1 && styles.best]}>
            <View style={box.between}>
              <Label adjustsFontSizeToFit={false} style={[text.strong, box.fill]}>{quote.supplier.name}</Label>
              {quote.status === 'sent' ? (i === 0 && quotes.length > 1 && <Label style={styles.bestText}>Lowest total</Label>) : <StatusPill label={quote.status === 'accepted' ? 'Accepted' : 'Refused'} tone={quote.status === 'accepted' ? 'done' : 'off'} />}
            </View>
            <Stars rating={quote.supplier.rating} ratingCount={quote.supplier.ratingCount} />
            <Label style={styles.price}>{`${rupees(quote.pricePaise)} / ${rfq.unit}`}</Label>
            <Line label="Freight" value={quote.freightPaise ? rupees(quote.freightPaise) : 'Included'} />
            <Line label="Dispatched in" value={`${quote.leadDays} days`} />
            <Line label="Price valid until" value={showDay(quote.validUntil)} />
            <Line isTotal label={`Total with ${quote.gstPercent}% GST`} value={rupees(quote.totalPaise)} />
            {quote.counterPaise !== null && quote.status === 'sent' && <Words style={styles.asked}>{`You asked for ${rupees(quote.counterPaise)}. Waiting for the supplier.`}</Words>}
            <View style={box.row}>
              <View style={box.fill}><Btn label={quote.status === 'sent' && rfq.status === 'open' ? 'Negotiate' : 'Messages'} onPress={() => setTalkId(quote.id)} tone="plain" /></View>
              {quote.status === 'sent' && rfq.status === 'open' && <View style={box.fill}><Btn label="Accept" onPress={() => setOrderQuote(quote)} /></View>}
            </View>
          </View>
        ))}
        <View style={box.card}>
          <Label style={text.strong}>Asked suppliers</Label>
          {rfq.suppliers.map((supplier) => <Line key={supplier.id} label={supplier.name} value={answerNames[supplier.answer]} />)}
        </View>
        {problem !== '' && <Words style={text.error}>{problem}</Words>}
        {rfq.status === 'open' && <Btn busy={busy} label="Close request" onPress={close} tone="danger" />}
      </ScrollView>
      {talk && <Talk isOpen={rfq.status === 'open' && talk.status === 'sent'} onChanged={reload} onClose={() => setTalkId(undefined)} quote={talk} unit={rfq.unit} />}
      {orderQuote && <AcceptSheet onChanged={reload} onClose={() => setOrderQuote(undefined)} quote={orderQuote} rfq={rfq} />}
    </>
  )
}

/** The quotations as a table: one column for each supplier. */
function Compare({ quotes, unit }: { quotes: B2bQuote[]; unit: string }) {
  const least = (pick: (quote: B2bQuote) => number) => Math.min(...quotes.map(pick))
  const rows: [string, (quote: B2bQuote) => number, (value: number) => string][] = [
    [`Price / ${unit}`, (q) => q.pricePaise, rupees],
    ['Freight', (q) => q.freightPaise, rupees],
    ['Total', (q) => q.totalPaise, rupees],
    ['Days', (q) => q.leadDays, String],
  ]
  return (
    <View style={box.card}>
      <Label style={text.strong}>Compare</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={styles.tableRow}><Label style={styles.cellHead}> </Label>{quotes.map((q) => <Label adjustsFontSizeToFit={false} key={q.id} style={[styles.cell, text.strong]}>{q.supplier.name}</Label>)}</View>
          {rows.map(([name, pick, show]) => (
            <View key={name} style={styles.tableRow}>
              <Label style={styles.cellHead}>{name}</Label>
              {quotes.map((q) => <Label key={q.id} style={[styles.cell, pick(q) === least(pick) && styles.cellBest]}>{show(pick(q))}</Label>)}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

function Talk({ quote, unit, isOpen, onClose, onChanged }: { quote: B2bQuote; unit: string; isOpen: boolean; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState('')
  const { busy, error, run, setError } = useAction()
  const send = async () => {
    const pricePaise = typed ? toPaise(typed) : null
    if (pricePaise === undefined) return setError('Enter a price such as 45 or 45.50.')
    const checked = b2bCounterSchema.safeParse({ message, pricePaise })
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? '')
    const worked = await run(async () => {
      await api(`/b2b/quotes/${quote.id}/counter`, b2bRfqSchema, { body: checked.data, method: 'POST' })
      await onChanged()
    })
    if (!worked) return
    setTyped('')
    setMessage('')
  }
  const refuse = () => run(async () => {
    await api(`/b2b/quotes/${quote.id}/refuse`, b2bRfqSchema, { method: 'POST' })
    await onChanged()
    onClose()
  })
  return (
    <Sheet onClose={onClose} title={quote.supplier.name}>
      {quote.offers.map((offer) => (
        <View key={offer.id} style={[styles.offer, offer.by === 'buyer' && styles.mine]}>
          <Label style={text.small}>{`${offer.by === 'buyer' ? 'You' : quote.supplier.name} · ${showDate(offer.createdAt)}`}</Label>
          {offer.pricePaise !== null && <Label style={text.strong}>{`${rupees(offer.pricePaise)} / ${unit}`}</Label>}
          {offer.message !== '' && <Words>{offer.message}</Words>}
        </View>
      ))}
      {isOpen && (
        <>
          <Field keyboardType="decimal-pad" label={`Price you offer for one ${unit}, in rupees`} maxLength={12} onChangeText={setTyped} value={typed} />
          <Field label="Message" maxLength={500} multiline onChangeText={setMessage} value={message} />
          {error !== '' && <Words style={text.error}>{error}</Words>}
          <Btn busy={busy} label="Send to supplier" onPress={() => void send()} />
          <Btn disabled={busy} label="Refuse this quotation" onPress={() => void refuse()} tone="danger" />
        </>
      )}
    </Sheet>
  )
}

function AcceptSheet({ rfq, quote, onClose, onChanged }: { rfq: B2bRfq; quote: B2bQuote; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { config, reset } = useB2b()
  const [key] = useState(newId)
  const [chosen, setChosen] = useState<B2bPaymentMethod>()
  const [poReference, setPoReference] = useState('')
  const { busy, error, run } = useAction()
  const way = chosen ?? firstWay(config)
  const accept = async () => {
    const worked = await run(async () => {
      const body = { expectedTotalPaise: quote.totalPaise, paymentMethod: way, poReference }
      const order = await api(`/b2b/quotes/${quote.id}/accept`, b2bOrderSchema, { body, headers: { 'Idempotency-Key': key }, method: 'POST' })
      reset({ id: order.id, name: 'order' })
    })
    if (!worked) void onChanged() // the supplier may have changed the price
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!way} label="Make purchase order" onPress={() => void accept()} />} onClose={onClose} title={`Order from ${quote.supplier.name}`}>
      <Line label={`${count(rfq.quantity)} ${rfq.unit} x ${rupees(quote.pricePaise)}`} value={rupees(rfq.quantity * quote.pricePaise)} />
      <Line label="Freight" value={rupees(quote.freightPaise)} />
      <Line isTotal label="Total with GST" value={rupees(quote.totalPaise)} />
      <Words>{`The other quotations are refused then. ${config ? `You pay within ${config.payDays} days.` : ''}`}</Words>
      {config && <PayWays config={config} onChange={setChosen} value={way} />}
      <Field label="Your PO number (optional)" maxLength={40} onChangeText={setPoReference} value={poReference} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  answers: { color: color.brand, fontSize: 12.5, fontWeight: '700' },
  best: { borderColor: color.brand, borderWidth: 1.5 },
  bestText: { color: color.success, fontSize: 12, fontWeight: '800' },
  price: { color: color.text, fontSize: 20, fontWeight: '800' },
  asked: { color: color.amber, fontWeight: '600' },
  tableRow: { borderTopColor: color.line, borderTopWidth: 1, flexDirection: 'row' },
  cellHead: { color: color.sub, fontSize: 12.5, paddingVertical: 9, width: 86 },
  cell: { color: color.text, fontSize: 13, paddingHorizontal: 6, paddingVertical: 9, width: 112 },
  cellBest: { color: color.success, fontWeight: '800' },
  offer: { alignSelf: 'flex-start', backgroundColor: color.field, borderRadius: 14, gap: 3, maxWidth: '86%', padding: 11 },
  mine: { alignSelf: 'flex-end', backgroundColor: color.tint },
})
