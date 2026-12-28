import { useState } from 'react'
import { z } from 'zod'
import { closeReportSchema, safetyReportSchema, stopBatchSchema, type SafetyReport } from '@shared/contracts/pet-care/shop'
import { ActionError, box, button, Cell, Field, Pill, plainButton, smallButton, TableCard, Thumb, Toolbar, SearchBox, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Facts, has, right } from './Orders'
import { api, dateTime, Two } from './parts'

const fetchReports = () => api('/shop/safety', z.array(safetyReportSchema))
const kinds: Record<SafetyReport['kind'], [string, Tone]> = { ill: ['Pet is ill', 'red'], broke: ['It broke', 'amber'], other: ['Something else', 'grey'] }
const stoppedSchema = z.object({ id: z.uuid(), isStopped: z.boolean() })

/** What owners said about food and accessories. The open ones are first. */
export function SafetyReports() {
  const state = useLoad(fetchReports)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const found = (state.data ?? [])
    .filter((r) => has(search, r.product, r.seller.name, r.seller.phone, r.customer.name, r.customer.phone, r.orderId, ...r.batches.map(({ code }) => code)))
    .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Call the owner first. A stopped batch is not sold any more by any seller, and a seller cannot send it.">
            <SearchBox label="Search by product, batch, seller or customer" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Report', 'Product', 'Customer', 'Seller', 'Batches', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search ? 'Nothing matches your search' : 'No problem was reported'} footer={pager}>
            {shown.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/80">
                <Cell><Two top={<Pill tone={kinds[r.kind][1]}>{kinds[r.kind][0]}</Pill>} bottom={dateTime(r.createdAt)} /></Cell>
                <Cell><Two top={r.product} bottom={r.variant} /></Cell>
                <Cell><Two top={r.customer.name || 'Customer'} bottom={r.customer.phone} /></Cell>
                <Cell><Two top={r.seller.name} bottom={r.seller.phone} /></Cell>
                <Cell>{r.batches.map(({ id, code, isStopped }) => <div key={id}>{code} {isStopped && <Pill tone="red">Stopped</Pill>}</div>)}</Cell>
                <Cell><Pill tone={r.status === 'open' ? 'amber' : 'green'}>{r.status === 'open' ? 'Open' : 'Closed'}</Pill></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(r.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <ReportWindow key={opened.id} report={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function ReportWindow({ report: r, onClose, onChanged }: { report: SafetyReport; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [resolution, setResolution] = useState('')
  const close = () =>
    run(async () => {
      await api(`/shop/safety/${r.id}/close`, safetyReportSchema, { method: 'POST', body: closeReportSchema.parse({ resolution }) })
      await onChanged()
    })
  return (
    <Window wide title={`${kinds[r.kind][0]}: ${r.product}`} note={`Reported ${dateTime(r.createdAt)}, order ${r.orderId}`} onClose={onClose}>
      <Facts
        facts={[
          ['Size', r.variant], ['Pet', r.pet], ['Owner wrote', r.note], ['Customer', `${r.customer.name}, ${r.customer.phone}`], ['Seller', `${r.seller.name}, ${r.seller.phone}`], ['What was done', r.resolution],
        ]}
      />
      {r.photos.length > 0 && <div className="flex flex-wrap gap-3">{r.photos.map((photo) => <Thumb key={photo} src={photo} name="Report" className="size-28" />)}</div>}
      <h3 className="pt-2 text-base font-bold text-slate-900">Batches in this order</h3>
      {r.batches.map((batch) => <BatchBox key={batch.id} batch={batch} onChanged={onChanged} />)}
      {r.status === 'open' && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <Field label="Close this report" note="Write what was done, such as who was called.">
            <textarea rows={3} maxLength={1000} value={resolution} onChange={(e) => setResolution(e.target.value)} className={box} />
          </Field>
          <ActionError error={error} />
          <button type="button" disabled={busy || resolution.trim().length < 3} className={button} onClick={() => void close()}>{busy ? 'Saving…' : 'Close Report'}</button>
        </div>
      )}
    </Window>
  )
}

const count = (value: number, one: string) => `${value} other ${value === 1 ? one : `${one}s`}`
function BatchBox({ batch: b, onChanged }: { batch: SafetyReport['batches'][number]; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const save = () =>
    run(async () => {
      await api(`/shop/batches/${b.id}/stop`, stoppedSchema, { method: 'POST', body: stopBatchSchema.parse({ isStopped: !b.isStopped, reason }) })
      setReason('')
      await onChanged()
    })
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Two top={`Batch ${b.code}`} bottom={`In ${count(b.others, 'order')}, with ${count(b.reports, 'report')}, at all sellers`} />
        {b.isStopped && <Pill tone="red">Stopped</Pill>}
      </div>
      <Field label={b.isStopped ? 'Sell it again' : 'Stop this batch'} note={b.isStopped ? 'Only when you are sure that it is safe.' : 'It counts for every seller who has it.'}>
        <input value={reason} maxLength={300} placeholder="Reason" onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
      <button type="button" disabled={busy || reason.trim().length < 3} className={plainButton} onClick={() => void save()}>{busy ? 'Saving…' : b.isStopped ? 'Sell again' : 'Stop the batch'}</button>
    </div>
  )
}
