import { useCallback, useState } from 'react'
import { can, orderSchema } from '@shared/contracts/warehousing'
import type { OrderDto, StockState } from '@shared/contracts/warehousing'
import { decisionNames, gradeNames, grades, returnSchema } from '@shared/contracts/warehousing/work'
import type { Grade, ReturnDto } from '@shared/contracts/warehousing/work'
import { CircleCheckBig, CircleHelp, PackageSearch, PackageX, Plus, Undo2, Wrench } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Button, Card, Choices, Input, Page, Row, Sheet, Tag, Text, Thumb, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { BinSign, Result, RowCard, Section } from './look'
import { newId, niceTime, toCount } from './model'
import { CodeInput, pathOf, PhotoField, useAct, useBack, Wait, WordsSheet } from './parts'
import type { WarehouseProps } from './parts'

/** What comes back: grade each item with a photo, do what the seller decided, and keep parcels nobody knows. */

export function ReturnsPage({ warehouse, onBack }: WarehouseProps & { onBack: () => void }) {
  useBack(onBack)
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(async () => {
    const [returning, cancelled, returns] = await Promise.all([api(`${path}/orders?status=returning`, z.array(orderSchema)), api(`${path}/orders?status=cancelled`, z.array(orderSchema)), api(`${path}/returns`, z.array(returnSchema))])
    return { cancelled: cancelled.filter(({ toPutBack }) => toPutBack.length > 0), returning: returning.filter(({ toPutBack }) => toPutBack.length > 0), returns }
  }, [path]))
  const { act, busy } = useAct()
  const [isAdding, setAdding] = useState(false)
  const [closing, setClosing] = useState<string>()
  const change = (at: string, body: object = {}) => act(async () => { await api(`${path}/returns/${at}`, z.array(returnSchema), { body, method: 'POST' }); await reload() }, 'Saved.')
  const open = data?.returns.filter(({ doneAt }) => !doneAt) ?? []
  const decided = open.filter(({ decision }) => decision)
  const waiting = open.filter(({ decision, grade }) => !decision && grade !== 'unknown')
  const unknown = open.filter(({ grade }) => grade === 'unknown')
  const isQuiet = data && !data.returning.length && !data.cancelled.length && !open.length
  return (
    <Page
      onBack={onBack} onRefresh={reload} title="Returns"
      overlay={isAdding ? <UnknownSheet busy={busy} onClose={() => setAdding(false)} onSend={(body) => void change('unknown', body).then((worked) => worked && setAdding(false))} />
        : closing ? <WordsSheet action="Close the case" busy={busy} label="What became of it?" note="For example: collected by the carrier." onClose={() => setClosing(undefined)} onSend={(note) => void change(`${closing}/close-case`, { note }).then((worked) => worked && setClosing(undefined))} title="Close the case" /> : undefined}
    >
      {!data && <Wait error={error} reload={reload} />}
      {isQuiet && <Result icon={CircleCheckBig} sub="Returned parcels and cancelled orders show up here by themselves." title="Nothing came back" />}
      {data && data.returning.length > 0 && <Section note="Open it, look at each item, and take a photo." title="Came back" />}
      {data?.returning.map((order) => order.toPutBack.map((item) => <GradeCard at={`${path}/orders/${order.id}`} item={item} key={`${item.allocationId}${item.quantity}`} onDone={reload} order={order} />))}
      {data && data.cancelled.length > 0 && <Section note="They never left the building." title="Cancelled orders" />}
      {data?.cancelled.map((order) => (
        <Card key={order.id} title={`Order ${order.externalId}`}>
          {order.toPutBack.map((item) => <BackItem at={`${path}/orders/${order.id}`} item={item} key={`${item.allocationId}${item.quantity}`} onDone={reload} />)}
        </Card>
      ))}
      {decided.length > 0 && <Section note="The seller answered. Do it, then tick it off." title="To do" />}
      {decided.map((one) => (
        <ReturnCard key={one.id} one={one}>
          <Button busy={busy} label={one.decision === 'repair' ? 'Repaired, back on sale' : one.decision === 'send_back' ? 'Sent to the seller' : 'Disposed of'} onPress={() => void change(`${one.id}/finish`)} />
        </ReturnCard>
      ))}
      {waiting.length > 0 && <Section note="Keep them apart until the seller answers." title="Waiting for the seller" />}
      {waiting.map((one) => <ReturnCard key={one.id} one={one} />)}
      {data && <Section title="Unknown parcels" />}
      {unknown.map((one) => (
        <RowCard icon={CircleHelp} ink="red" key={one.id} right={one.photos[0] ? <Thumb icon={CircleHelp} image={photoUrl(one.photos[0])} size={48} /> : undefined} sub={`${one.note} · ${niceTime(one.createdAt)}`} title={one.code}>
          {can(warehouse.role, 'manage') && <Button label="Close the case" onPress={() => setClosing(one.id)} tone="soft" />}
        </RowCard>
      ))}
      {data && <Button icon={Plus} label="A parcel nobody knows" onPress={() => setAdding(true)} tone="soft" />}
    </Page>
  )
}

const gradeInk = { repair: 'amber', scrap: 'red', sellable: 'green', supplier: 'blue', unknown: 'red' } as const
/** One graded item, for the warehouse and the seller. */
export const ReturnCard = ({ one, children }: { one: ReturnDto; children?: React.ReactNode }) => (
  <RowCard icon={one.grade === 'repair' ? Wrench : PackageSearch} ink={gradeInk[one.grade]} sub={[one.sku, `order ${one.externalId}`, one.bin && `bin ${one.bin}`].filter(Boolean).join(' · ')} title={`${one.quantity} × ${one.name}`}>
    <Row><Tag label={gradeNames[one.grade]} tone={one.grade === 'sellable' ? 'success' : one.grade === 'scrap' ? 'danger' : 'warning'} />{one.decision ? <Tag label={decisionNames[one.decision]} tone="info" /> : null}</Row>
    {one.photos.length > 0 && <Row>{one.photos.slice(0, 3).map((path) => <Thumb icon={PackageX} image={photoUrl(path)} key={path} size={96} />)}</Row>}
    {one.note ? <Text tone="muted">{one.note}</Text> : null}
    {one.result ? <Text tone="success">{one.result}</Text> : null}
    {children}
  </RowCard>
)

function GradeCard({ order, item, at, onDone }: { order: OrderDto; item: OrderDto['toPutBack'][number]; at: string; onDone: () => Promise<unknown> }) {
  const say = useSay()
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [count, setCount] = useState(String(item.quantity))
  const [grade, setGrade] = useState<Grade>()
  const [photo, setPhoto] = useState('')
  const [note, setNote] = useState('')
  const [bin, setBin] = useState('')
  const save = () => {
    if (!photo) return say('Take a photo of the item first.')
    void act(async () => {
      await api(`${at}/grade`, orderSchema, { body: { allocationId: item.allocationId, bin, grade, note, photos: [photo], quantity: toCount(count), scanId }, method: 'POST' })
      await onDone()
    }, 'Saved.')
  }
  return (
    <Card title={`Order ${order.externalId}`}>
      <BinSign about={item.name} amount={item.quantity} bin={item.sku} unit="to check" />
      <Choices label="How is it?" onPress={setGrade} options={grades.map((one) => [one, gradeNames[one]] as const)} value={grade} />
      <PhotoField label="Photo of the item" onChange={setPhoto} value={photo} />
      {item.quantity > 1 && <Input keyboardType="number-pad" label="How many are like this" onChangeText={setCount} value={count} />}
      <Input label="Note (optional)" maxLength={300} onChangeText={setNote} value={note} />
      <CodeInput label="Scan the bin" onChange={setBin} value={bin} />
      <Button busy={busy} disabled={!grade || !bin.trim() || !toCount(count)} label="Save the grade" onPress={save} />
    </Card>
  )
}

function UnknownSheet({ busy, onClose, onSend }: { busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState('')
  return (
    <Sheet onClose={onClose} title="A parcel nobody knows">
      <Text tone="muted">It gets a case number at once. Write the number on the parcel and put it aside.</Text>
      <Input label="What do you see?" maxLength={300} multiline onChangeText={setNote} placeholder="Blue box, torn label, about 2 kg" value={note} />
      <PhotoField label="Photo of the parcel" onChange={setPhoto} value={photo} />
      <Button busy={busy} disabled={note.trim().length < 5 || !photo} icon={Undo2} label="Get a case number" onPress={() => onSend({ note, photos: [photo] })} />
    </Sheet>
  )
}

function BackItem({ at, item, onDone }: { at: string; item: OrderDto['toPutBack'][number]; onDone: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [count, setCount] = useState(String(item.quantity))
  const [state, setState] = useState<StockState>('good')
  const [bin, setBin] = useState('')
  const save = () => void act(async () => {
    await api(`${at}/put-back`, orderSchema, { body: { allocationId: item.allocationId, bin, quantity: toCount(count), scanId, state }, method: 'POST' })
    await onDone()
  }, 'Saved.')
  return (
    <>
      <Text>{`${item.quantity} × ${item.sku}, was in ${item.bin}`}</Text>
      <Choices label="State" onPress={setState} options={[['good', 'Good'], ['damaged', 'Damaged']]} value={state} />
      <Input keyboardType="number-pad" label="How many" onChangeText={setCount} value={count} />
      <CodeInput label="Scan the bin" onChange={setBin} value={bin} />
      <Button busy={busy} disabled={!bin.trim() || !toCount(count)} label="Put back" onPress={save} />
    </>
  )
}
