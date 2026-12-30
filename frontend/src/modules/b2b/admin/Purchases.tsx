import { useState } from 'react'
import { z } from 'zod'
import { b2bAdminPurchaseSchema, b2bPurchaseStateNames, b2bPurchaseStates, stateName, type B2bAdminPurchase, type B2bPurchaseState } from '@shared/contracts/b2b'
import { ActionError, box, Cell, Field, Pill, rowButton, SearchBox, smallButton, smallControl, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, when } from './api'
import { BillLines, Fact, PurchasePill, ReasonWindow } from './parts'

export const fetchPurchases = () => api('/purchases', z.array(b2bAdminPurchaseSchema))
/** What suppliers buy from Infinity, and the steps until they have it. */
export function PurchasesPage() {
  const state = useLoad(fetchPurchases)
  return <LoadState {...state}>{(purchases) => <Purchases purchases={purchases} reload={state.reload} />}</LoadState>
}

const stepNames: Partial<Record<B2bPurchaseState, string>> = { accepted: 'Accept', packed: 'Mark as packed', dispatched: 'Mark as shipped', arrived: 'Mark as delivered', rejected: 'Refuse', cancelled: 'Cancel purchase' }
const isEnd = (to: B2bPurchaseState) => to === 'rejected' || to === 'cancelled'

function Money({ purchase: p }: { purchase: B2bAdminPurchase }) {
  if (p.transferStatus === 'submitted') return <Pill tone="amber">Transfer to check</Pill>
  if (p.duePaise) return <Pill tone="red">{`${rupees(p.duePaise)} due`}</Pill>
  return p.paidPaise >= p.bill.totalPaise ? <Pill tone="green">Paid</Pill> : <span className="text-xs text-slate-500">{`${rupees(p.paidPaise)} paid`}</span>
}

function Purchases({ purchases, reload }: { purchases: B2bAdminPurchase[]; reload: () => Promise<unknown> }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [openId, setOpenId] = useState<string>()
  const open = purchases.find(({ id }) => id === openId)
  const rows = purchases.filter((p) => (!status || p.status === status) && has(query, p.number, p.supplier.name, p.supplier.phone))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <Toolbar note="What suppliers buy from Infinity. The newest 500.">
        <SearchBox label="Purchase or supplier" value={query} onChange={setQuery} />
        <select aria-label="Status" className={`${smallControl} h-11`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Every status</option>
          {b2bPurchaseStates.map((s) => <option key={s} value={s}>{b2bPurchaseStateNames[s]}</option>)}
        </select>
      </Toolbar>
      <TableCard columns={['Purchase', 'Supplier', 'Goods', 'Total', 'Payment', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No purchases of suppliers here" footer={pager}>
        {shown.map((p) => (
          <tr key={p.id} className="hover:bg-slate-50/80">
            <Cell><p className="font-medium text-slate-900">{p.number}</p><p className="text-xs text-slate-500">{when(p.createdAt)}</p></Cell>
            <Cell>{p.supplier.name}</Cell>
            <Cell>{p.bill.lines.map((l) => `${l.name} (${l.quantity} ${l.unit})`).join(', ')}</Cell>
            <Cell className="font-medium">{rupees(p.bill.totalPaise)}</Cell>
            <Cell><Money purchase={p} /></Cell>
            <Cell><PurchasePill status={p.status} /></Cell>
            <Cell><div className="flex justify-end"><button type="button" className={smallButton} onClick={() => setOpenId(p.id)}>View</button></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <PurchaseWindow purchase={open} reload={reload} onClose={() => setOpenId(undefined)} />}
    </div>
  )
}

function PurchaseWindow({ purchase: p, reload, onClose }: { purchase: B2bAdminPurchase; reload: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [to, setTo] = useState<B2bPurchaseState>()
  const [transport, setTransport] = useState('')
  const [trackingNumber, setTrackingNumber] = useState('')
  const change = (next: B2bPurchaseState, more: object = {}) =>
    run(async () => {
      await api(`/purchases/${p.id}/status`, b2bAdminPurchaseSchema, { method: 'POST', body: { to: next, ...more } })
      await reload()
      setTo(undefined)
    })
  if (to && isEnd(to)) {
    return <ReasonWindow title={`${stepNames[to]} ${p.number}`} submit={p.paidPaise ? 'Cancel and refund' : (stepNames[to] ?? '')} busy={busy} error={error} onClose={() => setTo(undefined)} onSend={(reason) => void change(to, { reason })} />
  }
  if (to === 'dispatched') {
    return (
      <Window title={`Ship ${p.number}`} submit="Mark as shipped" onClose={() => setTo(undefined)} onSubmit={() => void change(to, { transport, trackingNumber })} isBlocked={busy || transport.trim().length < 2}>
        <Field label="Transport company or vehicle"><input className={box} maxLength={80} value={transport} onChange={(e) => setTransport(e.target.value)} /></Field>
        <Field label="LR or tracking number"><input className={box} maxLength={60} value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} /></Field>
        <ActionError error={error} />
      </Window>
    )
  }
  const waitsForAdvance = p.status === 'accepted' && p.duePaise > 0
  return (
    <Window wide title={p.number} note={when(p.createdAt)} onClose={onClose}>
      {p.problem && <p role="alert" className="rounded-xl bg-rose-50 p-3 font-medium text-rose-700">{`The supplier did not receive it: ${p.problem}`}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Fact label="Status"><PurchasePill status={p.status} /></Fact>
        <Fact label="Supplier"><p>{p.supplier.name}</p><p className="text-xs text-slate-500">{p.supplier.gstin} · {p.supplier.phone}</p></Fact>
        <Fact label="Deliver to">{`${p.deliverTo.line}, ${p.deliverTo.city}, ${stateName(p.deliverTo.stateCode)} ${p.deliverTo.pincode}`}</Fact>
        <Fact label="Advance">{p.advancePaise ? rupees(p.advancePaise) : 'None'}</Fact>
        <Fact label="Paid">{rupees(p.paidPaise)}</Fact>
        <Fact label="To pay now"><Money purchase={p} /></Fact>
        <Fact label="Transport">{[p.transport, p.trackingNumber].filter(Boolean).join(' · ')}</Fact>
        {p.note && <Fact label="Note">{p.note}</Fact>}
        {p.cancelReason && <Fact label="Why it ended">{p.cancelReason}</Fact>}
      </div>
      <BillLines bill={p.bill} />
      <Fact label="History">{p.history.map((h) => <p key={h.status + h.at}>{b2bPurchaseStateNames[h.status as B2bPurchaseState] ?? h.status} · {when(h.at)}</p>)}</Fact>
      {waitsForAdvance && <p className="text-slate-600">It can be packed when the advance is paid. Bank transfers are answered under Bank Transfers.</p>}
      {p.status === 'arrived' && <p className="text-slate-600">The supplier pays the rest and confirms. Then the goods are added to their stock.</p>}
      <div className="flex flex-wrap gap-2">
        {p.next.map((next) => (
          <button key={next} type="button" disabled={busy || (next === 'packed' && waitsForAdvance)} className={`${rowButton} ${isEnd(next) ? 'bg-rose-600' : 'bg-emerald-600'}`} onClick={() => (isEnd(next) || next === 'dispatched' ? setTo(next) : void change(next))}>
            {stepNames[next]}
          </button>
        ))}
      </div>
      <ActionError error={error} />
    </Window>
  )
}
