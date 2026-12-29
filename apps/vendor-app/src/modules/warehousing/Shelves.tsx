import { useCallback, useState } from 'react'
import { can, stockSchema } from '@shared/contracts/warehousing'
import { shelfSchema } from '@shared/contracts/warehousing/work'
import type { ShelfDto } from '@shared/contracts/warehousing/work'
import { ArrowRight, LayoutGrid, Plus } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Button, Fill, Input, Link, Page, Row, Sheet, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { Bar, BinSign, Result, RowCard, Section } from './look'
import { newId, toCount } from './model'
import { CodeInput, pathOf, useAct, useBack, Wait } from './parts'
import type { WarehouseProps } from './parts'

/** The bins near the packing table. They are filled up from the others before they are empty. */

export function ShelvesPage({ warehouse, onBack }: WarehouseProps & { onBack: () => void }) {
  useBack(onBack)
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/shelves`, z.array(shelfSchema)), [path]), 60_000)
  const [isAdding, setAdding] = useState(false)
  const mayPlan = can(warehouse.role, 'manage')
  const add = mayPlan && <Button icon={Plus} label="Add a shelf" onPress={() => setAdding(true)} tone={data?.length ? 'soft' : 'primary'} />
  const refills = data?.filter(({ refill }) => refill) ?? []
  return (
    <Page onBack={onBack} onRefresh={reload} overlay={isAdding ? <ShelfSheet onClose={() => setAdding(false)} onDone={async () => { setAdding(false); await reload() }} path={path} /> : undefined} title="Pick shelves">
      {!data && <Wait error={error} reload={reload} />}
      {data && !data.length && <Result icon={LayoutGrid} ink="accent" sub="Keep what sells most in a bin near the packing table. This page says when to fill it up, and from where." title="Shorter walks">{add || <Text tone="muted">A manager adds the shelves.</Text>}</Result>}
      {refills.length > 0 && <Section title="Fill up now" />}
      {refills.map((shelf) => <RefillCard key={`${shelf.id}${shelf.quantity}`} onDone={reload} path={path} shelf={shelf} />)}
      {data && data.length > 0 && <Section title="All shelves" />}
      {data?.map((shelf) => <ShelfCard key={shelf.id} mayPlan={mayPlan} onDone={reload} path={path} shelf={shelf} />)}
      {data && data.length > 0 && add}
    </Page>
  )
}
type CardProps = { shelf: ShelfDto; path: string; onDone: () => Promise<unknown> }
function RefillCard({ shelf, path, onDone }: CardProps) {
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const { fromBin, quantity, stockId, isUrgent } = shelf.refill!
  const done = () => void act(async () => { await api(`${path}/stock/move`, z.array(stockSchema), { body: { quantity, scanId, stockId, toBin: shelf.bin }, method: 'POST' }); await onDone() }, 'The shelf is full again.')
  return (
    <RowCard icon={LayoutGrid} ink={isUrgent ? 'red' : 'amber'} right={isUrgent ? <Tag label="Empty" tone="danger" /> : undefined} sub={`${shelf.sku} · for ${shelf.bin}`} title={shelf.name}>
      <BinSign about="Take from" amount={quantity} bin={fromBin} unit="units" />
      <Button busy={busy} icon={ArrowRight} label={`They are in ${shelf.bin} now`} onPress={done} />
    </RowCard>
  )
}
function ShelfCard({ shelf, path, mayPlan, onDone }: CardProps & { mayPlan: boolean }) {
  const { act, busy } = useAct()
  const isLow = shelf.quantity <= shelf.refillAt
  const remove = () => void act(async () => { await api(`${path}/shelves/${shelf.id}/remove`, z.array(shelfSchema), { body: {}, method: 'POST' }); await onDone() })
  return (
    <RowCard icon={LayoutGrid} ink={isLow ? 'amber' : 'green'} right={mayPlan ? <Link danger disabled={busy} label="Remove" onPress={remove} /> : undefined} sub={`${shelf.name} · filled up at ${shelf.refillAt}`} title={shelf.bin}>
      <Bar of={shelf.refillTo} value={shelf.quantity} /><Text size="caption" tone="muted">{`${shelf.quantity} of ${shelf.refillTo}${isLow && !shelf.refill ? '. Nothing is free in the other bins right now.' : ''}`}</Text>
    </RowCard>
  )
}
function ShelfSheet({ path, onClose, onDone }: { path: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [values, setValues] = useState({ bin: '', refillAt: '', refillTo: '', sku: '' })
  const set = (name: keyof typeof values) => (text: string) => setValues((now) => ({ ...now, [name]: text }))
  const [at, to] = [toCount(values.refillAt), toCount(values.refillTo)]
  const save = () => void act(async () => { await api(`${path}/shelves`, z.array(shelfSchema), { body: { bin: values.bin, refillAt: at, refillTo: to, sku: values.sku }, method: 'POST' }); await onDone() })
  return (
    <Sheet onClose={onClose} title="Add a shelf">
      <CodeInput label="Bin" onChange={set('bin')} value={values.bin} />
      <CodeInput label="SKU" onChange={set('sku')} value={values.sku} />
      <Row><Fill><Input keyboardType="number-pad" label="Fill up at" onChangeText={set('refillAt')} value={values.refillAt} /></Fill><Fill><Input keyboardType="number-pad" label="Fill up to" onChangeText={set('refillTo')} value={values.refillTo} /></Fill></Row>
      <Button busy={busy} disabled={!values.bin.trim() || !values.sku.trim() || !at || to <= at} label="Save" onPress={save} />
    </Sheet>
  )
}
