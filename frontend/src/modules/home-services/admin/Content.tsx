import { useState } from 'react'
import { hsCategoriesSchema, hsContentSchema, hsServicesSchema, hsWithdrawalsSchema, type HsContentKey } from '@shared/contracts/home-services'
import { z } from 'zod'
import { ActionError, button, Cell, Panel, Pill, rowButton, smallButton, TableCard, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, when } from './api'
import { Fields, type Links } from './Editor'

/* ---------- Texts and sections of the customer pages ---------- */

const load = (key: HsContentKey) => async () => {
  const [data, categories, services] = await Promise.all([api(`/content/${key}`, hsContentSchema), api('/categories', hsCategoriesSchema), api('/services', hsServicesSchema)])
  return { data, links: { categories, services } }
}

/** The page that edits one page of the customer app. */
export function contentPage(key: HsContentKey, note: string, start: z.infer<typeof hsContentSchema> = {}) {
  const fetchContent = load(key)
  return function ContentPage() {
    const state = useLoad(fetchContent)
    return <LoadState {...state}>{({ data, links }) => <Content name={key} note={note} first={{ ...start, ...data }} links={links} />}</LoadState>
  }
}

function Content({ name, note, first, links }: { name: HsContentKey; note: string; first: z.infer<typeof hsContentSchema>; links: Links }) {
  const { run, busy, error } = useAction()
  const [data, setData] = useState(first)
  const [saved, setSaved] = useState(false)
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        void run(() => api(`/content/${name}`, hsContentSchema, { method: 'PUT', body: data })).then(setSaved)
      }}
    >
      <Panel title="What customers see" note={note}>
        <Fields
          data={data}
          links={links}
          onChange={(next) => {
            setSaved(false)
            setData(next)
          }}
        />
      </Panel>
      <ActionError error={error} />
      <div className="sticky bottom-0 flex items-center gap-4 bg-white/90 py-3">
        <button type="submit" disabled={busy} className={button}>Save page</button>
        {saved && <p role="status" className="text-sm text-emerald-700">Saved. Customers see it within a minute.</p>}
      </div>
    </form>
  )
}

/* ---------- Withdrawals ---------- */

const fetchWithdrawals = () => api('/withdrawals', hsWithdrawalsSchema)

export function WithdrawalsPage() {
  const state = useLoad(fetchWithdrawals)
  return <LoadState {...state}>{(rows) => <Withdrawals rows={rows} reload={state.reload} />}</LoadState>
}

function Withdrawals({ rows, reload }: { rows: z.infer<typeof hsWithdrawalsSchema>; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const { shown, pager } = usePager(rows)
  const answer = (id: string, paid: boolean) => {
    const note = window.prompt(paid ? 'Send the money first. Its transaction number:' : 'Why is it refused? The professional reads this.')
    if (note === null) return
    void run(async () => {
      await api(`/withdrawals/${id}`, z.null(), { method: 'POST', body: { note, paid } })
      await reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note="Professionals ask here for the money in their balance. Pay it yourself, then mark it as paid. A refusal puts it back in their balance." />
      <ActionError error={error} />
      <TableCard columns={['Asked', 'Professional', 'Amount', 'Pay to', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No withdrawals yet" footer={pager}>
        {shown.map((w) => (
          <tr key={w.id} className="hover:bg-slate-50/80">
            <Cell className="whitespace-nowrap">{when(w.createdAt)}</Cell>
            <Cell>
              {w.name}
              <p className="text-xs text-slate-500">{w.phone}</p>
            </Cell>
            <Cell className="font-semibold">{rupees(w.amountPaise)}</Cell>
            <Cell>{w.payTo || '—'}</Cell>
            <Cell>
              <Pill tone={w.status === 'paid' ? 'green' : w.status === 'refused' ? 'red' : 'amber'}>{w.status}</Pill>
              {w.note && <p className="mt-1 text-xs text-slate-500">{w.note}</p>}
            </Cell>
            <Cell>
              {w.status === 'asked' && (
                <div className="flex justify-end gap-2">
                  <button type="button" className={`${rowButton} bg-emerald-600`} disabled={busy} onClick={() => answer(w.id, true)}>Mark paid</button>
                  <button type="button" className={smallButton} disabled={busy} onClick={() => answer(w.id, false)}>Refuse</button>
                </div>
              )}
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}
