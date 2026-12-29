import { useState } from 'react'
import { CalendarCheck, CalendarOff, CircleCheck, CircleX, Eye, IndianRupee, ListTodo, Siren, Sparkles, Users } from 'lucide-react'
import {
  homeServiceStateNames,
  hsAdminBookingSchema,
  hsAdminBookingsSchema,
  hsDashboardSchema,
  hsProfessionalsSchema,
  type HomeServiceState,
  type HsAdminBooking,
  type HsProfessional,
  type HsStatusInput,
} from '@shared/contracts/home-services'
import {
  ActionError, box, button, Cell, Field, IconButton, Pill, PillTabs, plainButton, SearchBox, StatCards, TableCard, Toolbar, useAction,
  usePager, Window, type Tone,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, when } from './api'

const fetchDashboard = () => api('/dashboard', hsDashboardSchema)
const fetchBookings = () => api('/bookings', hsAdminBookingsSchema)
const fetchBoard = async () => {
  const [bookings, professionals] = await Promise.all([fetchBookings(), api('/professionals', hsProfessionalsSchema)])
  return { bookings, professionals }
}

const toneOf = (status: HomeServiceState): Tone =>
  status === 'completed' ? 'green' : status.startsWith('cancelled') ? 'red' : status === 'created' ? 'amber' : 'blue'

const actionNames: Record<HsStatusInput['to'], string> = {
  confirmed: 'Confirm booking',
  on_the_way: 'Mark on the way',
  in_progress: 'Start work',
  work_done: 'Mark work done',
  completed: 'Mark completed',
  cancelled_by_admin: 'Cancel booking',
}

export function DashboardPage() {
  const state = useLoad(fetchDashboard)
  return (
    <LoadState {...state}>
      {(d) => (
        <StatCards
          stats={[
            { label: 'All bookings', value: d.bookings, icon: CalendarCheck },
            { label: 'Open bookings', value: d.open, icon: ListTodo, tone: 'amber' },
            { label: "Today's visits", value: d.todayVisits, icon: Sparkles, tone: 'violet' },
            { label: 'Completed', value: d.completed, icon: CircleCheck, tone: 'green' },
            { label: 'Cancelled', value: d.cancelled, icon: CircleX, tone: 'red' },
            { label: 'Value of completed work', value: rupees(d.revenuePaise), icon: IndianRupee, tone: 'green' },
            { label: 'Services on sale', value: d.services, icon: Sparkles },
            { label: 'Active professionals', value: d.professionals, icon: Users },
            { label: 'Open SOS alerts', value: d.openAlerts, icon: Siren, tone: d.openAlerts ? 'red' : 'grey' },
            { label: 'Time away to answer', value: d.openLeaves, icon: CalendarOff, tone: d.openLeaves ? 'amber' : 'grey' },
          ]}
        />
      )}
    </LoadState>
  )
}

export function BookingsPage() {
  const state = useLoad(fetchBoard)
  return <LoadState {...state}>{(data) => <Bookings {...data} reload={state.reload} />}</LoadState>
}

type Tab = 'all' | 'new' | 'running' | 'completed' | 'cancelled'
const inTab: Record<Tab, (status: HomeServiceState) => boolean> = {
  all: () => true,
  new: (s) => s === 'created' || s === 'confirmed',
  running: (s) => s === 'assigned' || s === 'on_the_way' || s === 'in_progress' || s === 'work_done',
  completed: (s) => s === 'completed',
  cancelled: (s) => s.startsWith('cancelled'),
}
const tabNames: Record<Tab, string> = { all: 'All', new: 'New', running: 'Running', completed: 'Completed', cancelled: 'Cancelled' }

function Bookings({ bookings, professionals, reload }: { bookings: HsAdminBooking[]; professionals: HsProfessional[]; reload: () => Promise<unknown> }) {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string>()
  const wanted = query.trim().toLowerCase()
  const found = bookings.filter(
    (b) =>
      inTab[tab](b.status) &&
      (!wanted || [b.id, b.contactName, b.phone, ...b.bill.items.map((i) => i.name)].join(' ').toLowerCase().includes(wanted))
  )
  const { shown, pager } = usePager(found)
  const open = bookings.find((b) => b.id === openId)

  return (
    <div className="space-y-6">
      <Toolbar note="Confirm a new booking, give it to a professional and follow it until the work is done.">
        <PillTabs
          value={tab}
          onChange={setTab}
          tabs={(Object.keys(tabNames) as Tab[]).map((value) => ({
            value,
            label: tabNames[value],
            count: bookings.filter((b) => inTab[value](b.status)).length,
          }))}
        />
        <SearchBox label="Name, phone or service" value={query} onChange={setQuery} />
        <button type="button" className={plainButton} onClick={() => void reload()}>
          Refresh
        </button>
      </Toolbar>
      <TableCard
        columns={['Booking', 'Customer', 'Services', 'Visit', 'Amount', 'Payment', 'Professional', 'Status', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!found.length}
        empty={bookings.length ? 'No booking matches.' : 'No bookings yet'}
        footer={pager}
      >
        {shown.map((b) => (
          <tr key={b.id} className="hover:bg-slate-50/80">
            <Cell className="font-medium text-slate-900">#{b.id.slice(-6).toUpperCase()}</Cell>
            <Cell>
              {b.contactName}
              <p className="text-xs text-slate-500">{b.phone}</p>
            </Cell>
            <Cell>{b.bill.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</Cell>
            <Cell className="whitespace-nowrap">{when(b.scheduledAt)}</Cell>
            <Cell>{rupees(b.bill.totalPaise)}</Cell>
            <Cell>
              <Pill tone={b.isPaid ? 'green' : 'grey'}>
                {b.paymentMethod === 'online' ? (b.isPaid ? 'Paid online' : 'Online, not paid') : 'Cash'}
              </Pill>
            </Cell>
            <Cell>{b.professional?.name ?? '—'}</Cell>
            <Cell>
              <Pill tone={toneOf(b.status)}>{homeServiceStateNames[b.status]}</Pill>
            </Cell>
            <Cell>
              <div className="flex justify-end">
                <IconButton icon={Eye} label="Open booking" onClick={() => setOpenId(b.id)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && <BookingWindow booking={open} professionals={professionals} reload={reload} onClose={() => setOpenId(undefined)} />}
    </div>
  )
}

function BookingWindow({ booking: b, professionals, reload, onClose }: {
  booking: HsAdminBooking
  professionals: HsProfessional[]
  reload: () => Promise<unknown>
  onClose: () => void
}) {
  const { run, busy, error } = useAction()
  const [professionalId, setProfessionalId] = useState(b.professional?.id ?? '')
  const [reason, setReason] = useState('')
  const post = (path: string, body: unknown) =>
    run(async () => {
      await api(`/bookings/${b.id}/${path}`, hsAdminBookingSchema, { method: 'POST', body })
      await reload()
    })
  const act = (to: HsStatusInput['to']) => {
    if (to === 'cancelled_by_admin' && !window.confirm('Cancel this booking? This cannot be undone.')) return
    void post('status', { to, reason })
  }
  return (
    <Window title={`Booking #${b.id.slice(-6).toUpperCase()}`} note={homeServiceStateNames[b.status]} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="font-semibold text-slate-900">{b.contactName} · {b.phone}</p>
          <p>{[b.address.line, b.address.landmark, b.address.city, b.address.pincode].filter(Boolean).join(', ')}</p>
          <a
            className="text-blue-600 underline"
            target="_blank"
            rel="noreferrer"
            href={`https://www.google.com/maps/search/?api=1&query=${b.address.location.latitude},${b.address.location.longitude}`}
          >
            Show on map
          </a>
        </div>
        <div>
          <p>Visit: <b>{when(b.scheduledAt)}</b></p>
          <p>Booked: {when(b.createdAt)}</p>
          <p>Pays: {b.paymentMethod === 'online' ? (b.isPaid ? 'online, paid' : 'online, not paid yet') : 'cash after the work'}</p>
          {b.isBookedByAdmin && <p>Booked by the office</p>}
          {b.worker && <p>Helper: {b.worker.name} · {b.worker.phone}</p>}
          {b.note && <p>Note: {b.note}</p>}
          {b.cancelReason && <p>Cancelled because: {b.cancelReason}</p>}
          {b.rating !== null && <p>Rating: {'★'.repeat(b.rating)} {b.review}</p>}
        </div>
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {b.bill.items.map((item) => (
          <li key={`${item.serviceId} ${item.options.join()}`} className="flex justify-between px-4 py-2">
            <span>{[item.name, item.options.join(', ')].filter(Boolean).join(': ')} × {item.quantity}</span>
            <span>{rupees(item.pricePaise * item.quantity)}</span>
          </li>
        ))}
        <li className="flex justify-between px-4 py-2 text-slate-500">
          <span>Visit fee</span>
          <span>{rupees(b.bill.visitFeePaise)}</span>
        </li>
        {b.bill.instantFeePaise > 0 && (
          <li className="flex justify-between px-4 py-2 text-slate-500">
            <span>As soon as possible</span>
            <span>{rupees(b.bill.instantFeePaise)}</span>
          </li>
        )}
        {b.bill.planPaise > 0 && (
          <li className="flex justify-between px-4 py-2 text-emerald-700">
            <span>Paid by the customer's plan</span>
            <span>−{rupees(b.bill.planPaise)}</span>
          </li>
        )}
        {b.bill.discountPaise > 0 && (
          <li className="flex justify-between px-4 py-2 text-emerald-700">
            <span>Coupon {b.bill.couponCode}</span>
            <span>−{rupees(b.bill.discountPaise)}</span>
          </li>
        )}
        <li className="flex justify-between px-4 py-2 font-bold text-slate-900">
          <span>Total</span>
          <span>{rupees(b.bill.totalPaise)}</span>
        </li>
        {b.extras.map((e, i) => (
          <li key={i} className="flex justify-between px-4 py-2">
            <span>Added at the visit: {e.name} × {e.quantity}</span>
            <span>{rupees(e.pricePaise * e.quantity)}</span>
          </li>
        ))}
        {b.extrasStatus !== 'none' && (
          <li className="px-4 py-2 text-slate-500">
            {{ accepted: 'The customer accepted the added work.', asked: 'The customer has not answered to the added work yet.', refused: 'The customer refused the added work.' }[b.extrasStatus]}
          </li>
        )}
        {b.walletPaise > 0 && (
          <li className="flex justify-between px-4 py-2 text-slate-500">
            <span>Paid from the balance</span>
            <span>{rupees(b.walletPaise)}</span>
          </li>
        )}
        {b.duePaise > 0 && (
          <li className="flex justify-between px-4 py-2 font-semibold text-amber-700">
            <span>Still to pay</span>
            <span>{rupees(b.duePaise)}</span>
          </li>
        )}
      </ul>
      {b.canAssign && (
        <Field label="Professional" note={professionals.length ? undefined : 'Add one on the Professionals page first.'}>
          <div className="flex gap-3">
            <select className={box} value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
              <option value="">Choose…</option>
              {professionals.filter((p) => p.isActive).map((p) => (
                <option key={p.id} value={p.id}>{[p.name, p.city, p.hasApp ? (p.isOnline ? 'online' : 'offline') : 'no app', `${p.openJobs} open jobs`].filter(Boolean).join(' · ')}</option>
              ))}
            </select>
            <button type="button" className={button} disabled={busy || !professionalId} onClick={() => void post('assign', { professionalId })}>
              Assign
            </button>
          </div>
        </Field>
      )}
      {b.next.includes('cancelled_by_admin') && (
        <Field label="Reason, when you cancel">
          <input className={box} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      <ActionError error={error} />
      <div className="flex flex-wrap gap-3">
        {b.next.map((to) => {
          const action = to as HsStatusInput['to']
          return (
            <button key={to} type="button" disabled={busy} className={action === 'cancelled_by_admin' ? plainButton : button} onClick={() => act(action)}>
              {actionNames[action]}
            </button>
          )
        })}
      </div>
    </Window>
  )
}
