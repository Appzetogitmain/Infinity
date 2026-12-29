import { useState } from 'react'
import { IndianRupee, ReceiptText, Users, Wallet } from 'lucide-react'
import { hsAdminBookingsSchema, hsReferralsSchema, type HsAdminBooking } from '@shared/contracts/home-services'
import { Cell, Pill, SearchBox, StatCards, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, when } from './api'

const fetchBookings = () => api('/bookings', hsAdminBookingsSchema)
const isCancelled = (b: HsAdminBooking) => b.status.startsWith('cancelled')

/** Money and people are read from the bookings. The list holds the newest 500. */
function Loaded({ children }: { children: (bookings: HsAdminBooking[]) => React.ReactNode }) {
  const state = useLoad(fetchBookings)
  return <LoadState {...state}>{(bookings) => <>{children(bookings)}</>}</LoadState>
}

/** Adds up what the bookings of each key are worth. */
function totals(bookings: HsAdminBooking[], keyOf: (b: HsAdminBooking) => [string, string][]) {
  const rows = new Map<string, { key: string; name: string; bookings: number; done: number; paise: number; last: string }>()
  for (const b of bookings) {
    for (const [key, name] of keyOf(b)) {
      const row = rows.get(key) ?? { key, name, bookings: 0, done: 0, paise: 0, last: b.createdAt }
      row.bookings += 1
      if (b.status === 'completed') {
        row.done += 1
        row.paise += b.bill.totalPaise
      }
      if (b.createdAt > row.last) row.last = b.createdAt
      rows.set(key, row)
    }
  }
  return [...rows.values()].sort((a, b) => b.paise - a.paise || b.bookings - a.bookings)
}

export const CustomersPage = () => <Loaded>{(bookings) => <Customers bookings={bookings} />}</Loaded>

function Customers({ bookings }: { bookings: HsAdminBooking[] }) {
  const [query, setQuery] = useState('')
  const rows = totals(bookings, (b) => [[b.phone, b.contactName]]).filter((r) => `${r.name} ${r.key}`.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <Toolbar note="Everyone who has booked a home service.">
        <SearchBox label="Name or phone" value={query} onChange={setQuery} />
      </Toolbar>
      <TableCard columns={['Customer', 'Phone', 'Bookings', 'Completed', 'Spent', 'Last booking']} isEmpty={!rows.length} empty="No customers yet" footer={pager}>
        {shown.map((r) => (
          <tr key={r.key}>
            <Cell className="font-medium text-slate-900">{r.name}</Cell>
            <Cell>{r.key}</Cell>
            <Cell>{r.bookings}</Cell>
            <Cell>{r.done}</Cell>
            <Cell>{rupees(r.paise)}</Cell>
            <Cell>{when(r.last)}</Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

export const PaymentsPage = () => <Loaded>{(bookings) => <Payments bookings={bookings} />}</Loaded>

function Payments({ bookings }: { bookings: HsAdminBooking[] }) {
  const sum = (list: HsAdminBooking[]) => rupees(list.reduce((total, b) => total + b.bill.totalPaise, 0))
  const online = bookings.filter((b) => b.isPaid && !isCancelled(b))
  const refunded = bookings.filter((b) => b.isPaid && isCancelled(b))
  const cash = bookings.filter((b) => b.paymentMethod === 'cash' && b.status === 'completed')
  const due = bookings.filter((b) => !b.isPaid && !isCancelled(b) && b.status !== 'completed')
  const rows = bookings.filter((b) => b.isPaid || b.status === 'completed')
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Paid online', value: sum(online), icon: Wallet, tone: 'green' },
          { label: 'Cash for completed work', value: sum(cash), icon: IndianRupee, tone: 'green' },
          { label: 'Given back to balances', value: sum(refunded), icon: ReceiptText, tone: 'red' },
          { label: 'Still to be paid', value: sum(due), icon: IndianRupee, tone: 'amber' },
        ]}
      />
      <TableCard columns={['Booking', 'Visit', 'Customer', 'Way', 'Amount', 'State']} isEmpty={!rows.length} empty="No payments yet" footer={pager}>
        {shown.map((b) => (
          <tr key={b.id}>
            <Cell className="font-medium text-slate-900">#{b.id.slice(-6).toUpperCase()}</Cell>
            <Cell>{when(b.scheduledAt)}</Cell>
            <Cell>{b.contactName}</Cell>
            <Cell>{b.paymentMethod === 'online' ? 'Online' : 'Cash'}</Cell>
            <Cell>{rupees(b.bill.totalPaise)}</Cell>
            <Cell>
              <Pill tone={isCancelled(b) ? 'red' : 'green'}>{isCancelled(b) ? 'Given back' : 'Received'}</Pill>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

export const ReportsPage = () => <Loaded>{(bookings) => <Reports bookings={bookings} />}</Loaded>

function Reports({ bookings }: { bookings: HsAdminBooking[] }) {
  const tables = [
    { title: 'Service', rows: totals(bookings, (b) => b.bill.items.map((i) => [i.serviceId, i.name])) },
    { title: 'Professional', rows: totals(bookings, (b) => (b.professional ? [[b.professional.id, b.professional.name]] : [])) },
    { title: 'City', rows: totals(bookings, (b) => [[b.address.city.toLowerCase(), b.address.city]]) },
  ]
  const done = bookings.filter((b) => b.status === 'completed')
  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Bookings', value: bookings.length, icon: ReceiptText },
          { label: 'Completed', value: done.length, tone: 'green' },
          { label: 'Cancelled', value: bookings.filter(isCancelled).length, tone: 'red' },
          { label: 'Customers', value: new Set(bookings.map((b) => b.phone)).size, icon: Users },
        ]}
      />
      {tables.map(({ title, rows }) => (
        <TableCard key={title} columns={[title, 'Bookings', 'Completed', 'Value of bookings completed']} isEmpty={!rows.length} empty="Nothing yet">
          {rows.slice(0, 20).map((r) => (
            <tr key={r.key}>
              <Cell className="font-medium text-slate-900">{r.name}</Cell>
              <Cell>{r.bookings}</Cell>
              <Cell>{r.done}</Cell>
              <Cell>{rupees(r.paise)}</Cell>
            </tr>
          ))}
        </TableCard>
      ))}
    </div>
  )
}

const fetchReferrals = () => api('/referrals', hsReferralsSchema)

export function ReferralsPage() {
  const state = useLoad(fetchReferrals)
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-6">
          <Toolbar note="Customers who came with a friend's code. Set the rewards under Settings." />
          <TableCard columns={['New customer', 'Code of', 'Joined', 'Rewarded']} isEmpty={!rows.length} empty="No referrals yet">
            {rows.map((r) => (
              <tr key={r.friend}>
                <Cell>{r.friend}</Cell>
                <Cell>{r.referrer}</Cell>
                <Cell>{when(r.createdAt)}</Cell>
                <Cell>{r.rewardedAt ? when(r.rewardedAt) : 'After the first booking'}</Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}
