import { useCallback, useState } from 'react'
import { z } from 'zod'
import {
  adminHealthWithdrawalSchema, healthWithdrawalStates, settlementSchema, type AdminHealthWithdrawalDto, type AnswerWithdrawal, type HealthWithdrawalState,
} from '@shared/contracts/healthcare/admin'
import { rupees, words } from '../../../admin/kit'
import { ActionError, box, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, StatCards, TableCard, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'

/* ---------- Settlements ---------- */

const settlementsSchema = z.array(settlementSchema)
const fetchSettlements = () => api('/settlements', settlementsSchema)

/** What every clinic owner earned, was paid and still has. */
export function SettlementsPage() {
  const state = useLoad(fetchSettlements)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const rows = (state.data ?? []).filter(({ name, phone, places }) => `${name} ${phone} ${places.join(' ')}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  return (
    <LoadState {...state}>
      {(all) => (
        <div className="space-y-6">
          <StatCards
            stats={[
              { label: 'To pay to clinics', value: rupees(all.reduce((sum, { balancePaise }) => sum + Math.max(0, balancePaise), 0)), tone: 'green' },
              { label: 'In open requests', value: rupees(all.reduce((sum, { requestedPaise }) => sum + requestedPaise, 0)), tone: 'amber' },
              { label: 'Commission clinics owe', value: rupees(all.reduce((sum, { balancePaise }) => sum + Math.max(0, -balancePaise), 0)), note: 'For fees paid at the clinic', tone: 'red' },
              { label: 'Paid so far', value: rupees(all.reduce((sum, { paidPaise }) => sum + paidPaise, 0)) },
            ]}
          />
          <Toolbar note="One balance for each owner, for all their clinics. An owner who also works in another service, such as Beauty, has the same balance there.">
            <SearchBox label="Search by owner, phone or clinic" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Owner', 'Clinics', 'Earned in Healthcare', 'Requested', 'Paid', 'Balance']} isEmpty={!rows.length} empty="No clinic owners found" footer={pager}>
            {shown.map((row) => (
              <tr key={row.ownerId}>
                <Cell className="font-semibold">{row.name || 'Owner'}<br /><span className="text-xs font-normal text-slate-500">{row.phone}</span></Cell>
                <Cell>{row.places.join(', ')}</Cell>
                <Cell>{rupees(row.earnedPaise)}</Cell>
                <Cell>{rupees(row.requestedPaise)}</Cell>
                <Cell>{rupees(row.paidPaise)}</Cell>
                <Cell className={`font-bold ${row.balancePaise < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{rupees(row.balancePaise)}</Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}

/* ---------- Requests ---------- */

const listSchema = z.array(adminHealthWithdrawalSchema)
const tones: Record<HealthWithdrawalState, Tone> = { requested: 'amber', approved: 'blue', paid: 'green', rejected: 'red', cancelled: 'grey' }

export function WithdrawalsPage() {
  const [status, setStatus] = useState<HealthWithdrawalState>('requested')
  const [openId, setOpenId] = useState<string>()
  const path = `/withdrawals?status=${status}`
  const state = useLoad(useCallback(() => api(path, listSchema), [path]))
  const { shown, pager } = usePager(state.data ?? [])
  const open = state.data?.find(({ id }) => id === openId)
  const close = useCallback(() => setOpenId(undefined), [])
  return (
    <div className="space-y-6">
      <Toolbar note="Approve a request, send the money by bank or UPI, then mark it as paid here. Nothing is sent by this page.">
        <PillTabs value={status} onChange={setStatus} tabs={healthWithdrawalStates.map((value) => ({ value, label: words(value) }))} />
      </Toolbar>
      <LoadState {...state}>
        {(rows) => (
          <TableCard columns={['Asked', 'Owner', 'Clinics', 'Amount', 'Pay to', 'Status', 'Action']} isEmpty={!rows.length} empty="No requests here" footer={pager}>
            {shown.map((row) => (
              <tr key={row.id}>
                <Cell className="whitespace-nowrap">{when(row.createdAt)}</Cell>
                <Cell className="font-semibold">{row.owner.name || 'Owner'}<br /><span className="text-xs font-normal text-slate-500">{row.owner.phone}</span></Cell>
                <Cell>{row.places.join(', ')}</Cell>
                <Cell className="font-bold">{rupees(row.amountPaise)}</Cell>
                <Cell>{row.payTo.type === 'upi' ? 'UPI' : 'Bank'}</Cell>
                <Cell><Pill tone={tones[row.status]}>{words(row.status)}</Pill></Cell>
                <Cell><button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button></Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {open && <Request key={open.id} request={open} onClose={close} onDone={state.reload} />}
    </div>
  )
}

function Request({ request, onClose, onDone }: { request: AdminHealthWithdrawalDto; onClose: () => void; onDone: () => Promise<void> }) {
  const { status, payTo } = request
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const [reference, setReference] = useState('')
  const answer = (body: AnswerWithdrawal) =>
    void run(async () => {
      await api(`/withdrawals/${request.id}/answer`, z.null(), { method: 'POST', body })
      await onDone()
      onClose()
    })
  const isOpen = status === 'requested' || status === 'approved'
  return (
    <Window
      title={rupees(request.amountPaise)}
      note={`${request.owner.name} · ${request.places.join(', ')}`}
      onClose={onClose}
      {...(status === 'requested' ? { submit: 'Approve', isBlocked: busy, onSubmit: () => answer({ to: 'approved' }) } : {})}
      {...(status === 'approved' ? { submit: 'Mark as paid', isBlocked: busy || reference.trim().length < 3, onSubmit: () => answer({ to: 'paid', reference: reference.trim() }) } : {})}
    >
      <p><Pill tone={tones[status]}>{words(status)}</Pill> {request.reason}{request.reference && `Reference ${request.reference}`}</p>
      {payTo.type === 'upi' ? <p>UPI: <b>{payTo.upiId}</b></p> : <p>{payTo.name}<br />Account <b>{payTo.accountNumber}</b><br />IFSC <b>{payTo.ifsc}</b></p>}
      {status === 'approved' && (
        <Field label="Reference of the payment" note="Send the money first. The owner sees this reference.">
          <input value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} className={box} />
        </Field>
      )}
      {isOpen && (
        <Field label="Or reject it, with a reason" note="The money goes back to the balance of the owner, who sees the reason.">
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      {isOpen && <button type="button" disabled={busy || reason.trim().length < 3} onClick={() => answer({ to: 'rejected', reason: reason.trim() })} className={`${plainButton} text-rose-600`}>Reject</button>}
      <ActionError error={error} />
    </Window>
  )
}
