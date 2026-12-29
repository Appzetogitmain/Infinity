import { useCallback, useState } from 'react'
import { dispatchSchema, orderSchema } from '@shared/contracts/warehousing'
import type { OrderDto } from '@shared/contracts/warehousing'
import { CircleCheckBig, MapPin, Package, Truck } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Button, Card, Empty, Failed, Input, Link, Loading, Page, Row, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { Figures, Result, RowCard, Section } from './look'
import { toCount } from './model'
import { CodeInput, pathOf, useAct, useBack } from './parts'
import type { WarehouseProps } from './parts'

/** Load the parcels, hand them over, and write down what became of them. */

export function Dispatch({ warehouse, onOpen }: WarehouseProps & { onOpen: (id: string) => void }) {
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(async () => {
    const [lists, sent] = await Promise.all([api(`${path}/dispatches`, z.array(dispatchSchema)), api(`${path}/orders?status=dispatched`, z.array(orderSchema))])
    return { lists, sent }
  }, [path]), 30_000)
  const { act, busy } = useAct()
  const [carrier, setCarrier] = useState('')
  const [vehicle, setVehicle] = useState('')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const start = () => void act(async () => onOpen((await api(`${path}/dispatches`, dispatchSchema, { body: { carrier, vehicle }, method: 'POST' })).id))
  return (
    <>
      <Card title="A carrier is here">
        <Input label="Carrier or driver" onChangeText={setCarrier} value={carrier} />
        <Input autoCapitalize="characters" label="Vehicle number (optional)" onChangeText={setVehicle} value={vehicle} />
        <Button busy={busy} disabled={carrier.trim().length < 2} label="Start loading" onPress={start} />
      </Card>
      {data.lists.filter(({ handedAt }) => !handedAt).map((list) => (
        <RowCard icon={Truck} ink="amber" key={list.id} onPress={() => onOpen(list.id)} right={<Tag label="Being loaded" tone="warning" />} sub={`${list.parcels.length} parcels · ${list.vehicle || list.code}`} title={list.carrier} />
      ))}
      {data.sent.length > 0 && <Section note="Write down who received it, or why it comes back." title="On the way" />}
      {data.sent.map((order) => <SentCard key={order.id} onDone={reload} order={order} path={path} />)}
      {!data.lists.length && !data.sent.length && <Empty icon={Truck}>Packed parcels leave from here.</Empty>}
    </>
  )
}

function SentCard({ order, path, onDone }: { order: OrderDto; path: string; onDone: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [outcome, setOutcome] = useState<'delivered' | 'returning'>()
  const [note, setNote] = useState('')
  const send = () => void act(async () => {
    await api(`${path}/orders/${order.id}/outcome`, orderSchema, { body: { note, outcome }, method: 'POST' })
    await onDone()
  })
  return (
    <RowCard icon={MapPin} ink="blue" sub={`${order.shipTo.name}, ${order.shipTo.city} · ${order.carrier}`} title={`Order ${order.externalId}`}>
      {outcome ? (
        <>
          <Input autoFocus label={outcome === 'delivered' ? 'Who received it?' : 'Why does it come back?'} maxLength={300} onChangeText={setNote} value={note} />
          <Button busy={busy} disabled={note.trim().length < 3} label="Save" onPress={send} />
          <Link label="Not now" onPress={() => setOutcome(undefined)} />
        </>
      ) : <Row><Link label="Delivered" onPress={() => setOutcome('delivered')} /><Link danger label="It comes back" onPress={() => setOutcome('returning')} /></Row>}
    </RowCard>
  )
}

export function LoadPage({ id, warehouse, onBack }: WarehouseProps & { id: string; onBack: () => void }) {
  useBack(onBack)
  const path = `${pathOf(warehouse)}/dispatches`
  const { data: lists, error, reload, change } = useLoad(useCallback(() => api(path, z.array(dispatchSchema)), [path]))
  const { act, busy } = useAct()
  const [code, setCode] = useState('')
  const [counted, setCounted] = useState('')
  const [handedTo, setHandedTo] = useState('')
  const [seal, setSeal] = useState('')
  const list = lists?.find((one) => one.id === id)
  if (!list) return <Page onBack={onBack} title="Dispatch">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const send = (step: string, body: object = {}) => act(async () => {
    const next = await api(`${path}/${id}/${step}`, dispatchSchema, { body, method: 'POST' })
    change((now) => now.map((one) => (one.id === id ? next : one)))
  })
  const load = (parcel: string) => void send('scan', { code: parcel }).then(() => setCode(''))
  if (list.handedAt) {
    return <Page onBack={onBack} title={list.carrier}><Result icon={CircleCheckBig} sub={`${list.parcels.length} parcels to ${list.handedTo}. The sellers are told.`} title="Handed over"><Button label="Back to dispatch" onPress={onBack} /></Result></Page>
  }
  return (
    <Page onBack={onBack} onRefresh={reload} title={list.carrier}>
      <Figures figures={[['parcels', String(list.parcels.length)], ['weight', `${(list.parcels.reduce((sum, { grams }) => sum + grams, 0) / 1000).toLocaleString('en-IN')} kg`], ['vehicle', list.vehicle || '–']]} />
      <Card title="Load a parcel">
        <CodeInput autoFocus label="Scan a parcel" onChange={setCode} onDone={load} value={code} />
        <Button busy={busy} disabled={!code.trim()} label="Load" onPress={() => load(code)} />
      </Card>
      {list.parcels.map((parcel) => <RowCard icon={Package} ink="green" key={parcel.id} right={<Link disabled={busy} label="Take off" onPress={() => void send(`parcels/${parcel.id}/remove`)} />} sub={`Order ${parcel.externalId} · ${parcel.city}`} title={parcel.code} />)}
      {list.parcels.length > 0 && (
        <Card title="Hand over">
          <Text tone="muted">Count the parcels together with the carrier.</Text>
          <Input keyboardType="number-pad" label="Parcels counted" onChangeText={setCounted} value={counted} />
          <Input label="Taken by" onChangeText={setHandedTo} value={handedTo} />
          <Input label="Seal number (optional)" onChangeText={setSeal} value={seal} />
          <Button busy={busy} disabled={!toCount(counted) || handedTo.trim().length < 2} label="Hand over" onPress={() => void send('hand-over', { handedTo, parcels: toCount(counted), seal })} />
        </Card>
      )}
    </Page>
  )
}
