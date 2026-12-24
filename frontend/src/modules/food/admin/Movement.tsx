import { useCallback, useState } from 'react'
import { Undo2 } from 'lucide-react'
import { z } from 'zod'
import { payoutMethods, payoutSchema, type PayoutDirection, type PayoutDto, type PayoutParty } from '@shared/contracts/food'
import { ActionError, box, Cell, Field, IconButton, Pill, plainButton, smallButton, TableCard, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, inForm, Note, rupees, toPaise } from './parts'
import { oneDay } from './reportParts'

/* Money is never moved by the app. An admin pays or takes the cash outside it and writes down here what happened. */

const ledgerSchema = z.array(payoutSchema)
const LEDGER_ROWS = 200
export const methodNames: Record<(typeof payoutMethods)[number], string> = { cash: 'Cash', bank: 'Bank transfer', upi: 'UPI' }

/** The restaurant or partner the admin opened. */
export type Party = { party: PayoutParty; id: string; name: string }

export const MethodOptions = () =>
  payoutMethods.map((method) => (
    <option key={method} value={method}>
      {methodNames[method]}
    </option>
  ))

/** Records one payment to a party, or cash a partner handed in. The server checks the amount against the balance again. */
export function MovementWindow({ party, id, name, direction, limitPaise, onSaved, onClose }: Party & {
  direction: PayoutDirection
  /** What is due to it, or the cash it holds. More needs "allow more" and a note. */
  limitPaise: number
  onSaved: () => void
  onClose: () => void
}) {
  const paying = direction === 'pay_out'
  const { run, busy, error } = useAction()
  const [amount, setAmount] = useState(limitPaise > 0 ? inForm(limitPaise) : '')
  const [method, setMethod] = useState(paying ? 'bank' : 'cash')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [periodFrom, setFrom] = useState('')
  const [periodTo, setTo] = useState('')
  const [force, setForce] = useState(false)
  const paise = toPaise(amount)
  const isTooMuch = paise > limitPaise && !force

  const save = () =>
    void run(async () => {
      const body = { party, partyId: id, direction, amountPaise: paise, method, reference, note, periodFrom: periodFrom || null, periodTo: periodTo || null, force }
      await api('/payouts', payoutSchema, { method: 'POST', body })
      onSaved()
      onClose()
    })

  return (
    <Window
      title={paying ? `Record a payout to ${name}` : `Collect cash from ${name}`}
      note={
        paying
          ? `${rupees(limitPaise)} is due. Pay it outside the panel first, then write it down here.`
          : `They hold ${rupees(limitPaise)} of our cash. Write down what they hand in.`
      }
      onClose={onClose}
      onSubmit={save}
      submit={paying ? 'Record payout' : 'Record deposit'}
      isBlocked={busy || !(paise > 0) || isTooMuch || (force && note.trim().length < 3)}
    >
      <Field label="Amount (₹)">
        <input type="number" required min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
      </Field>
      {(isTooMuch || force) && (
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" checked={force} onChange={(e) => setForce(e.target.checked)} />
          This is more than {rupees(limitPaise)}. Allow it, and say why in the note.
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={paying ? 'Paid by' : 'Received as'}>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={box}>
            <MethodOptions />
          </select>
        </Field>
        <Field label="Reference">
          <input maxLength={80} placeholder="Bank or UPI number" value={reference} onChange={(e) => setReference(e.target.value)} className={box} />
        </Field>
        {paying && (
          <>
            <Field label="For the days from">
              <input type="date" value={periodFrom} onChange={(e) => setFrom(e.target.value)} className={box} />
            </Field>
            <Field label="Until">
              <input type="date" value={periodTo} onChange={(e) => setTo(e.target.value)} className={box} />
            </Field>
          </>
        )}
      </div>
      <Field label={force ? 'Note *' : 'Note'} note={party === 'restaurant' ? 'The restaurant can read this.' : undefined}>
        <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/** Asks why something is refused or taken back. */
export function ReasonWindow({ title, note, label, submit, onSave, onClose }: {
  title: string
  note: string
  label: string
  submit: string
  onSave: (reason: string) => Promise<unknown>
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const { run, busy, error } = useAction()
  const save = () =>
    void run(async () => {
      await onSave(reason.trim())
      onClose()
    })
  return (
    <Window title={title} note={note} onClose={onClose} onSubmit={save} submit={submit} isBlocked={busy || reason.trim().length < 3}>
      <Field label={`${label} *`}>
        <textarea autoFocus rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

export const TakeBackWindow = ({ row, onSaved, onClose }: { row: PayoutDto; onSaved: () => void; onClose: () => void }) => (
  <ReasonWindow
    title={`Take back ${rupees(row.amountPaise)}`}
    note="The wrong entry stays in the list, with a new entry that takes it back."
    label="Why is this entry wrong?"
    submit="Take back"
    onSave={async (note) => {
      await api(`/payouts/${row.id}/reverse`, payoutSchema, { method: 'POST', body: { note } })
      onSaved()
    }}
    onClose={onClose}
  />
)

export const canTakeBack = (row: PayoutDto) => !row.reversesId && !row.isReversed
/** Whether an entry stands, was taken back, or takes another one back. */
export const EntryStatus = ({ row }: { row: PayoutDto }) => (
  <Pill tone={canTakeBack(row) ? 'green' : 'grey'}>{row.reversesId ? 'Correction' : row.isReversed ? 'Taken back' : 'Completed'}</Pill>
)

/** Every entry of one party, the newest first. */
export function HistoryWindow({ party, id, name, onSaved, onClose }: Party & { onSaved: () => void; onClose: () => void }) {
  const fetchLedger = useCallback(() => api(`/payouts?party=${party}&partyId=${id}&limit=${LEDGER_ROWS}`, ledgerSchema), [party, id])
  const ledger = useLoad(fetchLedger)
  const [wrong, setWrong] = useState<PayoutDto>()
  // One window at a time, so Escape closes only the one on top.
  if (wrong) {
    return (
      <TakeBackWindow
        row={wrong}
        onSaved={() => {
          void ledger.reload()
          onSaved()
        }}
        onClose={() => setWrong(undefined)}
      />
    )
  }
  return (
    <Window title={`Payments of ${name}`} note="What was paid out and handed in" wide onClose={onClose}>
      <LoadState {...ledger}>
        {(rows) => (
          <>
            <TableCard columns={['Date', 'Entry', 'Amount', 'Method', 'For the days', 'Note', 'Status', 'Action']} isEmpty={!rows.length} empty="Nothing recorded yet">
              {rows.map((row) => (
                <tr key={row.id}>
                  <Cell>
                    <p className="whitespace-nowrap">{dateTime(row.createdAt)}</p>
                    <p className="text-xs text-slate-500">{row.createdByName}</p>
                  </Cell>
                  <Cell className="whitespace-nowrap">{row.direction === 'pay_out' ? 'Payout' : 'Cash handed in'}</Cell>
                  <Cell className={`font-medium ${row.isReversed ? 'text-slate-400 line-through' : ''}`}>{rupees(row.amountPaise)}</Cell>
                  <Cell>
                    <p className="whitespace-nowrap">{methodNames[row.method]}</p>
                    <p className="text-xs text-slate-500">{row.reference}</p>
                  </Cell>
                  <Cell className="whitespace-nowrap">{row.periodFrom && row.periodTo ? `${oneDay(row.periodFrom)} – ${oneDay(row.periodTo)}` : '—'}</Cell>
                  <Cell>{row.note || '—'}</Cell>
                  <Cell>
                    <EntryStatus row={row} />
                  </Cell>
                  <Cell>{canTakeBack(row) && <IconButton icon={Undo2} tone="red" label="Take this entry back" onClick={() => setWrong(row)} />}</Cell>
                </tr>
              ))}
            </TableCard>
            {rows.length === LEDGER_ROWS && <Note>Only the newest {LEDGER_ROWS} entries are shown.</Note>}
          </>
        )}
      </LoadState>
    </Window>
  )
}

/** The two buttons at the end of a line in a list of balances. */
export const RowActions = ({ label, onRecord, onHistory }: { label: string; onRecord: () => void; onHistory: () => void }) => (
  <div className="flex gap-2 whitespace-nowrap">
    <button type="button" className={smallButton} onClick={onRecord}>
      {label}
    </button>
    <button type="button" className={smallButton} onClick={onHistory}>
      History
    </button>
  </div>
)

export const RefreshButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className={plainButton}>
    Refresh
  </button>
)
