import { useCallback, useState } from 'react'
import { z } from 'zod'
import { appointmentSchema, beautyStates, type AppointmentDto, type BeautyState } from '@shared/contracts/beauty'
import { adminBeautyWithdrawalSchema, beautyReportSchema } from '@shared/contracts/beauty/admin'
import { rupees, words } from '../../../admin/kit'
import { ActionError, box, Cell, control, Field, Pill, plainButton, SearchBox, smallButton, StatCards, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, canCancel, todayInIndia, visitTone, when } from './api'

const listSchema = z.array(appointmentSchema)
const withdrawalsSchema = z.array(adminBeautyWithdrawalSchema)
const LIMIT = 200

/** The visits of one date, or the latest ones. */
export function VisitsPage() {
  const [status, setStatus] = useState<BeautyState | ''>('')
  const [date, setDate] = useState('')
  const query = new URLSearchParams({ limit: String(LIMIT) })
  if (status) query.set('status', status)
  if (date) query.set('date', date)
  const path = `/visits?${query.toString()}`
  const state = useLoad(useCallback(() => api(path, listSchema), [path]))
  return (
    <div className="space-y-6">
      <Toolbar note={`At most ${LIMIT} visits are shown. Choose a date to see older ones.`}>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as BeautyState | '')} className={control}>
          <option value="">Every status</option>
          {beautyStates.map((one) => <option key={one} value={one}>{words(one)}</option>)}
        </select>
        <input type="date" aria-label="Date of the visit" value={date} onChange={(e) => setDate(e.target.value)} className={control} />
        {date && <button type="button" className={plainButton} onClick={() => setDate('')}>All dates</button>}
      </Toolbar>
      <LoadState {...state}>{(visits) => <List visits={visits} onDone={state.reload} />}</LoadState>
    </div>
  )
}

const fetchToday = async () => {
  const today = todayInIndia()
  const [visits, report, waiting] = await Promise.all([
    api(`/visits?date=${today}&limit=${LIMIT}`, listSchema), api(`/report?from=${today}&to=${today}`, beautyReportSchema), api('/withdrawals?status=requested', withdrawalsSchema),
  ])
  return { visits, totals: report.totals, waiting: waiting.length }
}

export function DashboardPage() {
  const state = useLoad(fetchToday)
  return (
    <LoadState {...state}>
      {({ visits, totals, waiting }) => {
        const count = (...statuses: BeautyState[]) => visits.filter(({ status }) => statuses.includes(status)).length
        return (
          <div className="space-y-6">
            <StatCards
              stats={[
                { label: 'Visits today', value: visits.length },
                { label: 'Waiting for an answer', value: count('requested', 'rescheduled', 'awaiting_payment'), tone: 'amber' },
                { label: 'Completed today', value: count('completed'), tone: 'green' },
                { label: 'Cancelled or declined', value: count('cancelled', 'declined', 'expired'), tone: 'red' },
                { label: 'Did not come', value: count('no_show'), tone: 'red' },
                { label: 'Sales today', value: rupees(totals.salesPaise), note: 'Visits, products and courses that were finished', tone: 'green' },
                { label: 'Commission today', value: rupees(totals.commissionPaise), tone: 'green' },
                { label: 'Payout requests to answer', value: waiting, note: 'Under Withdrawal Requests', tone: 'amber' },
              ]}
            />
            <List visits={visits} onDone={state.reload} />
          </div>
        )
      }}
    </LoadState>
  )
}

function List({ visits, onDone }: { visits: AppointmentDto[]; onDone: () => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const query = search.trim().toLowerCase()
  const rows = visits.filter(({ number, salon, customer }) => `${number} ${salon.name} ${customer.name} ${customer.phone}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = visits.find(({ id }) => id === openId)
  return (
    <div className="space-y-4">
      <SearchBox label="Search by number, salon or customer" value={search} onChange={setSearch} />
      <TableCard columns={['Visit', 'When', 'Salon', 'Customer', 'Services', 'Total', 'Status', 'Action']} isEmpty={!rows.length} empty="No visits found" footer={pager}>
        {shown.map((visit) => (
          <tr key={visit.id}>
            <Cell className="font-semibold">#{visit.number}</Cell>
            <Cell className="whitespace-nowrap">{when(visit.startAt)}</Cell>
            <Cell>{visit.salon.name}</Cell>
            <Cell>{visit.customer.name || 'Customer'}<br /><span className="text-xs text-slate-500">{visit.isWalkIn ? 'Walk-in' : visit.customer.phone}</span></Cell>
            <Cell>{visit.items.map(({ name }) => name).join(', ')}</Cell>
            <Cell>{rupees(visit.totalPaise)}</Cell>
            <Cell><Pill tone={visitTone(visit.status)}>{words(visit.status)}</Pill></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(visit.id)}>View</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Details visit={open} onClose={() => setOpenId(undefined)} onDone={onDone} />}
    </div>
  )
}

function Details({ visit, onClose, onDone }: { visit: AppointmentDto; onClose: () => void; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('')
  const { run, busy, error } = useAction()
  const isOpen = canCancel(visit.status)
  const cancel = () =>
    run(async () => {
      await api(`/visits/${visit.id}/cancel`, appointmentSchema, { method: 'POST', body: { reason: reason.trim() } })
      await onDone()
      onClose()
    })
  return (
    <Window
      title={`Visit #${visit.number}`}
      note={`${visit.salon.name} · ${when(visit.startAt)}`}
      onClose={onClose}
      wide
      {...(isOpen ? { isBlocked: busy || reason.trim().length < 3, onSubmit: () => void cancel(), submit: 'Cancel this visit' } : {})}
    >
      <p><Pill tone={visitTone(visit.status)}>{words(visit.status)}</Pill> {visit.reason}</p>
      <p>{visit.customer.name || 'Customer'} {visit.customer.phone}{visit.isWalkIn ? ' · Walk-in' : ''}{visit.isRepair ? ' · Free repair' : ''}</p>
      {visit.address && <p>At home: {[visit.address.line, visit.address.landmark, visit.address.city, visit.address.pincode].filter(Boolean).join(', ')}</p>}
      <ul className="divide-y divide-slate-100">
        {visit.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-4 py-2">
            <span>
              <span className="font-medium">{item.name}</span> ({[item.option, ...item.addons].join(', ')})<br />
              <span className="text-xs text-slate-500">{when(item.startAt)} · {item.staff.name} · {words(item.state)}</span>
            </span>
            <span>{rupees(item.pricePaise)}{item.isFromPlan ? ' (package)' : ''}</span>
          </li>
        ))}
      </ul>
      <p>Total {rupees(visit.totalPaise)}{visit.couponPaise > 0 && ` after coupon ${visit.couponCode} (${rupees(visit.couponPaise)})`}{visit.travelPaise > 0 && ` with ${rupees(visit.travelPaise)} travel`}{visit.advancePaise > 0 && ` · Advance ${rupees(visit.advancePaise)}`} · Paid {rupees(visit.paidPaise)} · Refunded {rupees(visit.refundPaise)} · {visit.payBy === 'online' ? 'Pays online' : 'Pays at the salon'}</p>
      {isOpen && (
        <Field label="Reason to cancel" note="The customer gets back everything that was paid. Both sides see the reason.">
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      <ActionError error={error} />
    </Window>
  )
}
