import { useCallback, useEffect, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { orderSchema, pickListSchema } from '@shared/contracts/warehousing'
import type { OrderDto, PickListDto } from '@shared/contracts/warehousing'
import { Check, CircleCheckBig, Package, PackageCheck, ScanBarcode, Store, WifiOff } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Strong, Tag, Text, Toggle, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { Bar, BinSign, ItemLine, Result, RowCard, Section } from './look'
import { isPacked, newBox, newId, packedOf, putIn, toCount, toGrams, toPick } from './model'
import type { Box as Parcel } from './model'
import { BigCode, CodeInput, pathOf, useAct, useBack } from './parts'
import type { WarehouseProps } from './parts'
import { useScans } from './scans'

/** Walk along the bins, then pack each order. */

/** The server takes no more orders for one walk. */
const MAX_WALK = 20
export const itemsOf = ({ lines }: OrderDto) => lines.map(({ sku, quantity }) => `${quantity} × ${sku}`).join(', ')

export function Picking({ warehouse, onList, onPack }: WarehouseProps & { onList: (id: string) => void; onPack: (id: string) => void }) {
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(async () => {
    const [orders, lists] = await Promise.all([api(`${path}/orders?status=allocated`, z.array(orderSchema)), api(`${path}/pick-lists`, z.array(pickListSchema))])
    return { lists, orders }
  }, [path]), 30_000)
  const { act, busy } = useAct()
  const [chosen, setChosen] = useState<readonly string[]>([])
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const { lists, orders } = data
  // An order that somebody else took is no longer in the list.
  const picked = orders.filter(({ id }) => chosen.includes(id)).map(({ id }) => id)
  const start = () => void act(async () => {
    const { id } = await api(`${path}/pick-lists`, pickListSchema, { body: { orderIds: picked }, method: 'POST' })
    onList(id)
  })
  return (
    <>
      {lists.map((list) => (
        <Card action={list.orders.every(({ isPicked }) => isPicked) ? 'Look' : 'Go on'} key={list.id} onAction={() => onList(list.id)} title={`${list.picker || 'Someone'} is picking`}>
          <Bar of={list.lines.reduce((sum, { quantity }) => sum + quantity, 0)} value={list.lines.reduce((sum, { picked: done }) => sum + done, 0)} />
          <Text size="caption" tone="muted">{`${list.lines.reduce((sum, { picked: done }) => sum + done, 0)} of ${list.lines.reduce((sum, { quantity }) => sum + quantity, 0)} units · ${list.code}`}</Text>
          {list.orders.map((order) => (
            <Row key={order.id}>
              <Fill><Text>{`Order ${order.externalId}`}</Text></Fill>
              {order.isPicked ? <Link label="Pack" onPress={() => onPack(order.id)} /> : <Tag label="Not picked yet" />}
            </Row>
          ))}
        </Card>
      ))}
      {orders.length > 0 && <Section note="Orders you pick together take one walk through the bins." title="Ready to pick" action={picked.length === orders.length ? 'None' : 'All'} onAction={() => setChosen(picked.length === orders.length ? [] : orders.slice(0, MAX_WALK).map(({ id }) => id))} />}
      {orders.map((order) => (
        <RowCard
          icon={chosen.includes(order.id) ? Check : Package} ink={chosen.includes(order.id) ? 'green' : order.isUrgent ? 'red' : 'grey'} key={order.id} sub={`${order.sellerName} · ${itemsOf(order)}`} title={`Order ${order.externalId}`}
          right={<Row>{order.isUrgent && <Tag label="Urgent" tone="danger" />}<Toggle label={`Pick order ${order.externalId}`} onChange={(on) => setChosen(on ? [...chosen, order.id] : chosen.filter((id) => id !== order.id))} value={chosen.includes(order.id)} /></Row>}
        />
      ))}
      {orders.length > 0 && <Button busy={busy} disabled={!picked.length} icon={ScanBarcode} label={picked.length ? `Start picking ${picked.length} ${picked.length === 1 ? 'order' : 'orders'}` : 'Choose orders to pick'} onPress={start} />}
      {!orders.length && !lists.length && <Empty icon={ScanBarcode}>No order waits for picking.</Empty>}
    </>
  )
}

export function PickPage({ id, warehouse, onBack, onPack }: WarehouseProps & { id: string; onBack: () => void; onPack: (id: string) => void }) {
  useBack(onBack)
  const at = `${pathOf(warehouse)}/pick-lists/${id}`
  const { data, error, reload, change } = useLoad(useCallback(() => api(at, pickListSchema), [at]))
  const { queue, sentLater } = useScans()
  useEffect(() => { if (sentLater) void reload() }, [reload, sentLater])
  if (!data) return <Page onBack={onBack} title="Pick list">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const left = toPick(data, queue)
  const [next, ...later] = left
  const total = data.lines.reduce((sum, { quantity }) => sum + quantity, 0)
  const open = left.reduce((sum, line) => sum + line.left, 0)
  return (
    <Page onBack={onBack} onRefresh={reload} title={`List ${data.code}`}>
      {total > 0 && <Bar label={`${total - open} of ${total} units picked`} of={total} value={total - open} />}
      {next ? <PickCard at={at} key={`${next.allocationId}${next.left}`} line={next} onPicked={(list) => change(() => list)} /> : (
        <Result icon={queue.length ? WifiOff : CircleCheckBig} ink={queue.length ? 'amber' : 'green'} sub={data.orders.length ? 'Take the goods to the packing table.' : 'No order is left on this list. One can be on hold because something was missing.'} title={data.orders.length ? 'Everything is picked' : 'This list is finished'}>
          {data.orders.filter(({ isPicked }) => isPicked).map((order) => <Button icon={PackageCheck} key={order.id} label={`Pack order ${order.externalId}`} onPress={() => onPack(order.id)} />)}
          {queue.length > 0 && <Text tone="muted">Some scans wait for a connection. You can pack after they are sent.</Text>}
        </Result>
      )}
      {later.length > 0 && <Section note={`${later.length} more ${later.length === 1 ? 'stop' : 'stops'}`} title="Your way" />}
      {later.map((line) => <RowCard icon={Store} ink="grey" key={line.allocationId} right={<Strong>{`× ${line.left}`}</Strong>} sub={`${line.name} · ${line.sku}`} title={line.bin} />)}
    </Page>
  )
}

function PickCard({ at, line, onPicked }: { at: string; line: PickListDto['lines'][number] & { left: number }; onPicked: (list: PickListDto) => void }) {
  const say = useSay()
  const { save, queue } = useScans()
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [bin, setBin] = useState('')
  const [code, setCode] = useState('')
  const [count, setCount] = useState(String(line.left))
  const quantity = toCount(count)
  const isRightBin = bin.trim().toUpperCase() === line.bin
  const pick = (product: string) => {
    // Without a connection the server cannot say it, so the phone checks the bin itself.
    if (!isRightBin) return say(`Wrong bin. Go to ${line.bin}.`)
    if (!quantity || quantity > line.left) return say(`Take at most ${line.left}.`)
    void act(async () => {
      const next = await save({ about: line.allocationId, body: { allocationId: line.allocationId, bin: line.bin, code: product.trim(), quantity, scanId }, id: scanId, label: `${line.sku} from ${line.bin}`, path: `${at}/scan`, quantity }, pickListSchema)
      if (next) onPicked(next)
    })
  }
  const short = () => void act(async () => onPicked(await api(`${at}/short`, pickListSchema, { body: { allocationId: line.allocationId, scanId }, method: 'POST' })), 'A manager is asked to count this bin.')
  return (
    <Box>
      <BinSign about="Go to bin" amount={line.left} bin={line.bin} unit={line.left === 1 ? 'unit' : 'units'} />
      <Strong>{line.name}</Strong>
      <Text tone="muted">{`${line.sku}${line.batch ? ` · batch ${line.batch}` : ''} · order ${line.externalId}`}</Text>
      <CodeInput autoFocus label="1. Scan the bin" onChange={setBin} onDone={(text) => { if (text.trim().toUpperCase() !== line.bin) say(`Wrong bin. Go to ${line.bin}.`) }} value={bin} />
      <Input keyboardType="number-pad" label="2. How many" onChangeText={setCount} value={count} />
      {/* It opens with the right bin and takes the cursor, so a scanner goes on without a tap. */}
      {isRightBin && <CodeInput autoFocus label="3. Scan the product" onChange={setCode} onDone={pick} value={code} />}
      <Button busy={busy} disabled={!bin.trim() || !code.trim()} label="Picked" onPress={() => pick(code)} />
      {/* What is still on the phone has to be sent first, or too many would be missing. */}
      <Link danger disabled={busy || queue.length > 0} label={`Missing here: ${line.left}`} onPress={short} />
    </Box>
  )
}

export function PackPage({ id, warehouse, onBack }: WarehouseProps & { id: string; onBack: () => void }) {
  useBack(onBack)
  const say = useSay()
  const at = `${pathOf(warehouse)}/orders/${id}`
  const { data: order, error, reload, change } = useLoad(useCallback(() => api(at, orderSchema), [at]))
  const { act, busy } = useAct()
  const [boxes, setBoxes] = useState<Parcel[]>(() => [newBox()])
  const [code, setCode] = useState('')
  const [asksWeight, setAsksWeight] = useState(false)
  const [isWeightChecked, setWeightChecked] = useState(false)
  if (!order) return <Page onBack={onBack} title="Pack">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  if (order.status !== 'picking') {
    return (
      <Page onBack={onBack} title={`Order ${order.externalId}`}>
        <Result icon={PackageCheck} ink={order.status === 'packed' ? 'green' : 'amber'} sub={order.parcels.length ? 'Write the number on the parcel, or print the label in the web panel.' : order.holdReason || 'Look at it in the web panel.'} title={order.status === 'packed' ? 'Packed and ready to go' : 'This order is not being packed'}>
          {order.parcels.map((parcel) => <BigCode key={parcel.id}>{parcel.code}</BigCode>)}
        </Result>
        <Button label="Back" onPress={onBack} />
      </Page>
    )
  }
  const add = (text: string) => {
    const result = putIn(boxes, order.lines, text)
    setCode('')
    if ('problem' in result) say(result.problem)
    else setBoxes(result.boxes)
  }
  const setBox = (index: number, next: Partial<Parcel>) => setBoxes((now) => now.map((one, i) => (i === index ? { ...one, ...next } : one)))
  const close = () => void act(async () => {
    const parcels = boxes.map(({ box, kg, items }) => ({ box, grams: toGrams(kg), items: Object.entries(items).map(([sku, quantity]) => ({ code: sku, quantity })) }))
    try {
      const next = await api(`${at}/pack`, orderSchema, { body: { isWeightChecked, parcels }, method: 'POST' })
      change(() => next)
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.code === 'CHECK_WEIGHT') setAsksWeight(true)
      throw reason
    }
  })
  return (
    <Page onBack={onBack} title={`Pack ${order.externalId}`}>
      <Card title="Scan every item once more">
        {order.lines.map((line) => (
          <ItemLine done={packedOf(boxes, line.sku)} key={line.id} name={line.name} sku={line.sku} total={line.quantity} />
        ))}
        <CodeInput autoFocus label={`Item for parcel ${boxes.length}`} onChange={setCode} onDone={add} value={code} />
        <Button disabled={!code.trim()} label="Add" onPress={() => add(code)} tone="soft" />
      </Card>
      {boxes.map((parcel, index) => (
        <Card key={index} title={`Parcel ${index + 1}`}>
          <Text tone="muted">{Object.entries(parcel.items).map(([sku, quantity]) => `${quantity} × ${sku}`).join(', ') || 'Empty'}</Text>
          <Row>
            <Fill><Input label="Box" onChangeText={(box) => setBox(index, { box })} placeholder="Medium" value={parcel.box} /></Fill>
            <Fill><Input keyboardType="decimal-pad" label="Weight, kg" onChangeText={(kg) => setBox(index, { kg })} value={parcel.kg} /></Fill>
          </Row>
          {Object.keys(parcel.items).length > 0 && <Link label="Take the items out" onPress={() => setBox(index, { items: {} })} />}
        </Card>
      ))}
      <Link label="One more parcel" onPress={() => setBoxes((now) => [...now, newBox()])} />
      {asksWeight && <Box alert><Row><Fill><Text>I looked inside, and the weight is right</Text></Fill><Toggle label="The weight is right" onChange={setWeightChecked} value={isWeightChecked} /></Row></Box>}
      <Button busy={busy} disabled={!isPacked(boxes, order.lines)} label="Close the parcels" onPress={close} />
    </Page>
  )
}
