import { useState } from 'react'
import { z } from 'zod'
import { earningsSchema } from '@shared/contracts/fitness/partner'
import { venueMoneySchema, type VenueMoney } from '@shared/contracts/fitness/admin'
import { ActionError, box, Field, smallButton, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, inForm, List, rupees, toPaise, Two } from './parts'

const fetchMoney = () => api('/money', z.array(venueMoneySchema))

/** What each venue is owed. A payment is made by bank or UPI first and then written down here. */
export function PayoutsPage() {
  const state = useLoad(fetchMoney)
  const [paying, setPaying] = useState<VenueMoney>()
  return (
    <LoadState {...state}>
      {(money) => (
        <>
          <List
            rows={money.map((row) => ({ ...row, id: row.venue.id }))}
            columns={['Gym Partner', 'Owner', 'Earned', 'Commission', 'Paid', 'Due', { label: 'Action', className: 'text-right' }]}
            label="Search by gym partner, owner or phone"
            note="Earned is after commission. A membership is earned month by month, so money stays here for refunds if a gym partner closes."
            empty="No gym partners yet"
            words={({ venue }) => `${venue.name} ${venue.ownerName} ${venue.phone} ${venue.city}`}
            cells={(row) => [
              <Two key="venue" top={row.venue.name} bottom={row.venue.city} />, <Two key="owner" top={row.venue.ownerName} bottom={row.venue.phone} />,
              rupees(row.earnedPaise), rupees(row.commissionPaise), rupees(row.paidPaise),
              <span key="due" className="font-semibold text-slate-900">{rupees(row.duePaise)}</span>,
              <div key="act" className="text-right">
                <button type="button" disabled={!row.duePaise} onClick={() => setPaying(row)} className={smallButton}>
                  Record payment
                </button>
              </div>,
            ]}
          />
          {paying && <PayWindow money={paying} onClose={() => setPaying(undefined)} onSaved={state.reload} />}
        </>
      )}
    </LoadState>
  )
}

function PayWindow({ money, onClose, onSaved }: { money: VenueMoney; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [amount, setAmount] = useState(inForm(money.duePaise))
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/money/${money.venue.id}/payouts`, earningsSchema, { method: 'POST', body: { amountPaise: toPaise(amount), reference, note } })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title="Record a Payment" note={`${money.venue.name} · ${rupees(money.duePaise)} due`} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy || !amount || reference.trim().length < 3}>
      <p className="text-slate-600">Pay the owner by bank or UPI first. This only writes the payment down and cannot be changed later.</p>
      <Field label="Amount (₹)">
        <input type="number" required min={1} max={money.duePaise / 100} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
      </Field>
      <Field label="Bank or UPI reference">
        <input required maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} className={box} />
      </Field>
      <Field label="Note (optional)">
        <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
