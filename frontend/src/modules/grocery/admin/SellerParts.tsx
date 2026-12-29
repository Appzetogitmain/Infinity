import { useState } from 'react'
import { Star } from 'lucide-react'
import { z } from 'zod'
import { adminSellerSchema, type AdminSellerDto, type ApprovalState } from '@shared/contracts/grocery/sellers'
import { ActionError, box, Field, Pill, plainButton, Thumb, useAction, Window, type Tone } from '../../../admin/look'
import { api, dateTime, inForm, rupees, words } from './parts'

const sellersSchema = z.array(adminSellerSchema)
export const fetchSellers = () => api('/sellers', sellersSchema)

/** Runs a change of one seller. */
export const changeSeller = (seller: AdminSellerDto, action: 'approve' | 'reject', body?: unknown) =>
  api(`/sellers/${seller.id}/${action}`, adminSellerSchema, { method: 'POST', body })

const states: Record<ApprovalState, [label: string, tone: Tone]> = {
  pending: ['In review', 'amber'],
  approved: ['Approved', 'green'],
  rejected: ['Rejected', 'red'],
}
export const ApprovalPill = ({ state }: { state: ApprovalState }) => <Pill tone={states[state][1]}>{states[state][0]}</Pill>

/** The end of a long id, enough to tell sellers apart. */
export const shortId = (id: string) => `ID #${id.slice(-6).toUpperCase()}`

export const areaOf = ({ area, city }: { area: string; city: string }) => [area, city].filter(Boolean).join(', ')

export const Rating = ({ rating, count }: { rating: number; count?: number }) => (
  <span className="inline-flex items-center gap-1 text-sm font-medium">
    <Star className={`size-4 ${rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
    {rating.toFixed(1)}
    {count !== undefined && <span className="text-xs font-normal text-slate-500">({count.toLocaleString('en-IN')})</span>}
  </span>
)

/** The photo, name and id of a seller. A press opens the details. */
export const SellerCell = ({ seller, onOpen }: { seller: AdminSellerDto; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="flex items-center gap-3 text-left">
    <Thumb src={seller.image} name={seller.name} className="size-10" />
    <span>
      <span className="block font-semibold text-slate-900 hover:text-blue-600">{seller.name}</span>
      <span className="block text-xs text-slate-500">
        {shortId(seller.id)} · {words(seller.storeType)}
      </span>
    </span>
  </button>
)

export const OwnerCell = ({ seller }: { seller: AdminSellerDto }) => (
  <div>
    <p className="font-medium text-slate-900">{seller.ownerName}</p>
    <p className="text-xs text-slate-500">{seller.phone}</p>
  </div>
)

const Facts = ({ title, rows }: { title: string; rows: [label: string, value: string][] }) => (
  <section className="rounded-xl border border-slate-200 p-4">
    <h3 className="mb-3 font-semibold text-slate-900">{title}</h3>
    <dl className="space-y-3">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="font-medium break-words text-slate-900">{value || 'Not given'}</dd>
        </div>
      ))}
    </dl>
  </section>
)

/** Everything that is known about one seller. `children` are the buttons under it. */
export function SellerDetails({ seller, onClose, children }: { seller: AdminSellerDto; onClose: () => void; children?: React.ReactNode }) {
  const { latitude, longitude } = seller.location
  return (
    <Window title="Seller Details" note={shortId(seller.id)} wide onClose={onClose}>
      <div className="flex flex-wrap items-center gap-4">
        <Thumb src={seller.image} name={seller.name} className="size-20" />
        <div className="space-y-2">
          <p className="text-xl font-bold text-slate-900">{seller.name}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Rating rating={seller.rating} count={seller.ratingCount} />
            <ApprovalPill state={seller.approvalStatus} />
          </div>
        </div>
      </div>
      {seller.rejectionReason && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">
          <b>Rejection reason:</b> {seller.rejectionReason}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Facts
          title="Owner Information"
          rows={[
            ['Owner name', seller.ownerName],
            ['Phone', seller.phone],
            ['Added by', seller.hasOwner ? 'The seller, in the Vendor app' : 'An admin'],
          ]}
        />
        <Facts
          title="Location"
          rows={[
            ['Address', [seller.addressLine, seller.area, seller.city, seller.state, seller.pincode].filter(Boolean).join(', ')],
            ['Map position', `${latitude}, ${longitude}`],
            ['Delivers up to', seller.serviceRadiusKm ? `${seller.serviceRadiusKm} km` : 'The limit in Platform Rates & Fees'],
          ]}
        />
        <Facts
          title="Shop details"
          rows={[
            ['Shop type', words(seller.storeType)],
            ['Opening and closing', seller.openTime && seller.closeTime ? `${seller.openTime} to ${seller.closeTime}` : 'Always open'],
            ['Delivery time', `${seller.deliveryMinutes} minutes`],
            ['Minimum order', rupees(seller.minOrderPaise)],
          ]}
        />
        <Facts
          title="Registration & Approval"
          rows={[
            ['Registered', dateTime(seller.createdAt)],
            ['Sent for approval', dateTime(seller.requestedAt)],
            ['Products', seller.productCount.toLocaleString('en-IN')],
            ['Commission', `${inForm(seller.commissionBps)}%`],
          ]}
        />
      </div>
      {children && <div className="flex flex-wrap justify-end gap-3">{children}</div>}
    </Window>
  )
}

/** Asks for a reason the seller will read. The window stays open with the problem when it cannot be saved. */
export function ReasonWindow({
  title,
  note,
  submit,
  onClose,
  onSend,
}: {
  title: string
  note: string
  submit: string
  onClose: () => void
  onSend: (reason: string) => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const send = async () => {
    if (await run(() => onSend(reason.trim()))) onClose()
  }
  return (
    <Window title={title} onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Saving…' : submit} isBlocked={busy || reason.trim().length < 3}>
      <p className="text-slate-600">{note}</p>
      <Field label="Rejection Reason">
        <textarea autoFocus required rows={4} maxLength={300} placeholder="Enter reason for rejection..." value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/** A question before something is done. */
export function ConfirmWindow({
  title,
  note,
  submit,
  onClose,
  onConfirm,
}: {
  title: string
  note: string
  submit: string
  onClose: () => void
  onConfirm: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const confirm = async () => {
    if (await run(onConfirm)) onClose()
  }
  return (
    <Window title={title} onClose={onClose} onSubmit={() => void confirm()} submit={busy ? 'Working…' : submit} isBlocked={busy}>
      <p className="text-slate-600">{note}</p>
      <ActionError error={error} />
    </Window>
  )
}

export const DetailButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={plainButton}>
    {label}
  </button>
)
