import { useCallback, useState } from 'react'
import { can } from '@shared/contracts/warehousing'
import { loadSchema, loadStateNames, startLoadSchema } from '@shared/contracts/warehousing/work'
import type { LoadDto, LoadState } from '@shared/contracts/warehousing/work'
import { ArrowDownToLine, CircleCheckBig, Route, Truck, UserCheck } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Fill, Input, Link, Page, Row, Tag, Text, Toggle, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { Fact, ItemLine, Result, RowCard, Steps } from './look'
import { newId, niceTime, toCount, toGrams } from './model'
import { CodeInput, pathOf, useAct, useBack, Wait, WordsSheet } from './parts'
import type { WarehouseProps } from './parts'

/** Goods on a vehicle: to another warehouse, or to a person whom the seller sent. */

const inks = { arrived: 'accent', cancelled: 'grey', closed: 'green', in_transit: 'blue', loading: 'amber', requested: 'amber' } as const
const tones = { arrived: 'warning', cancelled: 'neutral', closed: 'success', in_transit: 'info', loading: 'warning', requested: 'warning' } as const
export const unitsOf = (load: LoadDto) => (load.cargo.length ? load.cargo.reduce((sum, { loaded }) => sum + loaded, 0) : load.plan.reduce((sum, { planned }) => sum + planned, 0))
export const LoadCard = ({ load, title, sub, onPress }: { load: LoadDto; title: string; sub?: string; onPress: () => void }) => (
  <RowCard icon={load.person ? UserCheck : Route} ink={inks[load.status]} onPress={onPress} right={<Tag label={loadStateNames[load.status]} tone={tones[load.status]} />} sub={[`${unitsOf(load)} units`, sub, load.code].filter(Boolean).join(' · ')} title={title} />
)
/** The way of a load, for both sides. */
export function LoadSteps({ load }: { load: LoadDto }) {
  if (load.status === 'cancelled') return null
  const order: LoadState[] = load.to ? ['requested', 'loading', 'in_transit', 'arrived', 'closed'] : ['requested', 'loading', 'closed']
  return <Steps at={load.status === 'closed' ? order.length : order.indexOf(load.status)} steps={load.to ? ['Asked', 'Load', 'Road', 'Unload', 'Done'] : ['Asked', 'Load', 'Collected']} />
}
export const LoadFacts = ({ load }: { load: LoadDto }) => (
  <Box>
    <Fact label="Seller" value={load.sellerName} />
    <Fact label="From" value={load.from.name} />
    {load.to && <Fact label="To" value={load.to.name} />}
    {load.person && <Fact label="Collected by" value={`${load.person.name}, +91 ${load.person.phone}`} />}
    {load.vehicle ? <Fact label="Vehicle" value={load.vehicle} /> : null}
    {load.driver ? <Fact label="Driver" value={`${load.driver}, +91 ${load.phone}`} /> : null}
    {load.seal ? <Fact label="Seal" value={load.seal} /> : null}
    {load.leftAt && <Fact label="Left" value={niceTime(load.leftAt)} />}
    {load.note ? <Fact label="Note" value={load.note} /> : null}
    {load.sealNote ? <Text tone="danger">{load.sealNote}</Text> : null}
  </Box>
)
/** What is on the vehicle and what became of it. */
export const Cargo = ({ load }: { load: LoadDto }) => load.cargo.length > 0 && load.status !== 'loading' && (
  <Card title={load.to ? 'On the vehicle' : 'Collected'}>
    {load.cargo.map((one) => {
      const bits = [one.batch && `batch ${one.batch}`, one.refused ? `${one.refused} refused` : '', one.lost ? `${one.lost} lost` : '', one.note]
      return <ItemLine done={load.to ? one.received + one.lost + one.refused : one.loaded} key={one.id} name={one.name} note={bits.filter(Boolean).join(', ')} sku={one.sku} total={one.loaded} />
    })}
  </Card>
)

export function LoadsPage({ warehouse, onBack, onOpen }: WarehouseProps & { onBack: () => void; onOpen: (id: string) => void }) {
  useBack(onBack)
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/loads`, z.array(loadSchema)), [path]), 30_000)
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const rows = data?.filter(({ status }) => ['closed', 'cancelled'].includes(status) === (tab === 'done')) ?? []
  return (
    <Page onBack={onBack} onRefresh={reload} title="Transfers">
      <Choices label="Show" onPress={setTab} options={[['open', 'Open'], ['done', 'Finished']]} value={tab} />
      {!data && <Wait error={error} reload={reload} />}
      {data && !rows.length && <Result icon={Truck} ink="blue" sub="A seller asks for goods to be moved to another warehouse, or to be collected." title={tab === 'open' ? 'No vehicle is waiting' : 'Nothing finished yet'} />}
      {rows.map((load) => <LoadCard key={load.id} load={load} onPress={() => onOpen(load.id)} title={load.person ? `${load.person.name} collects` : load.from.id === warehouse.id ? `To ${load.to!.name}` : `From ${load.from.name}`} />)}
    </Page>
  )
}

export function LoadDetail({ id, warehouse, onBack }: WarehouseProps & { id: string; onBack: () => void }) {
  useBack(onBack)
  const at = `${pathOf(warehouse)}/loads/${id}`
  const { data, error, reload, change } = useLoad(useCallback(() => api(at, loadSchema), [at]), 30_000)
  const { act, busy } = useAct()
  const [isCancelling, setCancelling] = useState(false)
  if (!data) return <Page onBack={onBack} title="Transfer"><Wait error={error} reload={reload} /></Page>
  const send: Send = (step, body) => act(async () => { const next = await api(`${at}/${step}`, loadSchema, { body, method: 'POST' }); change(() => next) })
  const isHere = data.from.id === warehouse.id
  const isLoaded = data.cargo.length > 0
  // A new key after each scan, so the next one starts empty and with its own number.
  const progress = data.cargo.reduce((sum, one) => sum + one.loaded + one.received + one.refused + one.lost + one.returned, 0)
  return (
    <Page
      onBack={onBack} onRefresh={reload} title={data.code}
      overlay={isCancelling ? <WordsSheet action="Cancel it" busy={busy} note="The seller reads the reason." onClose={() => setCancelling(false)} onSend={(reason) => void send('cancel', { reason }).then(() => setCancelling(false))} title="Cancel this vehicle" /> : undefined}
    >
      <LoadSteps load={data} />
      {data.status === 'requested' && isHere && <Gate busy={busy} load={data} send={send} />}
      {data.status === 'loading' && isHere && (
        <>
          <Card title="Load"><LoadScan busy={busy} key={progress} send={send} />{data.plan.map((one) => <ItemLine done={one.loaded} key={`${one.productId}${one.batch}`} name={one.name} note={one.batch && `batch ${one.batch}`} sku={one.sku} total={one.planned} />)}</Card>
          {isLoaded && <Leave busy={busy} isRelease={!data.to} send={send} />}
        </>
      )}
      {data.status === 'in_transit' && !isHere && <Arrive busy={busy} seal={data.seal} send={send} />}
      {data.status === 'in_transit' && isHere && <Result icon={Route} ink="blue" sub={`${data.to!.name} checks the seal and counts everything.`} title="On the road" />}
      {data.status === 'arrived' && !isHere && data.cargo.filter((one) => one.loaded > one.received + one.refused + one.lost).map((one) => <UnloadCard busy={busy} key={`${one.id}${progress}`} left={one.loaded - one.received - one.refused - one.lost} line={one} send={send} />)}
      {data.status === 'arrived' && !isHere && data.cargo.every((one) => one.loaded === one.received + one.refused + one.lost) && <Text tone="muted">You are done. The refused goods go back to where they came from.</Text>}
      {isHere && ['loading', 'arrived'].includes(data.status) && data.cargo.filter((one) => (data.status === 'loading' ? one.loaded : one.refused - one.returned) > 0).map((one) => <BackCard busy={busy} isLoading={data.status === 'loading'} key={`${one.id}${progress}`} left={data.status === 'loading' ? one.loaded : one.refused - one.returned} line={one} send={send} />)}
      {data.status === 'closed' && <Result icon={CircleCheckBig} sub="Every item is accounted for, and the seller is told." title="Finished" />}
      <Cargo load={data} />
      <LoadFacts load={data} />
      {isHere && can(warehouse.role, 'manage') && ['requested', 'loading'].includes(data.status) && !isLoaded && <Button label="Cancel" onPress={() => setCancelling(true)} tone="danger" />}
    </Page>
  )
}

type Send = (step: string, body: object) => Promise<boolean>
type Part = { busy: boolean; send: Send }
function Gate({ load, busy, send }: Part & { load: LoadDto }) {
  const say = useSay()
  const [values, setValues] = useState({ driver: load.person?.name ?? '', kg: '', phone: load.person?.phone ?? '', reason: '', vehicle: load.vehicle })
  const [isCold, setCold] = useState(false)
  const field = (name: keyof typeof values, label: string, isNumber = false) => <Input autoCapitalize={name === 'vehicle' ? 'characters' : 'sentences'} keyboardType={isNumber ? 'number-pad' : 'default'} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} />
  const start = () => {
    const checked = startLoadSchema.safeParse({ ...values, isCold, maxGrams: toGrams(values.kg) })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    void send('start', checked.data)
  }
  return (
    <Card title="A vehicle is here">
      {load.person && <Text tone="muted">{`Check the ID: only ${load.person.name} may take these goods.`}</Text>}
      {field('vehicle', 'Vehicle number')}
      {load.vehicle && load.vehicle !== values.vehicle ? field('reason', `Why not ${load.vehicle}?`) : null}
      {field('driver', 'Driver')}
      {field('phone', 'Phone of the driver', true)}
      {field('kg', 'It carries up to, in kg (optional)', true)}
      <Row><Fill><Text>The vehicle is cooled</Text></Fill><Toggle label="The vehicle is cooled" onChange={setCold} value={isCold} /></Row>
      <Button busy={busy} icon={Truck} label="Start loading" onPress={start} />
    </Card>
  )
}
function LoadScan({ busy, send }: Part) {
  const [scanId] = useState(newId)
  const [bin, setBin] = useState('')
  const [code, setCode] = useState('')
  const [count, setCount] = useState('1')
  return (
    <>
      <CodeInput label="Scan the bin" onChange={setBin} value={bin} />
      <CodeInput label="Scan the product" onChange={setCode} value={code} />
      <Input keyboardType="number-pad" label="How many" onChangeText={setCount} value={count} />
      <Button busy={busy} disabled={!bin.trim() || !code.trim() || !toCount(count)} label="Load it" onPress={() => void send('scan', { bin, code, quantity: toCount(count), scanId })} />
    </>
  )
}
function Leave({ busy, isRelease, send }: Part & { isRelease: boolean }) {
  const [seal, setSeal] = useState('')
  const [kg, setKg] = useState('')
  return (
    <Card title={isRelease ? 'Hand it over' : 'Close the doors'}>
      <Input autoCapitalize="characters" label="Seal number" onChangeText={setSeal} value={seal} />
      <Input keyboardType="decimal-pad" label="Weight on the scale, in kg (optional)" onChangeText={setKg} value={kg} />
      <Button busy={busy} disabled={!seal.trim()} label={isRelease ? 'It leaves now' : 'The vehicle leaves'} onPress={() => void send('leave', { grams: toGrams(kg), seal })} />
    </Card>
  )
}
function Arrive({ busy, seal, send }: Part & { seal: string }) {
  const [read, setRead] = useState('')
  const [reason, setReason] = useState('')
  const isOther = read.trim() !== '' && read.trim().toUpperCase() !== seal.trim().toUpperCase()
  return (
    <Card title="The vehicle is here">
      <Text tone="muted">Read the seal on the door before you open it.</Text>
      <Input autoCapitalize="characters" label="Seal number" onChangeText={setRead} value={read} />
      {isOther && <><Text tone="danger">This is not the seal it left with. Write why, and count everything.</Text><Input label="Why is it another seal?" maxLength={300} onChangeText={setReason} value={reason} /></>}
      <Button busy={busy} disabled={!read.trim() || (isOther && reason.trim().length < 3)} label="Open the doors" onPress={() => void send('arrive', { reason, seal: read })} />
    </Card>
  )
}
const answers = [['received', 'Received'], ['refused', 'Refused'], ['lost', 'Not there']] as const
function UnloadCard({ line, left, busy, send }: Part & { line: LoadDto['cargo'][number]; left: number }) {
  const [scanId] = useState(newId)
  const [result, setResult] = useState<(typeof answers)[number][0]>('received')
  const [count, setCount] = useState(String(left))
  const [bin, setBin] = useState('')
  const [note, setNote] = useState('')
  const isReceived = result === 'received'
  return (
    <RowCard icon={ArrowDownToLine} sub={[line.sku, line.batch && `batch ${line.batch}`].filter(Boolean).join(' · ')} title={`${left} × ${line.name}`}>
      <Choices label="What about it?" onPress={setResult} options={answers} value={result} />
      <Input keyboardType="number-pad" label="How many" onChangeText={setCount} value={count} />
      {isReceived ? <CodeInput label="Scan the bin" onChange={setBin} value={bin} /> : <Input label="Why?" maxLength={300} onChangeText={setNote} value={note} />}
      <Button busy={busy} disabled={!toCount(count) || (isReceived ? !bin.trim() : note.trim().length < 3)} label="Save" onPress={() => void send('unload', { ...(isReceived ? { bin } : { note }), lineId: line.id, quantity: toCount(count), result, scanId })} />
    </RowCard>
  )
}
function BackCard({ line, left, isLoading, busy, send }: Part & { line: LoadDto['cargo'][number]; left: number; isLoading: boolean }) {
  const [scanId] = useState(newId)
  const [isOpen, setOpen] = useState(!isLoading)
  const [count, setCount] = useState(String(left))
  const [bin, setBin] = useState('')
  return (
    <RowCard icon={Truck} ink={isLoading ? 'green' : 'red'} right={isLoading ? <Link label={isOpen ? 'Keep it' : 'Take off'} onPress={() => setOpen(!isOpen)} /> : undefined} sub={isLoading ? 'On the vehicle' : 'Refused at the other end. Put it back into a bin.'} title={`${left} × ${line.name}`}>
      {isOpen && (
        <>
          <Input keyboardType="number-pad" label="How many" onChangeText={setCount} value={count} />
          <CodeInput label="Scan the bin" onChange={setBin} value={bin} />
          <Button busy={busy} disabled={!toCount(count) || !bin.trim()} label="Put back" onPress={() => void send('put-back', { bin, lineId: line.id, quantity: toCount(count), scanId })} />
        </>
      )}
    </RowCard>
  )
}
