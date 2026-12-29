import { useCallback, useState } from 'react'
import { dispatchSchema, orderSchema } from '@shared/contracts/warehousing'
import type { OrderDto } from '@shared/contracts/warehousing'
import { Truck } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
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
        <Box key={list.id} onPress={() => onOpen(list.id)}>
          <Row><Fill><Strong>{list.carrier}</Strong></Fill><Tag label="Being loaded" tone="warning" /></Row>
          <Text tone="muted">{`${list.code}, ${list.parcels.length} parcels`}</Text>
        </Box>
      ))}
      {data.sent.length > 0 && <Heading>On the way</Heading>}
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
    <Box>
      <Strong>{`Order ${order.externalId}`}</Strong>
      <Text tone="muted">{`${order.shipTo.name}, ${order.shipTo.city}. ${order.carrier}`}</Text>
      {outcome ? (
        <>
          <Input autoFocus label={outcome === 'delivered' ? 'Who received it?' : 'Why does it come back?'} maxLength={300} onChangeText={setNote} value={note} />
          <Button busy={busy} disabled={note.trim().length < 3} label="Save" onPress={send} />
          <Link label="Not now" onPress={() => setOutcome(undefined)} />
        </>
      ) : <Row><Link label="Delivered" onPress={() => setOutcome('delivered')} /><Link danger label="It comes back" onPress={() => setOutcome('returning')} /></Row>}
    </Box>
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
    return <Page onBack={onBack} title={list.carrier}><Box><Strong>Handed over</Strong><Text tone="muted">{`${list.parcels.length} parcels to ${list.handedTo}. The sellers are told.`}</Text></Box><Button label="Back" onPress={onBack} /></Page>
  }
  return (
    <Page onBack={onBack} onRefresh={reload} title={list.carrier}>
      <Card title={`${list.parcels.length} parcels loaded`}>
        <CodeInput autoFocus label="Scan a parcel" onChange={setCode} onDone={load} value={code} />
        <Button busy={busy} disabled={!code.trim()} label="Load" onPress={() => load(code)} />
        {list.parcels.map((parcel) => (
          <Row key={parcel.id}><Fill><Text>{`${parcel.code}, ${parcel.city}`}</Text></Fill><Link disabled={busy} label="Take off" onPress={() => void send(`parcels/${parcel.id}/remove`)} /></Row>
        ))}
      </Card>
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
