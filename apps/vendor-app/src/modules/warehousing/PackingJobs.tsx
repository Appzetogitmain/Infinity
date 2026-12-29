import type { ReactNode } from 'react'
import { useCallback, useState } from 'react'
import { can } from '@shared/contracts/warehousing'
import { jobSchema, jobStateNames } from '@shared/contracts/warehousing/work'
import type { JobDto } from '@shared/contracts/warehousing/work'
import { Gift, Tag as LabelIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Button, Fill, Input, Link, Page, Row, Tag, Text, Thumb } from '../../ui'
import { useLoad } from '../../useLoad'
import { Bar, Fact, Result, RowCard } from './look'
import { newId, rupees, showDay, toCount, toPaise } from './model'
import { CodeInput, pathOf, PhotoField, useAct, useBack, Wait, WordsSheet } from './parts'
import type { WarehouseProps } from './parts'

/** Sets and labels. The work starts when the seller has seen a sample and its price. */

const tones = { approved: 'info', cancelled: 'neutral', done: 'success', requested: 'warning', sample: 'warning' } as const
/** One job, for the warehouse and the seller. */
export const JobCard = ({ job, children }: { job: JobDto; children?: ReactNode }) => (
  <RowCard icon={job.kind === 'set' ? Gift : LabelIcon} ink={job.status === 'done' ? 'green' : job.status === 'cancelled' ? 'grey' : 'accent'} right={<Tag label={jobStateNames[job.status]} tone={tones[job.status]} />} sub={`${job.sku} · ${job.code}`} title={`${job.quantity} × ${job.name}`}>
    <Text>{job.instruction}</Text>
    {job.parts.map((part) => <Fact key={part.sku} label={part.name} value={`${part.quantity} in each`} />)}
    {job.kind === 'label' && <Fact label={`Label for batch ${job.batch || '–'}`} value={job.labelText} />}
    {job.kind === 'label' && job.labelExpiry && <Fact label="Expiry on the label" value={showDay(job.labelExpiry)} />}
    {job.pricePaise > 0 && <Fact label="Price for each" value={rupees(job.pricePaise)} />}
    {job.answerNote ? <Text tone="muted">{`Note: ${job.answerNote}`}</Text> : null}
    {job.samplePhoto ? <Row><Thumb icon={Gift} image={photoUrl(job.samplePhoto)} size={72} /><Fill><Text tone="muted">{job.status === 'sample' ? 'The sample' : 'The approved sample. Every piece looks like this.'}</Text></Fill></Row> : null}
    {['approved', 'done'].includes(job.status) && <><Bar of={job.quantity} value={job.made} /><Text size="caption" tone="muted">{`${job.made} of ${job.quantity} finished${job.damaged ? `, ${job.damaged} damaged` : ''}`}</Text></>}
    {children}
  </RowCard>
)

export function JobsPage({ warehouse, onBack }: WarehouseProps & { onBack: () => void }) {
  useBack(onBack)
  const path = `${pathOf(warehouse)}/jobs`
  const { data, error, reload } = useLoad(useCallback(() => api(path, z.array(jobSchema)), [path]), 60_000)
  const { act, busy } = useAct()
  const [stopping, setStopping] = useState<string>()
  const send = (at: string, body: object) => act(async () => { await api(`${path}/${at}`, jobSchema, { body, method: 'POST' }); await reload() }, 'Saved.')
  const isManager = can(warehouse.role, 'manage')
  return (
    <Page onBack={onBack} onRefresh={reload} overlay={stopping ? <WordsSheet action="End the job" busy={busy} note="What is finished stays in stock and is billed." onClose={() => setStopping(undefined)} onSend={(reason) => void send(`${stopping}/stop`, { reason }).then((worked) => worked && setStopping(undefined))} title="End this job early" /> : undefined} title="Packing jobs">
      {!data && <Wait error={error} reload={reload} />}
      {data && !data.length && <Result icon={Gift} ink="accent" sub="Gift sets, bundles and labels that a seller orders show up here." title="No packing jobs" />}
      {data?.map((job) => (
        <JobCard job={job} key={`${job.id}${job.made}${job.damaged}${job.status}`}>
          {isManager && job.status === 'requested' && <SampleForm busy={busy} onSend={(body) => void send(`${job.id}/sample`, body)} />}
          {job.status === 'requested' && !isManager && <Text tone="muted">A manager makes the sample.</Text>}
          {job.status === 'sample' && <Text tone="muted">The seller looks at the sample.</Text>}
          {job.status === 'approved' && <WorkForm busy={busy} job={job} onSend={(body) => void send(`${job.id}/work`, body)} />}
          {isManager && ['requested', 'sample', 'approved'].includes(job.status) && <Link danger label="End this job" onPress={() => setStopping(job.id)} />}
        </JobCard>
      ))}
    </Page>
  )
}

function SampleForm({ busy, onSend }: { busy: boolean; onSend: (body: object) => void }) {
  const [photo, setPhoto] = useState('')
  const [price, setPrice] = useState('')
  const pricePaise = toPaise(price)
  return (
    <>
      <PhotoField label="Photo of the first piece" onChange={setPhoto} value={photo} />
      <Input keyboardType="decimal-pad" label="Price for each, in rupees" onChangeText={setPrice} value={price} />
      <Button busy={busy} disabled={!photo || pricePaise === undefined} label="Send the sample" onPress={() => onSend({ photo, pricePaise })} />
    </>
  )
}
function WorkForm({ job, busy, onSend }: { job: JobDto; busy: boolean; onSend: (body: object) => void }) {
  const [scanId] = useState(newId)
  const [made, setMade] = useState('')
  const [damaged, setDamaged] = useState('')
  const [bin, setBin] = useState('')
  const isSet = job.kind === 'set'
  return (
    <>
      <Input keyboardType="number-pad" label={`Finished now, ${job.quantity - job.made} left`} onChangeText={setMade} value={made} />
      <Input keyboardType="number-pad" label="Damaged while packing" onChangeText={setDamaged} placeholder="0" value={damaged} />
      {isSet && <CodeInput label="Scan the bin for the sets" onChange={setBin} value={bin} />}
      <Button busy={busy} disabled={!(toCount(made) + toCount(damaged)) || (isSet && !bin.trim())} label="Save" onPress={() => onSend({ ...(isSet ? { bin } : {}), damaged: toCount(damaged), made: toCount(made), scanId })} />
    </>
  )
}
