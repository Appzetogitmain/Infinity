import { useCallback, useState } from 'react'
import { orderInputSchema, orderSchema, shipToSchema } from '@shared/contracts/warehousing'
import type { OrderDto, ProductDto } from '@shared/contracts/warehousing'
import { ClipboardList, Package, PackageCheck, PauseCircle, Plus, Send, Truck, X } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Input, Loading, Page, Row, SearchBox, Sheet, Tag, Text, Toggle } from '../../ui'
import { useLoad } from '../../useLoad'
import { Fact, Result, RowCard, Section, Steps, Timeline } from './look'
import type { Ink } from './look'
import { niceTime, WEB } from './model'
import { Fields, sellerPath, StatusTag, useAct, useBack, useForm, WordsSheet } from './parts'
import { itemsOf } from './Picking'
import type { Open } from './Seller'
import { eventsOf, fetchProducts, PickedList } from './SellerGoods'
import type { Picked } from './SellerGoods'

/** The orders of a seller's customers, from the first tap to the proof of delivery. */

type State = OrderDto['status']
const looks: Record<State, [typeof Package, Ink]> = {
  allocated: [Package, 'blue'], cancelled: [X, 'grey'], delivered: [PackageCheck, 'green'], dispatched: [Truck, 'blue'], on_hold: [PauseCircle, 'red'], packed: [PackageCheck, 'blue'], picking: [Package, 'blue'], received: [Package, 'amber'], return_closed: [X, 'grey'], returning: [Truck, 'amber'],
}
const groups = [['all', 'All'], ['hold', 'On hold'], ['work', 'Being prepared'], ['way', 'On the way'], ['done', 'Delivered'], ['back', 'Returned or cancelled']] as const
type Group = (typeof groups)[number][0]
const inGroup: Record<Exclude<Group, 'all'>, State[]> = { back: ['returning', 'return_closed', 'cancelled'], done: ['delivered'], hold: ['on_hold'], way: ['dispatched'], work: ['received', 'allocated', 'picking', 'packed'] }

export function SellerOrders({ onOpen }: { onOpen: (page: Open) => void }) {
  const { data, error, reload } = useLoad(useCallback(() => api(`${sellerPath}/orders`, z.array(orderSchema)), []), 30_000, 'warehousing-seller-orders')
  const [group, setGroup] = useState<Group>('all')
  const [search, setSearch] = useState('')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  if (!data.length) return <Result icon={ClipboardList} ink="accent" sub={`Type in one order here, or import a whole file at ${WEB}.`} title="No orders yet"><Button icon={Plus} label="New order" onPress={() => onOpen({ name: 'newOrder' })} /></Result>
  const found = data.filter((row) => (group === 'all' || inGroup[group].includes(row.status)) && `${row.externalId} ${row.shipTo.name} ${row.shipTo.phone} ${row.shipTo.city} ${itemsOf(row)}`.toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <>
      <SearchBox label="Order, name or product" onChange={setSearch} value={search} />
      <Choices inBar label="Show" onPress={setGroup} options={groups} value={group} />
      {found.slice(0, 60).map((row) => {
        const [icon, ink] = looks[row.status]
        return (
          <RowCard icon={icon} ink={ink} key={row.id} onPress={() => onOpen({ id: row.id, name: 'order' })} right={<StatusTag value={row.status} />} sub={`${row.shipTo.name}, ${row.shipTo.city} · ${niceTime(row.createdAt)}`} title={`Order ${row.externalId}`}>
            <Text size="caption" tone="muted">{itemsOf(row)}</Text>
            {row.holdReason ? <Text size="caption" tone="danger">{row.holdReason}</Text> : null}
          </RowCard>
        )
      })}
      {!found.length && <Empty icon={ClipboardList}>No order fits.</Empty>}
    </>
  )
}

const stepOf: Partial<Record<State, number>> = { allocated: 0, delivered: 4, dispatched: 3, packed: 2, picking: 1, received: 0 }
const shipFields = [['name', 'Receiver'], ['phone', 'Phone'], ['address', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']] as const

export function OrderPage({ id, onBack }: { id: string; onBack: () => void }) {
  useBack(onBack)
  const at = `${sellerPath}/orders/${id}`
  const { data: order, error, reload, change } = useLoad(useCallback(() => api(at, orderSchema), [at]), 20_000)
  const { act, busy } = useAct()
  const [sheet, setSheet] = useState<'cancel' | 'address'>()
  if (!order) return <Page onBack={onBack} title="Order">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { shipTo } = order
  const is = (...states: State[]) => states.includes(order.status)
  const close = () => setSheet(undefined)
  const send = (step: string, body: object = {}, method: 'POST' | 'PUT' = 'POST') => act(async () => { const next = await api(`${at}/${step}`, orderSchema, { body, method }); change(() => next) })
  return (
    <Page
      onBack={onBack} onRefresh={reload} title={`Order ${order.externalId}`}
      overlay={sheet === 'cancel' ? <WordsSheet action="Cancel the order" busy={busy} note="Reserved stock becomes free again. Packed items go back into their bins." onClose={close} onSend={(reason) => void send('cancel', { reason }).then(close)} title="Cancel this order" />
        : sheet === 'address' ? <AddressSheet busy={busy} onClose={close} onSend={(body) => void send('address', body, 'PUT').then((worked) => worked && close())} order={order} /> : undefined}
    >
      {stepOf[order.status] !== undefined && <Steps at={stepOf[order.status]!} steps={['Reserved', 'Picked', 'Packed', 'Sent', 'Delivered']} />}
      {is('on_hold') && (
        <Result icon={PauseCircle} ink="red" sub={`${order.holdReason.replace(/\.?$/, '.')} ${order.heldFor === 'warehouse' ? 'The warehouse has to act.' : ''}`} title="This order waits">
          <Button busy={busy} label="Try to reserve stock again" onPress={() => void send('allocate')} />
        </Result>
      )}
      {is('cancelled', 'returning', 'return_closed') && <Row><StatusTag value={order.status} /></Row>}
      <Card title={shipTo.name}>
        <Text tone="muted">{`+91 ${shipTo.phone}`}</Text>
        <Text>{`${shipTo.address}, ${shipTo.city}, ${shipTo.state} ${shipTo.pincode}`}</Text>
        <Row>{order.isUrgent && <Tag label="Urgent" tone="danger" />}<Tag label={order.channel} /></Row>
      </Card>
      <Card title="Products">{order.lines.map((line) => <Fact key={line.id} label={line.name} value={`× ${line.quantity}`} />)}</Card>
      {(order.warehouse || order.carrier || order.proof || order.note || order.splitFrom) && (
        <Box>
          {order.warehouse && <Fact label="Warehouse" value={order.warehouse.name} />}
          {order.splitFrom ? <Fact label="Part of order" value={order.splitFrom} /> : null}
          {order.carrier ? <Fact label="Carrier" value={order.carrier} /> : null}
          {order.proof ? <Fact label="Proof" value={order.proof} /> : null}
          {order.note ? <Fact label="Note" value={order.note} /> : null}
        </Box>
      )}
      {order.parcels.map((parcel) => <RowCard icon={Package} ink="green" key={parcel.id} sub={`${parcel.box} · ${(parcel.grams / 1000).toLocaleString('en-IN')} kg · ${parcel.items.map(({ sku, quantity }) => `${quantity} × ${sku}`).join(', ')}`} title={parcel.code} />)}
      <Section title="What happened" />
      <Timeline events={eventsOf(order.history)} />
      {is('received', 'on_hold', 'allocated', 'picking') && <Button label="Change the address" onPress={() => setSheet('address')} tone="soft" />}
      {is('received', 'on_hold', 'allocated', 'packed') && <Button label="Cancel this order" onPress={() => setSheet('cancel')} tone="danger" />}
    </Page>
  )
}
function AddressSheet({ order, busy, onClose, onSend }: { order: OrderDto; busy: boolean; onClose: () => void; onSend: (shipTo: OrderDto['shipTo']) => void }) {
  const form = useForm(shipToSchema, order.shipTo)
  return <Sheet onClose={onClose} title="Change the address"><Fields fields={shipFields} form={form} /><Button busy={busy} label="Save" onPress={() => { const body = form.check(); if (body) onSend(body) }} /></Sheet>
}

export function NewOrderPage({ onBack, onDone }: { onBack: () => void; onDone: (id: string) => void }) {
  useBack(onBack)
  const { data, error, reload } = useLoad(fetchProducts)
  if (data?.length) return <OrderForm onBack={onBack} onDone={onDone} products={data} />
  return <Page onBack={onBack} title="New order">{data ? <Result icon={Package} ink="amber" sub="An order is made of your products." title="Add your products first"><Button label="Back" onPress={onBack} /></Result> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
}
function OrderForm({ products, onBack, onDone }: { products: readonly ProductDto[]; onBack: () => void; onDone: (id: string) => void }) {
  const { act, busy } = useAct()
  const ship = useForm(shipToSchema, Object.fromEntries(shipFields.map(([name]) => [name, ''])))
  const [picked, setPicked] = useState<Picked[]>([])
  const [externalId, setExternalId] = useState('')
  const [note, setNote] = useState('')
  const [isUrgent, setUrgent] = useState(false)
  const [canSplit, setCanSplit] = useState(false)
  const send = () => {
    const shipTo = ship.check()
    if (!shipTo) return
    void act(async () => {
      const body = orderInputSchema.parse({ canSplit, externalId, isUrgent, lines: picked.map(({ product, quantity }) => ({ quantity, sku: product.sku })), note, shipTo })
      onDone((await api(`${sellerPath}/orders`, orderSchema, { body, method: 'POST' })).id)
    })
  }
  return (
    <Page bar={<Button busy={busy} disabled={!externalId.trim() || !picked.length || picked.some(({ quantity }) => !quantity)} icon={Send} label="Send the order" onPress={send} />} onBack={onBack} title="New order">
      <PickedList max onChange={setPicked} picked={picked} products={products} />
      <Card title="Who gets it?"><Fields fields={shipFields} form={ship} /></Card>
      <Card title="Good to know">
        <Input autoCapitalize="characters" label="Your order number" maxLength={50} onChangeText={setExternalId} placeholder="Such as 1001" value={externalId} />
        <Input label="Note for the warehouse (optional)" maxLength={300} onChangeText={setNote} value={note} />
        <Row><Fill><Text>Urgent</Text><Text size="caption" tone="muted">The warehouse picks it first.</Text></Fill><Toggle label="Urgent" onChange={setUrgent} value={isUrgent} /></Row>
        <Row><Fill><Text>May come in parts</Text><Text size="caption" tone="muted">Two warehouses can each send what they have.</Text></Fill><Toggle label="May come in parts" onChange={setCanSplit} value={canSplit} /></Row>
      </Card>
    </Page>
  )
}
