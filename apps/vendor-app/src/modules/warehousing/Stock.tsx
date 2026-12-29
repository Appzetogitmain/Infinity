import { useCallback, useState } from 'react'
import { can, countTaskSchema, orderSchema, stockSchema } from '@shared/contracts/warehousing'
import type { CountTaskDto, OrderDto, StockDto, StockState } from '@shared/contracts/warehousing'
import { Boxes, Undo2 } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, SearchBox, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { newId, showDay, toCount } from './model'
import { CodeInput, pathOf, useAct, useBack } from './parts'
import type { WarehouseProps } from './parts'

/** Look up what is in a bin, move or mark it, count bins, and put cancelled or returned items back. */

const SHOWN = 40

export function StockPage({ warehouse, onBack }: WarehouseProps & { onBack: () => void }) {
  useBack(onBack)
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(async () => {
    const [stock, tasks] = await Promise.all([api(`${path}/stock`, z.array(stockSchema)), can(warehouse.role, 'floor') ? api(`${path}/count-tasks`, z.array(countTaskSchema)) : []])
    return { stock, tasks }
  }, [path, warehouse.role]))
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const wanted = search.trim().toLowerCase()
  const found = data?.stock.filter((row) => `${row.sku} ${row.name} ${row.barcode} ${row.batch} ${row.bin}`.toLowerCase().includes(wanted)) ?? []
  return (
    <Page onBack={onBack} onRefresh={reload} title="Stock and counts">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <>
          {data.tasks.length > 0 && <Heading>Bins to count</Heading>}
          {data.tasks.map((task) => <TaskCard key={task.id} onDone={reload} task={task} warehouse={warehouse} />)}
          <SearchBox label="Bin, SKU, barcode or batch" onChange={setSearch} value={search} />
          {found.slice(0, SHOWN).map((row) => <StockCard isOpen={openId === row.id} key={`${row.id}${row.quantity}${row.reserved}`} onDone={reload} onOpen={() => setOpenId(openId === row.id ? undefined : row.id)} row={row} warehouse={warehouse} />)}
          {found.length > SHOWN && <Text tone="muted">{`${found.length - SHOWN} more. Search for a bin or a product.`}</Text>}
          {!found.length && <Empty icon={Boxes}>Nothing found.</Empty>}
        </>
      )}
    </Page>
  )
}

function TaskCard({ task, warehouse, onDone }: WarehouseProps & { task: CountTaskDto; onDone: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const close = () => void act(async () => {
    await api(`${pathOf(warehouse)}/count-tasks/${task.id}/close`, z.array(countTaskSchema), { body: {}, method: 'POST' })
    await onDone()
  })
  return (
    <Box alert>
      <Strong>{`${task.bin}: ${task.sku}`}</Strong>
      <Text tone="muted">{`${task.reason}. Count it, and correct the number below if it is wrong.`}</Text>
      {can(warehouse.role, 'manage') ? <Button busy={busy} label="Counted, the number is right now" onPress={close} tone="soft" /> : <Text tone="muted">A manager closes the count.</Text>}
    </Box>
  )
}

type Kind = 'move' | 'damage' | 'correct'
function StockCard({ row, isOpen, warehouse, onOpen, onDone }: WarehouseProps & { row: StockDto; isOpen: boolean; onOpen: () => void; onDone: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [scanId] = useState(newId)
  const [kind, setKind] = useState<Kind>('move')
  const [count, setCount] = useState('')
  const [text, setText] = useState('')
  const kinds: [Kind, string][] = [['move', 'Move'], ...(row.state === 'good' ? [['damage', 'Damaged'] as [Kind, string]] : []), ...(can(warehouse.role, 'manage') ? [['correct', 'Correct'] as [Kind, string]] : [])]
  // 0 is a real answer for a correction, so an empty field is not read as 0.
  const isReady = count.trim() !== '' && (kind === 'correct' || toCount(count) > 0) && text.trim().length >= (kind === 'move' ? 1 : 3)
  const save = () => void act(async () => {
    await api(`${pathOf(warehouse)}/stock/${kind}`, z.array(stockSchema), { body: { quantity: toCount(count), scanId, stockId: row.id, ...(kind === 'move' ? { toBin: text } : { reason: text }) }, method: 'POST' })
    await onDone()
  }, 'Saved.')
  return (
    <Box>
      <Row><Fill><Strong>{`${row.bin}: ${row.quantity} × ${row.sku}`}</Strong></Fill>{row.state === 'damaged' && <Tag label="Damaged" tone="danger" />}{row.isBlocked && <Tag label="Blocked" tone="danger" />}</Row>
      <Text tone="muted">{[row.name, row.batch, row.expiresOn ? `expires ${showDay(row.expiresOn)}` : '', row.reserved ? `${row.reserved} reserved` : ''].filter(Boolean).join(', ')}</Text>
      {can(warehouse.role, 'floor') && <Link label={isOpen ? 'Close' : 'Change'} onPress={onOpen} />}
      {isOpen && (
        <>
          <Choices label="What" onPress={(next) => { setKind(next); setText('') }} options={kinds} value={kind} />
          <Input keyboardType="number-pad" label={kind === 'correct' ? 'Counted in the bin' : 'How many'} onChangeText={setCount} value={count} />
          {kind === 'move' ? <CodeInput label="To bin" onChange={setText} value={text} /> : <Input label="Reason" maxLength={300} onChangeText={setText} value={text} />}
          <Button busy={busy} disabled={!isReady} label="Save" onPress={save} />
        </>
      )}
    </Box>
  )
}

/** Items of cancelled orders and of returns. */
export function PutBackPage({ warehouse, onBack }: WarehouseProps & { onBack: () => void }) {
  useBack(onBack)
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(async () => {
    const [cancelled, returning] = await Promise.all((['cancelled', 'returning'] as const).map((status) => api(`${path}/orders?status=${status}`, z.array(orderSchema))))
    return [...(returning ?? []), ...(cancelled ?? [])].filter(({ toPutBack }) => toPutBack.length > 0)
  }, [path]))
  return (
    <Page onBack={onBack} onRefresh={reload} title="Put back">
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : data.length ? data.map((order) => (
        <Box key={order.id}>
          <Row><Fill><Strong>{`Order ${order.externalId}`}</Strong></Fill><Tag label={order.status === 'returning' ? 'Coming back' : 'Cancelled'} tone="warning" /></Row>
          {order.toPutBack.map((item) => <BackItem at={`${path}/orders/${order.id}`} item={item} key={`${item.allocationId}${item.quantity}`} onDone={reload} />)}
        </Box>
      )) : <Empty icon={Undo2}>Nothing has to go back into the bins.</Empty>}
    </Page>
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
