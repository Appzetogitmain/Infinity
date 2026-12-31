import { useState } from 'react'
import { b2bOrderStateNames, b2bPurchaseStateNames, type B2bBill, type B2bOrderState, type B2bPurchaseState, type B2bReviewState } from '@shared/contracts/b2b'
import { ActionError, box, Cell, Field, Pill, TableCard, Window, type Tone } from '../../../admin/look'
import { rupees } from './api'

const orderTones: Record<B2bOrderState, Tone> = { placed: 'amber', accepted: 'amber', paid: 'blue', packed: 'blue', dispatched: 'violet', arrived: 'violet', problem: 'red', delivered: 'green', rejected: 'red', cancelled: 'red' }
export const OrderPill = ({ status }: { status: B2bOrderState }) => <Pill tone={orderTones[status]}>{b2bOrderStateNames[status]}</Pill>
export const PurchasePill = ({ status }: { status: B2bPurchaseState }) => <Pill tone={orderTones[status]}>{b2bPurchaseStateNames[status]}</Pill>

const reviewNames = { pending: ['Waiting', 'amber'], approved: ['Approved', 'green'], rejected: ['Refused', 'red'] } as const
export const ReviewPill = ({ status }: { status: B2bReviewState }) => <Pill tone={reviewNames[status][1]}>{reviewNames[status][0]}</Pill>
export const reviewTabs = [
  { value: 'all' as const, label: 'All' },
  { value: 'pending' as const, label: 'Waiting' },
  { value: 'approved' as const, label: 'Approved' },
  { value: 'rejected' as const, label: 'Refused' },
]

/** Asks for the reason of a refusal or a cancellation. The other side reads it. */
export function ReasonWindow({ title, submit, busy, error, onClose, onSend }: {
  title: string
  submit: string
  busy: boolean
  error?: string
  onClose: () => void
  onSend: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  return (
    <Window title={title} submit={submit} onClose={onClose} onSubmit={() => onSend(reason.trim())} isBlocked={busy || reason.trim().length < 3}>
      <Field label="Reason" note="The buyer or supplier can read this.">
        <textarea className={box} rows={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

export const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <p className="text-xs font-semibold text-slate-500">{label}</p>
    <div className="mt-0.5 text-slate-900">{children || '—'}</div>
  </div>
)

/** An amount typed in rupees and kept in paise. */
export const Rupees = ({ label, value, onChange, note }: { label: string; value: number; onChange: (paise: number) => void; note?: string }) => (
  <Field label={`${label} (₹)`} note={note}>
    <input className={box} type="number" min={0} step="0.01" value={value / 100} onChange={(e) => onChange(Math.round(Number(e.target.value) * 100))} />
  </Field>
)

/** The goods of an order or purchase, and what they cost. */
export const BillLines = ({ bill }: { bill: B2bBill }) => (
  <>
    <TableCard columns={['Item', 'HSN', 'Quantity', 'Price', 'GST', 'Amount']}>
      {bill.lines.map((line) => (
        <tr key={line.productId ?? line.name}>
          <Cell>{line.name}</Cell><Cell>{line.hsn}</Cell><Cell>{line.quantity} {line.unit}</Cell><Cell>{rupees(line.pricePaise)}</Cell><Cell>{line.gstPercent}%</Cell><Cell>{rupees(line.amountPaise)}</Cell>
        </tr>
      ))}
    </TableCard>
    <div className="ml-auto max-w-xs space-y-1">
      {([['Goods', bill.goodsPaise], ['Offer', -bill.discountPaise], ['Freight', bill.freightPaise], ['GST', bill.gstPaise], ['Total', bill.totalPaise]] as const)
        .filter(([label, paise]) => paise || label === 'Total' || label === 'GST')
        .map(([label, paise]) => <p key={label} className={`flex justify-between ${label === 'Total' ? 'font-bold' : ''}`}><span>{label}</span><span>{paise < 0 ? '− ' : ''}{rupees(Math.abs(paise))}</span></p>)}
    </div>
  </>
)
