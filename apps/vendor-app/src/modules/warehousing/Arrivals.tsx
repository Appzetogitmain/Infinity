import { useCallback, useEffect, useState } from 'react'
import { ANSWER_HOURS, can, countLineSchema, inboundSchema } from '@shared/contracts/warehousing'
import type { InboundDto, StockState } from '@shared/contracts/warehousing'
import { CircleCheckBig, Hourglass, PackageOpen, Truck } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Button, Card, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Tag, Text, useNow, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { BinSign, Figures, ItemLine, Result, RowCard, Section, Steps } from './look'
import { maskDay, newId, showDay, toCount, toDay, toPlace, toTenths } from './model'
import { CodeInput, pathOf, PhotoField, StatusTag, useAct, useBack, WordsSheet } from './parts'
import type { WarehouseProps } from './parts'
import { useScans } from './scans'

/** Goods that arrive: count them, then put them into bins. */

const open = ['planned', 'arrived', 'checking', 'difference_found', 'put_away']
const stepOf: Partial<Record<InboundDto['status'], number>> = { arrived: 1, checking: 1, closed: 4, difference_found: 1, planned: 0, put_away: 2 }
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short' })

export function Arrivals({ warehouse, onOpen }: WarehouseProps & { onOpen: (id: string) => void }) {
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/inbounds`, z.array(inboundSchema)), [path]), 30_000)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const rows = data.filter(({ status }) => open.includes(status))
  if (!rows.length) return <Empty icon={PackageOpen}>No goods are announced. A seller announces them before the truck comes.</Empty>
  return rows.map((row) => (
    <RowCard icon={Truck} ink={row.status === 'planned' ? 'grey' : row.status === 'difference_found' ? 'red' : 'blue'} key={row.id} onPress={() => onOpen(row.id)} right={<StatusTag value={row.status} />} sub={`${when(row.expectedAt)}${row.vehicle ? ` · ${row.vehicle}` : ''}`} title={row.sellerName}>
      <Text size="caption" tone="muted">{`${row.products.length} ${row.products.length === 1 ? 'product' : 'products'}, ${row.products.reduce((sum, { planned }) => sum + planned, 0)} units announced · ${row.code}`}</Text>
    </RowCard>
  ))
}

export function ArrivalPage({ id, warehouse, onBack }: WarehouseProps & { id: string; onBack: () => void }) {
  useBack(onBack)
  const at = `${pathOf(warehouse)}/inbounds/${id}`
  const { data, error, reload, change } = useLoad(useCallback(() => api(at, inboundSchema), [at]))
  const { queue, sentLater } = useScans()
  const { act, busy } = useAct()
  const now = useNow(60_000)
  const [isRejecting, setRejecting] = useState(false)
  /** A product is typed and not added yet, so the count is not finished. */
  const [isTyping, setTyping] = useState(false)
  useEffect(() => { if (sentLater) void reload() }, [reload, sentLater])
  const show = (next: InboundDto) => change(() => next)
  const send = (step: string, body: object = {}) => act(async () => show(await api(`${at}/${step}`, inboundSchema, { body, method: 'POST' })))
  if (!data) return <Page onBack={onBack} title="Arrival">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const places = toPlace(data, queue)
  const sum = (field: 'planned' | 'good' | 'damaged') => data.products.reduce((total, one) => total + one[field], 0)
  const isManager = can(warehouse.role, 'manage')
  const isLate = data.checkedAt !== null && now - Date.parse(data.checkedAt) > ANSWER_HOURS * 3_600_000
  return (
    <Page
      onBack={onBack} onRefresh={reload} title={data.code}
      overlay={isRejecting ? <WordsSheet action="Refuse" busy={busy} note="Nothing goes into stock. The seller reads the reason." onClose={() => setRejecting(false)} onSend={(reason) => void send('reject', { reason }).then(() => setRejecting(false))} title="Refuse these goods" /> : undefined}
    >
      <Steps at={stepOf[data.status] ?? 0} steps={['Arrive', 'Count', 'Put away', 'Done']} />
      <Figures figures={[['announced', String(sum('planned'))], ['good', String(sum('good'))], ['damaged', String(sum('damaged'))]]} />
      <Card title={data.sellerName}>
        {data.products.map((one) => <ItemLine done={one.good + one.damaged} key={one.productId} name={one.name} note={data.checkedAt && one.difference ? `${one.difference > 0 ? `${one.difference} too many` : `${-one.difference} missing`}` : ''} sku={one.sku} total={one.planned} />)}
        {data.note ? <Text tone="muted">{`Note: ${data.note}`}</Text> : null}
      </Card>
      {data.status === 'planned' && <Button busy={busy} label="The goods are here" onPress={() => void send('arrive')} />}
      {data.status === 'arrived' && <Button busy={busy} label="Start counting" onPress={() => void send('check')} />}
      {data.status === 'checking' && (
        <>
          <CountCard at={at} onCounted={show} onTyping={setTyping} />
          {data.counted.length > 0 && (
            <Card title="Counted">
              {data.counted.map((one) => <Text key={one.id}>{`${one.sku} ${one.batch}${one.expiresOn ? `, expires ${showDay(one.expiresOn)}` : ''}: ${one.good} good, ${one.damaged} damaged`}</Text>)}
            </Card>
          )}
          <Button busy={busy} disabled={isTyping || queue.length > 0} label="Everything is counted" onPress={() => void send('finish')} tone="soft" />
        </>
      )}
      {data.status === 'difference_found' && (
        <Result icon={Hourglass} ink="amber" sub={`The count differs from the plan. The seller has ${ANSWER_HOURS} hours to accept it or to ask for a recount.`} title="Waiting for the seller">
          {isManager && isLate && <Button busy={busy} label="Go on with our count" onPress={() => void send('go-on')} />}
          {isManager && <Link danger label="Refuse these goods" onPress={() => setRejecting(true)} />}
        </Result>
      )}
      {data.status === 'put_away' && places.length > 0 && <Section note="Scan the bin after you put the goods in." title={`${places.reduce((total, { left }) => total + left, 0)} units need a bin`} />}
      {data.status === 'put_away' && places.map(({ line, state, left }) => <PlaceCard at={at} key={`${line.id}${state}${left}`} left={left} line={line} onPlaced={show} state={state} />)}
      {data.status === 'put_away' && !places.length && <Text tone="muted">All scans are done. They are sent when the phone has a connection.</Text>}
      {data.status === 'closed' && <Result icon={CircleCheckBig} sub="The seller has the receipt, and the goods can be sold now." title="Everything is in its bin" />}
    </Page>
  )
}

const empty = { batch: '', code: '', damaged: '', expiry: '', good: '1', photo: '', warmth: '' }
function CountCard({ at, onCounted, onTyping }: { at: string; onCounted: (inbound: InboundDto) => void; onTyping: (isTyping: boolean) => void }) {
  const say = useSay()
  const { save } = useScans()
  const { act, busy } = useAct()
  const [scanId, setScanId] = useState(newId)
  const [values, setValues] = useState(empty)
  const set = (next: Partial<typeof empty>) => setValues((now) => ({ ...now, ...next }))
  const damaged = toCount(values.damaged)
  const add = () => {
    const expiresOn = values.expiry ? toDay(values.expiry) : null
    if (expiresOn === undefined) return say('Enter the expiry date as day-month-year, such as 31-12-2027.')
    const tenths = values.warmth ? toTenths(values.warmth) : null
    if (tenths === undefined) return say('Enter the temperature like 4.5 or -18.')
    const checked = countLineSchema.safeParse({ batch: values.batch, code: values.code, damaged, expiresOn, good: toCount(values.good), photos: values.photo ? [values.photo] : [], scanId, tenths })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    const { code, good } = checked.data
    void act(async () => {
      const next = await save({ about: `count:${code}`, body: checked.data, id: scanId, label: `The count of ${code}`, path: `${at}/lines`, quantity: good + damaged }, inboundSchema)
      if (next) onCounted(next)
      setScanId(newId())
      setValues(empty)
      onTyping(false)
    })
  }
  return (
    <Card title="Count a product">
      <CodeInput autoFocus label="Barcode or SKU" onChange={(code) => { set({ code }); onTyping(code !== '') }} value={values.code} />
      <Row>
        <Fill><Input keyboardType="number-pad" label="Good" onChangeText={(good) => set({ good })} value={values.good} /></Fill>
        <Fill><Input keyboardType="number-pad" label="Damaged" onChangeText={(text) => set({ damaged: text })} placeholder="0" value={values.damaged} /></Fill>
      </Row>
      <Row>
        <Fill><Input autoCapitalize="characters" label="Batch number" onChangeText={(batch) => set({ batch })} value={values.batch} /></Fill>
        <Fill><Input keyboardType="number-pad" label="Expiry date" onChangeText={(text) => set({ expiry: maskDay(text) })} placeholder="31-12-2027" value={values.expiry} /></Fill>
      </Row>
      <Input label="Temperature, for cold goods (°C)" onChangeText={(warmth) => set({ warmth })} placeholder="4.5" value={values.warmth} />
      {damaged > 0 && <PhotoField label="Add a photo of the damage" onChange={(photo) => set({ photo })} value={values.photo} />}
      <Button busy={busy} disabled={!values.code.trim()} label="Add" onPress={add} />
    </Card>
  )
}

function PlaceCard({ at, line, state, left, onPlaced }: { at: string; line: InboundDto['counted'][number]; state: StockState; left: number; onPlaced: (inbound: InboundDto) => void }) {
  const { save } = useScans()
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [bin, setBin] = useState('')
  const [count, setCount] = useState(String(left))
  const quantity = toCount(count)
  const place = (code: string) => {
    if (!quantity) return
    const wanted = code.trim().toUpperCase()
    void act(async () => {
      const next = await save({ about: `${line.id}:${state}`, body: { bin: wanted, lineId: line.id, quantity, scanId, state }, id: scanId, label: `${line.sku} in ${wanted}`, path: `${at}/put-away`, quantity }, inboundSchema)
      if (next) onPlaced(next)
    })
  }
  return (
    <Card title={line.name}>
      <Row><Fill><Text tone="muted">{[line.sku, line.batch && `batch ${line.batch}`].filter(Boolean).join(' · ')}</Text></Fill>{state === 'damaged' && <Tag label="Damaged" tone="danger" />}</Row>
      <BinSign about={state === 'good' && line.suggestedBins.length ? 'Best place' : 'Choose a bin'} amount={left} bin={(state === 'good' && line.suggestedBins[0]) || '– – –'} unit={left === 1 ? 'unit' : 'units'} />
      {state === 'good' && line.suggestedBins.length > 1 && <Text size="caption" tone="muted">{`Also possible: ${line.suggestedBins.slice(1).join(', ')}`}</Text>}
      <Input keyboardType="number-pad" label="How many" onChangeText={setCount} value={count} />
      <CodeInput label="Scan the bin" onChange={setBin} onDone={place} value={bin} />
      <Button busy={busy} disabled={!bin.trim() || !quantity} label="Put away" onPress={() => place(bin)} />
    </Card>
  )
}
