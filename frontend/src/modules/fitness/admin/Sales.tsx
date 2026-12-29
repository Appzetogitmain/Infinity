import { useCallback, useState } from 'react'
import { Ban } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { bookingSchema, bookingStates, membershipSchema, membershipStates, type MembershipDto } from '@shared/contracts/fitness'
import { control, IconButton } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, AskWindow, dateTime, day, List, rupees, StatusPill, statusOptions, Two } from './parts'

const bookingsSchema = z.array(bookingSchema)
const membershipsSchema = z.array(membershipSchema)

const StatusFilter = ({ value, options, onChange }: { value: string; options: readonly string[]; onChange: (value: string) => void }) => (
  <select aria-label="Status" value={value} onChange={(e) => onChange(e.target.value)} className={control}>
    <option value="">All statuses</option>
    {statusOptions(options).map(([id, name]) => (
      <option key={id} value={id}>{name}</option>
    ))}
  </select>
)

/** All bookings with one filter. The dashboard opens it on the waitlist. */
export function BookingsPage() {
  const [query, setQuery] = useSearchParams()
  const status = bookingStates.find((one) => one === query.get('status')) ?? ''
  const load = useCallback(() => api(`/bookings${status ? `?status=${status}` : ''}`, bookingsSchema), [status])
  const state = useLoad(load)
  return (
    <LoadState {...state}>
      {(bookings) => (
        <List
          rows={bookings}
          columns={['Customer', 'What', 'Gym Partner', 'When', 'Places', 'Price', 'Refund', 'Status']}
          label="Search by customer, phone, class or gym partner"
          note="The newest 200, by the time of the class. The gym partner cancels classes and bookings in the Vendor app."
          empty="No bookings yet"
          tools={<StatusFilter value={status} options={bookingStates} onChange={(value) => setQuery(value ? { status: value } : {}, { replace: true })} />}
          words={(b) => `${b.customer.name} ${b.customer.phone} ${b.session?.name ?? 'Day pass'} ${b.venue.name}`}
          cells={(b) => [
            <Two key="who" top={b.customer.name} bottom={b.customer.phone} />,
            <Two key="what" top={b.session?.name ?? 'Day pass'} bottom={b.session?.trainerName} />,
            <Two key="where" top={b.venue.name} bottom={b.venue.area || b.venue.city} />,
            b.kind === 'class' ? dateTime(b.startsAt) : new Date(b.startsAt).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }),
            b.places, b.usesMembership && !b.totalPaise ? 'Membership' : rupees(b.totalPaise), b.refundPaise ? rupees(b.refundPaise) : '—',
            <Two key="status" top={<StatusPill value={b.status} />} bottom={b.isOffered ? 'Place offered' : b.waitlistNumber ? `Number ${b.waitlistNumber}` : b.cancelReason} />,
          ]}
        />
      )}
    </LoadState>
  )
}

export function MembershipsPage() {
  const [status, setStatus] = useState('')
  const load = useCallback(() => api(`/memberships${status ? `?status=${status}` : ''}`, membershipsSchema), [status])
  const state = useLoad(load)
  const [ending, setEnding] = useState<MembershipDto>()
  return (
    <LoadState {...state}>
      {(memberships) => (
        <>
          <List
            rows={memberships}
            columns={['Member', 'Gym Partner', 'Plan', 'Valid', 'Days left', 'Paid', 'Refund', 'Status', { label: 'Action', className: 'text-right' }]}
            label="Search by member, phone, gym partner or plan"
            note="The newest 500. End a membership only for a dispute: the unused days are given back."
            empty="No memberships yet"
            tools={<StatusFilter value={status} options={membershipStates} onChange={setStatus} />}
            words={(m) => `${m.customer.name} ${m.customer.phone} ${m.venue.name} ${m.plan.name}`}
            cells={(m) => [
              <Two key="who" top={m.customer.name} bottom={m.customer.phone} />,
              <Two key="where" top={m.venue.name} bottom={m.venue.area || m.venue.city} />,
              <Two key="plan" top={m.plan.name} bottom={`${m.plan.months} ${m.plan.months === 1 ? 'month' : 'months'}`} />,
              `${day(m.startDay)} to ${day(m.endDay)}`, m.daysLeft || '—', m.paymentStatus === 'paid' ? rupees(m.totalPaise) : m.paymentStatus === 'offline' ? `${rupees(m.totalPaise)} at the desk` : '—',
              m.refundPaise ? rupees(m.refundPaise) : '—', <StatusPill key="status" value={m.status} />,
              <div key="act" className="flex justify-end">
                {['active', 'frozen'].includes(m.status) && <IconButton icon={Ban} tone="red" label={`End the membership of ${m.customer.name}`} onClick={() => setEnding(m)} />}
              </div>,
            ]}
          />
          {ending && (
            <AskWindow
              asks
              title={`End the membership of ${ending.customer.name}?`}
              note="It stops now and cannot be started again. The unused days go to the customer's Infinity balance."
              submit="End and Refund"
              onClose={() => setEnding(undefined)}
              onSend={async (reason) => {
                await api(`/memberships/${ending.id}/end`, membershipSchema, { method: 'POST', body: { reason } })
                await state.reload()
              }}
            />
          )}
        </>
      )}
    </LoadState>
  )
}
