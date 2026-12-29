import { useCallback, useState } from 'react'
import { binSchema, can } from '@shared/contracts/warehousing'
import { countSheetSchema, countStateNames } from '@shared/contracts/warehousing/work'
import type { CountSheetDto } from '@shared/contracts/warehousing/work'
import { CircleCheckBig, ClipboardList, Hourglass, Plus, Scale, ScanBarcode } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Button, Card, Input, Page, SearchBox, Sheet, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { Bar, BinSign, Result, RowCard, Section } from './look'
import { binsOf, niceTime } from './model'
import { pathOf, useAct, useBack, Wait } from './parts'
import type { WarehouseProps } from './parts'

/** Counting bins. The screen never says how many should be there. */

const doneOf = ({ lines }: CountSheetDto) => lines.filter(({ isOpen }) => !isOpen).length
const tones = { counting: 'info', done: 'success', recount: 'warning', review: 'danger' } as const

export function CountsPage({ warehouse, onBack, onOpen }: WarehouseProps & { onBack: () => void; onOpen: (id: string) => void }) {
  useBack(onBack)
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/counts`, z.array(countSheetSchema)), [path]), 30_000)
  const [isPlanning, setPlanning] = useState(false)
  const mayPlan = can(warehouse.role, 'manage')
  return (
    <Page onBack={onBack} onRefresh={reload} overlay={isPlanning ? <PlanSheet onClose={() => setPlanning(false)} onDone={onOpen} path={path} /> : undefined} title="Stock counts">
      {!data && <Wait error={error} reload={reload} />}
      {data && !data.length && <Result icon={ClipboardList} ink="accent" sub="Count a few bins each day. A difference is counted again by a second person before anything changes." title="Is everything where it should be?">{mayPlan && <Button icon={Plus} label="Plan a count" onPress={() => setPlanning(true)} />}</Result>}
      {data && data.length > 0 && mayPlan && <Button icon={Plus} label="Plan a count" onPress={() => setPlanning(true)} />}
      {data?.map((one) => (
        <RowCard icon={one.status === 'done' ? CircleCheckBig : ClipboardList} ink={one.status === 'done' ? 'green' : one.status === 'review' ? 'red' : 'amber'} key={one.id} onPress={() => onOpen(one.id)} right={<Tag label={countStateNames[one.status]} tone={tones[one.status]} />} sub={`${binsOf(new Set(one.lines.map(({ bin }) => bin)).size)} · ${niceTime(one.createdAt)}`} title={one.reason}>
          {one.status === 'counting' && <Bar of={one.lines.length} value={doneOf(one)} />}
        </RowCard>
      ))}
    </Page>
  )
}

function PlanSheet({ path, onClose, onDone }: { path: string; onClose: () => void; onDone: (id: string) => void }) {
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/bins`, z.array(binSchema)), [path]))
  const { act, busy } = useAct()
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [reason, setReason] = useState('')
  const found = data?.filter(({ code, items }) => items > 0 && !chosen.includes(code) && code.toLowerCase().includes(search.trim().toLowerCase())) ?? []
  const send = () => void act(async () => onDone((await api(`${path}/counts`, countSheetSchema, { body: { bins: chosen, reason }, method: 'POST' })).id))
  return (
    <Sheet onClose={onClose} title="Plan a count">
      <Text tone="muted">Nothing moves in these bins until the count is finished, so choose only a few.</Text>
      {chosen.length > 0 && <Text>{chosen.join(', ')}</Text>}
      {!data ? <Wait error={error} reload={reload} /> : <SearchBox label="Add a bin" onChange={setSearch} value={search} />}
      {found.slice(0, 4).map(({ code }) => <Button icon={Plus} key={code} label={code} onPress={() => { setChosen([...chosen, code]); setSearch('') }} tone="soft" />)}
      <Input label="Why?" maxLength={300} onChangeText={setReason} placeholder="Weekly count" value={reason} />
      <Button busy={busy} disabled={!chosen.length || reason.trim().length < 3} label="Start the count" onPress={send} />
    </Sheet>
  )
}

export function CountPage({ id, warehouse, onBack }: WarehouseProps & { id: string; onBack: () => void }) {
  useBack(onBack)
  const at = `${pathOf(warehouse)}/counts/${id}`
  const { data, error, reload, change } = useLoad(useCallback(() => api(at, countSheetSchema), [at]), 30_000)
  const { act, busy } = useAct()
  const [counted, setCounted] = useState('')
  const [reason, setReason] = useState('')
  if (!data) return <Page onBack={onBack} title="Count"><Wait error={error} reload={reload} /></Page>
  const send = (step: string, body: object) => act(async () => { const next = await api(`${at}/${step}`, countSheetSchema, { body, method: 'POST' }); change(() => next); setCounted('') })
  const open = data.lines.filter(({ isOpen }) => isOpen)
  const [line] = open
  const isClosed = data.status === 'done'
  const differences = data.lines.filter(({ result }) => result && (result.recounted ?? result.counted) !== result.expected)
  return (
    <Page onBack={onBack} onRefresh={reload} title={data.code}>
      {data.status === 'counting' && <Bar of={data.lines.length} value={data.lines.length - open.length} />}
      {!isClosed && data.status !== 'review' && line && (
        <Card title={data.status === 'recount' ? 'Count it once more' : 'Count this'}>
          <BinSign about="Go to bin" amount={open.length} bin={line.bin} unit="to count" />
          <Strong>{line.name}</Strong>
          <Text tone="muted">{[line.sku, line.batch && `batch ${line.batch}`, line.state === 'damaged' ? 'only the damaged ones' : '', line.sellerName].filter(Boolean).join(' · ')}</Text>
          <Input autoFocus key={line.id} keyboardType="number-pad" label="How many are there? 0 when none" onChangeText={(text) => setCounted(text.replace(/\D/g, ''))} value={counted} />
          <Button busy={busy} disabled={counted === ''} icon={ScanBarcode} label="Save and go on" onPress={() => void send('enter', { lineId: line.id, quantity: Number(counted) })} />
        </Card>
      )}
      {!isClosed && data.status !== 'review' && !line && <Result icon={Hourglass} ink="amber" sub="Somebody else counts what is left, so that two people have seen it." title="Your part is done" />}
      {data.status === 'review' && !differences.length && <Result icon={Scale} ink="amber" sub="A manager looks at the difference and decides." title="Counted twice" />}
      {differences.length > 0 && <Section note={isClosed ? undefined : 'Two people counted it. The stock changes only when you approve.'} title="Differences" />}
      {differences.map(({ id: lineId, bin, sku, result }) => <RowCard icon={Scale} ink="red" key={lineId} right={result!.isCorrected ? <Tag label="Corrected" tone="success" /> : undefined} sub={`Expected ${result!.expected}, counted ${result!.counted}${result!.recounted === null ? '' : `, then ${result!.recounted}`}`} title={`${bin} · ${sku}`} />)}
      {data.status === 'review' && differences.length > 0 && (
        <Card title="Decide">
          <Input label="Why is it different?" maxLength={300} onChangeText={setReason} value={reason} />
          <Button busy={busy} disabled={reason.trim().length < 3} label="Correct the stock" onPress={() => void send('decide', { isApproved: true, reason })} />
          <Button busy={busy} disabled={reason.trim().length < 3} label="Change nothing" onPress={() => void send('decide', { isApproved: false, reason })} tone="soft" />
        </Card>
      )}
      {isClosed && <Result icon={CircleCheckBig} sub="The bins are open again for picking." title={differences.length ? 'The count is finished' : 'Everything is right'}><Button label="Back" onPress={onBack} /></Result>}
    </Page>
  )
}
