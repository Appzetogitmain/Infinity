import { useCallback, useState } from 'react'
import { can, countTaskSchema, stockSchema } from '@shared/contracts/warehousing'
import type { CountTaskDto, StockDto } from '@shared/contracts/warehousing'
import { Boxes, ClipboardList, Package, PackageX } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Button, Choices, Empty, Failed, Input, Link, Loading, Page, Row, SearchBox, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { Figures, RowCard, Section } from './look'
import { newId, showDay, toCount } from './model'
import { CodeInput, pathOf, useAct, useBack } from './parts'
import type { WarehouseProps } from './parts'

/** Look up what is in a bin, move or mark it, and count bins. */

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
          <Figures figures={[['units', data.stock.reduce((sum, { quantity }) => sum + quantity, 0).toLocaleString('en-IN')], ['bins used', String(new Set(data.stock.map(({ binId }) => binId)).size)], ['reserved', data.stock.reduce((sum, { reserved }) => sum + reserved, 0).toLocaleString('en-IN')]]} />
          {data.tasks.length > 0 && <Section note="No order gets these goods until they are counted." title="Bins to count" />}
          {data.tasks.map((task) => <TaskCard key={task.id} onDone={reload} task={task} warehouse={warehouse} />)}
          <Section title="In the bins" />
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
    <RowCard icon={ClipboardList} ink="amber" sub={`${task.reason}. Count it, and correct the number below if it is wrong.`} title={`${task.bin} · ${task.sku}`}>
      {can(warehouse.role, 'manage') ? <Button busy={busy} label="Counted, the number is right now" onPress={close} tone="soft" /> : <Text tone="muted">A manager closes the count.</Text>}
    </RowCard>
  )
}

type Kind = 'move' | 'damage' | 'correct'
function StockCard({ row, isOpen, warehouse, onOpen, onDone }: WarehouseProps & { row: StockDto; isOpen: boolean; onOpen: () => void; onDone: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [scanId, setScanId] = useState(newId)
  const [kind, setKind] = useState<Kind>('move')
  const [count, setCount] = useState('')
  const [text, setText] = useState('')
  const kinds: [Kind, string][] = [['move', 'Move'], ...(row.state === 'good' ? [['damage', 'Damaged'] as [Kind, string]] : []), ...(can(warehouse.role, 'manage') ? [['correct', 'Correct'] as [Kind, string]] : [])]
  // 0 is a real answer for a correction, so an empty field is not read as 0.
  const isReady = count.trim() !== '' && (kind === 'correct' || toCount(count) > 0) && text.trim().length >= (kind === 'move' ? 1 : 3)
  const save = () => void act(async () => {
    await api(`${pathOf(warehouse)}/stock/${kind}`, z.array(stockSchema), { body: { quantity: toCount(count), scanId, stockId: row.id, ...(kind === 'move' ? { toBin: text } : { reason: text }) }, method: 'POST' })
    // The next change is a new one. With the old id the server would answer without doing anything.
    setScanId(newId())
    setCount('')
    await onDone()
  }, 'Saved.')
  return (
    <RowCard
      icon={row.state === 'damaged' ? PackageX : Package} ink={row.state === 'damaged' || row.isBlocked ? 'red' : 'accent'} right={<Strong>{`× ${row.quantity}`}</Strong>} title={row.name}
      sub={[row.bin, row.sku, row.batch && `batch ${row.batch}`, row.expiresOn ? `expires ${showDay(row.expiresOn)}` : ''].filter(Boolean).join(' · ')}
    >
      <Row>
        {row.state === 'damaged' && <Tag label="Damaged" tone="danger" />}
        {row.isBlocked && <Tag label="Blocked" tone="danger" />}
        {row.reserved > 0 && <Tag label={`${row.reserved} reserved`} tone="info" />}
        {can(warehouse.role, 'floor') && <Link label={isOpen ? 'Close' : 'Change'} onPress={onOpen} />}
      </Row>
      {isOpen && (
        <>
          <Choices label="What" onPress={(next) => { setKind(next); setText('') }} options={kinds} value={kind} />
          <Input keyboardType="number-pad" label={kind === 'correct' ? 'Counted in the bin' : 'How many'} onChangeText={setCount} value={count} />
          {kind === 'move' ? <CodeInput label="To bin" onChange={setText} value={text} /> : <Input label="Reason" maxLength={300} onChangeText={setText} value={text} />}
          <Button busy={busy} disabled={!isReady} label="Save" onPress={save} />
        </>
      )}
    </RowCard>
  )
}
