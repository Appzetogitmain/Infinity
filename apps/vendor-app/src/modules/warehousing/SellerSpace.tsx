import { useCallback, useState } from 'react'
import { conditionNames, contractSchema, enquiryInputSchema, goodsNames, goodsTypes, invoiceDetailSchema, invoiceSchema, spaceSchema, usageSchema, zoneKindNames, zoneKinds } from '@shared/contracts/warehousing'
import type { ContractDto, GoodsType, SpaceDto, ZoneKind } from '@shared/contracts/warehousing'
import { walletSchema } from '@shared/contracts/payments'
import { degrees } from '@shared/contracts/warehousing/work'
import { Building2, CalendarClock, Clock, FileText, IndianRupee, MapPin, Receipt, Send, UserPlus, Warehouse } from 'lucide-react-native'
import { ScrollView } from 'react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, SearchBox, Sheet, Strong, Tag, Text, Thumb, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { Bar, Fact, Figures, Result, RowCard, Section, Stepper, Timeline } from './look'
import { binsOf, dayFromNow, maskDay, newId, niceDay, niceTime, rupees, toDay, unitName, unitsOf, WEB } from './model'
import { sellerPath, StatusTag, useAct, useBack, WordsSheet } from './parts'
import type { Open } from './Seller'
import { eventsOf } from './SellerGoods'

/** Finding space, the contract about it, and what it costs. */

type Zone = SpaceDto['zones'][number]
const fetchSpaces = () => api(`${sellerPath}/spaces`, z.array(spaceSchema))

export function SpacesPage({ onBack, onAsked }: { onBack: () => void; onAsked: (contractId: string) => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(fetchSpaces)
  const [search, setSearch] = useState('')
  const [asking, setAsking] = useState<{ zone: Zone; name: string }>()
  const [kind, setKind] = useState<ZoneKind>('storage')
  const places = data?.map((one) => ({ ...one, zones: one.zones.filter((zone) => zone.kind === kind) })).filter(({ zones }) => zones.length) ?? []
  const found = places.filter(({ warehouse }) => [warehouse.name, warehouse.city, warehouse.state, warehouse.pincode].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <Page onBack={onBack} onRefresh={reload} overlay={asking ? <EnquirySheet {...asking} onAsked={onAsked} onClose={() => setAsking(undefined)} /> : undefined} title="Find space">
      <SearchBox label="City, PIN code or name" onChange={setSearch} value={search} />
      <Choices label="What do you need?" onPress={setKind} options={zoneKinds.map((one) => [one, zoneKindNames[one]] as const)} value={kind} />
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : !found.length && <Empty icon={MapPin}>{places.length ? 'No warehouse there. Try another city.' : 'No warehouse offers this yet.'}</Empty>}
      {found.map(({ warehouse, zones }) => (
        <RowCard icon={warehouse.isOurs ? Building2 : Warehouse} key={warehouse.id} right={warehouse.isOurs ? <Tag label="By Infinity" tone="info" /> : undefined} sub={`${warehouse.addressLine}, ${warehouse.city} ${warehouse.pincode}`} title={warehouse.name}>
          {warehouse.about ? <Text tone="muted">{warehouse.about}</Text> : null}
          {zones.map((zone) => (
            <Box key={zone.id}>
              {zone.photos.length > 0 && <ScrollView contentContainerStyle={{ gap: 10 }} horizontal showsHorizontalScrollIndicator={false}>{zone.photos.map((path) => <Thumb icon={Warehouse} image={photoUrl(path)} key={path} size={120} />)}</ScrollView>}
              <Row><Fill><Strong>{zone.name}</Strong><Text size="caption" tone="muted">{zone.goods.map((type) => goodsNames[type]).join(', ')}</Text></Fill>{zone.minTenths !== null && <Tag label={`${degrees(zone.minTenths)} to ${degrees(zone.maxTenths ?? 0)}`} tone="info" />}</Row>
              {sizeOf(zone) ? <Text size="caption" tone="muted">{sizeOf(zone)}</Text> : null}
              {zone.rules ? <Text size="caption" tone="muted">{zone.rules}</Text> : null}
              <Row><Fill><Text size="title">{rupees(zone.ratePaise)}</Text><Text size="caption" tone="muted">{`for a ${unitName(zone.kind, false)} and day`}</Text></Fill><Tag label={zone.kind === 'space' ? (zone.unitsFree ? 'Free' : 'Taken') : zone.unitsFree ? `${zone.unitsFree} free` : 'Full'} tone={zone.unitsFree ? 'success' : 'neutral'} /></Row>
              <Button disabled={!zone.unitsFree} label={zone.unitsFree ? 'Ask for a quote' : 'Full'} onPress={() => setAsking({ name: warehouse.name, zone })} />
            </Box>
          ))}
        </RowCard>
      ))}
    </Page>
  )
}

const sizeOf = ({ areaSqft, heightFt, docks, accessHours }: Zone) => [areaSqft && `${areaSqft.toLocaleString('en-IN')} sq ft`, heightFt && `${heightFt} ft high`, docks && `${docks} ${docks === 1 ? 'dock' : 'docks'}`, accessHours].filter(Boolean).join(' · ')

function EnquirySheet({ zone, name, onClose, onAsked }: { zone: Zone; name: string; onClose: () => void; onAsked: (contractId: string) => void }) {
  const say = useSay()
  const { act, busy } = useAct()
  const [key] = useState(newId)
  const [goodsType, setGoodsType] = useState<GoodsType>(zone.goods[0] ?? 'general')
  const [goods, setGoods] = useState('')
  const [units, setUnits] = useState(1)
  const [start, setStart] = useState(() => dayFromNow(1).split('-').reverse().join('-'))
  const [end, setEnd] = useState('')
  const send = () => {
    const [startDay, endDay] = [toDay(start), end ? toDay(end) : null]
    if (!startDay || endDay === undefined) return say('Enter a day as day-month-year, such as 31-12-2027.')
    const checked = enquiryInputSchema.safeParse({ endDay, goods, goodsType, startDay, units, zoneId: zone.id })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    void act(async () => onAsked((await api(`${sellerPath}/contracts`, contractSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })).id))
  }
  return (
    <Sheet onClose={onClose} title={`${name}, ${zone.name}`}>
      <Choices label="Kind of goods" onPress={setGoodsType} options={goodsTypes.filter((type) => zone.goods.includes(type)).map((type) => [type, goodsNames[type]] as const)} value={goodsType} />
      <Input label="What do you want to store?" maxLength={500} multiline onChangeText={setGoods} placeholder="Cartons of tea, 40 x 30 x 30 cm, 12 kg each" value={goods} />
      <Row><Fill><Text>{`How many ${unitName(zone.kind)}`}</Text><Text size="caption" tone="muted">{`${rupees(zone.ratePaise * units)} a day at the listed rate`}</Text></Fill><Stepper label={`How many ${unitName(zone.kind)}`} onChange={setUnits} value={units} /></Row>
      <Row>
        <Fill><Input keyboardType="number-pad" label="From" onChangeText={(text) => setStart(maskDay(text))} value={start} /></Fill>
        <Fill><Input keyboardType="number-pad" label="Until (optional)" onChangeText={(text) => setEnd(maskDay(text))} placeholder="Open end" value={end} /></Fill>
      </Row>
      <Text size="caption" tone="muted">You get a quote with the rates, the deposit and the terms. You pay nothing before you agree.</Text>
      <Button busy={busy} icon={Send} label="Ask for a quote" onPress={send} />
    </Sheet>
  )
}

/* ---------- Contracts ---------- */

export function Contracts({ onBack, onOpen }: { onBack: () => void; onOpen: (page: Open) => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/contracts`, z.array(contractSchema)), []))
  return (
    <Page onBack={onBack} onRefresh={reload} title="Contracts">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : !data.length && <Result icon={FileText} ink="accent" sub="Ask a warehouse for a quote. You see all rates before you pay." title="No contract yet"><Button label="Find space" onPress={() => onOpen({ name: 'spaces' })} /></Result>}
      {data?.map((one) => (
        <RowCard icon={Warehouse} ink={one.status === 'active' ? 'green' : one.status === 'quoted' ? 'amber' : 'grey'} key={one.id} onPress={() => onOpen({ id: one.id, name: 'contract' })} right={<StatusTag value={one.status} />} sub={`${unitsOf(one.kind, one.units)} · ${one.zoneName}, ${one.warehouse.city}`} title={one.warehouse.name}>
          {one.duePaise > 0 ? <Text tone="danger">{`${rupees(one.duePaise)} to pay`}</Text> : null}
        </RowCard>
      ))}
    </Page>
  )
}

const before = ['enquiry', 'quoted', 'declined']
export function ContractPage({ id, onBack, onOpen }: { id: string; onBack: () => void; onOpen: (page: Open) => void }) {
  useBack(onBack)
  const at = `${sellerPath}/contracts/${id}`
  const { data, error, reload } = useLoad(useCallback(async () => {
    // Reading the contract also starts it when its deposit was just paid.
    const contract = await api(at, contractSchema)
    const [wallet, usage] = await Promise.all([api('/wallet', walletSchema), before.includes(contract.status) ? [] : api(`${at}/usage`, usageSchema)])
    return { balance: wallet.balancePaise, contract, usage }
  }, [at]), 30_000)
  const { act, busy } = useAct()
  const [asks, setAsks] = useState<'decline' | 'notice'>()
  if (!data) return <Page onBack={onBack} title="Contract">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { contract, balance, usage } = data
  const change = (work: () => Promise<unknown>, done?: string) => act(async () => { await work(); await reload() }, done)
  const send = (step: string, body: object) => change(() => api(`${at}/${step}`, contractSchema, { body, method: 'POST' }))
  const isQuoted = contract.status === 'quoted'
  const isRunning = ['active', 'suspended'].includes(contract.status)
  return (
    <Page
      onBack={onBack} onRefresh={reload} title={contract.warehouse.name}
      overlay={asks ? (
        <WordsSheet
          action={asks === 'notice' ? 'Give notice' : 'Decline'} busy={busy} onClose={() => setAsks(undefined)} onSend={(reason) => void send(asks, { reason }).then(() => setAsks(undefined))} title={asks === 'notice' ? 'End this contract' : 'Decline'}
          note={asks === 'notice' ? `The notice is ${contract.noticeDays} days. Take your goods out in that time. The deposit comes back, less what you still owe.` : 'The space is given to someone else.'}
        />
      ) : undefined}
    >
      {contract.status === 'enquiry' && <Result icon={Clock} ink="amber" sub="You get a message when it is here. Your space is not reserved yet." title="The warehouse prepares your quote" />}
      {isQuoted && !contract.isAccepted && (
        <Result icon={FileText} ink="blue" sub={`The space is kept for you until ${contract.quoteUntil ? niceTime(contract.quoteUntil) : 'the quote ends'}. ${contract.depositPaise ? 'After you agree, you pay the deposit.' : 'The contract starts when you agree.'}`} title="Your quote is ready">
          <Button busy={busy} label="I agree to the rates and terms" onPress={() => void send('accept', { expectedDepositPaise: contract.depositPaise })} />
        </Result>
      )}
      {contract.duePaise > 0 && (
        <Result icon={IndianRupee} ink="amber" sub={isQuoted ? 'The contract starts when the deposit is paid. You get it back at the end, less what you still owe.' : 'Your open invoices.'} title={`${rupees(contract.duePaise)} to pay`}>
          {balance >= contract.duePaise ? <Button busy={busy} label={`Pay from my balance (${rupees(balance)})`} onPress={() => void change(() => api('/payments/wallet', z.null(), { body: { orderId: contract.id }, method: 'POST' }), 'Paid. Thank you.')} />
            : <Text tone="muted">{`Your balance is ${rupees(balance)}. Pay by card or UPI at ${WEB}.`}</Text>}
          {!isQuoted && <Button label="See the invoices" onPress={() => onOpen({ name: 'invoices' })} tone="soft" />}
        </Result>
      )}
      <Figures figures={[[unitName(contract.kind, contract.units !== 1), String(contract.units)], ['from', niceDay(contract.startDay).replace(/,? \d{4}$/, '')], ['until', contract.endDay ? niceDay(contract.endDay).replace(/,? \d{4}$/, '') : 'Notice']]} />
      {contract.kind !== 'storage' && (contract.status === 'enquiry' || isQuoted) && <VisitCard busy={busy} contract={contract} onAsk={(at) => void send('visit', { at })} />}
      {contract.kind !== 'storage' && isRunning && <PeopleCard busy={busy} contract={contract} onSave={(people) => void change(() => api(`${at}/people`, contractSchema, { body: { people }, method: 'PUT' }), 'Saved.')} />}
      <Card title="Your space">
        <Row><StatusTag value={contract.status} /></Row>
        <Fact label="Zone" value={`${contract.zoneName}, ${contract.warehouse.city}`} />
        <Fact label="Goods" value={`${goodsNames[contract.goodsType]}: ${contract.goods}`} />
        <Fact label="Phone" value={`+91 ${contract.warehouse.phone}`} />
      </Card>
      {contract.status === 'active' && contract.kind === 'storage' && <MoreCard busy={busy} contract={contract} onAdd={(units) => void change(() => api(`${at}/more`, contractSchema, { body: { units }, method: 'POST' }), 'You have more space now.')} />}
      {contract.terms ? <Rates contract={contract} /> : null}
      {contract.entryReport && <Card title="Condition of the space">{contract.entryReport.map(({ item, condition, note }) => { const end = contract.exitReport?.find((one) => one.item === item); return <Fact key={item} label={note ? `${item} (${note})` : item} value={end ? `${conditionNames[condition]} → ${conditionNames[end.condition]}${end.note ? `, ${end.note}` : ''}` : conditionNames[condition]} /> })}</Card>}
      {usage.length > 0 && (
        <Card title="Bins you use">
          {usage.slice(0, 7).map((one) => <Row key={one.day}><Fill><Fact label={niceDay(one.day)} value={`${binsOf(one.binsUsed)} · ${one.items.toLocaleString('en-IN')} items`} /><Bar label={`${one.binsUsed} bins`} of={Math.max(...usage.map(({ binsUsed }) => binsUsed), 1)} value={one.binsUsed} /></Fill></Row>)}
        </Card>
      )}
      <Section title="What happened" />
      <Timeline events={eventsOf(contract.history)} />
      {(contract.status === 'enquiry' || isQuoted) && <Button label="Decline" onPress={() => setAsks('decline')} tone="danger" />}
      {isRunning && <Button label="End this contract" onPress={() => setAsks('notice')} tone="danger" />}
    </Page>
  )
}

const hours = [['10:00', '10 am'], ['13:00', '1 pm'], ['16:00', '4 pm']] as const
/** A look at the place before anybody signs. */
function VisitCard({ contract, busy, onAsk }: { contract: ContractDto; busy: boolean; onAsk: (at: string) => void }) {
  const [isOpen, setOpen] = useState(false)
  const [day, setDay] = useState(() => dayFromNow(1))
  const [hour, setHour] = useState<(typeof hours)[number][0]>('13:00')
  return (
    <RowCard icon={CalendarClock} ink={contract.isVisitSet ? 'green' : 'blue'} sub={contract.visitAt ? (contract.isVisitSet ? 'Confirmed by the warehouse' : 'The warehouse has to confirm it') : 'Look at the space before you decide'} title={contract.visitAt ? niceTime(contract.visitAt) : 'Visit the space'}>
      {isOpen ? (
        <>
          <Choices label="Day" onPress={setDay} options={Array.from({ length: 6 }, (_, i) => [dayFromNow(i + 1), niceDay(dayFromNow(i + 1)).replace(/,? \d{4}$/, '')] as const)} value={day} />
          <Choices label="Time" onPress={setHour} options={hours} value={hour} />
          <Button busy={busy} label="Ask for this time" onPress={() => { setOpen(false); onAsk(new Date(`${day}T${hour}:00+05:30`).toISOString()) }} />
        </>
      ) : <Link label={contract.visitAt ? 'Another time' : 'Choose a time'} onPress={() => setOpen(true)} />}
    </RowCard>
  )
}
/** Who gets in. The list is empty after the last day. */
function PeopleCard({ contract: { people }, busy, onSave }: { contract: ContractDto; busy: boolean; onSave: (people: ContractDto['people']) => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  return (
    <Card title="Who may enter">
      {people.map((one) => <Row key={one.phone}><Fill><Strong>{one.name}</Strong><Text size="caption" tone="muted">{`+91 ${one.phone}`}</Text></Fill><Link danger disabled={busy} label="Remove" onPress={() => onSave(people.filter(({ phone: other }) => other !== one.phone))} /></Row>)}
      <Input label="Name" onChangeText={setName} value={name} />
      <Input keyboardType="number-pad" label="Phone" maxLength={10} onChangeText={setPhone} value={phone} />
      <Button busy={busy} disabled={name.trim().length < 2 || phone.length < 10} icon={UserPlus} label="Add" onPress={() => { onSave([...people.filter((one) => one.phone !== phone), { name, phone }]); setName(''); setPhone('') }} tone="soft" />
    </Card>
  )
}
function MoreCard({ contract, busy, onAdd }: { contract: ContractDto; busy: boolean; onAdd: (units: number) => void }) {
  const [units, setUnits] = useState(1)
  return (
    <Card title="Need more space?">
      <Row><Fill><Text>More pallet places</Text><Text size="caption" tone="muted">{`${rupees(contract.storagePaise * units)} more a day, from today`}</Text></Fill><Stepper label="More pallet places" onChange={setUnits} value={units} /></Row>
      <Button busy={busy} disabled={!units} label="Add them at my rate" onPress={() => onAdd(units)} tone="soft" />
    </Card>
  )
}

function Rates({ contract }: { contract: ContractDto }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <Card title="Rates and terms">
      <Fact label={`A ${unitName(contract.kind, false)} and day`} value={rupees(contract.storagePaise)} />
      <Fact label="Each unit received" value={rupees(contract.handlingPaise)} />
      <Fact label="Each order, one item" value={rupees(contract.orderPaise)} />
      <Fact label="Each further item" value={rupees(contract.itemPaise)} />
      <Fact label={contract.paidPaise ? 'Deposit, paid' : 'Deposit'} value={rupees(contract.depositPaise)} />
      <Fact label="Notice" value={`${contract.noticeDays} days`} />
      {contract.noticeEndsOn && <Fact label="The notice ends" value={niceDay(contract.noticeEndsOn)} />}
      {contract.status === 'ended' && <Fact label="Deposit given back" value={rupees(contract.returnedPaise)} />}
      {contract.duesPaise > 0 && <Fact label={`Kept: ${contract.duesNote}`} value={rupees(contract.duesPaise)} />}
      {isOpen && <Text tone="muted">{contract.terms}</Text>}
      <Link label={isOpen ? 'Hide the terms' : 'Read the terms'} onPress={() => setOpen(!isOpen)} />
    </Card>
  )
}

/* ---------- Invoices ---------- */

const period = (first: string, last: string) => `${niceDay(first).replace(/,? \d{4}$/, '')} – ${niceDay(last)}`
export function Invoices({ onBack, onOpen }: { onBack: () => void; onOpen: (page: Open) => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/invoices`, z.array(invoiceSchema)), []))
  const open = data?.filter(({ paidAt }) => !paidAt).reduce((sum, { totalPaise }) => sum + totalPaise, 0) ?? 0
  return (
    <Page onBack={onBack} onRefresh={reload} title="Invoices">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : data.length ? <Figures figures={[['to pay', rupees(open)], ['invoices', String(data.length)]]} /> : <Empty icon={Receipt}>Your first invoice comes at the end of the month.</Empty>}
      {data?.map((one) => <RowCard icon={Receipt} ink={one.paidAt ? 'green' : 'amber'} key={one.id} onPress={() => onOpen({ id: one.id, name: 'invoice' })} right={<Tag label={one.paidAt ? 'Paid' : 'To pay'} tone={one.paidAt ? 'success' : 'warning'} />} sub={`${one.warehouseName} · ${period(one.firstDay, one.lastDay)}`} title={rupees(one.totalPaise)} />)}
    </Page>
  )
}

export function InvoicePage({ id, onBack, onOpen }: { id: string; onBack: () => void; onOpen: (page: Open) => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/invoices/${id}`, invoiceDetailSchema), [id]))
  if (!data) return <Page onBack={onBack} title="Invoice">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  return (
    <Page onBack={onBack} title={data.code}>
      <Result icon={Receipt} ink={data.paidAt ? 'green' : 'amber'} sub={`${data.warehouseName} · ${period(data.firstDay, data.lastDay)}`} title={rupees(data.totalPaise)}>
        {data.paidAt ? <Text tone="success">{`Paid on ${niceTime(data.paidAt)}`}</Text> : <Button label="Pay" onPress={() => onOpen({ id: data.contractId, name: 'contract' })} />}
      </Result>
      <Card title="How it is counted">
        <Fact label={`Storage, ${data.placeDays} places × days`} value={rupees(data.storagePaise)} />
        <Fact label={`${data.unitsReceived} units received`} value={rupees(data.handlingPaise)} />
        <Fact label={`${data.orders} orders sent`} value={rupees(data.ordersPaise)} />
        <Fact label={`${data.extraItems} further items`} value={rupees(data.itemsPaise)} />
        {data.packingPaise > 0 && <Fact label={`${data.packedUnits} packed in jobs`} value={rupees(data.packingPaise)} />}
        <Fact isBig label="Total" value={rupees(data.totalPaise)} />
      </Card>
      {data.arrivals.length > 0 && <Card title="Received">{data.arrivals.map((one) => <Fact key={one.code} label={one.code} value={`${one.units} units`} />)}</Card>}
      {data.sent.length > 0 && <Card title="Orders">{data.sent.map((one) => <Fact key={one.externalId} label={`Order ${one.externalId}`} value={`${one.items} items`} />)}</Card>}
      <Card title="Days">{data.days.map((one) => <Fact key={one.day} label={niceDay(one.day)} value={`${one.units} places`} />)}</Card>
    </Page>
  )
}
