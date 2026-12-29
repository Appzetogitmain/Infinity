import { useState } from 'react'
import { b2bOrderStateNames, type B2bOrderState, type B2bReviewState } from '@shared/contracts/b2b'
import { ActionError, box, Field, Pill, Window, type Tone } from '../../../admin/look'

const orderTones: Record<B2bOrderState, Tone> = { placed: 'amber', accepted: 'amber', paid: 'blue', dispatched: 'violet', delivered: 'green', rejected: 'red', cancelled: 'red' }
export const OrderPill = ({ status }: { status: B2bOrderState }) => <Pill tone={orderTones[status]}>{b2bOrderStateNames[status]}</Pill>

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
