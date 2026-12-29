import { useCallback, useState } from 'react'
import { ScrollView } from 'react-native'
import { ANSWER_HOURS, contractSchema, goodsNames, inboundInputSchema, inboundSchema, movementSchema, productInputSchema, productSchema, reasonNames, stateNames, stockSchema, storableGoods } from '@shared/contracts/warehousing'
import type { ContractDto, InboundDto, ProductDto } from '@shared/contracts/warehousing'
import { ArrowLeftRight, Boxes, CircleAlert, CircleCheckBig, Package, PackageX, Plus, Send, TrendingDown, Truck } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, SearchBox, Segment, Strong, Tag, Text, Thumb, Toggle, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { Bar, Fact, Figures, ItemLine, Result, RowCard, Section, Stepper, Steps, Timeline } from './look'
import { dayFromNow, newId, niceDay, niceTime, showDay, toTenths } from './model'
import { CodeInput, Fields, sellerPath, StatusTag, useAct, useBack, useForm, WordsSheet } from './parts'
import type { Open } from './Seller'

/** What a seller sells, where it is, and what they send to the warehouse. */

export const fetchProducts = () => api(`${sellerPath}/products`, z.array(productSchema))
const matches = (words: string, search: string) => words.toLowerCase().includes(search.trim().toLowerCase())

/* ---------- Products ---------- */

export function Products({ onOpen }: { onOpen: (page: Open) => void }) {
  const { data, error, reload } = useLoad(fetchProducts, 60_000, 'warehousing-products')
  const [search, setSearch] = useState('')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  if (!data.length) return <Result icon={Boxes} ink="accent" sub="Each product gets your own code. The warehouse scans it, so nothing is mixed up." title="Add your first product"><Button icon={Plus} label="Add a product" onPress={() => onOpen({ name: 'newProduct' })} /></Result>
  const found = data.filter((one) => matches(`${one.sku} ${one.name} ${one.barcode}`, search))
  return (
    <>
      <SearchBox label="Name, SKU or barcode" onChange={setSearch} value={search} />
      {found.map((one) => (
        <RowCard
          icon={one.isLow ? TrendingDown : Package} ink={one.isLow ? 'red' : one.isActive ? 'accent' : 'grey'} key={one.id} onPress={() => onOpen({ id: one.id, name: 'product' })} title={one.name}
          right={one.isLow ? <Tag label="Low" tone="danger" /> : one.isActive ? <Strong>{one.available.toLocaleString('en-IN')}</Strong> : <Tag label="Off" />} sub={`${one.sku} · ${goodsNames[one.goodsType]}`}
        >
          <Bar label={`${one.available} of ${one.onHand} available`} of={one.onHand} value={one.available} />
          <Text size="caption" tone="muted">{`${one.available} available of ${one.onHand}${one.reserved ? ` · ${one.reserved} reserved` : ''}${one.blocked ? ` · ${one.blocked} blocked` : ''}`}</Text>
        </RowCard>
      ))}
      {!found.length && <Empty icon={Boxes}>Nothing found.</Empty>}
    </>
  )
}

export function ProductPage({ id, onBack }: { id?: string; onBack: () => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(fetchProducts)
  if (!data) return <Page onBack={onBack} title="Product">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  return <ProductForm onBack={onBack} product={data.find((one) => one.id === id)} />
}
const productFields = [['sku', 'SKU, your own short code'], ['name', 'Name']] as const
function ProductForm({ product, onBack }: { product: ProductDto | undefined; onBack: () => void }) {
  const { act, busy } = useAct()
  const form = useForm(productInputSchema, product ?? { barcode: '', goodsType: 'general', hasExpiry: false, isActive: true, isHygiene: false, lowStockAt: 0, maxTenths: null, name: '', safetyStock: 0, sku: '', unitGrams: 0 })
  const [warmest, setWarmest] = useState(product?.maxTenths == null ? '' : String(product.maxTenths / 10))
  const say = useSay()
  const { values, set, problems } = form
  const number = (name: 'unitGrams' | 'lowStockAt' | 'safetyStock', label: string) => <Input error={problems[name]} keyboardType="number-pad" label={label} onChangeText={(text) => set({ [name]: Number(text.replace(/\D/g, '')) })} placeholder="0" value={values[name] ? String(values[name]) : ''} />
  const save = () => {
    const maxTenths = warmest.trim() ? toTenths(warmest) : null
    if (maxTenths === undefined) return say('Enter the temperature like 4.5 or -18.')
    const checked = form.check()
    const body = checked && { ...checked, maxTenths }
    if (body) void act(async () => { await api(`${sellerPath}/products${product ? `/${product.id}` : ''}`, z.array(productSchema), { body, method: product ? 'PUT' : 'POST' }); onBack() }, 'Saved.')
  }
  return (
    <Page onBack={onBack} title={product ? product.sku : 'Add a product'}>
      {product && <Figures figures={[['on hand', String(product.onHand)], ['reserved', String(product.reserved)], ['on the road', String(product.inTransit)], ['available', String(product.available)]]} />}
      <Card title="The product">
        <Fields fields={productFields} form={form} />
        <CodeInput label="Barcode (empty: the SKU)" onChange={(barcode) => set({ barcode })} value={String(values.barcode)} />
        <Choices label="Kind of goods" onPress={(goodsType) => set({ goodsType })} options={storableGoods.map((type) => [type, goodsNames[type]] as const)} value={values.goodsType as (typeof storableGoods)[number]} />
      </Card>
      <Card title="For the warehouse">
        {number('unitGrams', 'Weight of one, in grams')}
        <Text size="caption" tone="muted">The scale checks each parcel with it. Leave it empty when you do not know it.</Text>
        {number('lowStockAt', 'Tell me when fewer are left than')}
        {number('safetyStock', 'Keep back from other shops')}
        {product && product.safetyStock > 0 && <Text size="caption" tone="muted">{`Offer at most ${product.forChannels} in all shops together.`}</Text>}
        <Input label="Must stay below, in °C (only cold goods)" onChangeText={setWarmest} placeholder="8" value={warmest} />
        <Row><Fill><Text>It has an expiry date</Text></Fill><Toggle label="It has an expiry date" onChange={(hasExpiry) => set({ hasExpiry })} value={values.hasExpiry === true} /></Row>
        <Row><Fill><Text>Hygiene item</Text><Text size="caption" tone="muted">A return is never sold again.</Text></Fill><Toggle label="Hygiene item" onChange={(isHygiene) => set({ isHygiene })} value={values.isHygiene === true} /></Row>
        <Row><Fill><Text>Active</Text></Fill><Toggle label="Active" onChange={(isActive) => set({ isActive })} value={values.isActive === true} /></Row>
      </Card>
      <Button busy={busy} label="Save" onPress={save} />
    </Page>
  )
}

/* ---------- Choosing products, for an arrival and an order ---------- */

export type Picked = { product: ProductDto; quantity: number }
/** The chosen products with their numbers. "Add" opens the list of all others. */
export function PickedList({ picked, products, onChange, max }: { picked: readonly Picked[]; products: readonly ProductDto[]; onChange: (picked: Picked[]) => void; /** Shows what is left in stock. */ max?: boolean }) {
  const [search, setSearch] = useState('')
  const left = products.filter(({ id, isActive }) => isActive && !picked.some(({ product }) => product.id === id))
  const found = left.filter((one) => matches(`${one.sku} ${one.name} ${one.barcode}`, search))
  return (
    <Card title="Products">
      {picked.map(({ product, quantity }) => (
        <Row key={product.id}>
          <Fill><Strong>{product.name}</Strong><Text size="caption" tone={max && quantity > product.available ? 'danger' : 'muted'}>{max ? `${product.sku} · ${product.available} available` : product.sku}</Text><Link danger label="Remove" onPress={() => onChange(picked.filter((one) => one.product.id !== product.id))} /></Fill>
          <Stepper label={`Quantity of ${product.name}`} onChange={(next) => onChange(picked.map((one) => (one.product.id === product.id ? { ...one, quantity: next } : one)))} value={quantity} />
        </Row>
      ))}
      {left.length > 5 && <SearchBox label="Add a product" onChange={setSearch} value={search} />}
      {found.slice(0, 5).map((product) => <Button icon={Plus} key={product.id} label={max ? `${product.name} (${product.available})` : product.name} onPress={() => { onChange([...picked, { product, quantity: 1 }]); setSearch('') }} tone="soft" />)}
      {left.length > 0 && !found.length && <Text tone="muted">Nothing found.</Text>}
    </Card>
  )
}

/* ---------- Arrivals ---------- */

const units = (row: InboundDto) => row.products.reduce((sum, { planned }) => sum + planned, 0)
const stepOf: Partial<Record<InboundDto['status'], number>> = { arrived: 1, checking: 1, closed: 4, difference_found: 1, planned: 0, put_away: 2 }

export function SellerArrivals({ onOpen }: { onOpen: (page: Open) => void }) {
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/inbounds`, z.array(inboundSchema)), []), 30_000, 'warehousing-seller-arrivals')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  if (!data.length) return <Result icon={Truck} ink="blue" sub="Tell the warehouse what arrives and when. It counts everything, and your stock goes up when the goods are in their bins." title="Nothing on the way"><Button icon={Send} label="Send goods" onPress={() => onOpen({ name: 'plan' })} /></Result>
  return data.map((row) => (
    <RowCard
      icon={row.status === 'closed' ? CircleCheckBig : row.status === 'difference_found' ? CircleAlert : Truck} ink={row.status === 'closed' ? 'green' : row.status === 'difference_found' ? 'red' : 'blue'} key={row.id}
      onPress={() => onOpen({ id: row.id, name: 'arrival' })} right={<StatusTag value={row.status} />} sub={`${units(row)} units · ${niceTime(row.expectedAt)}`} title={row.warehouse.name}
    >
      {row.status === 'difference_found' && <Text tone="danger">The count is not what you planned. Please answer.</Text>}
    </RowCard>
  ))
}

export function ArrivalDetail({ id, onBack }: { id: string; onBack: () => void }) {
  useBack(onBack)
  const at = `${sellerPath}/inbounds/${id}`
  const { data, error, reload, change } = useLoad(useCallback(() => api(at, inboundSchema), [at]), 30_000)
  const { act, busy } = useAct()
  const [isCancelling, setCancelling] = useState(false)
  const [note, setNote] = useState('')
  if (!data) return <Page onBack={onBack} title="Arrival">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const send = (step: string, body: object) => act(async () => { const next = await api(`${at}/${step}`, inboundSchema, { body, method: 'POST' }); change(() => next) })
  const photos = data.counted.flatMap((one) => one.photos)
  const isCounted = !['planned', 'arrived', 'cancelled'].includes(data.status)
  return (
    <Page
      onBack={onBack} onRefresh={reload} title={data.code}
      overlay={isCancelling ? <WordsSheet action="Cancel this delivery" busy={busy} note="The warehouse no longer expects these goods." onClose={() => setCancelling(false)} onSend={(reason) => void send('cancel', { reason }).then(() => setCancelling(false))} title="Cancel this delivery" /> : undefined}
    >
      {stepOf[data.status] === undefined ? <Row><StatusTag value={data.status} /></Row> : <Steps at={stepOf[data.status]!} steps={['Arrive', 'Count', 'Put away', 'Done']} />}
      {data.status === 'difference_found' && (
        <Result icon={CircleAlert} ink="red" sub={`After ${ANSWER_HOURS} hours without an answer the warehouse goes on with its count.`} title="The count differs from your plan">
          <Input label="Note to the warehouse (optional)" maxLength={300} onChangeText={setNote} value={note} />
          <Button busy={busy} label="Accept the count" onPress={() => void send('answer', { answer: 'accept', note })} />
          <Button busy={busy} label="Ask for a recount" onPress={() => void send('answer', { answer: 'recount', note })} tone="soft" />
        </Result>
      )}
      <Card title={isCounted ? 'Counted' : 'Announced'}>
        {data.products.map((one) => <ItemLine done={one.good + one.damaged} key={one.productId} name={one.name} note={[one.damaged ? `${one.damaged} damaged` : '', data.checkedAt && one.difference ? (one.difference > 0 ? `${one.difference} too many` : `${-one.difference} missing`) : ''].filter(Boolean).join(', ')} sku={one.sku} total={one.planned} />)}
      </Card>
      {photos.length > 0 && <Card title="Photos of the damage"><ScrollView contentContainerStyle={{ gap: 10 }} horizontal showsHorizontalScrollIndicator={false}>{photos.map((path) => <Thumb icon={PackageX} image={photoUrl(path)} key={path} size={96} />)}</ScrollView></Card>}
      <Box>
        <Fact label="Warehouse" value={data.warehouse.name} />
        <Fact label="Expected" value={niceTime(data.expectedAt)} />
        {data.vehicle ? <Fact label="Vehicle" value={data.vehicle} /> : null}
        {data.note ? <Fact label="Your note" value={data.note} /> : null}
      </Box>
      <Section title="What happened" />
      <Timeline events={eventsOf(data.history)} />
      {data.status === 'planned' && <Button label="Cancel this delivery" onPress={() => setCancelling(true)} tone="danger" />}
    </Page>
  )
}
/** The history of an order, an arrival or a contract, the newest first. */
export const eventsOf = (history: readonly { status: string; at: string; reason: string }[]) => [...history].reverse().map(({ status, at, reason }) => ({ at: niceTime(at), note: reason, title: stateNames[status as keyof typeof stateNames] ?? status }))

const fetchPlan = async () => {
  const [contracts, products] = await Promise.all([api(`${sellerPath}/contracts`, z.array(contractSchema)), fetchProducts()])
  return { contracts: contracts.filter(({ status, kind }) => kind === 'storage' && (status === 'active' || status === 'notice_given')), products }
}
export function PlanPage({ onBack, onDone }: { onBack: () => void; onDone: (id: string) => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(fetchPlan)
  if (data?.contracts.length && data.products.some(({ isActive }) => isActive)) return <PlanForm contracts={data.contracts} onBack={onBack} onDone={onDone} products={data.products} />
  return (
    <Page onBack={onBack} title="Send goods">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : <Result icon={Truck} ink="amber" sub={data.contracts.length ? 'Add your products first. Then the warehouse knows what to count.' : 'Find a warehouse and agree to its quote. Then you can send your goods there.'} title={data.contracts.length ? 'No products yet' : 'No space yet'}><Button label="Back" onPress={onBack} /></Result>}
    </Page>
  )
}

const times = [['09:00', '9 am'], ['12:00', '12 noon'], ['15:00', '3 pm'], ['18:00', '6 pm']] as const
function PlanForm({ contracts, products, onBack, onDone }: { contracts: readonly ContractDto[]; products: readonly ProductDto[]; onBack: () => void; onDone: (id: string) => void }) {
  const say = useSay()
  const { act, busy } = useAct()
  const [key] = useState(newId)
  const [contractId, setContract] = useState(contracts[0]!.id)
  const [day, setDay] = useState(() => dayFromNow(1))
  const [time, setTime] = useState<(typeof times)[number][0]>('12:00')
  const [vehicle, setVehicle] = useState('')
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<Picked[]>([])
  const send = () => {
    const checked = inboundInputSchema.safeParse({ contractId, expectedAt: new Date(`${day}T${time}:00+05:30`).toISOString(), lines: picked.map(({ product, quantity }) => ({ productId: product.id, quantity })), note, vehicle })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    void act(async () => onDone((await api(`${sellerPath}/inbounds`, inboundSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })).id))
  }
  return (
    <Page bar={<Button busy={busy} disabled={!picked.length} icon={Send} label="Tell the warehouse" onPress={send} />} onBack={onBack} title="Send goods">
      {contracts.length > 1 ? <Box><Choices label="To which warehouse?" onPress={setContract} options={contracts.map(({ id, warehouse, zoneName }) => [id, `${warehouse.name}, ${zoneName}`] as const)} value={contractId} /></Box> : <RowCard icon={Truck} sub={`${contracts[0]!.zoneName}, ${contracts[0]!.warehouse.city}`} title={`To ${contracts[0]!.warehouse.name}`} />}
      <PickedList onChange={setPicked} picked={picked} products={products} />
      <Card title="When does it arrive?">
        <Choices label="Day" onPress={setDay} options={Array.from({ length: 7 }, (_, i) => [dayFromNow(i), i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : niceDay(dayFromNow(i)).replace(/,? \d{4}$/, '')] as const)} value={day} />
        <Choices label="About" onPress={setTime} options={times} value={time} />
      </Card>
      <Card title="Good to know">
        <Input autoCapitalize="characters" label="Vehicle number (optional)" onChangeText={setVehicle} value={vehicle} />
        <Input label="Note (optional)" maxLength={500} onChangeText={setNote} value={note} />
      </Card>
    </Page>
  )
}

/* ---------- Where it is ---------- */

const fetchStock = async () => {
  const [stock, movements] = await Promise.all([api(`${sellerPath}/stock`, z.array(stockSchema)), api(`${sellerPath}/movements`, z.array(movementSchema))])
  return { movements, stock }
}
export function SellerStockPage({ onBack }: { onBack: () => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(fetchStock)
  const [tab, setTab] = useState<'stock' | 'movements'>('stock')
  const [search, setSearch] = useState('')
  return (
    <Page onBack={onBack} onRefresh={reload} tail={<Segment onChange={setTab} options={[['stock', 'In the bins'], ['movements', 'Movements']]} value={tab} />} title="Stock in the bins">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <>
          <SearchBox label="Product, batch or bin" onChange={setSearch} value={search} />
          {tab === 'stock' && data.stock.filter((row) => matches(`${row.sku} ${row.name} ${row.batch} ${row.bin}`, search)).slice(0, 60).map((row) => (
            <RowCard
              icon={row.state === 'damaged' ? PackageX : Package} ink={row.state === 'damaged' || row.isBlocked ? 'red' : 'accent'} key={row.id} right={<Strong>{`× ${row.quantity}`}</Strong>} title={row.name}
              sub={[row.warehouseName, `bin ${row.bin}`, row.batch && `batch ${row.batch}`, row.expiresOn ? `expires ${showDay(row.expiresOn)}` : ''].filter(Boolean).join(' · ')}
            >
              {row.state === 'damaged' || row.isBlocked || row.reserved ? <Row>{row.state === 'damaged' && <Tag label="Damaged" tone="danger" />}{row.isBlocked && <Tag label="Blocked" tone="danger" />}{row.reserved > 0 && <Tag label={`${row.reserved} reserved`} tone="info" />}</Row> : null}
            </RowCard>
          ))}
          {tab === 'movements' && data.movements.filter((row) => matches(`${row.sku} ${row.batch} ${row.from} ${row.to}`, search)).slice(0, 60).map((row) => (
            <RowCard icon={ArrowLeftRight} ink={row.reason === 'damaged' || row.reason === 'corrected' ? 'red' : row.reason === 'received' ? 'green' : 'blue'} key={row.id} right={<Strong>{`× ${row.quantity}`}</Strong>} sub={`${[row.from, row.to].filter(Boolean).join(' → ')} · ${niceTime(row.at)}${row.note ? ` · ${row.note}` : ''}`} title={`${reasonNames[row.reason]}: ${row.sku}`} />
          ))}
          {!data[tab].length && <Empty icon={Boxes}>Nothing here yet.</Empty>}
        </>
      )}
    </Page>
  )
}
