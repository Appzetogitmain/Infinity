import { useState } from 'react'
import { z } from 'zod'
import { b2bAdminWithdrawalSchema, type B2bAdminWithdrawal } from '@shared/contracts/b2b'
import { ActionError, box, Cell, Field, Pill, rowButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, tell, when } from './api'

const fetchWithdrawals = () => api('/withdrawals', z.array(b2bAdminWithdrawalSchema))
const names = { asked: ['Waiting', 'amber'], paid: ['Paid', 'green'], refused: ['Refused', 'red'] } as const

export function WithdrawalsPage() {
  const state = useLoad(fetchWithdrawals)
  return <LoadState {...state}>{(rows) => <Withdrawals rows={rows} reload={state.reload} />}</LoadState>
}

function Withdrawals({ rows, reload }: { rows: B2bAdminWithdrawal[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ row: B2bAdminWithdrawal; paid: boolean; note: string }>()
  const { shown, pager } = usePager(rows)
  const send = () =>
    open &&
    run(async () => {
      await tell(`/withdrawals/${open.row.id}`, { paid: open.paid, note: open.note })
      await reload()
      setOpen(undefined)
    })
  return (
    <div className="space-y-6">
      <Toolbar note="Suppliers who ask for their balance. Send the money from our bank first, then mark it as paid here." />
      <TableCard columns={['Supplier', 'Amount', 'Pay to', 'Asked', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No withdrawals yet" footer={pager}>
        {shown.map((row) => (
          <tr key={row.id}>
            <Cell><p className="font-medium text-slate-900">{row.supplierName}</p><p className="text-xs text-slate-500">{row.phone}</p></Cell>
            <Cell>{rupees(row.amountPaise)}</Cell>
            <Cell className="max-w-xs break-words whitespace-pre-wrap">{row.payTo || '—'}</Cell>
            <Cell>{when(row.createdAt)}</Cell>
            <Cell><Pill tone={names[row.status][1]}>{names[row.status][0]}</Pill>{row.note && <p className="mt-1 text-xs text-slate-500">{row.note}</p>}</Cell>
            <Cell>
              {row.status === 'asked' && (
                <div className="flex justify-end gap-2">
                  <button type="button" className={`${rowButton} bg-emerald-600`} onClick={() => setOpen({ row, paid: true, note: '' })}>Paid</button>
                  <button type="button" className={`${rowButton} bg-rose-600`} onClick={() => setOpen({ row, paid: false, note: '' })}>Refuse</button>
                </div>
              )}
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.paid ? `${rupees(open.row.amountPaise)} is paid` : 'Refuse this withdrawal'} submit={open.paid ? 'Mark as paid' : 'Refuse'} onClose={() => setOpen(undefined)} onSubmit={() => void send()} isBlocked={busy || (!open.paid && open.note.trim().length < 3)}>
          <Field label={open.paid ? 'Reference of the payment' : 'Reason'} note={open.paid ? 'The supplier can read it.' : 'The money goes back to the balance of the supplier.'}>
            <input className={box} maxLength={200} value={open.note} onChange={(e) => setOpen({ ...open, note: e.target.value })} />
          </Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
