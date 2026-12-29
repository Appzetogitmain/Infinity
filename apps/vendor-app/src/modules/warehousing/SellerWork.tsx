import { useCallback, useState } from 'react'
import { contractSchema, stockSchema } from '@shared/contracts/warehousing'
import type { ContractDto, ProductDto, StockDto } from '@shared/contracts/warehousing'
import { countResultSchema, decisionNames, decisions, jobInputSchema, jobSchema, loadSchema, personSchema, releaseInputSchema, sellerReturnsSchema, transferInputSchema } from '@shared/contracts/warehousing/work'
import type { JobDto, ReturnDto } from '@shared/contracts/warehousing/work'
import { Boxes, CircleCheckBig, ClipboardList, Gift, Plus, Route, Scale, Send, Truck, Undo2, UserPlus, Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Fill, Input, Link, Page, Row, SearchBox, Segment, Strong, Tag, Text, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { Figures, Result, RowCard, Section, Stepper } from './look'
import { Cargo, LoadCard, LoadFacts, LoadSteps } from './Loads'
import { newId, niceDay, niceTime, rupees } from './model'
import { JobCard } from './PackingJobs'
import { sellerPath, useAct, useBack, Wait, WordsSheet } from './parts'
import { ReturnCard } from './Returns'
import type { Open } from './Seller'
import { fetchProducts, PickedList } from './SellerGoods'
import type { Picked } from './SellerGoods'

/** The rest of what a seller does: returns, counts, moving and collecting goods, and packing jobs. */

type PageProps = { onBack: () => void }
type OpenProps = PageProps & { onOpen: (page: Open) => void }

/* ---------- Returns and counts ---------- */

const rules = [['send_back', 'Send it to me'], ['dispose', 'Dispose of it']] as const
export function SellerReturns({ onBack }: PageProps) {
  useBack(onBack)
  const { data, error, reload, change } = useLoad(useCallback(() => api(`${sellerPath}/returns`, sellerReturnsSchema), []))
  const { act, busy } = useAct()
  const send = (at: string, body: object, method: 'POST' | 'PUT' = 'POST') => void act(async () => { const next = await api(`${sellerPath}/returns/${at}`, sellerReturnsSchema, { body, method }); change(() => next) }, 'Saved.')
  const open = data?.items.filter(({ decision, doneAt }) => !decision && !doneAt) ?? []
  const rest = data?.items.filter(({ decision, doneAt }) => decision || doneAt) ?? []
  const choices = ({ mayRepair }: ReturnDto) => decisions.filter((one) => one !== 'repair' || mayRepair)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Returns">
      {!data && <Wait error={error} reload={reload} />}
      {data && !data.items.length && <Result icon={Undo2} ink="green" sub="The warehouse checks each item that comes back, with a photo. You decide what happens with it." title="Nothing came back" />}
      {open.length > 0 && <Section note="Look at the photo and decide." title="Your decision" />}
      {open.map((one) => (
        <ReturnCard key={one.id} one={one}>
          {choices(one).map((decision, i) => <Button busy={busy} key={decision} label={decisionNames[decision]} onPress={() => send(`${one.id}/decide`, { decision })} tone={i ? 'soft' : 'primary'} />)}
          <Text size="caption" tone="muted">{`Until ${niceDay(one.decideBy.slice(0, 10))}. After that your rule below is used.`}</Text>
        </ReturnCard>
      ))}
      {data && <Card title="When I do not answer"><Choices label="After 7 days" onPress={(rule) => send('rule', { rule }, 'PUT')} options={rules} value={data.rule} /></Card>}
      {rest.length > 0 && <Section title="Decided" />}
      {rest.map((one) => <ReturnCard key={one.id} one={one} />)}
    </Page>
  )
}

export function SellerCounts({ onBack }: PageProps) {
  useBack(onBack)
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/counts`, z.array(countResultSchema)), []))
  const right = data?.filter(({ expected, counted }) => expected === counted).length ?? 0
  return (
    <Page onBack={onBack} onRefresh={reload} title="Stock counts">
      {!data && <Wait error={error} reload={reload} />}
      {data && !data.length && <Result icon={ClipboardList} ink="blue" sub="The warehouse counts its bins regularly. Every difference is shown here with its reason." title="No count yet" />}
      {data && data.length > 0 && <Figures figures={[['counted', String(data.length)], ['right', `${Math.round((right / data.length) * 100)} %`], ['different', String(data.length - right)]]} />}
      {data?.map((one) => {
        const isRight = one.expected === one.counted
        return <RowCard icon={isRight ? CircleCheckBig : Scale} ink={isRight ? 'green' : 'red'} key={one.id} right={isRight ? <Tag label="Right" tone="success" /> : <Tag label={one.isCorrected ? 'Corrected' : 'Not changed'} tone="warning" />} sub={`${one.warehouseName}, bin ${one.bin} · ${niceTime(one.closedAt)}${one.note ? ` · ${one.note}` : ''}`} title={isRight ? `${one.counted} × ${one.sku}` : `${one.sku}: ${one.counted} instead of ${one.expected}`} />
      })}
    </Page>
  )
}

/* ---------- Moving and collecting ---------- */

export function SellerLoads({ onBack, onOpen }: OpenProps) {
  useBack(onBack)
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/loads`, z.array(loadSchema)), []), 30_000)
  const buttons = <><Button icon={Route} label="Move to another warehouse" onPress={() => onOpen({ name: 'transfer' })} /><Button icon={Truck} label="Collect goods" onPress={() => onOpen({ name: 'release' })} tone="soft" /></>
  return (
    <Page onBack={onBack} onRefresh={reload} title="Move and collect">
      {!data ? <Wait error={error} reload={reload} /> : data.length ? buttons : <Result icon={Route} ink="blue" sub="Bring stock closer to your buyers, or let somebody you trust collect a whole lot." title="Move your goods">{buttons}</Result>}
      {data?.map((load) => <LoadCard key={load.id} load={load} onPress={() => onOpen({ id: load.id, name: 'load' })} sub={`from ${load.from.name}`} title={load.person ? `${load.person.name} collects` : `To ${load.to!.name}`} />)}
    </Page>
  )
}
export function SellerLoad({ id, onBack }: PageProps & { id: string }) {
  useBack(onBack)
  const at = `${sellerPath}/loads/${id}`
  const { data, error, reload, change } = useLoad(useCallback(() => api(at, loadSchema), [at]), 30_000)
  const { act, busy } = useAct()
  const [isCancelling, setCancelling] = useState(false)
  if (!data) return <Page onBack={onBack} title="Transfer"><Wait error={error} reload={reload} /></Page>
  const cancel = (reason: string) => void act(async () => { const next = await api(`${at}/cancel`, loadSchema, { body: { reason }, method: 'POST' }); change(() => next); setCancelling(false) })
  return (
    <Page onBack={onBack} onRefresh={reload} overlay={isCancelling ? <WordsSheet action="Cancel it" busy={busy} note="The goods stay where they are." onClose={() => setCancelling(false)} onSend={cancel} title="Cancel" /> : undefined} title={data.code}>
      {data.status === 'cancelled' ? <Tag label="Cancelled" /> : <LoadSteps load={data} />}
      {!data.cargo.length || data.status === 'loading' ? <Card title="You asked for">{data.plan.map((one) => <Row key={`${one.productId}${one.batch}`}><Fill><Strong>{one.name}</Strong><Text size="caption" tone="muted">{[one.sku, one.batch && `batch ${one.batch}`].filter(Boolean).join(' · ')}</Text></Fill><Strong>{`× ${one.planned}`}</Strong></Row>)}</Card> : null}
      <Cargo load={data} />
      <LoadFacts load={data} />
      {data.status === 'requested' && <Button label="Cancel" onPress={() => setCancelling(true)} tone="danger" />}
    </Page>
  )
}

const fetchWork = async () => {
  const [contracts, products, stock] = await Promise.all([api(`${sellerPath}/contracts`, z.array(contractSchema)), fetchProducts(), api(`${sellerPath}/stock`, z.array(stockSchema))])
  const running = contracts.filter(({ status, kind }) => kind === 'storage' && ['active', 'suspended', 'notice_given'].includes(status))
  return { places: [...new Map(running.map(({ warehouse }) => [warehouse.id, warehouse])).values()], products, stock }
}
type Place = ContractDto['warehouse']
const sellable = ({ state, isBlocked }: StockDto) => state === 'good' && !isBlocked
/** The products with what is free in this one warehouse. */
const freeIn = (products: readonly ProductDto[], stock: readonly StockDto[], place: Place | undefined) =>
  products.map((product) => ({ ...product, available: stock.filter((row) => row.productId === product.id && row.warehouseName === place?.name && sellable(row)).reduce((sum, { quantity, reserved }) => sum + quantity - reserved, 0) })).filter(({ available }) => available > 0)
const PlaceChoice = ({ label, places, value, onChange }: { label: string; places: readonly Place[]; value: string | undefined; onChange: (id: string) => void }) => <Choices label={label} onPress={onChange} options={places.map(({ id, name, city }) => [id, `${name}, ${city}`] as const)} value={value} />

export function TransferPage({ onBack, onDone }: PageProps & { onDone: () => void }) {
  useBack(onBack)
  const say = useSay()
  const { data, error, reload } = useLoad(fetchWork)
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [from, setFrom] = useState<string>()
  /** Each place with what it gets. */
  const [stops, setStops] = useState<Record<string, readonly Picked[]>>({})
  const [note, setNote] = useState('')
  if (!data) return <Page onBack={onBack} title="Move goods"><Wait error={error} reload={reload} /></Page>
  if (data.places.length < 2) return <Page onBack={onBack} title="Move goods"><Result icon={Route} ink="amber" sub="You need a running contract in the warehouse where the goods go." title="Only one warehouse"><Button label="Back" onPress={onBack} /></Result></Page>
  // It starts with a place that has something.
  const fromId = from ?? (data.places.find((place) => freeIn(data.products, data.stock, place).length) ?? data.places[0]!).id
  const products = freeIn(data.products, data.stock, data.places.find(({ id }) => id === fromId))
  const others = data.places.filter(({ id }) => id !== fromId)
  const chosen = others.filter(({ id }) => stops[id])
  const send = () => {
    const checked = transferInputSchema.safeParse({ fromWarehouseId: fromId, note, scanId, stops: chosen.map(({ id }) => ({ lines: stops[id]!.map(({ product, quantity }) => ({ productId: product.id, quantity })), toWarehouseId: id })) })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    void act(async () => { await api(`${sellerPath}/loads/transfer`, z.array(loadSchema), { body: checked.data, method: 'POST' }); onDone() }, 'The warehouse is told.')
  }
  return (
    <Page bar={<Button busy={busy} disabled={!chosen.some(({ id }) => stops[id]!.length)} icon={Send} label="Ask for the transfer" onPress={send} />} onBack={onBack} title="Move goods">
      <Box>
        <PlaceChoice label="From" onChange={(id) => { setFrom(id); setStops({}) }} places={data.places} value={fromId} />
        <Choices label="To" onPress={(id) => setStops((now) => (now[id] ? Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)) : { ...now, [id]: [] }))} options={others.map(({ id, name, city }) => [id, `${name}, ${city}`] as const)} value={chosen.map(({ id }) => id)} />
      </Box>
      {!products.length && <Text tone="muted">Nothing is free in this warehouse.</Text>}
      {products.length > 0 && chosen.map(({ id, name }) => <Section key={id} title={name} />).flatMap((title, i) => [title, <PickedList key={`l${chosen[i]!.id}`} max onChange={(picked) => setStops((now) => ({ ...now, [chosen[i]!.id]: picked }))} picked={stops[chosen[i]!.id]!} products={products} />])}
      {chosen.length > 1 && <Text tone="muted">When there is not enough for all places, each one gets its fair share.</Text>}
      <Box><Input label="Note (optional)" maxLength={300} onChangeText={setNote} value={note} /></Box>
    </Page>
  )
}

export function ReleasePage({ onBack, onDone, onOpen }: OpenProps & { onDone: () => void }) {
  useBack(onBack)
  const say = useSay()
  const { data, error, reload } = useLoad(useCallback(async () => ({ ...(await fetchWork()), people: await api(`${sellerPath}/people`, z.array(personSchema)) }), []))
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [place, setPlace] = useState<string>()
  const [personId, setPerson] = useState<string>()
  const [lots, setLots] = useState<Record<string, number>>({})
  const [search, setSearch] = useState('')
  const [vehicle, setVehicle] = useState('')
  if (!data) return <Page onBack={onBack} title="Collect goods"><Wait error={error} reload={reload} /></Page>
  const at = data.places.find(({ id }) => id === place) ?? data.places.find((one) => freeIn(data.products, data.stock, one).length) ?? data.places[0]
  const free = new Map<string, StockDto & { free: number }>()
  for (const row of data.stock.filter((one) => one.warehouseName === at?.name && sellable(one))) free.set(row.batchId, { ...row, free: (free.get(row.batchId)?.free ?? 0) + row.quantity - row.reserved })
  const all = [...free.values()].filter((one) => one.free > 0)
  const found = all.filter((one) => lots[one.batchId] || `${one.sku} ${one.name} ${one.batch}`.toLowerCase().includes(search.trim().toLowerCase()))
  const send = () => {
    const checked = releaseInputSchema.safeParse({ lines: Object.entries(lots).filter(([, quantity]) => quantity > 0).map(([batchId, quantity]) => ({ batchId, quantity })), personId, scanId, vehicle, warehouseId: at?.id })
    if (!checked.success) return say(personId ? checked.error.issues[0]!.message : 'Choose who collects the goods.')
    void act(async () => { await api(`${sellerPath}/loads/release`, z.array(loadSchema), { body: checked.data, method: 'POST' }); onDone() }, 'The warehouse is told.')
  }
  return (
    <Page bar={<Button busy={busy} disabled={!Object.values(lots).some(Boolean)} icon={Send} label="Release these goods" onPress={send} />} onBack={onBack} onRefresh={reload} title="Collect goods">
      {data.places.length > 1 && <Box><PlaceChoice label="From" onChange={(id) => { setPlace(id); setLots({}) }} places={data.places} value={at?.id} /></Box>}
      <Card action="People" onAction={() => onOpen({ name: 'people' })} title="Who collects them?">
        {data.people.length ? <Choices label="Only people on your list" onPress={setPerson} options={data.people.map(({ id, name }) => [id, name] as const)} value={personId} /> : <Button icon={UserPlus} label="Add a person" onPress={() => onOpen({ name: 'people' })} tone="soft" />}
        <Input autoCapitalize="characters" label="Vehicle number (optional)" onChangeText={setVehicle} value={vehicle} />
      </Card>
      <Section note="Each batch is kept apart." title="Lots" />
      {all.length > 5 && <SearchBox label="Product or batch" onChange={setSearch} value={search} />}
      {found.slice(0, 40).map((lot) => (
        <RowCard icon={Boxes} key={lot.batchId} right={lots[lot.batchId] ? <Stepper label={`Quantity of ${lot.sku} ${lot.batch}`} onChange={(next) => setLots((now) => ({ ...now, [lot.batchId]: Math.min(next, lot.free) }))} value={lots[lot.batchId]!} /> : <Link label="Add" onPress={() => setLots((now) => ({ ...now, [lot.batchId]: lot.free }))} />} sub={`${lot.batch ? `batch ${lot.batch} · ` : ''}${lot.free} free`} title={lot.name} />
      ))}
      {!all.length && <Text tone="muted">Nothing is free in this warehouse.</Text>}
    </Page>
  )
}

export function PeoplePage({ onBack }: PageProps) {
  useBack(onBack)
  const { data, error, reload, change } = useLoad(useCallback(() => api(`${sellerPath}/people`, z.array(personSchema)), []))
  const { act, busy } = useAct()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const send = (at: string, body: object = {}) => act(async () => { const next = await api(`${sellerPath}/people${at}`, z.array(personSchema), { body, method: 'POST' }); change(() => next) })
  return (
    <Page onBack={onBack} title="Who may collect">
      <Text tone="muted">The warehouse gives your goods only to these people.</Text>
      <Card title="Add a person">
        <Input label="Name" onChangeText={setName} value={name} />
        <Input keyboardType="number-pad" label="Phone" maxLength={10} onChangeText={setPhone} value={phone} />
        <Button busy={busy} disabled={name.trim().length < 2 || phone.length < 10} icon={UserPlus} label="Add" onPress={() => void send('', { name, phone }).then((worked) => { if (worked) { setName(''); setPhone('') } })} />
      </Card>
      {!data && <Wait error={error} reload={reload} />}
      {data?.map((one) => <RowCard icon={Users} ink="blue" key={one.id} right={<Link danger disabled={busy} label="Remove" onPress={() => void send(`/${one.id}/remove`)} />} sub={`+91 ${one.phone}`} title={one.name} />)}
    </Page>
  )
}

/* ---------- Packing jobs ---------- */

export function SellerJobs({ onBack, onOpen }: OpenProps) {
  useBack(onBack)
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/jobs`, z.array(jobSchema)), []), 60_000)
  const { act, busy } = useAct()
  const [asks, setAsks] = useState<{ job: JobDto; step: 'answer' | 'stop' }>()
  const send = (at: string, body: object, done: string) => act(async () => { await api(`${sellerPath}/jobs/${at}`, jobSchema, { body, method: 'POST' }); await reload(); setAsks(undefined) }, done)
  const add = <Button icon={Plus} label="Order a packing job" onPress={() => onOpen({ name: 'newJob' })} />
  return (
    <Page
      onBack={onBack} onRefresh={reload} title="Packing jobs"
      overlay={asks ? <WordsSheet action={asks.step === 'stop' ? 'Cancel the job' : 'Send it back'} busy={busy} label={asks.step === 'stop' ? 'Reason' : 'What has to change?'} note={asks.step === 'stop' ? 'Nothing was packed yet, so it costs nothing.' : 'The warehouse makes a new sample.'} onClose={() => setAsks(undefined)} onSend={(words) => void send(`${asks.job.id}/${asks.step}`, asks.step === 'stop' ? { reason: words } : { expectedPricePaise: asks.job.pricePaise, isApproved: false, note: words }, 'Sent.')} title={asks.job.name} /> : undefined}
    >
      {!data ? <Wait error={error} reload={reload} /> : data.length ? add : <Result icon={Gift} ink="accent" sub="Gift boxes, bundles or new labels. You see a sample and its price before the work starts." title="Let the warehouse pack it">{add}</Result>}
      {data?.map((job) => (
        <JobCard job={job} key={job.id}>
          {job.status === 'sample' && <><Button busy={busy} label={`Approve, ${rupees(job.pricePaise * job.quantity)} in all`} onPress={() => void send(`${job.id}/answer`, { expectedPricePaise: job.pricePaise, isApproved: true }, 'The work starts now.')} /><Button label="Something has to change" onPress={() => setAsks({ job, step: 'answer' })} tone="soft" /></>}
          {['requested', 'sample'].includes(job.status) && <Link danger label="Cancel this job" onPress={() => setAsks({ job, step: 'stop' })} />}
        </JobCard>
      ))}
    </Page>
  )
}

export function NewJobPage({ onBack, onDone }: PageProps & { onDone: () => void }) {
  useBack(onBack)
  const say = useSay()
  const { data, error, reload } = useLoad(fetchWork)
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [kind, setKind] = useState<'set' | 'label'>('set')
  const [place, setPlace] = useState<string>()
  const [productId, setProduct] = useState<string>()
  const [batchId, setBatch] = useState<string>()
  const [parts, setParts] = useState<Picked[]>([])
  const [quantity, setQuantity] = useState(10)
  const [instruction, setInstruction] = useState('')
  const [labelText, setLabel] = useState('')
  if (!data) return <Page onBack={onBack} title="New packing job"><Wait error={error} reload={reload} /></Page>
  if (!data.places.length) return <Page onBack={onBack} title="New packing job"><Result icon={Gift} ink="amber" sub="You need a running storage contract first." title="No space yet"><Button label="Back" onPress={onBack} /></Result></Page>
  const at = data.places.find(({ id }) => id === place) ?? data.places[0]!
  const active = data.products.filter(({ isActive }) => isActive)
  const batches = [...new Map(data.stock.filter((row) => row.productId === productId && row.warehouseName === at.name).map((row) => [row.batchId, row])).values()]
  const batch = batches.find((row) => row.batchId === batchId)
  const send = () => {
    const checked = jobInputSchema.safeParse({
      batchId: kind === 'label' ? (batchId ?? null) : null, instruction, kind, labelExpiry: kind === 'label' ? (batch?.expiresOn ?? null) : null, labelText, parts: kind === 'set' ? parts.map(({ product, quantity: each }) => ({ productId: product.id, quantity: each })) : [], productId, quantity, scanId, warehouseId: at.id,
    })
    if (!checked.success) return say(productId ? checked.error.issues[0]!.message : 'Choose a product.')
    void act(async () => { await api(`${sellerPath}/jobs`, z.array(jobSchema), { body: checked.data, method: 'POST' }); onDone() }, 'The warehouse makes a sample.')
  }
  return (
    <Page bar={<Button busy={busy} icon={Send} label="Ask for a sample" onPress={send} />} onBack={onBack} tail={<Segment onChange={setKind} options={[['set', 'Make sets'], ['label', 'Put labels on']]} value={kind} />} title="New packing job">
      <Card title={kind === 'set' ? 'What is made?' : 'What gets the label?'}>
        {data.places.length > 1 && <PlaceChoice label="Where" onChange={setPlace} places={data.places} value={at.id} />}
        <Choices label={kind === 'set' ? 'The product of the finished set' : 'Product'} onPress={(id) => { setProduct(id); setBatch(undefined); setParts(parts.filter(({ product }) => product.id !== id)) }} options={active.map(({ id, name }) => [id, name] as const)} value={productId} />
        {kind === 'label' && productId ? batches.length ? <Choices label="Batch" onPress={setBatch} options={batches.map((row) => [row.batchId, [row.batch || 'No number', row.expiresOn && `expires ${niceDay(row.expiresOn)}`].filter(Boolean).join(', ')] as const)} value={batchId} /> : <Text tone="muted">This product is not in stock there.</Text> : null}
        <Row><Fill><Text>How many</Text></Fill><Stepper label="How many" onChange={setQuantity} value={quantity} /></Row>
      </Card>
      {kind === 'set' && <><Section note="How many of each go into one set." title="In one set" /><PickedList onChange={setParts} picked={parts} products={active.filter(({ id }) => id !== productId)} /></>}
      <Card title="How it is done">
        {kind === 'label' && <Input label="Text on the label" maxLength={500} multiline onChangeText={setLabel} value={labelText} />}
        {batch?.expiresOn ? <Text tone="muted">{`The expiry date ${niceDay(batch.expiresOn)} is printed with it. It cannot be changed.`}</Text> : null}
        <Input label="Tell the packers how" maxLength={1000} multiline onChangeText={setInstruction} placeholder="Two cups on top, red ribbon, card inside" value={instruction} />
      </Card>
    </Page>
  )
}

